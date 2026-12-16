// Formato das respostas da API, compartilhado entre servidor e cliente.
import type { BountyStatus, Card, User } from "./schema";

export type MeResponse = (User & { isAdmin: boolean }) | null;

export interface PackStatus {
  openedToday: number;
  freePerDay: number;
  freeRemaining: number;
  packCost: number;
  coins: number;
}

export interface OpenPackResponse {
  cards: Card[];
  paidWith: "free" | "coins";
  status: PackStatus;
}

export interface CollectionResponse {
  cards: { card: Card; quantity: number; firstObtainedAt: string | null }[];
  stats: {
    totalOwned: number;
    uniqueOwned: number;
    totalCardsInSet: number;
  };
}

export interface AdminCard extends Card {
  ownersCount: number;
}

export interface AdminUser {
  id: number;
  discordId: string;
  username: string;
  avatarUrl: string | null;
  coins: number;
  uniqueCards: number;
}

export interface ErrorResponse {
  message: string;
}

export interface BountyPerson {
  discordId: string;
  username: string;
}

export interface BountyView {
  id: number;
  title: string;
  description: string | null;
  reward: number;
  status: BountyStatus;
  creator: BountyPerson;
  hunter: BountyPerson | null;
  createdAt: string | null;
  acceptedAt: string | null;
  closedAt: string | null;
  resolution: string | null;
}
