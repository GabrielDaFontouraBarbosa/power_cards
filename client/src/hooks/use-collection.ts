import { useQuery } from "@tanstack/react-query";
import type { Card } from "@shared/schema";

export interface CollectionCard {
  card: Card;
  quantity: number;
  firstObtainedAt: string;
}

export interface CollectionStats {
  totalOwned: number;
  uniqueOwned: number;
  packsOpenedToday: number;
  remainingPacksToday: number;
}

export interface CollectionData {
  cards: CollectionCard[];
  stats: CollectionStats;
}

export function useCollection(isAuthenticated: boolean) {
  return useQuery<CollectionData | null>({
    queryKey: ["/api/collection"],
    queryFn: async () => {
      const res = await fetch("/api/collection", { credentials: "include" });
      if (res.status === 401) return null;
      if (!res.ok) throw new Error("Failed to fetch collection");
      return await res.json();
    },
    enabled: isAuthenticated,
  });
}
