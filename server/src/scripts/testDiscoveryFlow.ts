import dotenv from "dotenv";
import path from "node:path";
import crypto from "node:crypto";
import http from "node:http";
import { spawn, type ChildProcess } from "node:child_process";
import { Pool } from "pg";
import { MongoClient, ObjectId } from "mongodb";

for (const candidate of [path.resolve(process.cwd(), ".env"), path.resolve(process.cwd(), "../.env"), path.resolve(process.cwd(), "../../.env")]) dotenv.config({ path: candidate });
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes("sslmode=require") ? { rejectUnauthorized: false } : false });
const mongo = new MongoClient(process.env.MONGODB_URI);
const uriMatch = /mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]+)/.exec(process.env.MONGODB_URI);
const mongoDb = mongo.db(uriMatch?.[1] ?? "truestep");
const suffix = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
const duplicateUrl = `https://example.com/duplicate-${suffix}`;
const legitUrl = `https://example.com/legit-${suffix}`;
const suspiciousUrl = `https://example.com/fee-${suffix}`;
const base = `http://127.0.0.1:${Number(process.env.PORT ?? 5000)}`;
const mockPort = 5124;
const cronSecret = process.env.CRON_SECRET;
const failures: string[] = [];
let backend: ChildProcess | null = null;
let mockServer: http.Server | null = null;
let seekerId = "";
let expiredId = "";

function check(condition: unknown, message: string) { if (!condition) failures.push(message); }
async function request(method: string, route: string, body?: unknown, cron?: string, token?: string) {
  const response = await fetch(`${base}${route}`, { method, headers: { "content-type": "application/json", ...(cron ? { "x-cron-secret": cron } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let data: any = null; try { data = await response.json(); } catch {}
  return { status: response.status, data };
}
async function wait(url: string) { for (let i = 0; i < 60; i++) { try { await fetch(url); return true; } catch {} await new Promise((resolve) => setTimeout(resolve, 250)); } return false; }
function hashPassword(value: string) { const salt = crypto.randomBytes(16).toString("hex"); const hash = crypto.pbkdf2Sync(value, salt, 100000, 64, "sha512").toString("hex"); return `pbkdf2$100000$${salt}$${hash}`; }

try {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',organization_id UUID,email_verified_at TIMESTAMPTZ,email_verification_token TEXT,name TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT; ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id UUID; ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;`);
  const seekerEmail = `discovery-seeker-${suffix}@example.com`;
  const seeker = await pool.query<{ id: string }>("INSERT INTO users(email,password_hash,role,status,email_verified_at,name) VALUES($1,$2,'seeker','active',now(),$3) RETURNING id", [seekerEmail, hashPassword("TestPassword123!"), "Discovery Seeker"]);
  seekerId = seeker.rows[0]!.id;

  await mongoDb.collection("opportunities").insertOne({ title: `Existing ${suffix}`, slug: `existing-${suffix}`, category: "Jobs", organizationName: "Existing Org", organizationPgId: null, sourceType: "ai_discovered", status: "pending", verificationBadge: false, originalUrl: duplicateUrl, lastCheckedAt: new Date(), fraudRiskScore: 0, location: { isRemote: false }, eligibility: { eligibleCountries: [], requiredSkills: [], languages: [] }, financials: { isPaid: false, hasApplicationFee: false }, description: "Existing duplicate", applicationSteps: [], createdAt: new Date(), updatedAt: new Date() });
  const expired = await mongoDb.collection("opportunities").insertOne({ title: `Expired ${suffix}`, slug: `expired-${suffix}`, category: "Jobs", organizationName: "Deadline Org", organizationPgId: null, sourceType: "admin", status: "published", verificationBadge: true, originalUrl: `https://example.com/expired-${suffix}`, lastCheckedAt: new Date(), fraudRiskScore: 0, location: { isRemote: false }, eligibility: { eligibleCountries: [], requiredSkills: [], languages: [] }, financials: { isPaid: false, hasApplicationFee: false }, deadline: new Date(Date.now() - 86400000), description: "Deadline test listing", applicationSteps: [], createdAt: new Date(), updatedAt: new Date() });
  expiredId = String(expired.insertedId);
  await mongoDb.collection("seeker_saved").insertOne({ seekerPgId: seekerId, opportunityId: expiredId, last_seen_hash: "test", createdAt: new Date(), updatedAt: new Date() });
  await mongoDb.collection("seeker_applications").insertOne({ seekerPgId: seekerId, opportunityId: expiredId, status: "in_progress", notes: "", createdAt: new Date(), updatedAt: new Date() });

  mockServer = http.createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify([
      { title: `Existing listing ${suffix}`, organizationName: "Existing Org", category: "Jobs", originalUrl: duplicateUrl, country: "Kenya", isRemote: false, isPaid: true, hasApplicationFee: false, deadline: null, description: "Duplicate listing", applicationSteps: ["Apply"] },
      { title: `Legitimate scholarship ${suffix}`, organizationName: "Trust Foundation", category: "Scholarships", originalUrl: legitUrl, country: "Kenya", isRemote: false, isPaid: true, hasApplicationFee: false, deadline: new Date(Date.now() + 30 * 86400000).toISOString(), description: "Fully funded education scholarship", applicationSteps: ["Complete application"] },
      { title: `Urgent fee program ${suffix}`, organizationName: "Unknown Program", category: "Internships", originalUrl: suspiciousUrl, country: "Nigeria", isRemote: true, isPaid: false, hasApplicationFee: true, deadline: null, description: "Pay an application fee and send money by wire transfer", applicationSteps: ["Send fee", "Wire transfer"] },
    ]));
  });
  await new Promise<void>((resolve) => mockServer!.listen(mockPort, "127.0.0.1", resolve));

  if (!cronSecret) throw new Error("CRON_SECRET is required");
  process.env.CRON_SECRET = cronSecret;
  process.env.DISCOVERY_FEED_URL = `http://127.0.0.1:${mockPort}/feed`;
  backend = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], { cwd: path.resolve(process.cwd().endsWith("server") ? process.cwd() : path.join(process.cwd(), "server")), env: process.env, stdio: ["ignore", "pipe", "pipe"] });
  if (!(await wait(`${base}/api/health`))) throw new Error("Temporary backend did not start");

  const missing = await request("POST", "/api/internal/discover"); check(missing.status === 401, `Missing cron secret returned ${missing.status}`);
  const invalid = await request("POST", "/api/internal/discover", undefined, "invalid-secret"); check(invalid.status === 403, `Invalid cron secret returned ${invalid.status}`);
  const discovery = await request("POST", "/api/internal/discover", undefined, cronSecret); check(discovery.status === 200, `Discovery returned ${discovery.status}: ${JSON.stringify(discovery.data)}`); check(discovery.data?.duplicatesSkipped >= 1, "Duplicate URL was not skipped");

  const legit = await mongoDb.collection("opportunities").findOne({ originalUrl: legitUrl });
  check(legit?.sourceType === "ai_discovered", "Legitimate listing sourceType mismatch"); check(legit?.status === "pending", "Legitimate listing was not pending");
  const publicLegit = await request("GET", `/api/opportunities/${legit?._id}`); check(publicLegit.status === 404, "Pending AI listing was publicly visible");
  const suspicious = await mongoDb.collection("opportunities").findOne({ originalUrl: suspiciousUrl });
  check((suspicious?.fraudRiskScore ?? 0) >= 40, "Suspicious listing fraud score was not elevated"); check(Array.isArray(suspicious?.fraudReasons) && suspicious.fraudReasons.length > 0, "Suspicious listing lacked fraud reasons");

  const expiry = await request("POST", "/api/internal/expire-check", undefined, cronSecret); check(expiry.status === 200, `Expire check returned ${expiry.status}: ${JSON.stringify(expiry.data)}`);
  const expiredAfter = await mongoDb.collection("opportunities").findOne({ _id: new ObjectId(expiredId) }); check(expiredAfter?.status === "expired", "Expired opportunity did not transition to expired");
  const notification = await mongoDb.collection("notifications").findOne({ seekerPgId: seekerId, opportunityId: expiredId, type: "opportunity_expired" }); check(Boolean(notification), "Expired opportunity notification was not created");
} catch (error: any) {
  failures.push(`Test runner failed: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  if (backend) backend.kill("SIGTERM");
  if (mockServer) await new Promise<void>((resolve) => mockServer!.close(() => resolve()));
  await mongoDb.collection("opportunities").deleteMany({ $or: [{ originalUrl: duplicateUrl }, { originalUrl: legitUrl }, { originalUrl: suspiciousUrl }, { _id: expiredId ? new ObjectId(expiredId) : new ObjectId() }] }).catch(() => undefined);
  await mongoDb.collection("source_registry").deleteMany({ $or: [{ url: duplicateUrl }, { url: legitUrl }, { url: suspiciousUrl }] }).catch(() => undefined);
  await mongoDb.collection("notifications").deleteMany({ seekerPgId: seekerId }).catch(() => undefined);
  await mongoDb.collection("seeker_saved").deleteMany({ seekerPgId: seekerId }).catch(() => undefined);
  await mongoDb.collection("seeker_applications").deleteMany({ seekerPgId: seekerId }).catch(() => undefined);
  await pool.query("DELETE FROM users WHERE email LIKE $1", [`discovery-seeker-${suffix}@example.com`]).catch(() => undefined);
  await mongo.close(); await pool.end();
}

if (failures.length) { console.error("Phase 3 Discovery Flow FAILED"); failures.forEach((failure) => console.error(`- ${failure}`)); process.exit(1); }
console.log("Phase 3 Discovery Flow PASSED");
