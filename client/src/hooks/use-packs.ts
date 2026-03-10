import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Card } from "@shared/schema";

export interface PackStatus {
  openedToday: number;
  remaining: number;
}

export interface PackOpenResult {
  success: boolean;
  cards: Card[];
  message?: string;
}

export function usePackStatus(isAuthenticated: boolean) {
  return useQuery<PackStatus | null>({
    queryKey: ["/api/packs/status"],
    queryFn: async () => {
      const res = await fetch("/api/packs/status", { credentials: "include" });
      if (res.status === 401) return null;
      if (!res.ok) throw new Error("Failed to fetch pack status");
      return await res.json();
    },
    enabled: isAuthenticated,
  });
}

export function useOpenPack() {
  const queryClient = useQueryClient();
  
  return useMutation<PackOpenResult, Error, void>({
    mutationFn: async () => {
      const res = await fetch("/api/open-pack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.message || "Failed to open pack");
      }
      
      return data;
    },
    onSuccess: () => {
      // Invalidate both pack status and collection so they update in the background
      queryClient.invalidateQueries({ queryKey: ["/api/packs/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/collection"] });
    },
  });
}

export function useResetPacks() {
  const queryClient = useQueryClient();
  return useMutation<{ success: boolean }, Error, void>({
    mutationFn: async () => {
      const res = await fetch("/api/packs/reset", {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Failed to reset packs");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/packs/status"] });
    },
  });
}
