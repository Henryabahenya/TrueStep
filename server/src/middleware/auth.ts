import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";

export type AuthUser = {
  id: string;
  email: string;
  role: "seeker" | "organization" | "admin";
};

export function normalizeAuthRole(role: unknown): AuthUser["role"] | null {
  if (role === "user" || role === "seeker") return "seeker";
  if (role === "organization" || role === "admin") return role;
  return null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}

export function getJwtSecret() {
  return (
    env.JWT_SECRET?.trim() ||
    "truestep-local-development-jwt-secret-change-before-production"
  );
}

function secret() {
  return getJwtSecret();
}

function sign(input: string) {
  return crypto
    .createHmac("sha256", secret())
    .update(input)
    .digest("base64url");
}

export function createJwt(user: AuthUser) {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      ...user,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    }),
  ).toString("base64url");
  const unsigned = `${header}.${payload}`;
  return `${unsigned}.${sign(unsigned)}`;
}

export function verifyJwt(token: string): AuthUser | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const unsigned = `${parts[0]}.${parts[1]}`;
  try {
    const expected = Buffer.from(sign(unsigned), "base64url");
    const actual = Buffer.from(parts[2]!, "base64url");
    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    )
      return null;
    const payload = JSON.parse(
      Buffer.from(parts[1]!, "base64url").toString(),
    ) as Partial<AuthUser> & { exp?: number };
    const role = normalizeAuthRole(payload.role);
    if (
      typeof payload.id !== "string" ||
      typeof payload.email !== "string" ||
      !role ||
      typeof payload.exp !== "number" ||
      payload.exp < Math.floor(Date.now() / 1000)
    )
      return null;
    return {
      id: payload.id,
      email: payload.email,
      role,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token =
    typeof header === "string" && header.startsWith("Bearer ")
      ? header.slice(7)
      : "";
  const user = token ? verifyJwt(token) : null;
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  req.auth = user;
  console.info("TrueStep protected auth", { id: user.id, role: user.role });
  next();
}

export function requireRole(role: AuthUser["role"]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.auth?.role !== role) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}
