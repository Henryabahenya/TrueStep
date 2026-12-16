import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";

export function requireCronSecret(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const secret = req.headers["x-cron-secret"];
  if (!env.CRON_SECRET) {
    res.status(401).json({ error: "Cron secret is not configured" });
    return;
  }
  if (typeof secret !== "string" || secret.length === 0) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (secret !== env.CRON_SECRET) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
}
