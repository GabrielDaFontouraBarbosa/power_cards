// Bounties: um membro oferece moedas por um favor ou serviço e outro aceita.
//
// Vida de um bounty:
//   open ──aceitar──▶ accepted ──criador confirma──▶ done        (recompensa vai pra quem fez)
//    │                  │  ▲
//    │                  │  └─ quem aceitou desiste ─▶ volta pra open
//    │                  └──disputa (qualquer um dos dois)──▶ disputed ──admin no site──▶ done ou cancelled
//    └─criador cancela─▶ cancelled                    (recompensa volta pro criador)
//
// A recompensa sai da conta do criador quando ele cria (fica "no cofre"): ninguém promete moeda que não tem.
// Depois que alguém aceitou, o criador não pode mais cancelar sozinho (senão dava pra pedir o favor e
// pegar as moedas de volta). Se der ruim, qualquer um dos dois abre disputa e um admin decide no site.

import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { bounties, users, type Bounty, type BountyStatus, type User } from "@shared/schema";
import type { BountyView } from "@shared/routes";
import { db } from "./db";
import { config } from "./config";
import { storage, HttpError, type Tx } from "./storage";

const ACTIVE: BountyStatus[] = ["open", "accepted", "disputed"];

export interface Actor {
  discordId: string;
  username?: string;
}

async function lockBounty(tx: Tx, id: number): Promise<Bounty> {
  const [b] = await tx.select().from(bounties).where(eq(bounties.id, id)).for("update");
  if (!b) throw new HttpError(404, `Bounty #${id} não existe`);
  return b;
}

async function actorUser(actor: Actor): Promise<User> {
  return storage.ensureUserByDiscordId(actor.discordId, actor.username);
}

async function toViews(rows: Bounty[]): Promise<BountyView[]> {
  const ids = Array.from(new Set(rows.flatMap((b) => (b.hunterId ? [b.creatorId, b.hunterId] : [b.creatorId]))));
  const people = ids.length
    ? await db.select({ id: users.id, discordId: users.discordId, username: users.username }).from(users).where(inArray(users.id, ids))
    : [];
  const byId = new Map(people.map((p) => [p.id, { discordId: p.discordId, username: p.username }]));
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return rows.map((b) => ({
    id: b.id,
    title: b.title,
    description: b.description,
    reward: b.reward,
    status: b.status as BountyStatus,
    creator: byId.get(b.creatorId) ?? { discordId: "?", username: "?" },
    hunter: b.hunterId ? byId.get(b.hunterId) ?? null : null,
    createdAt: iso(b.createdAt),
    acceptedAt: iso(b.acceptedAt),
    closedAt: iso(b.closedAt),
    resolution: b.resolution,
  }));
}

async function toView(b: Bounty): Promise<BountyView> {
  return (await toViews([b]))[0];
}

export async function getBounty(id: number): Promise<BountyView> {
  const [b] = await db.select().from(bounties).where(eq(bounties.id, id));
  if (!b) throw new HttpError(404, `Bounty #${id} não existe`);
  return toView(b);
}

/** Lista bounties. status "active" = open + accepted + disputed. discordId filtra os que a pessoa criou ou aceitou. */
export async function listBounties(opts: { status?: BountyStatus | "active" | "all"; discordId?: string; limit?: number }) {
  const conds = [];
  if (!opts.status || opts.status === "active") conds.push(inArray(bounties.status, ACTIVE));
  else if (opts.status !== "all") conds.push(eq(bounties.status, opts.status));
  if (opts.discordId) {
    const u = await storage.getUserByDiscordId(opts.discordId);
    if (!u) return [];
    conds.push(or(eq(bounties.creatorId, u.id), eq(bounties.hunterId, u.id))!);
  }
  const rows = await db
    .select()
    .from(bounties)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(bounties.id))
    .limit(Math.min(opts.limit ?? 25, 100));
  return toViews(rows);
}

export async function createBounty(input: {
  creator: Actor;
  title: string;
  description?: string | null;
  reward: number;
  createKey?: string;
}): Promise<{ bounty: BountyView; balance: number; duplicate: boolean }> {
  if (input.reward < config.bountyMinReward) {
    throw new HttpError(400, `A recompensa mínima é ${config.bountyMinReward} moedas`);
  }
  const creator = await actorUser(input.creator);

  if (input.createKey) {
    const [existing] = await db.select().from(bounties).where(eq(bounties.createKey, input.createKey));
    if (existing) {
      if (existing.creatorId !== creator.id) throw new HttpError(409, "createKey já usada por outra pessoa");
      return { bounty: await toView(existing), balance: creator.coins, duplicate: true };
    }
  }

  const created = await db.transaction(async (tx) => {
    const user = await storage.lockUser(tx, creator.id);
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(bounties)
      .where(and(eq(bounties.creatorId, user.id), inArray(bounties.status, ACTIVE)));
    if (n >= config.bountyMaxOpen) {
      throw new HttpError(409, `Você já tem ${n} bounties em andamento (máximo ${config.bountyMaxOpen}). Conclua ou cancele algum.`);
    }
    if (user.coins < input.reward) {
      throw new HttpError(409, `Você tem ${user.coins} moedas e a recompensa é ${input.reward}.`);
    }
    const [b] = await tx
      .insert(bounties)
      .values({
        creatorId: user.id,
        title: input.title,
        description: input.description || null,
        reward: input.reward,
        createKey: input.createKey || null,
      })
      .returning();
    const balance = await storage.applyCoins(tx, user, {
      userId: user.id, amount: -b.reward, reason: `Bounty #${b.id}: recompensa guardada no cofre`, source: "bounty",
    });
    return { b, balance };
  });
  return { bounty: await toView(created.b), balance: created.balance, duplicate: false };
}

/** Roda uma mudança de estado com o bounty travado; devolve a visão atualizada. */
async function transition(id: number, fn: (tx: Tx, b: Bounty) => Promise<Partial<Bounty> | null>): Promise<BountyView> {
  const updated = await db.transaction(async (tx) => {
    const b = await lockBounty(tx, id);
    const patch = await fn(tx, b);
    if (!patch) return b; // nada muda (pedido repetido)
    const [nb] = await tx.update(bounties).set(patch).where(eq(bounties.id, id)).returning();
    return nb;
  });
  return toView(updated);
}

const STATUS_PT: Record<BountyStatus, string> = {
  open: "aberto", accepted: "em andamento", disputed: "em disputa", done: "concluído", cancelled: "cancelado",
};

function wrongState(b: Bounty, what: string): never {
  throw new HttpError(409, `Não dá pra ${what}: o bounty #${b.id} está ${STATUS_PT[b.status as BountyStatus]}.`);
}

export async function acceptBounty(id: number, actor: Actor) {
  const hunter = await actorUser(actor);
  return transition(id, async (_tx, b) => {
    if (b.status === "accepted" && b.hunterId === hunter.id) return null; // já é seu
    if (b.status !== "open") wrongState(b, "aceitar");
    if (b.creatorId === hunter.id) throw new HttpError(409, "Você não pode aceitar o seu próprio bounty.");
    return { status: "accepted", hunterId: hunter.id, acceptedAt: new Date() };
  });
}

export async function abandonBounty(id: number, actor: Actor) {
  const hunter = await actorUser(actor);
  return transition(id, async (_tx, b) => {
    if (b.status !== "accepted") wrongState(b, "desistir");
    if (b.hunterId !== hunter.id) throw new HttpError(403, "Só quem aceitou pode desistir.");
    return { status: "open", hunterId: null, acceptedAt: null };
  });
}

/** Criador confirma que foi feito: a recompensa do cofre vai pra quem fez. */
export async function completeBounty(id: number, actor: Actor) {
  const creator = await actorUser(actor);
  return transition(id, async (tx, b) => {
    if (b.status === "done" && b.creatorId === creator.id) return null;
    if (b.creatorId !== creator.id) throw new HttpError(403, "Só quem criou o bounty confirma que foi feito.");
    if (b.status !== "accepted") wrongState(b, "concluir");
    await payOut(tx, b, b.hunterId!, `Bounty #${b.id}: recompensa por "${b.title}"`);
    return { status: "done", closedAt: new Date(), resolution: "Confirmado pelo criador" };
  });
}

/** Criador cancela enquanto ninguém aceitou: recompensa volta pra ele. */
export async function cancelBounty(id: number, actor: Actor) {
  const creator = await actorUser(actor);
  return transition(id, async (tx, b) => {
    if (b.status === "cancelled" && b.creatorId === creator.id) return null;
    if (b.creatorId !== creator.id) throw new HttpError(403, "Só quem criou pode cancelar.");
    if (b.status === "accepted" || b.status === "disputed") {
      throw new HttpError(409, "Alguém já aceitou. Peça pra pessoa desistir, ou abra uma disputa se der problema.");
    }
    if (b.status !== "open") wrongState(b, "cancelar");
    await payOut(tx, b, b.creatorId, `Bounty #${b.id}: cancelado, recompensa devolvida`);
    return { status: "cancelled", closedAt: new Date(), resolution: "Cancelado pelo criador" };
  });
}

export async function disputeBounty(id: number, actor: Actor) {
  const who = await actorUser(actor);
  return transition(id, async (_tx, b) => {
    if (b.status === "disputed") return null;
    if (b.creatorId !== who.id && b.hunterId !== who.id) throw new HttpError(403, "Só o criador ou quem aceitou podem abrir disputa.");
    if (b.status !== "accepted") wrongState(b, "abrir disputa");
    return { status: "disputed" };
  });
}

/** Admin decide: "hunter" paga quem fez, "creator" devolve pro criador. */
export async function resolveBounty(id: number, payTo: "hunter" | "creator", adminName: string) {
  return transition(id, async (tx, b) => {
    if (!ACTIVE.includes(b.status as BountyStatus)) wrongState(b, "resolver");
    if (payTo === "hunter") {
      if (!b.hunterId) throw new HttpError(409, "Ninguém aceitou esse bounty ainda.");
      await payOut(tx, b, b.hunterId, `Bounty #${b.id}: recompensa (decidido por ${adminName})`);
      return { status: "done", closedAt: new Date(), resolution: `Pago a quem fez, por ${adminName}` };
    }
    await payOut(tx, b, b.creatorId, `Bounty #${b.id}: devolvido (decidido por ${adminName})`);
    return { status: "cancelled", closedAt: new Date(), resolution: `Devolvido ao criador, por ${adminName}` };
  });
}

async function payOut(tx: Tx, b: Bounty, userId: number, reason: string) {
  const user = await storage.lockUser(tx, userId);
  await storage.applyCoins(tx, user, { userId, amount: b.reward, reason, source: "bounty" });
}
