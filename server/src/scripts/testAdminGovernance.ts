import dotenv from "dotenv";
import crypto from "node:crypto";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { Pool } from "pg";

for (const candidate of [
  path.resolve(process.cwd(), "../.env"),
  path.resolve(process.cwd(), "../../.env"),
]) {
  dotenv.config({ path: candidate });
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : false,
});
const port = Number(process.env.PORT ?? 5000);
const base = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
const adminEmail = `admin-${suffix}@example.com`;
const seekerEmail = `seeker-${suffix}@example.com`;
const orgEmail = `org-${suffix}@example.com`;
const password = "TestPassword123!";
const failures: string[] = [];
let server: ChildProcess | null = null;
let adminId = "";
let orgId = "";
let orgOwnerId = "";

function hashPassword(value: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(value, salt, 100_000, 64, "sha512")
    .toString("hex");
  return `pbkdf2$100000$${salt}$${hash}`;
}

async function check(condition: unknown, message: string) {
  if (!condition) failures.push(message);
}

async function request(
  method: string,
  route: string,
  body?: unknown,
  token?: string,
) {
  const response = await fetch(`${base}${route}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: any = null;
  try {
    data = await response.json();
  } catch {}
  return { status: response.status, data };
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.status === 200 || response.status === 503) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

async function cleanup() {
  await pool
    .query("DELETE FROM admin_audit_logs WHERE admin_id=$1 OR target_id=$2", [
      adminId,
      orgId,
    ])
    .catch(() => undefined);
  await pool
    .query("DELETE FROM users WHERE email=$1 OR email=$2 OR email=$3", [
      adminEmail,
      seekerEmail,
      orgEmail,
    ])
    .catch(() => undefined);
  await pool
    .query("DELETE FROM organizations WHERE id=$1", [orgId])
    .catch(() => undefined);
}

try {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active',
      organization_id UUID, email_verified_at TIMESTAMPTZ, email_verification_token TEXT,
      name TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id UUID;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token TEXT;
    CREATE TABLE IF NOT EXISTS organizations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_verification', verification_status TEXT NOT NULL DEFAULT 'pending',
      owner_user_id UUID, verified_by UUID, verified_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending_verification';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'pending';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS owner_user_id UUID;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verified_by UUID;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), admin_id UUID NOT NULL, action_type TEXT NOT NULL,
      target_type TEXT NOT NULL, target_id UUID NOT NULL, reason TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );`);

  const admin = await pool.query<{ id: string }>(
    `
    INSERT INTO users (email,password_hash,role,status,email_verified_at,name)
    VALUES ($1,$2,'admin','active',now(),'Test Admin') RETURNING id`,
    [adminEmail, hashPassword(password)],
  );
  adminId = admin.rows[0]!.id;
  const seeker = await pool.query<{ id: string }>(
    `
    INSERT INTO users (email,password_hash,role,status,email_verified_at,name)
    VALUES ($1,$2,'seeker','active',now(),'Test Seeker') RETURNING id`,
    [seekerEmail, hashPassword(password)],
  );
  void seeker;
  const org = await pool.query<{ id: string }>(
    "INSERT INTO organizations (name,status,verification_status) VALUES ($1,'pending_verification','pending') RETURNING id",
    [`Governance Org ${suffix}`],
  );
  orgId = org.rows[0]!.id;
  const owner = await pool.query<{ id: string }>(
    `
    INSERT INTO users (email,password_hash,role,status,organization_id,email_verified_at,name)
    VALUES ($1,$2,'organization','pending_verification',$3,now(),'Test Organization') RETURNING id`,
    [orgEmail, hashPassword(password), orgId],
  );
  orgOwnerId = owner.rows[0]!.id;
  await pool.query("UPDATE organizations SET owner_user_id=$1 WHERE id=$2", [
    orgOwnerId,
    orgId,
  ]);

  server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: path.resolve(
      process.cwd().endsWith("server")
        ? process.cwd()
        : path.join(process.cwd(), "server"),
    ),
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (!(await waitForServer()))
    throw new Error("Temporary server did not start");

  const seekerLogin = await request("POST", "/api/auth/login", {
    email: seekerEmail,
    password,
  });
  await check(
    seekerLogin.status === 200,
    `Seeker login returned ${seekerLogin.status}`,
  );
  const seekerToken = seekerLogin.data?.token;
  if (seekerToken) {
    const forbidden = await request(
      "GET",
      "/api/admin/accounts",
      undefined,
      seekerToken,
    );
    await check(
      forbidden.status === 403,
      `Non-admin /api/admin/accounts returned ${forbidden.status}`,
    );
  }

  const adminLogin = await request("POST", "/api/auth/login", {
    email: adminEmail,
    password,
  });
  await check(
    adminLogin.status === 200,
    `Admin login returned ${adminLogin.status}`,
  );
  const adminToken = adminLogin.data?.token;
  await check(Boolean(adminToken), "Admin token was not issued");

  if (adminToken) {
    const missingReason = await request(
      "POST",
      `/api/admin/organizations/${orgId}/verify`,
      { action: "approve", reason: "  " },
      adminToken,
    );
    await check(
      missingReason.status === 400,
      `Missing reason returned ${missingReason.status}`,
    );

    const approveReason = `Approved governance test ${suffix}`;
    const approved = await request(
      "POST",
      `/api/admin/organizations/${orgId}/verify`,
      { action: "approve", reason: approveReason },
      adminToken,
    );
    await check(
      approved.status === 200,
      `Approve returned ${approved.status}: ${JSON.stringify(approved.data)}`,
    );

    const ownerLogin = await request("POST", "/api/auth/login", {
      email: orgEmail,
      password,
    });
    const ownerToken = ownerLogin.data?.token;
    if (ownerToken) {
      const protectedRoute = await request(
        "GET",
        "/api/organizations/requireVerifiedOrg",
        undefined,
        ownerToken,
      );
      await check(
        protectedRoute.status === 200,
        `Approved organization route returned ${protectedRoute.status}`,
      );
    }

    const firstAudit = await pool.query(
      "SELECT admin_id::text,action_type,target_id::text,reason FROM admin_audit_logs WHERE target_id=$1 AND action_type='approve' ORDER BY created_at DESC LIMIT 1",
      [orgId],
    );
    const entry = firstAudit.rows[0];
    await check(entry?.admin_id === adminId, "Approve audit admin_id mismatch");
    await check(
      entry?.action_type === "approve",
      "Approve audit action_type mismatch",
    );
    await check(entry?.target_id === orgId, "Approve audit target_id mismatch");
    await check(
      entry?.reason === approveReason,
      "Approve audit reason mismatch",
    );

    const revokeReason = `Revoked governance test ${suffix}`;
    const revoked = await request(
      "POST",
      `/api/admin/organizations/${orgId}/verify`,
      { action: "revoke", reason: revokeReason },
      adminToken,
    );
    await check(
      revoked.status === 200,
      `Revoke returned ${revoked.status}: ${JSON.stringify(revoked.data)}`,
    );

    const ownerLoginAfter = await request("POST", "/api/auth/login", {
      email: orgEmail,
      password,
    });
    const ownerTokenAfter = ownerLoginAfter.data?.token;
    if (ownerTokenAfter) {
      const blocked = await request(
        "GET",
        "/api/organizations/requireVerifiedOrg",
        undefined,
        ownerTokenAfter,
      );
      await check(
        blocked.status === 403,
        `Revoked organization route returned ${blocked.status}`,
      );
    }

    const secondAudit = await pool.query(
      "SELECT admin_id::text,action_type,target_id::text,reason FROM admin_audit_logs WHERE target_id=$1 AND action_type='revoke' ORDER BY created_at DESC LIMIT 1",
      [orgId],
    );
    const revokeEntry = secondAudit.rows[0];
    await check(Boolean(revokeEntry), "Revoke audit entry was not recorded");
    await check(
      revokeEntry?.reason === revokeReason,
      "Revoke audit reason mismatch",
    );
  }
} catch (error) {
  failures.push(
    `Test runner failed: ${error instanceof Error ? error.message : String(error)}`,
  );
} finally {
  await cleanup();
  if (server) server.kill("SIGTERM");
  await pool.end();
}

if (failures.length) {
  console.error("Milestone 1C FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Milestone 1C PASSED");
