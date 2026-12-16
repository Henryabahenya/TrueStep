import { Pool } from "pg";
import { env } from "./env.js";

export const pgPool = env.DATABASE_URL
  ? new Pool({
      connectionString: env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 20_000,
      idleTimeoutMillis: 30_000,
      ssl: env.DATABASE_URL.includes("sslmode=require")
        ? { rejectUnauthorized: false }
        : false,
    })
  : null;

export async function verifyPostgresConnection(retries = 4, delayMs = 2_000) {
  if (!pgPool) throw new Error("DATABASE_URL is not configured");
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pgPool.query("SELECT 1");
      if (attempt > 1)
        console.info(`PostgreSQL connected on retry ${attempt}.`);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        console.warn(
          `PostgreSQL connection attempt ${attempt}/${retries} failed; retrying in ${delayMs}ms.`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("PostgreSQL connection failed");
}
