import { db } from "./db";
import {
  users, cards, userCards, packOpens,
  type User, type InsertUser, type Card, type InsertCard, type UserCard, type PackOpen
} from "@shared/schema";
import { eq, and } from "drizzle-orm";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByDiscordId(discordId: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUserAvatar(id: number, avatarUrl: string | null): Promise<void>;
  
  getCards(): Promise<Card[]>;
  getCard(id: number): Promise<Card | undefined>;
  createCard(card: InsertCard): Promise<Card>;
  
  getUserCards(userId: number): Promise<(UserCard & { card: Card })[]>;
  addUserCards(userId: number, cardIds: number[]): Promise<void>;
  
  getPackOpensToday(userId: number, dateString: string): Promise<PackOpen[]>;
  logPackOpen(userId: number, dateString: string, cardIds: number[]): Promise<PackOpen>;
  resetPackOpensToday(userId: number, dateString: string): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByDiscordId(discordId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.discordId, discordId));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async updateUserAvatar(id: number, avatarUrl: string | null): Promise<void> {
    await db.update(users).set({ avatarUrl }).where(eq(users.id, id));
  }

  async getCards(): Promise<Card[]> {
    return await db.select().from(cards);
  }

  async getCard(id: number): Promise<Card | undefined> {
    const [card] = await db.select().from(cards).where(eq(cards.id, id));
    return card;
  }

  async createCard(insertCard: InsertCard): Promise<Card> {
    const [card] = await db.insert(cards).values(insertCard).returning();
    return card;
  }

  async getUserCards(userId: number): Promise<(UserCard & { card: Card })[]> {
    const results = await db
      .select({
        userCard: userCards,
        card: cards
      })
      .from(userCards)
      .innerJoin(cards, eq(userCards.cardId, cards.id))
      .where(eq(userCards.userId, userId));
      
    return results.map(r => ({
      ...r.userCard,
      card: r.card
    }));
  }

  async addUserCards(userId: number, cardIds: number[]): Promise<void> {
    for (const cardId of cardIds) {
      // Try to find existing
      const [existing] = await db
        .select()
        .from(userCards)
        .where(and(eq(userCards.userId, userId), eq(userCards.cardId, cardId)));
      
      if (existing) {
        await db
          .update(userCards)
          .set({ quantity: existing.quantity + 1, updatedAt: new Date() })
          .where(eq(userCards.id, existing.id));
      } else {
        await db
          .insert(userCards)
          .values({
            userId,
            cardId,
            quantity: 1
          });
      }
    }
  }

  async getPackOpensToday(userId: number, dateString: string): Promise<PackOpen[]> {
    return await db
      .select()
      .from(packOpens)
      .where(and(eq(packOpens.userId, userId), eq(packOpens.openedDate, dateString)));
  }

  async resetPackOpensToday(userId: number, dateString: string): Promise<void> {
    await db
      .delete(packOpens)
      .where(and(eq(packOpens.userId, userId), eq(packOpens.openedDate, dateString)));
  }

  async logPackOpen(userId: number, dateString: string, cardIds: number[]): Promise<PackOpen> {
    const [packOpen] = await db
      .insert(packOpens)
      .values({
        userId,
        openedDate: dateString,
        resultsJson: cardIds
      })
      .returning();
    return packOpen;
  }
}

export const storage = new DatabaseStorage();