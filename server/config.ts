// Regras do jogo e configuração lidas do ambiente, num lugar só.
import type { Rarity } from "@shared/schema";

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${name} precisa ser um número inteiro >= 0 (veio "${raw}")`);
  }
  return n;
}

export const config = {
  isProduction: process.env.NODE_ENV === "production",
  /** Pacotes grátis por dia por usuário. */
  freePacksPerDay: intEnv("FREE_PACKS_PER_DAY", 2),
  /** Preço em moedas de cada pacote além dos grátis. */
  packCost: intEnv("PACK_COST", 100),
  /** Fuso usado pra decidir quando "vira o dia". */
  timeZone: process.env.GAME_TIMEZONE || "America/Sao_Paulo",
  /** IDs do Discord de quem pode usar o editor (separados por vírgula). */
  adminDiscordIds: new Set(
    (process.env.ADMIN_DISCORD_IDS || "").split(",").map((s) => s.trim()).filter(Boolean),
  ),
  /** Chave que o bot manda no header Authorization: Bearer <chave>. Sem ela, a API do bot fica desligada. */
  botApiKey: process.env.BOT_API_KEY || "",
  /** Recompensa mínima de um bounty. */
  bountyMinReward: intEnv("BOUNTY_MIN_REWARD", 10),
  /** Quantos bounties abertos (ainda sem ninguém, ou em andamento) cada pessoa pode ter ao mesmo tempo. */
  bountyMaxOpen: intEnv("BOUNTY_MAX_OPEN", 5),
};

export const PACK_SIZE = 5;

/** Chance de cada raridade por carta (soma 100). */
export const RARITY_ODDS: Record<Rarity, number> = { UR: 1, SR: 7, R: 22, C: 70 };

/** Data de hoje (YYYY-MM-DD) no fuso do jogo. */
export function todayString(now = new Date()): string {
  // en-CA formata como YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: config.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
