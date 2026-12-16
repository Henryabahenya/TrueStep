import dotenv from "dotenv";
import path from "node:path";
import crypto from "node:crypto";
import { Pool } from "pg";

for (const candidate of [
  path.resolve(process.cwd(), "../.env"),
  path.resolve(process.cwd(), "../../.env"),
]) {
  dotenv.config({ path: candidate });
}

const email = (process.env.ADMIN_EMAIL ?? process.argv[2] ?? "")
  .toLowerCase()
  .trim();
const password = process.env.ADMIN_PASSWORD ?? process.argv[3] ?? "";

if (!email || !password) {
  console.error("Usage: npm run create:admin -- <email> <password>");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not configured");
  process.exit(1);
}

function hashPassword(value: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(value, salt, 100_000, 64, "sha512")
    .toString("hex");
  return `pbkdf2$100000$${salt}$${hash}`;
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : false,
});

try {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active',
      organization_id UUID, email_verified_at TIMESTAMPTZ, email_verification_token TEXT,
      name TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );`);
  const result = await pool.query<{ id: string; role: string; status: string }>(
    `
    INSERT INTO users (email,password_hash,role,status,email_verified_at,name)
    VALUES ($1,$2,'admin','active',now(),'Administrator')
    ON CONFLICT (email) DO UPDATE SET role='admin',status='active',password_hash=EXCLUDED.password_hash,email_verified_at=COALESCE(users.email_verified_at,now())
    RETURNING id,role,status`,
    [email, hashPassword(password)],
  );
  console.log(`Admin ready: ${email} (${result.rows[0]?.id})`);
} finally {
  await pool.end();
}
