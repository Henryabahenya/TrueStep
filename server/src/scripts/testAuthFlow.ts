import "dotenv/config";
import path from "node:path";
import { Pool } from "pg";
import { MongoClient } from "mongodb";

const rootEnv = path.resolve(process.cwd(), "../.env");
await import("dotenv").then(({ default: dotenv }) =>
  dotenv.config({ path: rootEnv }),
);

const base = `http://127.0.0.1:${process.env.PORT ?? 5000}`;
const cronSecret = process.env.CRON_SECRET ?? "";
const seekerEmail = `milestone-seeker-${Date.now()}@example.com`;
const orgEmail = `milestone-org-${Date.now()}@example.com`;
const password = "TestPassword123!";
const failures: string[] = [];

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

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      ssl: process.env.DATABASE_URL.includes("sslmode=require")
        ? { rejectUnauthorized: false }
        : false,
    })
  : null;

async function cleanup() {
  if (!pool) return;
  try {
    await pool.query("DELETE FROM users WHERE email=$1 OR email=$2", [
      seekerEmail,
      orgEmail,
    ]);
    await pool.query(
      "DELETE FROM organizations WHERE name LIKE 'Milestone Test Org %' ",
    );
  } catch (error: any) {
    if (error?.code !== "42P01") {
      failures.push(
        `Cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

try {
  await cleanup();

  const health = await request("GET", "/api/health");
  await check(health.status === 200, `Health returned ${health.status}`);
  await check(
    health.data?.postgres === "connected",
    "PostgreSQL not reported as connected",
  );
  await check(
    health.data?.mongodb === "connected",
    "MongoDB Atlas not reported as connected",
  );

  const pingUnauthorized = await request("POST", "/api/internal/ping");
  await check(
    pingUnauthorized.status === 401 || pingUnauthorized.status === 403,
    `Ping without secret returned ${pingUnauthorized.status}`,
  );
  const pingResponse = await fetch(`${base}/api/internal/ping`, {
    method: "POST",
    headers: { "x-cron-secret": cronSecret },
  });
  await check(
    pingResponse.status === 200,
    `Ping with valid secret returned ${pingResponse.status}`,
  );

  const seekerRegistration = await request(
    "POST",
    "/api/auth/register-seeker",
    { email: seekerEmail, password, name: "Milestone Seeker" },
  );
  await check(
    seekerRegistration.status === 201,
    `Seeker registration returned ${seekerRegistration.status}: ${JSON.stringify(seekerRegistration.data)}`,
  );
  const seekerToken = seekerRegistration.data?.verification_token;
  if (seekerToken) {
    const verified = await request(
      "GET",
      `/api/auth/verify-email?token=${encodeURIComponent(seekerToken)}`,
    );
    await check(
      verified.status === 200,
      `Seeker verification returned ${verified.status}`,
    );
  }
  const seekerLogin = await request("POST", "/api/auth/login", {
    email: seekerEmail,
    password,
  });
  await check(
    seekerLogin.status === 200,
    `Seeker login returned ${seekerLogin.status}: ${JSON.stringify(seekerLogin.data)}`,
  );
  const seekerSession = seekerLogin.data?.token;
  if (seekerSession) {
    const me = await request("GET", "/api/auth/me", undefined, seekerSession);
    await check(me.status === 200, `Seeker /me returned ${me.status}`);
    await check(me.data?.role === "seeker", `Seeker role was ${me.data?.role}`);
    await check(
      me.data?.status === "active",
      `Seeker status was ${me.data?.status}`,
    );
  }

  const orgRegistration = await request(
    "POST",
    "/api/auth/register-organization",
    {
      email: orgEmail,
      password,
      organizationName: `Milestone Test Org ${Date.now()}`,
    },
  );
  await check(
    orgRegistration.status === 201,
    `Organization registration returned ${orgRegistration.status}: ${JSON.stringify(orgRegistration.data)}`,
  );
  const orgVerificationToken = orgRegistration.data?.verification_token;
  if (orgVerificationToken) {
    const verified = await request(
      "GET",
      `/api/auth/verify-email?token=${encodeURIComponent(orgVerificationToken)}`,
    );
    await check(
      verified.status === 200,
      `Organization verification returned ${verified.status}`,
    );
  }
  const orgLogin = await request("POST", "/api/auth/login", {
    email: orgEmail,
    password,
  });
  await check(
    orgLogin.status === 200,
    `Organization login returned ${orgLogin.status}: ${JSON.stringify(orgLogin.data)}`,
  );
  const orgSession = orgLogin.data?.token;
  if (orgSession) {
    const protectedRoute = await request(
      "GET",
      "/api/organizations/requireVerifiedOrg",
      undefined,
      orgSession,
    );
    await check(
      protectedRoute.status === 403,
      `Protected organization route returned ${protectedRoute.status}`,
    );
    await check(
      protectedRoute.data?.verification_status === "pending",
      `Organization verification status was ${protectedRoute.data?.verification_status}`,
    );
  }

  await cleanup();
} catch (error) {
  failures.push(
    `Test runner failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  await cleanup();
} finally {
  await pool?.end();
}

if (failures.length) {
  console.error("Milestone 1B FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Milestone 1B PASSED");
