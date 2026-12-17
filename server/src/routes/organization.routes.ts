import { Router } from "express";
import { z } from "zod";
import { pgPool } from "../config/pg.js";
import { getMongoDatabase } from "../config/mongo.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  opportunityModel,
  OPPORTUNITY_CATEGORIES,
} from "../models/mongo/opportunity.js";
import { ObjectId } from "mongodb";
import axios from "axios";
import { env } from "../config/env.js";

const router = Router();
router.use(requireAuth, requireRole("organization"), loadOrganization);

router.get("/profile", async (req, res) => {
  if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
  try {
    await pgPool.query(`
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS website TEXT;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS domain TEXT;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS registration_number TEXT;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS contact_name TEXT;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS contact_phone TEXT;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS location TEXT;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS description TEXT;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS review_note TEXT;
    `);
    const result = await pgPool.query(
      `SELECT o.id,o.name,o.status,o.verification_status,o.website,o.domain,
              o.registration_number,o.contact_name,o.contact_phone,o.location,o.description,o.review_note,
              u.email AS contact_email
       FROM organizations o JOIN users u ON u.organization_id=o.id
       WHERE o.id=(SELECT organization_id FROM users WHERE id=$1)
       LIMIT 1`,
      [req.auth!.id],
    );
    if (!result.rows[0])
      return res.status(404).json({ error: "Organization not found" });
    res.json({ profile: result.rows[0] });
  } catch (error: any) {
    res.status(500).json({
      error: "Failed to load organization profile",
      detail: error.message,
    });
  }
});

router.patch("/profile", async (req, res) => {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(180),
      website: z.string().trim().url().optional().or(z.literal("")),
      domain: z.string().trim().max(180).optional(),
      registration_number: z.string().trim().max(180).optional(),
      contact_name: z.string().trim().max(180).optional(),
      contact_phone: z.string().trim().max(80).optional(),
      location: z.string().trim().max(180).optional(),
      description: z.string().trim().max(5000).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({
      error: "Invalid organization profile",
      details: parsed.error.issues,
    });
  if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query<{ organization_id: string }>(
      "SELECT organization_id FROM users WHERE id=$1 FOR UPDATE",
      [req.auth!.id],
    );
    const organizationId = user.rows[0]?.organization_id;
    if (!organizationId) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Organization not found" });
    }
    const data = parsed.data;
    const result = await client.query(
      `UPDATE organizations SET name=$1,website=$2,domain=$3,registration_number=$4,
       contact_name=$5,contact_phone=$6,location=$7,description=$8,
       verification_status='pending',status='pending_verification',review_note=NULL,verified_by=NULL,verified_at=NULL
       WHERE id=$9
       RETURNING id,name,status,verification_status,website,domain,registration_number,contact_name,contact_phone,location,description,review_note`,
      [
        data.name,
        data.website || null,
        data.domain || null,
        data.registration_number || null,
        data.contact_name || null,
        data.contact_phone || null,
        data.location || null,
        data.description || null,
        organizationId,
      ],
    );
    await client.query(
      "UPDATE users SET name=$1,status='pending_verification' WHERE organization_id=$2",
      [data.name, organizationId],
    );
    await client.query("COMMIT");
    res.json({ profile: result.rows[0] });
  } catch (error: any) {
    await client.query("ROLLBACK");
    res.status(500).json({
      error: "Failed to update organization profile",
      detail: error.message,
    });
  } finally {
    client.release();
  }
});

router.post("/opportunities", requireVerifiedOrg, async (req, res) => {
  const parsed = z
    .object({
      title: z.string().trim().min(2),
      category: z.enum(OPPORTUNITY_CATEGORIES),
      description: z.string().trim().min(10),
      originalUrl: z.string().url(),
      deadline: z.coerce.date().optional(),
      country: z.string().optional(),
      region: z.string().optional(),
      isRemote: z.boolean().optional(),
      isPaid: z.boolean().optional(),
      amountDisplay: z.string().optional(),
      applicationSteps: z.array(z.string()).optional(),
      requiredSkills: z.array(z.string()).optional(),
      workMode: z
        .enum([
          "Remote",
          "Hybrid",
          "On-site",
          "Flexible",
          "Full-time",
          "Part-time",
        ])
        .optional(),
      zeroFeeConfirmed: z
        .boolean()
        .refine((value) => value, "Zero-fee confirmation is required"),
    })
    .safeParse(req.body);
  if (!parsed.success)
    return res
      .status(400)
      .json({ error: "Invalid opportunity", details: parsed.error.issues });
  try {
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const data = parsed.data;
    const organization = (req as any).organization as {
      id: string;
      name: string;
    };
    const now = new Date();
    const slug = `${data.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")}-${Date.now().toString(36)}`;
    const result = await opportunities.insertOne({
      title: data.title,
      slug,
      category: data.category,
      organizationName: organization.name,
      organizationPgId: organization.id,
      sourceType: "organization",
      status: "pending",
      verificationBadge: true,
      originalUrl: data.originalUrl,
      lastCheckedAt: now,
      fraudRiskScore: 0,
      location: {
        country: data.country,
        region: data.region,
        isRemote: data.isRemote ?? false,
      },
      workMode: data.workMode,
      eligibility: {
        eligibleCountries: data.country ? [data.country] : [],
        requiredSkills: data.requiredSkills ?? [],
        languages: [],
      },
      financials: {
        isPaid: data.isPaid ?? false,
        amountDisplay: data.amountDisplay,
        hasApplicationFee: false,
      },
      deadline: data.deadline,
      description: data.description,
      applicationSteps: data.applicationSteps ?? [],
      createdAt: now,
      updatedAt: now,
    } as any);
    res.status(201).json({
      opportunity: await opportunities.findOne({ _id: result.insertedId }),
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to submit opportunity", detail: error.message });
  }
});

router.get("/opportunities", requireVerifiedOrg, async (req, res) => {
  try {
    const organization = (req as any).organization as { id: string };
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const rows = await opportunities
      .find({ organizationPgId: organization.id })
      .sort({ createdAt: -1 })
      .toArray();
    res.json({ opportunities: rows });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to list submissions", detail: error.message });
  }
});

router.get("/applicants", requireVerifiedOrg, async (req, res) => {
  try {
    const organization = (req as any).organization as { id: string };
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const listingRows = await opportunities
      .find({ organizationPgId: organization.id })
      .project({ _id: 1, title: 1, eligibility: 1 })
      .toArray();
    const opportunityIds = listingRows.map((row) => String(row._id));
    const applicationRows = opportunityIds.length
      ? await db
          .collection("seeker_applications")
          .find({ opportunityId: { $in: opportunityIds } })
          .sort({ updatedAt: -1 })
          .toArray()
      : [];
    const seekerIds = [
      ...new Set(
        applicationRows
          .map((row: any) => String(row.seekerPgId))
          .filter(Boolean),
      ),
    ];
    const profiles = seekerIds.length
      ? await db
          .collection("seeker_profiles")
          .find({ seekerPgId: { $in: seekerIds } })
          .toArray()
      : [];
    const profileBySeeker = new Map(
      profiles.map((profile: any) => [String(profile.seekerPgId), profile]),
    );
    const listingById = new Map(
      listingRows.map((listing: any) => [String(listing._id), listing]),
    );
    const applicants = applicationRows.map((application: any) => {
      const profile: any =
        profileBySeeker.get(String(application.seekerPgId)) ?? {};
      const listing: any =
        listingById.get(String(application.opportunityId)) ?? {};
      const applicantSkills = (profile.skillEntries ?? profile.skills ?? [])
        .map((skill: any) => (typeof skill === "string" ? skill : skill?.name))
        .filter(Boolean);
      const required = Array.isArray(listing.eligibility?.requiredSkills)
        ? listing.eligibility.requiredSkills
        : [];
      const requiredLower = required.map((skill: string) =>
        skill.toLowerCase(),
      );
      const applicantLower = applicantSkills.map((skill: string) =>
        skill.toLowerCase(),
      );
      const matchedSkills = [
        ...new Set(
          required.filter((skill: string) =>
            applicantLower.includes(skill.toLowerCase()),
          ),
        ),
      ];
      const missingSkills = [
        ...new Set(
          required.filter(
            (skill: string) => !applicantLower.includes(skill.toLowerCase()),
          ),
        ),
      ];
      const extraMatches = matchedSkills.length;
      const score = requiredLower.length
        ? Math.round((extraMatches / requiredLower.length) * 100)
        : applicantSkills.length
          ? 75
          : 40;
      return {
        ...application,
        applicantId: String(application.seekerPgId),
        name: profile.fullName ?? "TrueStep seeker",
        headline: profile.professionalHeadline ?? "Opportunity seeker",
        location:
          profile.location ?? profile.country ?? "Location not provided",
        skills: applicantSkills,
        aiMatchScore: score,
        matchedSkills,
        missingSkills,
        opportunityTitle: listing.title ?? "Opportunity",
      };
    });
    res.json({ applicants, listings: listingRows });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to list applicants", detail: error.message });
  }
});

router.patch(
  "/opportunities/:id/status",
  requireVerifiedOrg,
  async (req, res) => {
    const parsed = z
      .object({
        status: z.enum([
          "active",
          "closed",
          "pending",
          "under_review",
          "published",
          "expired",
        ]),
        reason: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({
        error: "Invalid listing status",
        details: parsed.error.issues,
      });
    try {
      const organization = (req as any).organization as { id: string };
      const db = await getMongoDatabase();
      const opportunities = await opportunityModel(db);
      const result = await opportunities.findOneAndUpdate(
        {
          _id: new ObjectId(req.params.id),
          organizationPgId: organization.id,
        },
        {
          $set: {
            status:
              parsed.data.status === "active"
                ? "published"
                : parsed.data.status === "closed"
                  ? "expired"
                  : parsed.data.status,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
      if (!result) return res.status(404).json({ error: "Listing not found" });
      res.json({ opportunity: result });
    } catch (error: any) {
      res
        .status(500)
        .json({ error: "Failed to update listing", detail: error.message });
    }
  },
);

router.patch(
  "/applicants/:applicationId/status",
  requireVerifiedOrg,
  async (req, res) => {
    const parsed = z
      .object({
        status: z.enum([
          "under_review",
          "shortlisted",
          "interview_scheduled",
          "accepted",
          "rejected",
        ]),
      })
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({
        error: "Invalid applicant status",
        details: parsed.error.issues,
      });
    if (!ObjectId.isValid(req.params.applicationId))
      return res.status(404).json({ error: "Applicant not found" });
    try {
      const db = await getMongoDatabase();
      const applications = db.collection("seeker_applications");
      const application = await applications.findOne({
        _id: new ObjectId(req.params.applicationId),
      });
      if (!application)
        return res.status(404).json({ error: "Applicant not found" });
      const opportunities = await opportunityModel(db);
      const listing = await opportunities.findOne({
        _id: new ObjectId(String(application.opportunityId)),
        organizationPgId: (req as any).organization.id,
      });
      if (!listing)
        return res
          .status(403)
          .json({ error: "Applicant does not belong to this organization" });
      const result = await applications.findOneAndUpdate(
        { _id: new ObjectId(req.params.applicationId) },
        { $set: { status: parsed.data.status, updatedAt: new Date() } },
        { returnDocument: "after" },
      );
      res.json({ applicant: result });
    } catch (error: any) {
      res.status(500).json({
        error: "Failed to update applicant status",
        detail: error.message,
      });
    }
  },
);

async function loadOrganization(
  req: any,
  res: any,
  next: (error?: unknown) => void,
) {
  if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
  try {
    const org = await pgPool.query<{
      id: string;
      name: string;
      verification_status: string;
      review_note: string | null;
    }>(
      `SELECT o.id,o.name,o.verification_status,o.review_note
       FROM organizations o JOIN users u ON u.organization_id=o.id WHERE u.id=$1 LIMIT 1`,
      [req.auth!.id],
    );
    req.organization = org.rows[0] ?? null;
    console.info("TrueStep organization dashboard", {
      id: req.auth!.id,
      role: req.auth!.role,
    });
    next();
  } catch (error) {
    next(error);
  }
}

async function requireVerifiedOrg(req: any, res: any, next: () => void) {
  const row = req.organization as {
    id: string;
    name: string;
    verification_status: string;
    review_note: string | null;
  } | null;
  if (!row || row.verification_status !== "verified")
    return res.status(403).json({
      error: "Organization verification required",
      verification_status: row?.verification_status ?? "pending",
      review_note: row?.review_note ?? null,
    });
  next();
}

router.patch("/opportunities/:id", requireVerifiedOrg, async (req, res) => {
  if (!ObjectId.isValid(req.params.id))
    return res.status(404).json({ error: "Listing not found" });
  const parsed = z
    .object({
      title: z.string().trim().min(2).max(180).optional(),
      category: z.enum(OPPORTUNITY_CATEGORIES).optional(),
      description: z.string().trim().min(10).optional(),
      originalUrl: z.string().url().optional(),
      applicationUrl: z.string().url().optional(),
      deadline: z.coerce.date().optional().nullable(),
      country: z.string().optional(),
      region: z.string().optional(),
      workMode: z.string().trim().optional(),
      isRemote: z.boolean().optional(),
      isPaid: z.boolean().optional(),
      amountDisplay: z.string().trim().max(120).optional(),
      requiredSkills: z.array(z.string()).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success)
    return res
      .status(400)
      .json({ error: "Invalid listing update", details: parsed.error.issues });
  try {
    const organization = (req as any).organization as { id: string };
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const data = parsed.data;
    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (data.title !== undefined) update.title = data.title;
    if (data.category !== undefined) update.category = data.category;
    if (data.description !== undefined) update.description = data.description;
    if (data.originalUrl !== undefined || data.applicationUrl !== undefined)
      update.originalUrl = data.applicationUrl ?? data.originalUrl;
    if (data.deadline !== undefined)
      update.deadline = data.deadline ?? undefined;
    if (
      data.country !== undefined ||
      data.region !== undefined ||
      data.isRemote !== undefined ||
      data.workMode !== undefined
    )
      update.location = {
        country: data.country,
        region: data.region,
        isRemote: data.isRemote ?? data.workMode?.toLowerCase() === "remote",
      };
    if (data.workMode !== undefined) update.workMode = data.workMode;
    if (data.requiredSkills !== undefined)
      update.eligibility = {
        eligibleCountries: data.country ? [data.country] : [],
        requiredSkills: data.requiredSkills,
        languages: [],
      };
    if (data.isPaid !== undefined || data.amountDisplay !== undefined)
      update.financials = {
        isPaid: data.isPaid ?? false,
        amountDisplay: data.amountDisplay,
        hasApplicationFee: false,
      };
    const result = await opportunities.findOneAndUpdate(
      { _id: new ObjectId(req.params.id), organizationPgId: organization.id },
      { $set: update, $unset: data.deadline === null ? { deadline: "" } : {} },
      { returnDocument: "after" },
    );
    if (!result) return res.status(404).json({ error: "Listing not found" });
    res.json({ opportunity: result });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to edit listing", detail: error.message });
  }
});

router.get("/notifications", async (req, res) => {
  try {
    const organization = (req as any).organization as { id: string };
    if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const listings = await opportunities
      .find({ organizationPgId: organization.id })
      .sort({ createdAt: -1 })
      .toArray();
    const ids = listings.map((listing) => String(listing._id));
    const applications = ids.length
      ? await db
          .collection("seeker_applications")
          .find({ opportunityId: { $in: ids } })
          .sort({ createdAt: -1 })
          .limit(100)
          .toArray()
      : [];
    const profile = await pgPool.query<{
      verification_status: string;
      review_note: string | null;
    }>(
      "SELECT verification_status,review_note FROM organizations WHERE id=$1",
      [organization.id],
    );
    const org = profile.rows[0];
    const notifications: any[] = [];
    for (const application of applications) {
      const listing = listings.find(
        (item) => String(item._id) === String(application.opportunityId),
      );
      notifications.push({
        id: `application:${String(application._id)}`,
        type: "new_application",
        title: "New application received",
        message: `A seeker applied to ${listing?.title ?? "an opportunity"}.`,
        opportunityId: String(application.opportunityId),
        createdAt: application.createdAt ?? application.updatedAt,
        read: false,
      });
    }
    const now = new Date();
    for (const listing of listings) {
      const deadline = listing.deadline ? new Date(listing.deadline) : null;
      if (
        deadline &&
        deadline >= now &&
        deadline <= new Date(now.getTime() + 7 * 86400000)
      )
        notifications.push({
          id: `deadline:${String(listing._id)}`,
          type: "listing_deadline",
          title: "Opportunity deadline approaching",
          message: `${listing.title} is due ${deadline.toLocaleDateString()}.`,
          opportunityId: String(listing._id),
          createdAt: deadline,
          read: false,
        });
    }
    if (org)
      notifications.push({
        id: `verification:${org.verification_status}:${org.review_note ?? ""}`,
        type: "verification_update",
        title: `Organization ${org.verification_status.replaceAll("_", " ")}`,
        message:
          org.review_note ??
          `Your organization verification status is ${org.verification_status}.`,
        createdAt: new Date(),
        read: false,
      });
    const reads = db.collection("organization_notification_reads");
    const readRows = await reads
      .find({ organizationPgId: organization.id })
      .toArray();
    const readIds = new Set(
      readRows.map((row: any) => String(row.notificationId)),
    );
    const items = notifications
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .map((item) => ({
        ...item,
        read: readIds.has(item.id),
        createdAt: new Date(item.createdAt).toISOString(),
      }))
      .slice(0, 60);
    res.json({
      notifications: items,
      unreadCount: items.filter((item) => !item.read).length,
    });
  } catch (error: any) {
    res.status(500).json({
      error: "Failed to load organization notifications",
      detail: error.message,
    });
  }
});

router.patch("/notifications/:notificationId/read", async (req, res) => {
  try {
    const organization = (req as any).organization as { id: string };
    const db = await getMongoDatabase();
    await db.collection("organization_notification_reads").updateOne(
      {
        organizationPgId: organization.id,
        notificationId: req.params.notificationId,
      },
      {
        $set: {
          organizationPgId: organization.id,
          notificationId: req.params.notificationId,
          readAt: new Date(),
        },
      },
      { upsert: true },
    );
    res.json({ read: true });
  } catch (error: any) {
    res.status(500).json({
      error: "Failed to mark notification read",
      detail: error.message,
    });
  }
});

router.patch("/notifications/read", async (req, res) => {
  try {
    const organization = (req as any).organization as { id: string };
    const db = await getMongoDatabase();
    if (!pgPool) return res.status(503).json({ error: "Database unavailable" });
    const opportunities = await opportunityModel(db);
    const listings = await opportunities
      .find({ organizationPgId: organization.id })
      .toArray();
    const listingIds = listings.map((listing) => String(listing._id));
    const applications = listingIds.length
      ? await db
          .collection("seeker_applications")
          .find({ opportunityId: { $in: listingIds } })
          .project({ _id: 1 })
          .toArray()
      : [];
    const profile = await pgPool.query<{
      verification_status: string;
      review_note: string | null;
    }>(
      "SELECT verification_status,review_note FROM organizations WHERE id=$1",
      [organization.id],
    );
    const ids = [
      ...applications.map(
        (application) => `application:${String(application._id)}`,
      ),
      ...listings
        .filter((listing) => {
          const deadline = listing.deadline ? new Date(listing.deadline) : null;
          const now = new Date();
          return (
            deadline &&
            deadline >= now &&
            deadline <= new Date(now.getTime() + 7 * 86400000)
          );
        })
        .map((listing) => `deadline:${String(listing._id)}`),
      ...(profile.rows[0]
        ? [
            `verification:${profile.rows[0].verification_status}:${profile.rows[0].review_note ?? ""}`,
          ]
        : []),
    ];
    if (ids.length)
      await db.collection("organization_notification_reads").bulkWrite(
        [...new Set(ids)].map((notificationId) => ({
          updateOne: {
            filter: { organizationPgId: organization.id, notificationId },
            update: {
              $set: {
                organizationPgId: organization.id,
                notificationId,
                readAt: new Date(),
              },
            },
            upsert: true,
          },
        })),
      );
    res.json({ markedRead: new Set(ids).size });
  } catch (error: any) {
    res.status(500).json({
      error: "Failed to mark organization notifications read",
      detail: error.message,
    });
  }
});

router.post("/assistant", async (req, res) => {
  const parsed = z
    .object({ message: z.string().trim().min(1).max(4000) })
    .safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: "A message is required" });
  if (!env.GEMINI_API_KEY)
    return res.status(503).json({
      error:
        "Talent assistant is not configured. Set GEMINI_API_KEY on the server.",
    });
  try {
    const organization = (req as any).organization as {
      id: string;
      name: string;
    };
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const listings = await opportunities
      .find({ organizationPgId: organization.id })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    const ids = listings.map((listing) => String(listing._id));
    const applications = ids.length
      ? await db
          .collection("seeker_applications")
          .find({ opportunityId: { $in: ids } })
          .sort({ updatedAt: -1 })
          .limit(100)
          .toArray()
      : [];
    const seekerIds = [
      ...new Set(
        applications
          .map((application: any) => String(application.seekerPgId))
          .filter(Boolean),
      ),
    ];
    const profiles = seekerIds.length
      ? await db
          .collection("seeker_profiles")
          .find({ seekerPgId: { $in: seekerIds } })
          .toArray()
      : [];
    const profileById = new Map(
      profiles.map((profile: any) => [String(profile.seekerPgId), profile]),
    );
    const applicantContext = applications.map((application: any) => {
      const profile: any =
        profileById.get(String(application.seekerPgId)) ?? {};
      const listing: any = listings.find(
        (item) => String(item._id) === String(application.opportunityId),
      );
      const skills = (profile.skillEntries ?? profile.skills ?? [])
        .map((skill: any) => (typeof skill === "string" ? skill : skill?.name))
        .filter(Boolean);
      const required = listing?.eligibility?.requiredSkills ?? [];
      const matched = required.filter((skill: string) =>
        skills
          .map((value: string) => value.toLowerCase())
          .includes(skill.toLowerCase()),
      );
      const missing = required.filter(
        (skill: string) =>
          !skills
            .map((value: string) => value.toLowerCase())
            .includes(skill.toLowerCase()),
      );
      const matchScore = required.length
        ? Math.round((matched.length / required.length) * 100)
        : skills.length
          ? 75
          : 40;
      return {
        applicantId: String(application.seekerPgId),
        name: profile.fullName ?? null,
        headline: profile.professionalHeadline ?? null,
        location: profile.location ?? profile.country ?? null,
        skills,
        matchedSkills: matched,
        missingSkills: missing,
        matchScore,
        status: application.status ?? null,
        opportunityId: String(application.opportunityId),
        opportunityTitle: listing?.title ?? null,
      };
    });
    const context = {
      organization: { id: organization.id, name: organization.name },
      opportunities: listings.map((listing) => ({
        id: String(listing._id),
        title: listing.title,
        category: listing.category,
        location: listing.location,
        workMode: listing.workMode ?? null,
        deadline: listing.deadline ?? null,
        description: listing.description,
        requiredSkills: listing.eligibility?.requiredSkills ?? [],
        status: listing.status,
        originalUrl: listing.originalUrl ?? null,
      })),
      applicants: applicantContext,
    };
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const systemPrompt = `You are TrueStep's Talent Acquisition Assistant for organization ${organization.name}. Use ONLY the supplied JSON context. Never invent candidate names, credentials, match scores, application statuses, opportunity details, or employer facts. If data is missing, say it is unavailable. Rank candidates only from their supplied skills and match data. Provide clean Markdown and concise interview or listing advice. Context JSON:\n${JSON.stringify(context)}\n\nOrganization request:\n${parsed.data.message}`;
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: parsed.data.message }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
      },
      {
        headers: {
          "x-goog-api-key": env.GEMINI_API_KEY,
          "content-type": "application/json",
        },
        timeout: 90000,
      },
    );
    const reply = response.data?.candidates?.[0]?.content?.parts
      ?.map((part: any) => part.text ?? "")
      .join("\n")
      .trim();
    if (!reply)
      return res
        .status(502)
        .json({ error: "Talent assistant returned no response" });
    res.json({
      reply,
      contextCounts: {
        opportunities: listings.length,
        applicants: applications.length,
      },
    });
  } catch (error: any) {
    res.status(502).json({
      error: "Talent assistant is temporarily unavailable",
      detail: error?.response?.data?.error?.message ?? error?.message,
    });
  }
});

export default router;
