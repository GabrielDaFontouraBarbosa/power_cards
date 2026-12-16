import crypto from "crypto";
import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import type { Server } from "http";
import { z } from "zod";
import { storage, HttpError } from "./storage";
import { setupAuth, ensureSessionTable, requireAuth, requireAdmin, isAdmin } from "./auth";
import { config } from "./config";
import { cardInputSchema, cardUpdateSchema, type InsertCard } from "@shared/schema";
import type { CollectionResponse, MeResponse } from "@shared/routes";
import {
  acceptBounty, abandonBounty, cancelBounty, completeBounty, createBounty, disputeBounty,
  getBounty, listBounties, resolveBounty,
} from "./bounties";

/** Envolve handlers async: erro vira resposta JSON com o status certo. */
function handle(fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    fn(req, res).catch((err) => {
      if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
      if (err instanceof z.ZodError) {
        const first = err.errors[0];
        return res.status(400).json({ message: first?.message ?? "Dados inválidos", field: first?.path.join(".") });
      }
      next(err);
    });
  };
}

function parseId(raw: string): number {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "ID inválido");
  return id;
}

// ───────── Imagens ─────────

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

// ───────── Bot ─────────

function requireBot(req: Request, res: Response, next: NextFunction) {
  if (!config.botApiKey) {
    return res.status(503).json({ message: "API do bot desligada: defina BOT_API_KEY" });
  }
  const header = req.get("authorization") || "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(config.botApiKey).digest();
  if (!given || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ message: "Chave do bot inválida" });
  }
  next();
}

const discordIdSchema = z.string().regex(/^\d{5,25}$/, "discordId precisa ser o ID numérico do Discord");

const botCoinsSchema = z.object({
  discordId: discordIdSchema,
  username: z.string().trim().min(1).max(64).optional(),
  amount: z.number().int().refine((n) => n !== 0, "amount não pode ser 0").refine((n) => Math.abs(n) <= 1_000_000, "amount grande demais"),
  reason: z.string().trim().min(1).max(200),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
});

const actorSchema = z.object({
  discordId: discordIdSchema,
  username: z.string().trim().min(1).max(64).optional(),
});

const createBountySchema = z.object({
  creator: actorSchema,
  title: z.string().trim().min(3, "Título muito curto").max(100, "Título com no máximo 100 letras"),
  description: z.string().trim().max(1000).nullable().optional(),
  reward: z.number().int().positive().max(1_000_000),
  createKey: z.string().trim().min(1).max(200).optional(),
});

const bountyListSchema = z.object({
  status: z.enum(["active", "all", "open", "accepted", "disputed", "done", "cancelled"]).optional(),
  discordId: discordIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const adminCoinsSchema = z.object({
  userId: z.number().int().positive(),
  amount: z.number().int().refine((n) => n !== 0, "amount não pode ser 0"),
  reason: z.string().trim().min(1).max(200),
});

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  await ensureSessionTable();
  setupAuth(app);

  // ───────── Jogador ─────────

  app.get("/api/auth/me", (req, res) => {
    const body: MeResponse = req.isAuthenticated() && req.user ? { ...req.user, isAdmin: isAdmin(req.user) } : null;
    res.json(body);
  });

  app.get("/api/packs/status", requireAuth, handle(async (req, res) => {
    res.json(await storage.getPackStatus(req.user!.id));
  }));

  app.post("/api/open-pack", requireAuth, handle(async (req, res) => {
    res.json(await storage.openPack(req.user!.id));
  }));

  app.get("/api/collection", requireAuth, handle(async (req, res) => {
    const [owned, totalCardsInSet] = await Promise.all([
      storage.getUserCards(req.user!.id),
      storage.countActiveCards(),
    ]);
    const body: CollectionResponse = {
      cards: owned.map((uc) => ({
        card: uc.card,
        quantity: uc.quantity,
        firstObtainedAt: uc.firstObtainedAt ? uc.firstObtainedAt.toISOString() : null,
      })),
      stats: {
        totalOwned: owned.reduce((acc, uc) => acc + uc.quantity, 0),
        uniqueOwned: owned.length,
        totalCardsInSet,
      },
    };
    res.json(body);
  }));

  app.get("/api/coins/history", requireAuth, handle(async (req, res) => {
    res.json(await storage.getCoinHistory(req.user!.id));
  }));

  app.get("/api/images/:id", handle(async (req, res) => {
    const img = await storage.getImage(parseId(req.params.id as string));
    if (!img) throw new HttpError(404, "Imagem não encontrada");
    res.set({
      "Content-Type": img.mimeType,
      "Cache-Control": "public, max-age=31536000, immutable", // imagem nunca muda: editar gera outra
      "X-Content-Type-Options": "nosniff",
    });
    res.send(Buffer.from(img.dataBase64, "base64"));
  }));

  // ───────── Editor (admin) ─────────

  app.get("/api/admin/cards", requireAdmin, handle(async (_req, res) => {
    res.json(await storage.listCardsForAdmin());
  }));

  app.post("/api/admin/cards", requireAdmin, handle(async (req, res) => {
    const input = cardInputSchema.parse(req.body);
    const [card] = await storage.createCards([input as InsertCard]);
    res.status(201).json(card);
  }));

  app.patch("/api/admin/cards/:id", requireAdmin, handle(async (req, res) => {
    const patch = cardUpdateSchema.parse(req.body);
    res.json(await storage.updateCard(parseId(req.params.id as string), patch));
  }));

  app.delete("/api/admin/cards/:id", requireAdmin, handle(async (req, res) => {
    await storage.deleteCard(parseId(req.params.id as string));
    res.json({ ok: true });
  }));

  // Recebe { dataUrl: "data:image/png;base64,..." }. O index.ts libera corpo maior só nesta rota.
  app.post("/api/admin/images", requireAdmin, handle(async (req, res) => {
    const { dataUrl } = z.object({ dataUrl: z.string() }).parse(req.body);
    const match = /^data:([a-z/]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match || !ALLOWED_IMAGE_TYPES.has(match[1])) {
      throw new HttpError(400, "Envie PNG, JPG, WEBP ou GIF");
    }
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, "Imagem maior que 3 MB");
    const id = await storage.saveImage(match[1], bytes.toString("base64"));
    res.status(201).json({ url: `/api/images/${id}` });
  }));

  app.get("/api/admin/users", requireAdmin, handle(async (_req, res) => {
    res.json(await storage.listUsersForAdmin());
  }));

  app.post("/api/admin/coins", requireAdmin, handle(async (req, res) => {
    const body = adminCoinsSchema.parse(req.body);
    const result = await storage.adjustCoins({
      userId: body.userId,
      amount: body.amount,
      reason: `${body.reason} (por ${req.user!.username})`,
      source: "admin",
    });
    res.json(result);
  }));

  // ───────── Bot do Discord ─────────
  // Autenticação: header "Authorization: Bearer <BOT_API_KEY>". Ver docs/INTEGRACAO-BOT.md.

  app.get("/api/bot/users/:discordId", requireBot, handle(async (req, res) => {
    const discordId = discordIdSchema.parse(req.params.discordId);
    const user = await storage.getUserByDiscordId(discordId);
    if (!user) {
      return res.json({ discordId, registered: false, coins: 0, uniqueCards: 0, totalCards: 0 });
    }
    const owned = await storage.getUserCards(user.id);
    res.json({
      discordId,
      registered: true,
      username: user.username,
      coins: user.coins,
      uniqueCards: owned.length,
      totalCards: owned.reduce((s, uc) => s + uc.quantity, 0),
    });
  }));

  app.post("/api/bot/coins", requireBot, handle(async (req, res) => {
    const body = botCoinsSchema.parse(req.body);
    const user = await storage.ensureUserByDiscordId(body.discordId, body.username);
    const result = await storage.adjustCoins({
      userId: user.id,
      amount: body.amount,
      reason: body.reason,
      source: "bot",
      idempotencyKey: body.idempotencyKey,
    });
    res.json({ discordId: body.discordId, ...result });
  }));

  // Bounties (ver server/bounties.ts pra regra completa)
  app.get("/api/bot/bounties", requireBot, handle(async (req, res) => {
    res.json(await listBounties(bountyListSchema.parse(req.query)));
  }));

  app.get("/api/bot/bounties/:id", requireBot, handle(async (req, res) => {
    res.json(await getBounty(parseId(req.params.id as string)));
  }));

  app.post("/api/bot/bounties", requireBot, handle(async (req, res) => {
    const body = createBountySchema.parse(req.body);
    const result = await createBounty(body);
    res.status(result.duplicate ? 200 : 201).json(result);
  }));

  const bountyActions = {
    accept: acceptBounty,
    abandon: abandonBounty,
    complete: completeBounty,
    cancel: cancelBounty,
    dispute: disputeBounty,
  } as const;
  for (const [action, fn] of Object.entries(bountyActions)) {
    app.post(`/api/bot/bounties/:id/${action}`, requireBot, handle(async (req, res) => {
      res.json(await fn(parseId(req.params.id as string), actorSchema.parse(req.body)));
    }));
  }

  app.get("/api/admin/bounties", requireAdmin, handle(async (req, res) => {
    res.json(await listBounties({ ...bountyListSchema.parse(req.query), limit: 100 }));
  }));

  app.post("/api/admin/bounties/:id/resolve", requireAdmin, handle(async (req, res) => {
    const { payTo } = z.object({ payTo: z.enum(["hunter", "creator"]) }).parse(req.body);
    res.json(await resolveBounty(parseId(req.params.id as string), payTo, req.user!.username));
  }));

  await seedDatabase();

  return httpServer;
}

async function seedDatabase() {
  if ((await storage.countCards()) > 0) return;

  console.log("Banco vazio: criando cartas de exemplo...");
  const make = (rarity: InsertCard["rarity"], label: string, n: number, colors: string): InsertCard[] =>
    Array.from({ length: n }, (_, i) => ({
      name: `Zoeira ${label} ${i + 1}`,
      rarity,
      flavorText: `Uma carta ${label.toLowerCase()} da zoeira ${i + 1}`,
      imageUrl: `https://placehold.co/400x600/${colors}?text=${rarity}+${i + 1}`,
      setName: "Base Set",
      active: true,
    }));

  await storage.createCards([
    ...make("C", "Comum", 25, "e2e8f0/1e293b"),
    ...make("R", "Rara", 10, "bfdbfe/1e293b"),
    ...make("SR", "Super Rara", 4, "fef08a/1e293b"),
    ...make("UR", "Ultra Rara", 1, "fef08a/b45309"),
  ]);
  console.log("Cartas de exemplo criadas.");
}
