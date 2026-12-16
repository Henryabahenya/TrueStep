import dotenv from "dotenv";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { Pool } from "pg";
import { MongoClient, ObjectId } from "mongodb";

for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
  path.resolve(process.cwd(), "../../.env"),
])
  dotenv.config({ path: candidate });
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : false,
});
const mongo = new MongoClient(process.env.MONGODB_URI);
const match = /mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]+)/.exec(
  process.env.MONGODB_URI,
);
const db = mongo.db(match?.[1] ?? "truestep");
const suffix = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
const email = `phase4-seeker-${suffix}@example.com`;
const password = "TestPassword123!";
const port = Number(process.env.PORT ?? 5000);
const base = `http://127.0.0.1:${port}`;
const failures: string[] = [];
let server: ChildProcess | null = null;
let seekerId = "";
let internshipId = "";

function check(condition: unknown, message: string) {
  if (!condition) failures.push(message);
}
function hashPassword(value: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(value, salt, 100000, 64, "sha512")
    .toString("hex");
  return `pbkdf2$100000$${salt}$${hash}`;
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
async function wait() {
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(`${base}/api/health`);
      return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

try {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',organization_id UUID,email_verified_at TIMESTAMPTZ,email_verification_token TEXT,name TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT; ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;`);
  const seeker = await pool.query<{ id: string }>(
    "INSERT INTO users(email,password_hash,role,status,email_verified_at,name) VALUES($1,$2,'seeker','active',now(),'Phase4 Seeker') RETURNING id",
    [email, hashPassword(password)],
  );
  seekerId = seeker.rows[0]!.id;

  await db
    .collection("seeker_profiles")
    .insertOne({
      seekerPgId: seekerId,
      fullName: "Phase4 Seeker",
      country: "Kenya",
      educationLevel: "Secondary",
      skills: ["HTML", "CSS"],
      languages: ["English"],
      interests: ["Technology"],
      preferredCategories: ["Internships"],
      completionScore: 100,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  const now = new Date();
  const internship = await db
    .collection("opportunities")
    .insertOne({
      title: `Software Internship ${suffix}`,
      slug: `software-internship-${suffix}`,
      category: "Internships",
      organizationName: "Phase4 Tech",
      organizationPgId: null,
      sourceType: "admin",
      status: "published",
      verificationBadge: true,
      originalUrl: `https://example.com/internship-${suffix}`,
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { country: "Kenya", isRemote: true },
      eligibility: {
        minEducation: "Secondary",
        eligibleCountries: ["Kenya"],
        requiredSkills: ["JavaScript", "React"],
        languages: ["English"],
      },
      financials: { isPaid: false, hasApplicationFee: false },
      description: "A software internship for learners.",
      applicationSteps: ["Submit application"],
      createdAt: now,
      updatedAt: now,
    });
  internshipId = String(internship.insertedId);
  await db
    .collection("opportunities")
    .insertOne({
      title: `Free JavaScript Course ${suffix}`,
      slug: `free-javascript-${suffix}`,
      category: "Free courses",
      organizationName: "Phase4 Learning",
      organizationPgId: null,
      sourceType: "admin",
      status: "published",
      verificationBadge: true,
      originalUrl: `https://example.com/javascript-${suffix}`,
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { isRemote: true },
      eligibility: {
        eligibleCountries: [],
        requiredSkills: ["JavaScript"],
        languages: [],
      },
      financials: { isPaid: false, hasApplicationFee: false },
      description: "Learn JavaScript fundamentals online.",
      applicationSteps: ["Enroll online"],
      createdAt: now,
      updatedAt: now,
    });

  server = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: path.resolve(
      process.cwd().endsWith("server")
        ? process.cwd()
        : path.join(process.cwd(), "server"),
    ),
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (!(await wait())) throw new Error("Temporary server did not start");

  const login = await request("POST", "/api/auth/login", { email, password });
  check(login.status === 200, `Seeker login returned ${login.status}`);
  const token = login.data?.token;
  if (!token) throw new Error("Seeker token was not issued");
  const eligibility = await request(
    "GET",
    `/api/opportunities/${internshipId}/eligibility`,
    undefined,
    token,
  );
  check(
    eligibility.status === 200,
    `Eligibility returned ${eligibility.status}: ${JSON.stringify(eligibility.data)}`,
  );
  check(
    eligibility.data?.eligibility?.missingSkills?.includes("JavaScript"),
    "JavaScript was not flagged missing",
  );
  check(
    eligibility.data?.eligibility?.missingSkills?.includes("React"),
    "React was not flagged missing",
  );
  check(
    (eligibility.data?.skillGapCourses ?? []).some(
      (course: any) =>
        course.category === "Free courses" && /JavaScript/i.test(course.title),
    ),
    "Free JavaScript course was not recommended",
  );

  const chat = await request(
    "POST",
    "/api/assistant/chat",
    {
      message: "What opportunities fit my profile?",
      opportunityId: internshipId,
      mode: "discover",
    },
    token,
  );
  check(
    chat.status === 200,
    `Assistant chat returned ${chat.status}: ${JSON.stringify(chat.data)}`,
  );
  check(
    typeof chat.data?.reply === "string" && chat.data.reply.length > 0,
    "Assistant response was empty",
  );
  check(
    chat.data?.reply?.includes("Software Internship") ||
      chat.data?.referencedOpportunities?.some((item: any) =>
        item.title?.includes("Software Internship"),
      ),
    "Assistant response was not grounded to the published internship",
  );
  check(Boolean(chat.data?.sessionId), "Assistant did not return a sessionId");
  if (chat.data?.sessionId) {
    const session = await request(
      "GET",
      `/api/assistant/sessions/${chat.data.sessionId}`,
      undefined,
      token,
    );
    check(
      session.status === 200,
      `Saved session could not be retrieved (${session.status})`,
    );
  }
} catch (error: any) {
  failures.push(
    `Test runner failed: ${error instanceof Error ? error.message : String(error)}`,
  );
} finally {
  if (server) server.kill("SIGTERM");
  await db.collection("assistant_sessions").deleteMany({ userPgId: seekerId });
  await db.collection("seeker_profiles").deleteMany({ seekerPgId: seekerId });
  await db
    .collection("opportunities")
    .deleteMany({ originalUrl: { $regex: suffix } });
  await pool
    .query("DELETE FROM users WHERE email=$1", [email])
    .catch(() => undefined);
  await mongo.close();
  await pool.end();
}

if (failures.length) {
  console.error("Phase 4 Assistant FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Phase 4 Assistant PASSED");
