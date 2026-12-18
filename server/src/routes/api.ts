import crypto from "node:crypto";
import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { pgPool } from "../config/pg.js";
import { getMongoDatabase } from "../config/mongo.js";
import { env } from "../config/env.js";
import { requireCronSecret } from "../middleware/cron.js";
import { validateBody } from "../middleware/validate.js";
import {
  createJwt,
  getJwtSecret,
  normalizeAuthRole,
  requireAuth,
  verifyJwt,
} from "../middleware/auth.js";
import { runDiscovery } from "../services/discoveryService.js";
import {
  sendContactNotification,
  sendVerificationEmail,
} from "../services/emailService.js";
import { opportunityModel } from "../models/mongo/opportunity.js";
import { hashPassword } from "../services/password.js";

const router = Router();

interface UserRow {
  id: string;
  email: string;
  password_hash: string | null;
  role: "seeker" | "organization" | "admin" | "user";
  status: "active" | "verified" | "pending_verification" | "suspended";
  organization_id: string | null;
  email_verified_at: Date | null;
}

async function ensurePgSchema() {
  if (!pgPool) throw new Error("DATABASE_URL is not configured");
  await pgPool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', organization_id UUID,
      email_verified_at TIMESTAMPTZ, email_verification_token TEXT,
      email_verification_code_hash TEXT, email_verification_expires_at TIMESTAMPTZ,
      email_verification_sent_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS organizations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_verification',
      verification_status TEXT NOT NULL DEFAULT 'pending',
      owner_user_id UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS website TEXT;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS domain TEXT;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS registration_number TEXT;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS contact_name TEXT;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS contact_phone TEXT;
    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT NOT NULL,
      message TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id UUID;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_code_hash TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_expires_at TIMESTAMPTZ;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_sent_at TIMESTAMPTZ;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
    ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
  `);
}

function verifyPassword(password: string, stored: string) {
  if (!stored) return false;
  const [, iterations, salt, expected] = stored.split("$");
  if (!iterations || !salt || !expected) return false;
  const actual = crypto
    .pbkdf2Sync(password, salt, Number(iterations), 64, "sha512")
    .toString("hex");
  return crypto.timingSafeEqual(
    Buffer.from(actual, "hex"),
    Buffer.from(expected, "hex"),
  );
}

function bearerToken(req: any) {
  const value = req.headers.authorization;
  return typeof value === "string" && value.startsWith("Bearer ")
    ? value.slice(7)
    : undefined;
}

type GoogleOAuthState = {
  role: "seeker" | "organization";
  redirect: string;
  exp: number;
};

function safeRedirect(value: unknown) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//")
  )
    return "/dashboard";
  try {
    const parsed = new URL(value, "https://truestep.invalid");
    if (parsed.origin !== "https://truestep.invalid") return "/dashboard";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/dashboard";
  }
}

function signOAuthState(state: Omit<GoogleOAuthState, "exp">) {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ ...state, exp: Math.floor(Date.now() / 1000) + 600 }),
  ).toString("base64url");
  const unsigned = `${header}.${payload}`;
  const signature = crypto
    .createHmac("sha256", getJwtSecret())
    .update(unsigned)
    .digest("base64url");
  return `${unsigned}.${signature}`;
}

function verifyOAuthState(token: string): GoogleOAuthState | null {
  const [header, payload, signature, ...rest] = token.split(".");
  if (!header || !payload || !signature || rest.length) return null;
  const unsigned = `${header}.${payload}`;
  const expected = crypto
    .createHmac("sha256", getJwtSecret())
    .update(unsigned)
    .digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (
    actual.length !== expected.length ||
    !crypto.timingSafeEqual(actual, expected)
  )
    return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString(),
    ) as Partial<GoogleOAuthState>;
    if (decoded.exp == null || decoded.exp < Math.floor(Date.now() / 1000))
      return null;
    if (decoded.role !== "seeker" && decoded.role !== "organization")
      return null;
    return {
      role: decoded.role,
      redirect: safeRedirect(decoded.redirect),
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

function clientLoginUrl(error: string) {
  const base = env.CLIENT_URL ?? "http://localhost:5173";
  const url = new URL("/login", base);
  url.searchParams.set("error", error);
  return url.toString();
}

function googleCallbackUrl() {
  const base = env.SERVER_URL ?? `http://localhost:${env.PORT}`;
  return new URL("/api/auth/google/callback", base).toString();
}

router.get("/auth/google", (req, res) => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return res.redirect(clientLoginUrl("Google OAuth is not configured"));
  }

  const role = req.query.role === "organization" ? "organization" : "seeker";
  const state = signOAuthState({
    role,
    redirect: safeRedirect(req.query.redirect),
  });
  const authorizationUrl = new URL(
    "https://accounts.google.com/o/oauth2/v2/auth",
  );
  authorizationUrl.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: googleCallbackUrl(),
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    state,
  }).toString();
  return res.redirect(authorizationUrl.toString());
});

router.get("/auth/google/callback", async (req, res) => {
  const stateToken = typeof req.query.state === "string" ? req.query.state : "";
  const state = verifyOAuthState(stateToken);
  const code = typeof req.query.code === "string" ? req.query.code : "";
  if (!state || !code || req.query.error) {
    return res.redirect(clientLoginUrl("Google sign-in was cancelled"));
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !pgPool) {
    return res.redirect(clientLoginUrl("Google sign-in is unavailable"));
  }

  let pgClient: PoolClient | undefined;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: googleCallbackUrl(),
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) throw new Error("Google token exchange failed");
    const tokenData = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenData.access_token)
      throw new Error("Google did not return an access token");

    const profileResponse = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { authorization: `Bearer ${tokenData.access_token}` },
      },
    );
    if (!profileResponse.ok) throw new Error("Google profile request failed");
    const profile = (await profileResponse.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      return res.redirect(
        clientLoginUrl("A verified Google email is required"),
      );
    }

    await ensurePgSchema();
    pgClient = await pgPool.connect();
    await pgClient.query("BEGIN");
    await pgClient.query("SELECT pg_advisory_xact_lock($1)", [73104261]);
    let userResult = await pgClient.query<UserRow>(
      "SELECT id,email,password_hash,role,status,organization_id,email_verified_at FROM users WHERE lower(email)=lower($1) FOR UPDATE",
      [profile.email],
    );
    let user = userResult.rows[0];

    if (user) {
      userResult = await pgClient.query<UserRow>(
        "UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()),role=CASE WHEN role='user' THEN 'seeker' ELSE role END WHERE id=$1 RETURNING id,email,password_hash,role,status,organization_id,email_verified_at",
        [user.id],
      );
      user = userResult.rows[0];
    } else {
      const userCount = await pgClient.query<{ total: string }>(
        "SELECT COUNT(*)::text AS total FROM users",
      );
      const isBootstrapAdmin = Number(userCount.rows[0]?.total ?? 0) === 0;
      const assignedRole = isBootstrapAdmin ? "admin" : state.role;
      let organizationId: string | null = null;
      if (assignedRole === "organization") {
        const organization = await pgClient.query<{ id: string }>(
          "INSERT INTO organizations (name,status,verification_status) VALUES ($1,'pending_verification','pending') RETURNING id",
          [profile.name?.trim() || profile.email],
        );
        organizationId = organization.rows[0]!.id;
      }

      userResult = await pgClient.query<UserRow>(
        `INSERT INTO users (email,password_hash,role,status,organization_id,email_verified_at,name)
         VALUES ($1,NULL,$2,$3,$4,now(),$5)
         ON CONFLICT (email) DO NOTHING
         RETURNING id,email,password_hash,role,status,organization_id,email_verified_at`,
        [
          profile.email.toLowerCase(),
          assignedRole,
          isBootstrapAdmin
            ? "verified"
            : assignedRole === "organization"
              ? "pending_verification"
              : "active",
          organizationId,
          profile.name?.trim() || null,
        ],
      );
      user = userResult.rows[0];

      if (!user) {
        if (organizationId) {
          await pgClient.query("DELETE FROM organizations WHERE id=$1", [
            organizationId,
          ]);
        }
        userResult = await pgClient.query<UserRow>(
          "UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()),role=CASE WHEN role='user' THEN 'seeker' ELSE role END WHERE lower(email)=lower($1) RETURNING id,email,password_hash,role,status,organization_id,email_verified_at",
          [profile.email],
        );
        user = userResult.rows[0];
      }
    }

    if (!user) throw new Error("Unable to resolve Google account");
    const role = normalizeAuthRole(user.role);
    if (!role) throw new Error("Google account has an invalid role");
    await pgClient.query("COMMIT");
    const token = createJwt({
      id: user.id,
      email: user.email,
      role,
    });
    console.info("TrueStep OAuth login", { id: user.id, role });
    const callbackUrl = new URL(
      "/oauth/callback",
      env.CLIENT_URL ?? "http://localhost:5173",
    );
    callbackUrl.searchParams.set("token", token);
    callbackUrl.searchParams.set("redirect", state.redirect);
    return res.redirect(callbackUrl.toString());
  } catch (error) {
    if (pgClient) await pgClient.query("ROLLBACK").catch(() => undefined);
    console.error("Google OAuth callback failed:", error);
    return res.redirect(
      clientLoginUrl("Google sign-in could not be completed"),
    );
  } finally {
    pgClient?.release();
  }
});

router.get("/health", async (_req, res) => {
  let postgres = "disconnected";
  let mongodb = "disconnected";
  try {
    if (pgPool) {
      await pgPool.query("SELECT 1");
      postgres = "connected";
    }
  } catch {}
  try {
    if (env.MONGODB_URI) {
      const db = await getMongoDatabase();
      await db.command({ ping: 1 });
      mongodb = "connected";
    }
  } catch {}
  res
    .status(postgres === "connected" && mongodb === "connected" ? 200 : 503)
    .json({
      status:
        postgres === "connected" && mongodb === "connected" ? "ok" : "degraded",
      postgres,
      mongodb,
    });
});

router.post("/internal/ping", requireCronSecret, (_req, res) =>
  res.status(200).json({ ok: true, message: "pong" }),
);
router.post("/internal/discovery/run", requireCronSecret, async (req, res) => {
  try {
    const result = await runDiscovery();
    res.status(200).json({ status: "completed", ...result });
  } catch (error: any) {
    res.status(500).json({ error: "Discovery failed", detail: error.message });
  }
});
router.post("/internal/discover", requireCronSecret, async (req, res) => {
  try {
    const result = await runDiscovery(
      typeof req.query.feedUrl === "string" ? req.query.feedUrl : undefined,
    );
    res.status(200).json({ status: "completed", ...result });
  } catch (error: any) {
    res.status(500).json({ error: "Discovery failed", detail: error.message });
  }
});
router.post("/internal/expire-check", requireCronSecret, async (_req, res) => {
  try {
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const saved = db.collection("seeker_saved");
    const applications = db.collection("seeker_applications");
    const notifications = db.collection("notifications");
    const expired = await opportunities
      .find({ status: "published", deadline: { $lt: new Date() } })
      .toArray();
    let notificationsCreated = 0;
    for (const opportunity of expired) {
      await opportunities.updateOne(
        { _id: opportunity._id },
        { $set: { status: "expired", updatedAt: new Date() } },
      );
      const [savedSeekers, applicationSeekers] = await Promise.all([
        saved.distinct("seekerPgId", {
          opportunityId: String(opportunity._id),
        }),
        applications.distinct("seekerPgId", {
          opportunityId: String(opportunity._id),
        }),
      ]);
      const seekerIds = [
        ...new Set(
          [...(savedSeekers ?? []), ...(applicationSeekers ?? [])].map(String),
        ),
      ];
      for (const seekerPgId of seekerIds) {
        await notifications.updateOne(
          {
            seekerPgId,
            opportunityId: String(opportunity._id),
            type: "opportunity_expired",
          },
          {
            $set: {
              seekerPgId,
              opportunityId: String(opportunity._id),
              type: "opportunity_expired",
              title: "Opportunity expired",
              message: `${opportunity.title} has expired.`,
              read: false,
              createdAt: new Date(),
            },
          },
          { upsert: true },
        );
        notificationsCreated++;
      }
    }
    res.status(200).json({ expired: expired.length, notificationsCreated });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Deadline monitoring failed", detail: error.message });
  }
});

const registerSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(8),
    role: z.enum(["seeker", "organization"]).optional(),
    name: z.string().trim().min(1).optional(),
    organizationName: z.string().trim().min(1).optional(),
    organization_name: z.string().trim().min(1).optional(),
    website: z.string().trim().url().optional().or(z.literal("")),
    domain: z.string().trim().optional(),
    registrationNumber: z.string().trim().optional(),
    contactName: z.string().trim().optional(),
    contactPhone: z.string().trim().optional(),
  })
  .passthrough();

function hashEmailCode(email: string, code: string) {
  return crypto
    .createHmac("sha256", getJwtSecret())
    .update(`${email.toLowerCase()}:${code}`)
    .digest("hex");
}

async function issueEmailCode(email: string) {
  const code = String(crypto.randomInt(100000, 1000000));
  await pgPool!.query(
    `UPDATE users SET email_verification_code_hash=$1,
       email_verification_expires_at=now()+interval '15 minutes',
       email_verification_sent_at=now(),email_verification_token=NULL
     WHERE lower(email)=lower($2)`,
    [hashEmailCode(email, code), email],
  );
  return sendVerificationEmail(email, code);
}

async function registerAccount(
  req: any,
  res: any,
  role: "seeker" | "organization",
) {
  let client: PoolClient | undefined;
  try {
    await ensurePgSchema();
    client = await pgPool!.connect();
    await client.query("BEGIN");
    // Serialize all first-account registration paths so only one transaction
    // can observe an empty users table and receive the bootstrap admin role.
    await client.query("SELECT pg_advisory_xact_lock($1)", [73104261]);
    const email = String(req.body.email).trim().toLowerCase();
    const existing = await client.query(
      "SELECT id FROM users WHERE lower(email)=lower($1)",
      [email],
    );
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return res
        .status(409)
        .json({ error: "An account with this email already exists." });
    }

    const userCount = await client.query<{ total: string }>(
      "SELECT COUNT(*)::text AS total FROM users",
    );
    const isBootstrapAdmin = Number(userCount.rows[0]?.total ?? 0) === 0;
    const assignedRole = isBootstrapAdmin ? "admin" : role;

    let organizationId: string | null = null;
    const organizationName =
      req.body.organizationName ??
      req.body.organization_name ??
      req.body.name ??
      "Organization";
    if (assignedRole === "organization") {
      const organization = await client.query<{ id: string }>(
        `INSERT INTO organizations (name,status,verification_status,website,domain,registration_number,contact_name,contact_phone)
         VALUES ($1,'pending_verification','pending',$2,$3,$4,$5,$6) RETURNING id`,
        [
          organizationName,
          req.body.website || null,
          req.body.domain || null,
          req.body.registrationNumber || null,
          req.body.contactName || req.body.name || null,
          req.body.contactPhone || null,
        ],
      );
      organizationId = organization.rows[0]!.id;
    }
    const skipEmailVerification = env.SKIP_EMAIL_VERIFICATION;
    const code = skipEmailVerification
      ? null
      : String(crypto.randomInt(100000, 1000000));
    const user = await client.query<UserRow>(
      `INSERT INTO users (email,password_hash,role,status,organization_id,name,email_verified_at,email_verification_code_hash,email_verification_expires_at,email_verification_sent_at)
       VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7 THEN now() ELSE NULL END,$8,
         CASE WHEN $7 THEN NULL ELSE now()+interval '15 minutes' END,
         CASE WHEN $7 THEN NULL ELSE now() END)
       RETURNING id,email,role,status,email_verified_at,organization_id`,
      [
        email,
        hashPassword(req.body.password),
        assignedRole,
        isBootstrapAdmin
          ? "verified"
          : role === "organization"
            ? "pending_verification"
            : "active",
        organizationId,
        req.body.name ??
          (assignedRole === "organization" ? organizationName : null),
        skipEmailVerification,
        code ? hashEmailCode(email, code) : null,
      ],
    );
    await client.query("COMMIT");
    if (skipEmailVerification) {
      const registeredUser = user.rows[0]!;
      const normalizedRole = normalizeAuthRole(registeredUser.role);
      if (!normalizedRole)
        return res.status(500).json({ error: "Invalid account role" });
      const token = createJwt({
        id: registeredUser.id,
        role: normalizedRole,
        email: registeredUser.email,
      });
      return res.status(201).json({
        token,
        user: {
          id: registeredUser.id,
          email: registeredUser.email,
          role: normalizedRole,
          status: registeredUser.status,
          organization_id: registeredUser.organization_id,
          email_verified_at: registeredUser.email_verified_at,
        },
        organization:
          assignedRole === "organization"
            ? {
                id: organizationId,
                name: organizationName,
                verification_status: "pending",
              }
            : undefined,
        verification_email_sent: false,
        message: "Account created and email verification was skipped.",
      });
    }
    const delivery = await sendVerificationEmail(email, code!);
    return res.status(201).json({
      user: user.rows[0],
      organization:
        assignedRole === "organization"
          ? {
              id: organizationId,
              name: organizationName,
              verification_status: "pending",
            }
          : undefined,
      verification_email_sent: delivery.sent,
      message: delivery.sent
        ? "Account created. A 6-digit verification code was sent to your email."
        : "Account created. Email delivery is unavailable; configure Resend and request another code.",
    });
  } catch (error: any) {
    if (client) await client.query("ROLLBACK").catch(() => undefined);
    if (error?.code === "23505")
      return res
        .status(409)
        .json({ error: "An account with this email already exists." });
    return res
      .status(500)
      .json({ error: "Registration failed", detail: error.message });
  } finally {
    client?.release();
  }
}

router.post("/auth/register", validateBody(registerSchema), (req, res) => {
  const role = req.body.role === "organization" ? "organization" : "seeker";
  return registerAccount(req, res, role);
});

router.post("/auth/register-seeker", validateBody(registerSchema), (req, res) =>
  registerAccount(req, res, "seeker"),
);

router.post(
  "/auth/register-organization",
  validateBody(registerSchema),
  (req, res) => registerAccount(req, res, "organization"),
);

router.post(
  "/auth/verify-email",
  validateBody(
    z.object({ email: z.string().email(), code: z.string().regex(/^\d{6}$/) }),
  ),
  async (req, res) => {
    try {
      await ensurePgSchema();
      const email = req.body.email.trim().toLowerCase();
      const result = await pgPool!.query<UserRow>(
        `UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()),
           email_verification_code_hash=NULL,email_verification_expires_at=NULL,
           email_verification_sent_at=NULL,email_verification_token=NULL
         WHERE lower(email)=lower($1) AND email_verification_code_hash=$2
           AND email_verification_expires_at>now()
         RETURNING id,email,role,status,email_verified_at,organization_id`,
        [email, hashEmailCode(email, req.body.code)],
      );
      if (!result.rows[0])
        return res.status(400).json({
          code: "INVALID_OR_EXPIRED_CODE",
          error:
            "The verification code is invalid or expired. Request a new code and try again.",
        });
      return res.json({
        message: "Email verified successfully.",
        user: {
          ...result.rows[0],
          role: normalizeAuthRole(result.rows[0].role),
        },
      });
    } catch (error: any) {
      return res
        .status(500)
        .json({ error: "Email verification failed", detail: error.message });
    }
  },
);

router.post(
  "/auth/resend-code",
  validateBody(z.object({ email: z.string().email() })),
  async (req, res) => {
    try {
      await ensurePgSchema();
      const email = req.body.email.trim().toLowerCase();
      const user = await pgPool!.query<{
        email_verified_at: Date | null;
        email_verification_sent_at: Date | null;
      }>(
        `SELECT email_verified_at,email_verification_sent_at FROM users WHERE lower(email)=lower($1)`,
        [email],
      );
      if (!user.rows[0] || user.rows[0].email_verified_at)
        return res.json({
          message: "If the account needs verification, a code has been sent.",
        });
      const sentAt = user.rows[0].email_verification_sent_at
        ? new Date(user.rows[0].email_verification_sent_at).getTime()
        : 0;
      if (Date.now() - sentAt < 60_000)
        return res.status(429).json({
          code: "RESEND_COOLDOWN",
          error: "Please wait a minute before requesting another code.",
        });
      const delivery = await issueEmailCode(email);
      return res.json({
        message: delivery.sent
          ? "A fresh verification code has been sent."
          : "A fresh code was issued, but email delivery is unavailable. Configure Resend and try again.",
        email_sent: delivery.sent,
      });
    } catch (error: any) {
      return res.status(500).json({
        error: "Could not resend verification code",
        detail: error.message,
      });
    }
  },
);

router.get("/auth/verify-email", async (req, res) => {
  try {
    if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
    const token = String(req.query.token ?? "");
    if (!token)
      return res.status(400).json({ error: "Verification token is required" });
    const result = await pgPool.query<UserRow>(
      `UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()),email_verification_token=NULL,
       email_verification_code_hash=NULL,email_verification_expires_at=NULL,email_verification_sent_at=NULL
      WHERE email_verification_token=$1 RETURNING id,email,role,status,email_verified_at,organization_id`,
      [token],
    );
    if (!result.rows[0])
      return res
        .status(400)
        .json({ error: "Invalid or expired verification token" });
    const role = normalizeAuthRole(result.rows[0].role);
    console.info("TrueStep email verification", {
      id: result.rows[0].id,
      role,
    });
    res.json({
      message: "Email verified",
      user: { ...result.rows[0], role: role ?? "seeker" },
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Verification failed", detail: error.message });
  }
});

router.post(
  "/auth/login",
  validateBody(
    z.object({ email: z.string().email(), password: z.string().min(1) }),
  ),
  async (req, res) => {
    try {
      if (!pgPool)
        return res.status(503).json({ error: "Database unavailable" });
      const result = await pgPool.query<UserRow>(
        "SELECT * FROM users WHERE email=$1",
        [req.body.email.toLowerCase()],
      );
      const user = result.rows[0];
      if (
        !user ||
        !user.password_hash ||
        !verifyPassword(req.body.password, user.password_hash)
      )
        return res.status(401).json({ error: "Invalid credentials" });
      if (!user.email_verified_at)
        return res.status(403).json({
          code: "EMAIL_NOT_VERIFIED",
          error: "Verify your email with the 6-digit code before signing in.",
        });
      const role = normalizeAuthRole(user.role);
      if (!role) return res.status(403).json({ error: "Invalid account role" });
      const token = createJwt({
        id: user.id,
        role,
        email: user.email,
      });
      console.info("TrueStep auth login", { id: user.id, role });
      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          role,
          status: user.status,
          organization_id: user.organization_id,
        },
      });
    } catch (error: any) {
      res.status(500).json({ error: "Login failed", detail: error.message });
    }
  },
);

router.get("/auth/me", async (req, res) => {
  try {
    const header = req.headers.authorization;
    const token =
      typeof header === "string" && header.startsWith("Bearer ")
        ? header.slice(7)
        : "";
    const payload = verifyJwt(token);
    if (!payload) return res.status(401).json({ error: "Unauthorized" });
    if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
    const result = await pgPool.query<UserRow>(
      "SELECT * FROM users WHERE id=$1",
      [payload.id],
    );
    const user = result.rows[0];
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    const role = normalizeAuthRole(user.role);
    if (!role) return res.status(401).json({ error: "Unauthorized" });
    console.info("TrueStep auth session", { id: user.id, role });
    res.json({
      id: user.id,
      email: user.email,
      role,
      status: user.status,
      organization_id: user.organization_id,
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to retrieve user", detail: error.message });
  }
});

const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  topic: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(5000),
});

router.post("/contact", validateBody(contactSchema), async (req, res) => {
  try {
    if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
    await ensurePgSchema();
    const { name, email, topic, message } = req.body as z.infer<
      typeof contactSchema
    >;
    const result = await pgPool.query<{ id: string; created_at: Date }>(
      `INSERT INTO contact_inquiries (name,email,topic,message)
       VALUES ($1,$2,$3,$4)
       RETURNING id,created_at`,
      [name, email.toLowerCase(), topic, message],
    );
    const notification = await sendContactNotification({
      name,
      email: email.toLowerCase(),
      topic,
      message,
    });
    res.status(201).json({
      inquiry: result.rows[0],
      email_notification: notification.sent,
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to submit inquiry", detail: error.message });
  }
});

router.use(requireAuth);

router.get(
  [
    "/organizations/protected",
    "/organizations/requireVerifiedOrg",
    "/organization/requireVerifiedOrg",
  ],
  async (req, res) => {
    const session = (req as any).auth as { id: string };
    const result = await pgPool!.query<{ organization_id: string }>(
      "SELECT organization_id FROM users WHERE id=$1",
      [session.id],
    );
    const organizationId = result.rows[0]?.organization_id;
    const org = organizationId
      ? await pgPool!.query<{ verification_status: string }>(
          "SELECT verification_status FROM organizations WHERE id=$1",
          [organizationId],
        )
      : null;
    const status = org?.rows[0]?.verification_status ?? "pending";
    if (status !== "approved" && status !== "verified")
      return res
        .status(403)
        .json({ error: "Forbidden", verification_status: status });
    res.json({ ok: true });
  },
);

router.post("/organizations/opportunities", async (req, res) => {
  const session = (req as any).auth as { role: string; id: string };
  if (session.role !== "organization")
    return res.status(403).json({ error: "Forbidden" });
  const result = await pgPool!.query<{ organization_id: string }>(
    "SELECT organization_id FROM users WHERE id=$1",
    [session.id],
  );
  const organizationId = result.rows[0]?.organization_id;
  const org = organizationId
    ? await pgPool!.query<{ verification_status: string }>(
        "SELECT verification_status FROM organizations WHERE id=$1",
        [organizationId],
      )
    : null;
  const status = org?.rows[0]?.verification_status ?? "pending";
  if (status !== "approved" && status !== "verified")
    return res
      .status(403)
      .json({ error: "Forbidden", verification_status: status });
  res.status(202).json({ status: "under_review" });
});

export default router;
