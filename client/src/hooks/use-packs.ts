import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { OpenPackResponse, PackStatus } from "@shared/routes";
import { apiFetch } from "@/lib/api";

export function usePackStatus(isAuthenticated: boolean) {
  return useQuery<PackStatus>({
    queryKey: ["/api/packs/status"],
    queryFn: () => apiFetch<PackStatus>("/api/packs/status"),
    enabled: isAuthenticated,
    // moedas podem chegar pelo bot a qualquer momento
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
}

export function useOpenPack() {
  const queryClient = useQueryClient();
  return useMutation<OpenPackResponse, Error, void>({
    mutationFn: () => apiFetch<OpenPackResponse>("/api/open-pack", { method: "POST" }),
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/packs/status"], data.status);
      queryClient.invalidateQueries({ queryKey: ["/api/collection"] });
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/packs/status"] });
    },
  });
}
