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

/**
 * Cria a tabela de sessões (logins) se não existir.
 * O connect-pg-simple sabe criar sozinho, mas lê um arquivo table.sql do próprio pacote,
 * que não vai junto no build de produção (dist/index.cjs). Por isso a gente cria aqui.
 */
export async function ensureSessionTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "session" (
      "sid" varchar NOT NULL COLLATE "default",
      "sess" json NOT NULL,
      "expire" timestamp(6) NOT NULL,
      CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
    );
    CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");
  `);
}

export function setupAuth(app: Express) {
  if (config.isProduction) {
    // Render, Replit e afins ficam atrás de proxy HTTPS (às vezes mais de um, ex. Cloudflare + balanceador).
    // O app só é acessível por esses proxies, então confiar em todos é seguro e evita contar errado.
    app.set("trust proxy", true);
  }

  app.use(
    session({
      secret: sessionSecret(),
      resave: false,
      saveUninitialized: false,
      store: new PostgresStore({ pool, createTableIfMissing: false }), // ver ensureSessionTable
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        // "auto": marca o cookie como Secure quando a conexão chega como https. Com `true`, se o proxy não
        // dissesse que é https o cookie simplesmente não era criado (login "funcionava" e não ficava salvo).
        secure: config.isProduction ? "auto" : false,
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

  // Se o login falhar, volta pra home com ?login=erro (a home mostra um aviso) em vez de uma página de erro crua.
  app.get("/api/auth/callback/discord", (req, res, next) => {
    passport.authenticate("discord", (err: unknown, user: Express.User | false) => {
      if (err || !user) {
        console.error("Login com Discord falhou:", err ?? "sem usuário (cancelado ou code inválido)");
        return res.redirect("/?login=erro");
      }
      req.logIn(user, (loginErr) => {
        if (loginErr) {
          console.error("Não deu pra salvar a sessão:", loginErr);
          return res.redirect("/?login=erro");
        }
        console.log(`Login ok: ${user.username} (https: ${req.secure}, proto: ${req.get("x-forwarded-proto") ?? "-"})`);
        res.redirect("/");
      });
    })(req, res, next);
  });

  // Diagnóstico de login: abra no navegador quando o login "funciona" mas não fica salvo.
  // Não mostra nada secreto: só se o cookie chegou e o que o site acha da conexão.
  app.get("/api/auth/diagnostico", (req, res) => {
    const cookies = req.get("cookie") || "";
    res.json({
      logado: req.isAuthenticated(),
      cookieDeSessaoChegou: /(?:^|;\s*)connect\.sid=/.test(cookies),
      httpsSegundoOSite: req.secure,
      protocolo: req.protocol,
      xForwardedProto: req.get("x-forwarded-proto") ?? null,
      host: req.get("host") ?? null,
      publicUrl: process.env.PUBLIC_URL || process.env.NEXTAUTH_URL || null,
      producao: config.isProduction,
    });
  });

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
