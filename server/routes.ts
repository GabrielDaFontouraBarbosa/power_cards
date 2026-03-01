import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { setupAuth } from "./auth";

function getTodayString() {
  return new Date().toISOString().split('T')[0]; // YYYY-MM-DD
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Setup Authentication
  setupAuth(app);

  app.get(api.auth.me.path, (req, res) => {
    if (req.isAuthenticated()) {
      res.json(req.user);
    } else {
      res.json(null);
    }
  });

  app.post(api.auth.logout.path, (req, res) => {
    req.logout((err) => {
      if (err) return res.status(500).json({ message: "Logout failed" });
      res.json({ message: "Logged out" });
    });
  });

  app.get(api.packs.status.path, async (req, res) => {
    if (!req.isAuthenticated() || !req.user) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    const today = getTodayString();
    const opens = await storage.getPackOpensToday((req.user as any).id, today);
    res.json({
      openedToday: opens.length,
      remaining: Math.max(0, 2 - opens.length)
    });
  });

  app.post(api.packs.open.path, async (req, res) => {
    if (!req.isAuthenticated() || !req.user) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const userId = (req.user as any).id;
    const today = getTodayString();
    const opens = await storage.getPackOpensToday(userId, today);

    if (opens.length >= 2) {
      return res.status(400).json({
        success: false,
        cards: [],
        message: "Daily limit reached. You can only open 2 packs per day."
      });
    }

    // Pack logic
    const allCards = await storage.getCards();
    if (allCards.length === 0) {
       return res.status(500).json({ message: "No cards in database!" });
    }

    // Rarity pools
    const cardsByRarity = {
      C: allCards.filter(c => c.rarity === 'C'),
      R: allCards.filter(c => c.rarity === 'R'),
      SR: allCards.filter(c => c.rarity === 'SR'),
      UR: allCards.filter(c => c.rarity === 'UR'),
    };
    
    // Default odd fallback if a rarity is missing
    const getRandomCard = (forcedMinRarity = false) => {
      const rand = Math.random() * 100;
      let rarity = 'C';
      
      if (forcedMinRarity) {
        // Must be R, SR, or UR
        const hrRand = Math.random() * 30; // 22 + 7 + 1 = 30
        if (hrRand < 1) rarity = 'UR';
        else if (hrRand < 8) rarity = 'SR';
        else rarity = 'R';
      } else {
        if (rand < 1) rarity = 'UR';
        else if (rand < 8) rarity = 'SR';
        else if (rand < 30) rarity = 'R';
      }
      
      // Fallback to C if pool is empty
      let pool = cardsByRarity[rarity as keyof typeof cardsByRarity];
      if (!pool || pool.length === 0) {
         pool = allCards;
      }
      return pool[Math.floor(Math.random() * pool.length)];
    };

    const drawnCards = [];
    for (let i = 0; i < 4; i++) {
      drawnCards.push(getRandomCard(false));
    }
    // 5th card guaranteed R or better
    drawnCards.push(getRandomCard(true));

    // Save
    await storage.addUserCards(userId, drawnCards.map(c => c.id));
    await storage.logPackOpen(userId, today, drawnCards.map(c => c.id));

    res.json({
      success: true,
      cards: drawnCards,
    });
  });

  app.get(api.collection.list.path, async (req, res) => {
    if (!req.isAuthenticated() || !req.user) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    const userId = (req.user as any).id;
    const userCardsData = await storage.getUserCards(userId);
    
    const today = getTodayString();
    const opens = await storage.getPackOpensToday(userId, today);
    
    const stats = {
      totalOwned: userCardsData.reduce((acc, uc) => acc + uc.quantity, 0),
      uniqueOwned: userCardsData.length,
      packsOpenedToday: opens.length,
      remainingPacksToday: Math.max(0, 2 - opens.length),
    };

    res.json({
      cards: userCardsData,
      stats,
    });
  });

  // Seed data
  seedDatabase().catch(console.error);

  return httpServer;
}

async function seedDatabase() {
  const existing = await storage.getCards();
  if (existing.length > 0) return;

  console.log("Seeding cards...");
  const cards = [
    // Common (25)
    ...Array.from({ length: 25 }).map((_, i) => ({
      name: `Zoeira Common ${i+1}`,
      rarity: 'C',
      flavorText: `A very common zoeira card ${i+1}`,
      imageUrl: `https://placehold.co/400x600/e2e8f0/1e293b?text=C+${i+1}`,
      setName: 'Base Set'
    })),
    // Rare (10)
    ...Array.from({ length: 10 }).map((_, i) => ({
      name: `Zoeira Rare ${i+1}`,
      rarity: 'R',
      flavorText: `A rare zoeira card ${i+1}`,
      imageUrl: `https://placehold.co/400x600/bfdbfe/1e293b?text=R+${i+1}`,
      setName: 'Base Set'
    })),
    // Super Rare (4)
    ...Array.from({ length: 4 }).map((_, i) => ({
      name: `Zoeira Super Rare ${i+1}`,
      rarity: 'SR',
      flavorText: `A super rare zoeira card ${i+1}`,
      imageUrl: `https://placehold.co/400x600/fef08a/1e293b?text=SR+${i+1}`,
      setName: 'Base Set'
    })),
    // Ultra Rare (1)
    {
      name: `Zoeira Ultra Rare 1`,
      rarity: 'UR',
      flavorText: `The ultimate zoeira card!`,
      imageUrl: `https://placehold.co/400x600/fef08a/b45309?text=UR+1`,
      setName: 'Base Set'
    }
  ];

  for (const card of cards) {
    await storage.createCard(card as any);
  }
  console.log("Seeding complete.");
}