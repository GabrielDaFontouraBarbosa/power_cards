import { useQuery } from "@tanstack/react-query";
import type { CollectionResponse } from "@shared/routes";
import { apiFetch } from "@/lib/api";

export type CollectionData = CollectionResponse;

export function useCollection(isAuthenticated: boolean) {
  return useQuery<CollectionResponse>({
    queryKey: ["/api/collection"],
    queryFn: () => apiFetch<CollectionResponse>("/api/collection"),
    enabled: isAuthenticated,
  });
}
