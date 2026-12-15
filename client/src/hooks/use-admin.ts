import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { AdminCard, AdminUser, BountyView } from "@shared/routes";
import type { Card, InsertCard } from "@shared/schema";
import { apiFetch } from "@/lib/api";

const CARDS_KEY = ["/api/admin/cards"];
const USERS_KEY = ["/api/admin/users"];

export function useAdminCards() {
  return useQuery<AdminCard[]>({ queryKey: CARDS_KEY, queryFn: () => apiFetch<AdminCard[]>("/api/admin/cards") });
}

export function useSaveCard() {
  const qc = useQueryClient();
  return useMutation<Card, Error, { id?: number; data: InsertCard }>({
    mutationFn: ({ id, data }) =>
      id
        ? apiFetch<Card>(`/api/admin/cards/${id}`, { method: "PATCH", json: data })
        : apiFetch<Card>("/api/admin/cards", { method: "POST", json: data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CARDS_KEY });
      qc.invalidateQueries({ queryKey: ["/api/collection"] });
    },
  });
}

export function useDeleteCard() {
  const qc = useQueryClient();
  return useMutation<unknown, Error, number>({
    mutationFn: (id) => apiFetch(`/api/admin/cards/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CARDS_KEY }),
  });
}

export function useUploadImage() {
  return useMutation<{ url: string }, Error, string>({
    mutationFn: (dataUrl) => apiFetch<{ url: string }>("/api/admin/images", { method: "POST", json: { dataUrl } }),
  });
}

export function useAdminUsers() {
  return useQuery<AdminUser[]>({ queryKey: USERS_KEY, queryFn: () => apiFetch<AdminUser[]>("/api/admin/users") });
}

export function useGrantCoins() {
  const qc = useQueryClient();
  return useMutation<{ balance: number }, Error, { userId: number; amount: number; reason: string }>({
    mutationFn: (body) => apiFetch("/api/admin/coins", { method: "POST", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: USERS_KEY });
      qc.invalidateQueries({ queryKey: ["/api/packs/status"] });
    },
  });
}

export function useAdminBounties(status: string) {
  return useQuery<BountyView[]>({
    queryKey: ["/api/admin/bounties", status],
    queryFn: () => apiFetch<BountyView[]>(`/api/admin/bounties?status=${status}`),
  });
}

export function useResolveBounty() {
  const qc = useQueryClient();
  return useMutation<BountyView, Error, { id: number; payTo: "hunter" | "creator" }>({
    mutationFn: ({ id, payTo }) => apiFetch(`/api/admin/bounties/${id}/resolve`, { method: "POST", json: { payTo } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/admin/bounties"] });
      qc.invalidateQueries({ queryKey: USERS_KEY });
    },
  });
}
