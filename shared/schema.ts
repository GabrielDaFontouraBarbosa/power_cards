import { pgTable, text, serial, integer, timestamp, jsonb, unique } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  discordId: text("discord_id").notNull().unique(),
  username: text("username").notNull(),
  avatarUrl: text("avatar_url"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const cards = pgTable("cards", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  rarity: text("rarity").notNull(), // C, R, SR, UR
  flavorText: text("flavor_text"),
  imageUrl: text("image_url").notNull(),
  setName: text("set_name").notNull(),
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
  openedDate: text("opened_date").notNull(), // YYYY-MM-DD
  resultsJson: jsonb("results_json").notNull(), // Array of card IDs
});

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true });
export const insertCardSchema = createInsertSchema(cards).omit({ id: true });

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Card = typeof cards.$inferSelect;
export type InsertCard = z.infer<typeof insertCardSchema>;

export type UserCard = typeof userCards.$inferSelect;
export type PackOpen = typeof packOpens.$inferSelect;
