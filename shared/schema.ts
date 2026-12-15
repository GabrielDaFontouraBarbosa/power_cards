import { pgTable, text, serial, integer, timestamp, jsonb, unique, boolean, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const RARITIES = ["C", "R", "SR", "UR"] as const;
export type Rarity = (typeof RARITIES)[number];

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  discordId: text("discord_id").notNull().unique(),
  username: text("username").notNull(),
  avatarUrl: text("avatar_url"),
  // Saldo de moedas. Quem dá moedas é o bot (quests, call, bounty) ou um admin.
  coins: integer("coins").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export const cards = pgTable("cards", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  rarity: text("rarity").notNull(), // C, R, SR, UR
  flavorText: text("flavor_text"),
  imageUrl: text("image_url").notNull(),
  setName: text("set_name").notNull(),
  // Carta desativada não sai mais nos pacotes, mas continua na coleção de quem já tem.
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

// Imagens enviadas pelo editor. Ficam no próprio banco pra não sumirem a cada deploy do Replit.
export const cardImages = pgTable("card_images", {
  id: serial("id").primaryKey(),
  mimeType: text("mime_type").notNull(),
  dataBase64: text("data_base64").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const userCards = pgTable("user_cards", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  cardId: integer("card_id").notNull(),
  quantity: integer("quantity").notNull().default(1),
  firstObtainedAt: timestamp("first_obtained_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  unq: unique().on(t.userId, t.cardId)
}));

export const packOpens = pgTable("pack_opens", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  openedAt: timestamp("opened_at").defaultNow(),
  openedDate: text("opened_date").notNull(), // YYYY-MM-DD no fuso do jogo
  resultsJson: jsonb("results_json").notNull(), // Array of card IDs
  paidWith: text("paid_with").notNull().default("free"), // "free" | "coins"
}, (t) => ({
  byUserDate: index("pack_opens_user_date_idx").on(t.userId, t.openedDate),
}));

// Extrato de moedas: toda entrada e saída fica registrada.
// idempotencyKey impede que o bot dê a mesma recompensa duas vezes se repetir a chamada.
export const coinTransactions = pgTable("coin_transactions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  amount: integer("amount").notNull(),
  reason: text("reason").notNull(),
  source: text("source").notNull(), // "bot" | "admin" | "pack" | "bounty"
  idempotencyKey: text("idempotency_key").unique(),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  byUser: index("coin_tx_user_idx").on(t.userId),
}));

// Bounty: alguém oferece moedas por um favor/serviço. A recompensa sai da conta de quem cria
// na hora (fica "no cofre") e vai pra quem fez quando o criador confirma.
export const BOUNTY_STATUSES = ["open", "accepted", "disputed", "done", "cancelled"] as const;
export type BountyStatus = (typeof BOUNTY_STATUSES)[number];

export const bounties = pgTable("bounties", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id").notNull(),
  hunterId: integer("hunter_id"),
  title: text("title").notNull(),
  description: text("description"),
  reward: integer("reward").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at").defaultNow(),
  acceptedAt: timestamp("accepted_at"),
  closedAt: timestamp("closed_at"),
  // Quem fechou a disputa no site (admin) e como
  resolution: text("resolution"),
  // Chave que o bot manda ao criar: se repetir a chamada, devolve o mesmo bounty em vez de cobrar de novo
  createKey: text("create_key").unique(),
}, (t) => ({
  byStatus: index("bounties_status_idx").on(t.status),
  byCreator: index("bounties_creator_idx").on(t.creatorId),
}));

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true, coins: true });

export const cardInputSchema = z.object({
  name: z.string().trim().min(1, "Nome obrigatório").max(80),
  rarity: z.enum(RARITIES),
  flavorText: z.string().trim().max(300).nullable().optional(),
  imageUrl: z.string().trim().min(1, "Imagem obrigatória").max(2000)
    .refine((u) => u.startsWith("/api/images/") || /^https?:\/\//.test(u), "Use uma imagem enviada ou um link http(s)"),
  setName: z.string().trim().min(1).max(60),
  active: z.boolean().optional(),
});
export const cardUpdateSchema = cardInputSchema.partial();

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Card = typeof cards.$inferSelect;
export type InsertCard = z.infer<typeof cardInputSchema>;

export type UserCard = typeof userCards.$inferSelect;
export type PackOpen = typeof packOpens.$inferSelect;
export type CoinTransaction = typeof coinTransactions.$inferSelect;
export type Bounty = typeof bounties.$inferSelect;
