import crypto from "node:crypto";
import { z } from "zod";
import { pgPool } from "../config/pg.js";
import { hashPassword } from "../services/password.js";

const emailResult = z
  .string()
  .trim()
  .email()
  .safeParse(process.argv[2] ?? process.env.ADMIN_EMAIL ?? "");
if (!emailResult.success) {
  console.error(
    "Usage: npm run promote-admin -- <email> (or configure ADMIN_EMAIL)",
  );
  process.exit(1);
}

if (!pgPool) {
  console.error("DATABASE_URL is not configured; no accounts were changed.");
  process.exit(1);
}

const email = emailResult.data.toLowerCase();
const temporaryPassword = crypto.randomBytes(32).toString("base64url");
const client = await pgPool.connect();

try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [email]);
  await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'seeker',
      status TEXT NOT NULL DEFAULT 'active',
      organization_id UUID,
      email_verified_at TIMESTAMPTZ,
      email_verification_token TEXT,
      name TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;
    ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
  `);

  const existing = await client.query<{ id: string; email: string }>(
    "SELECT id,email FROM users WHERE lower(email)=lower($1) FOR UPDATE",
    [email],
  );

  if (existing.rows[0]) {
    await client.query(
      `UPDATE users
       SET role='admin',status='active',email_verified_at=COALESCE(email_verified_at,now()),
           email_verification_token=NULL
       WHERE id=$1`,
      [existing.rows[0].id],
    );
    await client.query("COMMIT");
    console.log(`Promoted existing account to admin: ${email}`);
    console.log(
      "Its existing password is unchanged; sign in with that password.",
    );
  } else {
    await client.query(
      `INSERT INTO users (email,password_hash,role,status,email_verified_at,email_verification_token,name)
       VALUES ($1,$2,'admin','active',now(),NULL,'Administrator')`,
      [email, hashPassword(temporaryPassword)],
    );
    await client.query("COMMIT");
    console.log(`Created verified admin account: ${email}`);
    console.log(`Temporary password (shown once): ${temporaryPassword}`);
    console.log("Sign in and change this password immediately.");
  }
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error("Admin promotion failed; transaction rolled back.", error);
  process.exitCode = 1;
} finally {
  client.release();
  await pgPool.end();
}
