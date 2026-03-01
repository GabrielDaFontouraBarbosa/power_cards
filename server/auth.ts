import passport from "passport";
import { Strategy as DiscordStrategy } from "passport-discord";
import type { Express } from "express";
import session from "express-session";
import connectPg from "connect-pg-simple";
import { pool } from "./db";
import { storage } from "./storage";

const PostgresStore = connectPg(session);

export function setupAuth(app: Express) {
  app.use(
    session({
      secret: process.env.SESSION_SECRET || "tcg_zoeira_secret",
      resave: false,
      saveUninitialized: false,
      store: new PostgresStore({
        pool,
        createTableIfMissing: true,
      }),
    }),
  );

  app.use(passport.initialize());
  app.use(passport.session());

  if (process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET) {
    passport.use(
      new DiscordStrategy(
        {
          clientID: process.env.DISCORD_CLIENT_ID,
          clientSecret: process.env.DISCORD_CLIENT_SECRET,
          callbackURL: process.env.NEXTAUTH_URL 
            ? `${process.env.NEXTAUTH_URL}/api/auth/callback/discord`
            : "/api/auth/callback/discord",
          scope: ["identify"],
        },
        async (accessToken, refreshToken, profile, done) => {
          try {
            let user = await storage.getUserByDiscordId(profile.id);
            const avatarUrl = profile.avatar 
              ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
              : null;
            
            if (!user) {
              user = await storage.createUser({
                discordId: profile.id,
                username: profile.username,
                avatarUrl,
              });
            } else {
              if (user.avatarUrl !== avatarUrl) {
                await storage.updateUserAvatar(user.id, avatarUrl);
                user.avatarUrl = avatarUrl;
              }
            }
            return done(null, user);
          } catch (err) {
            return done(err);
          }
        }
      )
    );
  } else {
    console.warn("Discord OAuth environment variables are not set (DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET)");
  }

  passport.serializeUser((user: any, done) => {
    done(null, user.id);
  });

  passport.deserializeUser(async (id: number, done) => {
    try {
      const user = await storage.getUser(id);
      done(null, user);
    } catch (err) {
      done(err);
    }
  });

  // Auth Routes
  app.get("/api/auth/discord", (req, res, next) => {
    if (!process.env.DISCORD_CLIENT_ID) {
      return res.status(500).send("Discord OAuth not configured");
    }
    passport.authenticate("discord")(req, res, next);
  });

  app.get(
    "/api/auth/callback/discord",
    passport.authenticate("discord", {
      failureRedirect: "/",
    }),
    (req, res) => {
      res.redirect("/"); // Successful auth
    }
  );
}