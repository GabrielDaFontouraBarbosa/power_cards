import crypto from "crypto";
import passport from "passport";
import { Strategy as DiscordStrategy } from "passport-discord";
import type { Express, Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPg from "connect-pg-simple";
import { pool } from "./db";
import { storage } from "./storage";
import { config } from "./config";
import type { User as DbUser } from "@shared/schema";

declare global {
  namespace Express {
    // req.user passa a ter o tipo do usuário do banco (sem precisar de `as any`)
    interface User extends DbUser {}
  }
}

const PostgresStore = connectPg(session);
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret) return secret;
  if (config.isProduction) {
    throw new Error("SESSION_SECRET não está definido. Sem ele qualquer um poderia forjar sessões.");
  }
  console.warn("SESSION_SECRET não definido: usando um aleatório (todo mundo é deslogado ao reiniciar).");
  return crypto.randomBytes(32).toString("hex");
}

export function isAdmin(user: DbUser | undefined): boolean {
  return !!user && config.adminDiscordIds.has(user.discordId);
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated() || !req.user) {
    return res.status(401).json({ message: "Faça login primeiro" });
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated() || !req.user) {
    return res.status(401).json({ message: "Faça login primeiro" });
  }
  if (!isAdmin(req.user)) {
    return res.status(403).json({ message: "Só admin pode fazer isso" });
  }
  next();
}

export function setupAuth(app: Express) {
  if (config.isProduction) {
    // Replit e afins ficam atrás de proxy HTTPS; sem isso o cookie "secure" nunca é enviado.
    app.set("trust proxy", 1);
  }

  app.use(
    session({
      secret: sessionSecret(),
      resave: false,
      saveUninitialized: false,
      store: new PostgresStore({ pool, createTableIfMissing: true }),
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: config.isProduction,
        maxAge: THIRTY_DAYS,
      },
    }),
  );

  app.use(passport.initialize());
  app.use(passport.session());

  const discordConfigured = !!(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET);
  if (discordConfigured) {
    const baseUrl = process.env.PUBLIC_URL || process.env.NEXTAUTH_URL;
    passport.use(
      new DiscordStrategy(
        {
          clientID: process.env.DISCORD_CLIENT_ID!,
          clientSecret: process.env.DISCORD_CLIENT_SECRET!,
          callbackURL: baseUrl
            ? `${baseUrl.replace(/\/$/, "")}/api/auth/callback/discord`
            : "/api/auth/callback/discord",
          scope: ["identify"],
        },
        async (_accessToken, _refreshToken, profile, done) => {
          try {
            const avatarUrl = profile.avatar
              ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
              : null;
            // global_name é o "nome de exibição" novo do Discord; username é o @
            const displayName = (profile as { global_name?: string | null }).global_name || profile.username;
            const user = await storage.upsertDiscordUser(profile.id, displayName, avatarUrl);
            return done(null, user);
          } catch (err) {
            return done(err as Error);
          }
        },
      ),
    );
  } else {
    console.warn("Discord OAuth não configurado (DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET)");
  }

  passport.serializeUser((user, done) => done(null, user.id));

  passport.deserializeUser(async (id: number, done) => {
    try {
      // Usuário apagado do banco → sessão vira deslogada em vez de dar erro.
      const user = await storage.getUser(id);
      done(null, user ?? false);
    } catch (err) {
      done(err);
    }
  });

  app.get("/api/auth/discord", (req, res, next) => {
    if (!discordConfigured) {
      return res.status(500).send("Discord OAuth não configurado");
    }
    passport.authenticate("discord")(req, res, next);
  });

  app.get(
    "/api/auth/callback/discord",
    passport.authenticate("discord", { failureRedirect: "/" }),
    (_req, res) => res.redirect("/"),
  );

  app.post("/api/auth/logout", (req, res) => {
    req.logout((err) => {
      if (err) return res.status(500).json({ message: "Falha ao sair" });
      // Apaga a sessão do banco também, não só o usuário dela.
      req.session.destroy(() => {
        res.clearCookie("connect.sid");
        res.json({ message: "Saiu" });
      });
    });
  });
}
