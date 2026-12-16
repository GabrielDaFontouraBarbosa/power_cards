import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { MeResponse } from "@shared/routes";
import { apiFetch } from "@/lib/api";

export function useAuth() {
  return useQuery<MeResponse>({
    queryKey: ["/api/auth/me"],
    queryFn: () => apiFetch<MeResponse>("/api/auth/me"),
    staleTime: 1000 * 60 * 5,
    retry: false,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch("/api/auth/logout", { method: "POST" }),
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(["/api/auth/me"], null);
    },
  });
}
