import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

export function registerOAuthRoutes(app: Express) {
  // Mock login for local sandbox testing (disabled in production with connected database)
  app.get("/api/oauth/mock-login", async (req: Request, res: Response) => {
    if (process.env.NODE_ENV === "production" && process.env.DATABASE_URL) {
      res.status(403).json({ error: "Mock login is disabled in production mode." });
      return;
    }

    try {
      const role = (req.query.role as string) || "admin";
      const email = (req.query.email as string) || `${role}@example.com`;
      const name = (req.query.name as string) || `Mock ${role.charAt(0).toUpperCase() + role.slice(1)}`;
      // Stable openId per role — same user record is always reused
      const stableOpenId = (req.query.openId as string) || `mock-${role}`;

      // Look up any existing user by this email (could be old timestamp-based mock user)
      const existingUser = await db.getUserByEmail(email);
      let targetOpenId = stableOpenId;

      if (existingUser) {
        if (existingUser.openId !== stableOpenId) {
          // Migrate old openId (e.g. mock-hr-1234567890) → stable openId (mock-hr)
          await db.updateUserOpenId(existingUser.openId, stableOpenId);
        }
        // Always update role, name, loginMethod to match current mock-login request
        await db.upsertUser({
          openId: stableOpenId,
          name,
          email,
          loginMethod: "mock",
          role: role as any,
          lastSignedIn: new Date(),
        });
      } else {
        // Brand-new user for this role — create with correct role
        await db.upsertUser({
          openId: stableOpenId,
          name,
          email,
          loginMethod: "mock",
          role: role as any,
          lastSignedIn: new Date(),
        });
      }

      const sessionToken = await sdk.createSessionToken(stableOpenId, {
        name,
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      res.redirect(302, "/dashboard");
    } catch (error) {
      console.error("[Mock Login] Failed:", error);
      res.status(500).json({ error: "Mock login failed" });
    }
  });


  app.get("/api/oauth/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");

    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }

    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);

      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }

      // Pre-Onboarding Linking: Match incoming email against placeholder profiles starting with "pending-"
      if (userInfo.email) {
        const pendingUser = await db.getUserByEmail(userInfo.email);
        if (pendingUser && pendingUser.openId.startsWith("pending-")) {
          await db.updateUserOpenId(pendingUser.openId, userInfo.openId);
        }
      }

      await db.upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: new Date(),
      });

      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      res.redirect(302, "/");
    } catch (error) {
      console.error("[OAuth] Callback failed", error);
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });
}
