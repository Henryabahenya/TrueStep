import dotenv from "dotenv";
import crypto from "node:crypto";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { Pool } from "pg";

for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
  path.resolve(process.cwd(), "../../.env"),
])
  dotenv.config({ path: candidate, override: false });
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : false,
});
const port = Number(process.env.PORT ?? 5000);
const base = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
const freshSeekerEmail = `login-seeker-${suffix}@example.com`;
const freshOrgEmail = `login-org-${suffix}@example.com`;
const password = "TestPassword123!";
const failures: string[] = [];
let server: ChildProcess | null = null;

function check(condition: unknown, message: string) {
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
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.status === 200 || r.status === 503) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}
async function login(email: string, pass: string) {
  return request("POST", "/api/auth/login", { email, password: pass });
}
async function cleanup() {
  await pool
    .query("DELETE FROM users WHERE email=$1 OR email=$2", [
      freshSeekerEmail,
      freshOrgEmail,
    ])
    .catch(() => undefined);
  await pool
    .query("DELETE FROM organizations WHERE name LIKE $1", [
      `Login Test Org ${suffix}%`,
    ])
    .catch(() => undefined);
}

try {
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

  const demoChecks: Array<[string, string, string, string]> = [
    ["admin@truestep.test", "Admin123!", "admin", "active"],
    ["seeker@truestep.test", "Seeker123!", "seeker", "active"],
    ["org@truestep.test", "Org123!", "organization", "active"],
    [
      "pendingorg@truestep.test",
      "Org123!",
      "organization",
      "pending_verification",
    ],
  ];
  for (const [email, pass, role, status] of demoChecks) {
    const result = await login(email, pass);
    check(
      result.status === 200,
      `${email} login returned ${result.status}: ${JSON.stringify(result.data)}`,
    );
    check(
      typeof result.data?.token === "string" &&
        result.data.token.split(".").length === 3,
      `${email} did not receive a valid JWT`,
    );
    check(
      result.data?.user?.role === role,
      `${email} role mismatch: ${result.data?.user?.role}`,
    );
    if (status === "active")
      check(
        result.data?.user?.status === status,
        `${email} status mismatch: ${result.data?.user?.status}`,
      );
    if (result.data?.token) {
      const me = await request(
        "GET",
        "/api/auth/me",
        undefined,
        result.data.token,
      );
      check(me.status === 200, `${email} /me returned ${me.status}`);
      check(me.data?.role === role, `${email} /me role mismatch`);
    }
  }

  const verifiedOrg = await login("org@truestep.test", "Org123!");
  if (verifiedOrg.data?.token) {
    const protectedRoute = await request(
      "GET",
      "/api/organizations/requireVerifiedOrg",
      undefined,
      verifiedOrg.data.token,
    );
    check(
      protectedRoute.status === 200,
      `Verified organization route returned ${protectedRoute.status}`,
    );
  }
  const pendingOrg = await login("pendingorg@truestep.test", "Org123!");
  if (pendingOrg.data?.token) {
    const blocked = await request(
      "GET",
      "/api/organizations/requireVerifiedOrg",
      undefined,
      pendingOrg.data.token,
    );
    check(
      blocked.status === 403,
      `Pending organization publishing route returned ${blocked.status}`,
    );
  } else {
    check(
      pendingOrg.status === 401 || pendingOrg.status === 403,
      `Pending organization login returned unexpected ${pendingOrg.status}`,
    );
  }

  const seekerReg = await request("POST", "/api/auth/register-seeker", {
    email: freshSeekerEmail,
    password,
    name: "Login Test Seeker",
  });
  check(
    seekerReg.status === 201,
    `Fresh seeker registration returned ${seekerReg.status}: ${JSON.stringify(seekerReg.data)}`,
  );
  if (seekerReg.data?.verification_token) {
    const verify = await request(
      "GET",
      `/api/auth/verify-email?token=${encodeURIComponent(seekerReg.data.verification_token)}`,
    );
    check(
      verify.status === 200,
      `Fresh seeker verification returned ${verify.status}`,
    );
  }
  const freshSeekerLogin = await login(freshSeekerEmail, password);
  check(
    freshSeekerLogin.status === 200,
    `Fresh seeker login returned ${freshSeekerLogin.status}`,
  );
  if (freshSeekerLogin.data?.token) {
    const freshMe = await request(
      "GET",
      "/api/auth/me",
      undefined,
      freshSeekerLogin.data.token,
    );
    check(
      freshMe.status === 200,
      `Fresh seeker /me returned ${freshMe.status}`,
    );
  }

  const orgReg = await request("POST", "/api/auth/register-organization", {
    email: freshOrgEmail,
    password,
    organizationName: `Login Test Org ${suffix}`,
  });
  check(
    orgReg.status === 201,
    `Fresh organization registration returned ${orgReg.status}: ${JSON.stringify(orgReg.data)}`,
  );
  if (orgReg.data?.verification_token) {
    const verifyOrg = await request(
      "GET",
      `/api/auth/verify-email?token=${encodeURIComponent(orgReg.data.verification_token)}`,
    );
    check(
      verifyOrg.status === 200,
      `Fresh organization verification returned ${verifyOrg.status}`,
    );
  }
  const freshOrgLogin = await login(freshOrgEmail, password);
  if (freshOrgLogin.data?.token) {
    const blockedOrg = await request(
      "GET",
      "/api/organizations/requireVerifiedOrg",
      undefined,
      freshOrgLogin.data.token,
    );
    check(
      blockedOrg.status === 403,
      `Fresh unverified organization route returned ${blockedOrg.status}`,
    );
  } else {
    check(
      freshOrgLogin.status === 401 || freshOrgLogin.status === 403,
      `Fresh unverified organization login returned ${freshOrgLogin.status}`,
    );
  }

  const wrong = await login("admin@truestep.test", "WrongPassword123!");
  check(wrong.status === 401, `Wrong password returned ${wrong.status}`);
  const missing = await login(`nobody-${suffix}@example.com`, password);
  check(
    missing.status === 401 || missing.status === 404,
    `Missing email returned ${missing.status}: ${JSON.stringify(missing.data)}`,
  );
  const malformed = await request("POST", "/api/auth/login", {
    email: "not-an-email",
    password: "",
  });
  check(
    malformed.status === 400,
    `Malformed login returned ${malformed.status}`,
  );
  const empty = await request("POST", "/api/auth/login", {});
  check(empty.status === 400, `Empty login returned ${empty.status}`);
  const noToken = await request("GET", "/api/auth/me");
  check(noToken.status === 401, `Missing /me token returned ${noToken.status}`);
  const invalidToken = await request(
    "GET",
    "/api/auth/me",
    undefined,
    "invalid.jwt.token",
  );
  check(
    invalidToken.status === 401,
    `Invalid /me token returned ${invalidToken.status}`,
  );
} catch (error: any) {
  failures.push(
    `Test runner failed: ${error instanceof Error ? error.message : String(error)}`,
  );
} finally {
  await cleanup();
  if (server) server.kill("SIGTERM");
  await pool.end();
}

if (failures.length) {
  console.error("Authentication Login Verification FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Authentication Login Verification PASSED");
