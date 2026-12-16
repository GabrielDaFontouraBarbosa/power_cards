import type { Card, Rarity } from "@shared/schema";
import { PACK_SIZE, RARITY_ODDS } from "./config";

type Rng = () => number;

function pickRarity(rng: Rng, allowed: Rarity[]): Rarity {
  const total = allowed.reduce((s, r) => s + RARITY_ODDS[r], 0);
  let roll = rng() * total;
  for (const r of allowed) {
    roll -= RARITY_ODDS[r];
    if (roll < 0) return r;
  }
  return allowed[allowed.length - 1];
}

/**
 * Sorteia um pacote. Cada carta usa as chances de RARITY_ODDS;
 * a última carta é sempre R ou melhor (mesmas proporções entre R, SR e UR).
 * Se uma raridade não tiver carta ativa, cai na mais próxima abaixo que tenha.
 */
export function drawPack(pool: Card[], rng: Rng = Math.random): Card[] {
  if (pool.length === 0) throw new Error("Nenhuma carta ativa pra sortear");

  const byRarity: Record<Rarity, Card[]> = { C: [], R: [], SR: [], UR: [] };
  for (const c of pool) byRarity[c.rarity as Rarity]?.push(c);

  const order: Rarity[] = ["UR", "SR", "R", "C"];
  const pickFrom = (rarity: Rarity): Card => {
    // Desce de raridade até achar uma com cartas; se nada abaixo, sobe.
    const start = order.indexOf(rarity);
    const tryOrder = [...order.slice(start), ...order.slice(0, start).reverse()];
    for (const r of tryOrder) {
      const list = byRarity[r];
      if (list.length) return list[Math.floor(rng() * list.length)];
    }
    return pool[Math.floor(rng() * pool.length)];
  };

  const drawn: Card[] = [];
  for (let i = 0; i < PACK_SIZE - 1; i++) {
    drawn.push(pickFrom(pickRarity(rng, ["UR", "SR", "R", "C"])));
  }
  drawn.push(pickFrom(pickRarity(rng, ["UR", "SR", "R"])));
  return drawn;
}
