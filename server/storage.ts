import { db } from "./db";
import {
  users, cards, userCards, packOpens, cardImages, coinTransactions,
  type User, type Card, type InsertCard, type UserCard,
} from "@shared/schema";
import type { AdminCard, AdminUser, PackStatus } from "@shared/routes";
import { eq, and, sql, asc, desc, count } from "drizzle-orm";
import { config, todayString } from "./config";
import { drawPack } from "./packs";

/** Erro com status HTTP: as rotas devolvem status + message direto pro cliente. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "23505";
}

export interface CoinChange {
  userId: number;
  amount: number;
  reason: string;
  source: "bot" | "admin" | "pack" | "bounty";
  idempotencyKey?: string | null;
}

export class DatabaseStorage {
  // ───────── Usuários ─────────

  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByDiscordId(discordId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.discordId, discordId));
    return user;
  }

  /** Login pelo Discord: cria ou atualiza nome e avatar. */
  async upsertDiscordUser(discordId: string, username: string, avatarUrl: string | null): Promise<User> {
    const [user] = await db
      .insert(users)
      .values({ discordId, username, avatarUrl })
      .onConflictDoUpdate({ target: users.discordId, set: { username, avatarUrl } })
      .returning();
    return user;
  }

  /**
   * Pro bot: acha o usuário pelo ID do Discord ou cria um "pré-cadastro",
   * pra quem ainda não logou no site já ir juntando moedas.
   */
  async ensureUserByDiscordId(discordId: string, username?: string): Promise<User> {
    const [user] = await db
      .insert(users)
      .values({ discordId, username: username || `discord:${discordId}` })
      .onConflictDoNothing({ target: users.discordId })
      .returning();
    if (user) return user;
    const existing = (await this.getUserByDiscordId(discordId))!;
    // Pré-cadastro sem nome: aproveita o nome que o bot mandou agora.
    if (username && existing.username === `discord:${discordId}`) {
      const [renamed] = await db.update(users).set({ username }).where(eq(users.id, existing.id)).returning();
      return renamed;
    }
    return existing;
  }

  async listUsersForAdmin(): Promise<AdminUser[]> {
    const rows = await db
      .select({
        id: users.id,
        discordId: users.discordId,
        username: users.username,
        avatarUrl: users.avatarUrl,
        coins: users.coins,
        uniqueCards: sql<number>`(select count(*)::int from ${userCards} where ${userCards.userId} = ${users.id})`,
      })
      .from(users)
      .orderBy(asc(users.username));
    return rows;
  }

  // ───────── Cartas ─────────

  async getActiveCards(): Promise<Card[]> {
    return db.select().from(cards).where(eq(cards.active, true));
  }

  async countCards(): Promise<number> {
    const [row] = await db.select({ n: count() }).from(cards);
    return row.n;
  }

  async countActiveCards(): Promise<number> {
    const [row] = await db.select({ n: count() }).from(cards).where(eq(cards.active, true));
    return row.n;
  }

  async listCardsForAdmin(): Promise<AdminCard[]> {
    const rows = await db
      .select({
        card: cards,
        ownersCount: sql<number>`(select count(*)::int from ${userCards} where ${userCards.cardId} = ${cards.id})`,
      })
      .from(cards)
      .orderBy(asc(cards.setName), asc(cards.id));
    return rows.map((r) => ({ ...r.card, ownersCount: r.ownersCount }));
  }

  async createCards(input: InsertCard[]): Promise<Card[]> {
    if (input.length === 0) return [];
    return db.insert(cards).values(input).returning();
  }

  async updateCard(id: number, patch: Partial<InsertCard>): Promise<Card> {
    const [card] = await db.update(cards).set(patch).where(eq(cards.id, id)).returning();
    if (!card) throw new HttpError(404, "Carta não encontrada");
    return card;
  }

  /** Só apaga carta que ninguém tem; senão é melhor desativar. */
  async deleteCard(id: number): Promise<void> {
    await db.transaction(async (tx) => {
      const [owned] = await tx.select({ n: count() }).from(userCards).where(eq(userCards.cardId, id));
      if (owned.n > 0) {
        throw new HttpError(409, `${owned.n} pessoa(s) já têm essa carta. Desative em vez de apagar.`);
      }
      const deleted = await tx.delete(cards).where(eq(cards.id, id)).returning({ id: cards.id });
      if (deleted.length === 0) throw new HttpError(404, "Carta não encontrada");
    });
  }

  // ───────── Imagens ─────────

  async saveImage(mimeType: string, dataBase64: string): Promise<number> {
    const [img] = await db.insert(cardImages).values({ mimeType, dataBase64 }).returning({ id: cardImages.id });
    return img.id;
  }

  async getImage(id: number) {
    const [img] = await db.select().from(cardImages).where(eq(cardImages.id, id));
    return img;
  }

  // ───────── Coleção ─────────

  async getUserCards(userId: number): Promise<(UserCard & { card: Card })[]> {
    const results = await db
      .select({ userCard: userCards, card: cards })
      .from(userCards)
      .innerJoin(cards, eq(userCards.cardId, cards.id))
      .where(eq(userCards.userId, userId))
      .orderBy(asc(cards.id));
    return results.map((r) => ({ ...r.userCard, card: r.card }));
  }

  // ───────── Moedas ─────────

  /** Trava a linha do usuário até o fim da transação: operações do mesmo usuário rodam uma de cada vez. */
  async lockUser(tx: Tx, userId: number): Promise<User> {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!user) throw new HttpError(404, "Usuário não encontrado");
    return user;
  }

  async applyCoins(tx: Tx, user: User, change: CoinChange): Promise<number> {
    const balance = user.coins + change.amount;
    if (balance < 0) {
      throw new HttpError(409, `Moedas insuficientes (tem ${user.coins}, precisa de ${-change.amount})`);
    }
    await tx.update(users).set({ coins: balance }).where(eq(users.id, user.id));
    await tx.insert(coinTransactions).values({
      userId: user.id,
      amount: change.amount,
      reason: change.reason,
      source: change.source,
      idempotencyKey: change.idempotencyKey || null,
    });
    return balance;
  }

  /**
   * Dá ou tira moedas. Com idempotencyKey, repetir a mesma chamada não dá moeda de novo
   * (devolve duplicate: true e o saldo atual).
   */
  async adjustCoins(change: CoinChange): Promise<{ balance: number; duplicate: boolean }> {
    if (!Number.isInteger(change.amount) || change.amount === 0) {
      throw new HttpError(400, "amount precisa ser um inteiro diferente de zero");
    }
    try {
      return await db.transaction(async (tx) => {
        const user = await this.lockUser(tx, change.userId);
        if (change.idempotencyKey) {
          const [existing] = await tx
            .select({ userId: coinTransactions.userId })
            .from(coinTransactions)
            .where(eq(coinTransactions.idempotencyKey, change.idempotencyKey));
          if (existing) {
            if (existing.userId !== user.id) {
              throw new HttpError(409, "idempotencyKey já usada pra outro usuário");
            }
            return { balance: user.coins, duplicate: true };
          }
        }
        return { balance: await this.applyCoins(tx, user, change), duplicate: false };
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, "idempotencyKey já usada pra outro usuário");
      throw err;
    }
  }

  async getCoinHistory(userId: number, limit = 20) {
    return db
      .select()
      .from(coinTransactions)
      .where(eq(coinTransactions.userId, userId))
      .orderBy(desc(coinTransactions.id))
      .limit(limit);
  }

  // ───────── Pacotes ─────────

  private async countOpensToday(tx: Tx | typeof db, userId: number, today: string): Promise<number> {
    const [row] = await tx
      .select({ n: count() })
      .from(packOpens)
      .where(and(eq(packOpens.userId, userId), eq(packOpens.openedDate, today)));
    return row.n;
  }

  private buildStatus(openedToday: number, coins: number, freeUsedToday: number): PackStatus {
    return {
      openedToday,
      freePerDay: config.freePacksPerDay,
      freeRemaining: Math.max(0, config.freePacksPerDay - freeUsedToday),
      packCost: config.packCost,
      coins,
    };
  }

  private async countFreeOpensToday(tx: Tx | typeof db, userId: number, today: string): Promise<number> {
    const [row] = await tx
      .select({ n: count() })
      .from(packOpens)
      .where(and(eq(packOpens.userId, userId), eq(packOpens.openedDate, today), eq(packOpens.paidWith, "free")));
    return row.n;
  }

  async getPackStatus(userId: number): Promise<PackStatus> {
    const today = todayString();
    const user = await this.getUser(userId);
    if (!user) throw new HttpError(404, "Usuário não encontrado");
    const [opened, freeUsed] = await Promise.all([
      this.countOpensToday(db, userId, today),
      this.countFreeOpensToday(db, userId, today),
    ]);
    return this.buildStatus(opened, user.coins, freeUsed);
  }

  /**
   * Abre um pacote: usa um grátis do dia se tiver, senão cobra moedas.
   * Tudo numa transação com a linha do usuário travada, então dois cliques
   * ao mesmo tempo não passam do limite nem perdem carta.
   */
  async openPack(userId: number) {
    const today = todayString();
    return db.transaction(async (tx) => {
      const user = await this.lockUser(tx, userId);
      const freeUsed = await this.countFreeOpensToday(tx, userId, today);
      const opened = await this.countOpensToday(tx, userId, today);

      let paidWith: "free" | "coins";
      let coins = user.coins;
      if (freeUsed < config.freePacksPerDay) {
        paidWith = "free";
      } else if (config.packCost > 0 && user.coins >= config.packCost) {
        paidWith = "coins";
        coins = await this.applyCoins(tx, user, {
          userId, amount: -config.packCost, reason: "Abriu um pacote", source: "pack",
        });
      } else if (config.packCost === 0) {
        paidWith = "coins"; // pacote extra de graça (PACK_COST=0)
      } else {
        throw new HttpError(
          402,
          `Os pacotes grátis de hoje acabaram e um pacote custa ${config.packCost} moedas (você tem ${user.coins}).`,
        );
      }

      const pool = await tx.select().from(cards).where(eq(cards.active, true));
      if (pool.length === 0) throw new HttpError(500, "Nenhuma carta ativa no jogo ainda.");
      const drawn = drawPack(pool);

      // Soma repetidas antes: um upsert por carta diferente.
      const counts = new Map<number, number>();
      for (const c of drawn) counts.set(c.id, (counts.get(c.id) ?? 0) + 1);
      for (const [cardId, qty] of Array.from(counts)) {
        await tx
          .insert(userCards)
          .values({ userId, cardId, quantity: qty })
          .onConflictDoUpdate({
            target: [userCards.userId, userCards.cardId],
            set: { quantity: sql`${userCards.quantity} + ${qty}`, updatedAt: new Date() },
          });
      }
      await tx.insert(packOpens).values({
        userId, openedDate: today, resultsJson: drawn.map((c) => c.id), paidWith,
      });

      const newFreeUsed = freeUsed + (paidWith === "free" ? 1 : 0);
      return { cards: drawn, paidWith, status: this.buildStatus(opened + 1, coins, newFreeUsed) };
    });
  }
}

export const storage = new DatabaseStorage();
