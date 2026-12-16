import dotenv from "dotenv";
import crypto from "node:crypto";
import path from "node:path";
import { Pool } from "pg";
import { MongoClient } from "mongodb";

for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
  path.resolve(process.cwd(), "../../.env"),
])
  dotenv.config({ path: candidate, override: false });

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : false,
});
const mongo = new MongoClient(process.env.MONGODB_URI);

function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(password, salt, 100_000, 64, "sha512")
    .toString("hex");
  return `pbkdf2$100000$${salt}${hash}`.replace(
    `${salt}${hash}`,
    `${salt}$${hash}`,
  );
}

async function upsertUser(
  email: string,
  password: string,
  role: string,
  status: string,
  organizationId: string | null = null,
  name?: string,
) {
  const result = await pool.query<{ id: string }>(
    `
    INSERT INTO users (email,password_hash,role,status,organization_id,email_verified_at,name)
    VALUES ($1,$2,$3,$4,$5,now(),$6)
    ON CONFLICT (email) DO UPDATE SET
      password_hash=EXCLUDED.password_hash,
      role=EXCLUDED.role,
      status=EXCLUDED.status,
      organization_id=EXCLUDED.organization_id,
      email_verified_at=COALESCE(users.email_verified_at,now()),
      name=COALESCE(EXCLUDED.name,users.name)
    RETURNING id`,
    [email, hashPassword(password), role, status, organizationId, name ?? null],
  );
  return result.rows[0]!.id;
}

async function ensureSchemas() {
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
    CREATE TABLE IF NOT EXISTS organizations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_verification', verification_status TEXT NOT NULL DEFAULT 'pending',
      owner_user_id UUID, verified_by UUID, verified_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending_verification';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'pending';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS owner_user_id UUID;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verified_by UUID;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;`);
}

async function upsertOrganization(
  name: string,
  status: string,
  verificationStatus: string,
) {
  const existing = await pool.query<{ id: string }>(
    "SELECT id FROM organizations WHERE name=$1 ORDER BY created_at DESC LIMIT 1",
    [name],
  );
  if (existing.rows[0]) {
    await pool.query(
      "UPDATE organizations SET status=$1,verification_status=$2 WHERE id=$3",
      [status, verificationStatus, existing.rows[0].id],
    );
    return existing.rows[0].id;
  }
  const result = await pool.query<{ id: string }>(
    "INSERT INTO organizations (name,status,verification_status) VALUES ($1,$2,$3) RETURNING id",
    [name, status, verificationStatus],
  );
  return result.rows[0]!.id;
}

try {
  await ensureSchemas();

  const adminId = await upsertUser(
    "admin@truestep.test",
    "Admin123!",
    "admin",
    "active",
    null,
    "TrueStep Administrator",
  );

  const verifiedOrgId = await upsertOrganization(
    "TrueStep Demo Organization",
    "active",
    "verified",
  );
  const pendingOrgId = await upsertOrganization(
    "TrueStep Pending Organization",
    "pending_verification",
    "pending",
  );
  const orgOwnerId = await upsertUser(
    "org@truestep.test",
    "Org123!",
    "organization",
    "active",
    verifiedOrgId,
    "Verified Organization Owner",
  );
  const pendingOwnerId = await upsertUser(
    "pendingorg@truestep.test",
    "Org123!",
    "organization",
    "pending_verification",
    pendingOrgId,
    "Pending Organization Owner",
  );
  await pool.query(
    "UPDATE organizations SET owner_user_id=$1,verified_by=$2,verified_at=now() WHERE id=$3",
    [orgOwnerId, adminId, verifiedOrgId],
  );
  await pool.query("UPDATE organizations SET owner_user_id=$1 WHERE id=$2", [
    pendingOwnerId,
    pendingOrgId,
  ]);

  const seekerId = await upsertUser(
    "seeker@truestep.test",
    "Seeker123!",
    "seeker",
    "active",
    null,
    "Demo Opportunity Seeker",
  );

  await mongo.connect();
  const dbNameMatch = /mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]+)/.exec(
    process.env.MONGODB_URI,
  );
  const db = mongo.db(dbNameMatch?.[1] ?? "truestep");
  const profiles = db.collection("seeker_profiles");
  await profiles.updateOne(
    { seekerPgId: seekerId },
    {
      $set: {
        seekerPgId: seekerId,
        fullName: "Demo Opportunity Seeker",
        country: "Kenya",
        educationLevel: "Secondary School / Undergraduate",
        qualifications: ["Secondary School Certificate"],
        skills: ["HTML", "CSS", "JavaScript"],
        interests: ["HTML", "CSS", "JavaScript"],
        preferredCategories: ["Jobs", "Internships", "Free courses"],
        languages: ["English", "Swahili"],
        completionScore: 100,
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  );

  const opportunities = db.collection("opportunities");
  await opportunities.createIndex(
    { originalUrl: 1 },
    { unique: true, sparse: true, name: "opportunities_original_url_unique" },
  );
  await opportunities.createIndex(
    { title: "text", description: "text", organizationName: "text" },
    { name: "opportunities_text_search" },
  );
  await opportunities.createIndex({ status: 1, category: 1, deadline: 1 });

  const now = new Date();
  const published = [
    {
      title: "Junior Software Developer",
      slug: "junior-software-developer",
      category: "Jobs",
      organizationName: "TrueStep Demo Organization",
      organizationPgId: verifiedOrgId,
      sourceType: "organization",
      status: "published",
      verificationBadge: true,
      originalUrl: "https://demo.truestep.test/jobs/junior-software-developer",
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { country: "Kenya", region: "Nairobi", isRemote: false },
      eligibility: {
        minEducation: "Undergraduate",
        eligibleCountries: ["Kenya"],
        requiredSkills: ["HTML", "CSS", "JavaScript", "React", "Node.js"],
        languages: ["English"],
      },
      financials: {
        isPaid: true,
        fundingType: "Salary",
        amountDisplay: "KSh 80,000-120,000",
        hasApplicationFee: false,
      },
      deadline: new Date(Date.now() + 45 * 86400000),
      description:
        "A junior software role requiring React and Node.js, ideal for demonstrating skill-gap recommendations.",
      applicationSteps: [
        "Submit CV",
        "Complete technical assessment",
        "Attend interview",
      ],
    },
    {
      title: "East Africa STEM Scholarship",
      slug: "east-africa-stem-scholarship",
      category: "Scholarships",
      organizationName: "East Africa Education Fund",
      organizationPgId: null,
      sourceType: "admin",
      status: "published",
      verificationBadge: true,
      originalUrl: "https://demo.truestep.test/scholarships/stem",
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { country: "Kenya", isRemote: false },
      eligibility: {
        minEducation: "Secondary School",
        eligibleCountries: ["Kenya", "Uganda", "Tanzania"],
        requiredSkills: ["Mathematics", "Science"],
        languages: ["English"],
      },
      financials: {
        isPaid: true,
        fundingType: "Scholarship",
        amountDisplay: "Full tuition",
        hasApplicationFee: false,
      },
      deadline: new Date(Date.now() + 60 * 86400000),
      description:
        "A full STEM scholarship for secondary school and undergraduate learners.",
      applicationSteps: [
        "Create profile",
        "Submit transcript",
        "Write motivation statement",
      ],
    },
    {
      title: "Technology Innovation Internship",
      slug: "technology-innovation-internship",
      category: "Internships",
      organizationName: "TrueStep Demo Organization",
      organizationPgId: verifiedOrgId,
      sourceType: "organization",
      status: "published",
      verificationBadge: true,
      originalUrl:
        "https://demo.truestep.test/internships/technology-innovation",
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { country: "Kenya", isRemote: true },
      eligibility: {
        minEducation: "Secondary School",
        eligibleCountries: ["Kenya"],
        requiredSkills: ["HTML", "CSS", "JavaScript"],
        languages: ["English"],
      },
      financials: {
        isPaid: false,
        fundingType: "Stipend",
        hasApplicationFee: false,
      },
      deadline: new Date(Date.now() + 30 * 86400000),
      description: "A remote-friendly internship for emerging web developers.",
      applicationSteps: ["Submit portfolio", "Complete short quiz"],
    },
    {
      title: "JavaScript & React Foundations",
      slug: "javascript-react-foundations",
      category: "Free courses",
      organizationName: "Open Skills Academy",
      organizationPgId: null,
      sourceType: "admin",
      status: "published",
      verificationBadge: true,
      originalUrl: "https://demo.truestep.test/courses/javascript-react",
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { isRemote: true },
      eligibility: {
        eligibleCountries: [],
        requiredSkills: ["JavaScript", "React", "Node.js"],
        languages: ["English"],
      },
      financials: { isPaid: false, hasApplicationFee: false },
      deadline: new Date(Date.now() + 90 * 86400000),
      description:
        "Free practical course covering JavaScript, React, and beginner Node.js development.",
      applicationSteps: ["Enroll", "Complete modules", "Build a project"],
    },
    {
      title: "Community Innovation Grant",
      slug: "community-innovation-grant",
      category: "Grants and funding",
      organizationName: "Community Impact Fund",
      organizationPgId: null,
      sourceType: "admin",
      status: "published",
      verificationBadge: true,
      originalUrl: "https://demo.truestep.test/grants/community-innovation",
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { country: "Kenya", isRemote: false },
      eligibility: {
        minEducation: "Secondary School",
        eligibleCountries: ["Kenya"],
        requiredSkills: ["Project Planning"],
        languages: ["English"],
      },
      financials: {
        isPaid: true,
        fundingType: "Grant",
        amountDisplay: "Up to KSh 500,000",
        hasApplicationFee: false,
      },
      deadline: new Date(Date.now() + 75 * 86400000),
      description:
        "Funding for community-led technology and social innovation projects.",
      applicationSteps: [
        "Submit proposal",
        "Upload budget",
        "Attend panel review",
      ],
    },
    {
      title: "Emerging Leaders Fellowship",
      slug: "emerging-leaders-fellowship",
      category: "Fellowships",
      organizationName: "African Leadership Network",
      organizationPgId: null,
      sourceType: "admin",
      status: "published",
      verificationBadge: true,
      originalUrl: "https://demo.truestep.test/fellowships/emerging-leaders",
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: { country: "Kenya", isRemote: true },
      eligibility: {
        minEducation: "Undergraduate",
        eligibleCountries: ["Kenya", "Uganda", "Rwanda"],
        requiredSkills: ["Leadership", "Communication"],
        languages: ["English"],
      },
      financials: {
        isPaid: true,
        fundingType: "Fellowship stipend",
        amountDisplay: "Monthly stipend",
        hasApplicationFee: false,
      },
      deadline: new Date(Date.now() + 50 * 86400000),
      description:
        "A fellowship for emerging leaders building inclusive community solutions.",
      applicationSteps: ["Submit profile", "Record video pitch", "Interview"],
    },
  ];

  for (const opportunity of published) {
    await opportunities.updateOne(
      { originalUrl: opportunity.originalUrl },
      { $set: { ...opportunity, createdAt: now, updatedAt: now } },
      { upsert: true },
    );
  }

  const pending = [
    {
      title: "Clean AI-Discovered Digital Skills Internship",
      slug: "clean-ai-digital-skills-internship",
      category: "Internships",
      organizationName: "Digital Skills Trust",
      organizationPgId: null,
      sourceType: "ai_discovered",
      status: "pending",
      verificationBadge: false,
      originalUrl: "https://demo.truestep.test/ai/clean-digital-skills",
      lastCheckedAt: now,
      fraudRiskScore: 5,
      location: { country: "Kenya", isRemote: true },
      eligibility: {
        eligibleCountries: ["Kenya"],
        requiredSkills: ["HTML", "CSS"],
        languages: ["English"],
      },
      financials: { isPaid: false, hasApplicationFee: false },
      deadline: new Date(Date.now() + 35 * 86400000),
      description:
        "A clean, legitimate AI-discovered digital skills internship.",
      applicationSteps: ["Visit source", "Submit application"],
    },
    {
      title: "Urgent Guaranteed Income Fee Program",
      slug: "urgent-guaranteed-income-fee-program",
      category: "Jobs",
      organizationName: "Unverified Opportunity Source",
      organizationPgId: null,
      sourceType: "ai_discovered",
      status: "pending",
      verificationBadge: false,
      originalUrl: "https://demo.truestep.test/ai/suspicious-fee-program",
      lastCheckedAt: now,
      fraudRiskScore: 92,
      fraudReasons: [
        "Application or registration fee requested",
        "Wire transfer or advance-payment warning",
        "Guaranteed income claim",
      ],
      location: { country: "Unknown", isRemote: true },
      eligibility: { eligibleCountries: [], requiredSkills: [], languages: [] },
      financials: { isPaid: false, hasApplicationFee: true },
      deadline: new Date(Date.now() + 20 * 86400000),
      description:
        "Guaranteed income for sending an application fee and completing an advance payment.",
      applicationSteps: ["Send fee", "Wire transfer funds"],
    },
  ];

  for (const opportunity of pending) {
    await opportunities.updateOne(
      { originalUrl: opportunity.originalUrl },
      { $set: { ...opportunity, createdAt: now, updatedAt: now } },
      { upsert: true },
    );
  }

  console.log("Demo seed completed:");
  console.log("- Admin: admin@truestep.test / Admin123!");
  console.log("- Verified organization: org@truestep.test / Org123!");
  console.log("- Pending organization: pendingorg@truestep.test / Org123!");
  console.log("- Seeker: seeker@truestep.test / Seeker123!");
  console.log("- Published opportunities: 6");
  console.log("- Pending AI opportunities: 2");
} finally {
  await mongo.close().catch(() => undefined);
  await pool.end().catch(() => undefined);
}
