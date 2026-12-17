import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getMongoDatabase } from "../config/mongo.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { opportunityModel } from "../models/mongo/opportunity.js";

const router = Router();
router.use(requireAuth, requireRole("seeker"));

async function collections() {
  const db = await getMongoDatabase();
  return {
    opportunities: await opportunityModel(db),
    profiles: db.collection("seeker_profiles"),
    saved: db.collection("seeker_saved"),
    applications: db.collection("seeker_applications"),
    notifications: db.collection("seeker_notification_reads"),
    recentlyViewed: db.collection("seeker_recently_viewed"),
  };
}

function createOpportunityHash(opportunity: any) {
  return Buffer.from(
    JSON.stringify({
      title: opportunity.title,
      description: opportunity.description,
      deadline: opportunity.deadline,
      category: opportunity.category,
      organizationName: opportunity.organizationName,
    }),
  ).toString("base64");
}

function recommendationScore(profile: any, opportunity: any) {
  let score = 0;
  const preferredCategories = Array.isArray(profile?.preferredCategories)
    ? profile.preferredCategories
    : [];
  const interests = Array.isArray(profile?.interests) ? profile.interests : [];
  const skills = Array.isArray(profile?.skills) ? profile.skills : [];
  const requiredSkills = Array.isArray(opportunity?.eligibility?.requiredSkills)
    ? opportunity.eligibility.requiredSkills
    : [];
  if (preferredCategories.includes(opportunity.category)) score += 6;
  if (profile?.country && opportunity.location?.country === profile.country)
    score += 3;
  if (
    profile?.educationLevel &&
    opportunity.eligibility?.minEducation === profile.educationLevel
  )
    score += 2;
  const profileSkills = new Set(
    skills
      .map((value: unknown) =>
        typeof value === "string"
          ? value
          : value && typeof value === "object" && "name" in value
            ? String((value as { name?: unknown }).name ?? "")
            : "",
      )
      .filter(Boolean)
      .map((value: string) => value.toLowerCase()),
  );
  for (const skill of requiredSkills) {
    if (profileSkills.has(String(skill).toLowerCase())) score += 2;
  }
  if (interests.includes(opportunity.category)) score += 2;
  return score;
}

router.get("/dashboard", async (req, res) => {
  try {
    const c = await collections();
    const seekerId = req.auth!.id;
    console.info("TrueStep seeker dashboard", {
      id: seekerId,
      role: req.auth!.role,
    });
    const now = new Date();
    const profile = await c.profiles.findOne({ seekerPgId: seekerId });
    const pool = await c.opportunities
      .find({ status: "published" })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray();
    const recommended = profile
      ? pool
          .map((opportunity) => ({
            opportunity,
            score: recommendationScore(profile, opportunity),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 6)
          .map((item) => item.opportunity)
      : pool.slice(0, 6);
    const [newCount, latest, deadlines, savedCount, inProgress] =
      await Promise.all([
        c.opportunities.countDocuments({
          status: "published",
          createdAt: { $gte: new Date(now.getTime() - 7 * 86400000) },
        }),
        c.opportunities
          .find({ status: "published" })
          .sort({ createdAt: -1 })
          .limit(8)
          .toArray(),
        c.opportunities
          .find({ status: "published", deadline: { $gte: now } })
          .sort({ deadline: 1 })
          .limit(5)
          .toArray(),
        c.saved.countDocuments({ seekerPgId: seekerId }),
        c.applications.countDocuments({
          seekerPgId: seekerId,
          status: { $in: ["interested", "in_progress", "submitted"] },
        }),
      ]);
    res.json({
      stats: {
        newOpportunities: newCount,
        recommended: recommended.length,
        saved: savedCount,
        applicationsInProgress: inProgress,
      },
      recommended,
      latest,
      upcomingDeadlines: deadlines,
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to load dashboard", detail: error.message });
  }
});

router.get("/profile", async (req, res) => {
  try {
    const c = await collections();
    const profile = await c.profiles.findOne({ seekerPgId: req.auth!.id });
    res.json({
      profile: profile ?? null,
      completionScore:
        profile?.profileCompletion ?? profile?.completionScore ?? 0,
      profileCompletion:
        profile?.profileCompletion ?? profile?.completionScore ?? 0,
      skillGaps: Array.isArray(profile?.skillEntries)
        ? profile.skillEntries
            .filter((skill: any) => skill?.proficiency === "Beginner")
            .map((skill: any) => skill.name)
        : [],
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to load profile", detail: error.message });
  }
});

router.put("/profile", async (req, res) => {
  const skillSchema = z.object({
    name: z.string().trim().min(1).max(80),
    proficiency: z.enum(["Beginner", "Intermediate", "Advanced"]),
  });
  const educationSchema = z.object({
    id: z.string().optional(),
    institution: z.string().trim().min(1).max(180),
    qualification: z.string().trim().min(1).max(180),
    field: z.string().trim().min(1).max(180),
    year: z.string().trim().max(20).optional(),
    inProgress: z.boolean().optional(),
  });
  const certificationSchema = z.object({
    id: z.string().optional(),
    name: z.string().trim().min(1).max(180),
    organization: z.string().trim().min(1).max(180),
    year: z.string().trim().max(20).optional(),
    credentialUrl: z.string().url().or(z.literal("")).optional(),
  });
  const experienceSchema = z.object({
    id: z.string().optional(),
    role: z.string().trim().min(1).max(180),
    organization: z.string().trim().min(1).max(180),
    period: z.string().trim().min(1).max(100),
    summary: z.string().trim().max(3000).optional(),
  });
  const languageSchema = z.object({
    name: z.string().trim().min(1).max(80),
    proficiency: z.enum(["Beginner", "Intermediate", "Advanced", "Native"]),
  });
  const parsed = z
    .object({
      fullName: z.string().trim().max(180).optional(),
      professionalHeadline: z.string().trim().max(180).optional(),
      country: z.string().trim().max(120).optional(),
      location: z.string().trim().max(180).optional(),
      phone: z.string().trim().max(40).optional(),
      bio: z.string().trim().max(3000).optional(),
      links: z
        .object({
          github: z.string().url().or(z.literal("")).optional(),
          linkedin: z.string().url().or(z.literal("")).optional(),
          portfolio: z.string().url().or(z.literal("")).optional(),
        })
        .optional(),
      avatarUrl: z.string().or(z.literal("")).optional(),
      educationLevel: z.string().optional(),
      qualifications: z.array(z.string()).optional(),
      interests: z.array(z.string()).optional(),
      preferredCategories: z.array(z.string()).optional(),
      skills: z.union([z.array(z.string()), z.array(skillSchema)]).optional(),
      skillEntries: z.array(skillSchema).optional(),
      education: z.array(educationSchema).optional(),
      certifications: z.array(certificationSchema).optional(),
      experience: z.array(experienceSchema).optional(),
      languages: z
        .union([z.array(z.string()), z.array(languageSchema)])
        .optional(),
      languageEntries: z.array(languageSchema).optional(),
    })
    .passthrough()
    .safeParse(req.body);
  if (!parsed.success)
    return res
      .status(400)
      .json({ error: "Invalid profile", details: parsed.error.issues });
  try {
    const c = await collections();
    const existing = await c.profiles.findOne({ seekerPgId: req.auth!.id });
    const fields = parsed.data;
    const skillEntries =
      fields.skillEntries ??
      (Array.isArray(fields.skills)
        ? fields.skills.map((skill) =>
            typeof skill === "string"
              ? { name: skill, proficiency: "Intermediate" as const }
              : skill,
          )
        : []);
    const languageEntries =
      fields.languageEntries ??
      (Array.isArray(fields.languages)
        ? fields.languages.map((language) =>
            typeof language === "string"
              ? { name: language, proficiency: "Intermediate" as const }
              : language,
          )
        : []);
    const educationEntries = fields.education ?? [];
    const certifications = fields.certifications ?? [];
    const experience = fields.experience ?? [];
    const merged = {
      ...existing,
      ...fields,
      seekerPgId: req.auth!.id,
      skillEntries,
      skills: skillEntries.map((skill) => skill.name),
      languageEntries,
      languages: languageEntries.map((language) => language.name),
      education: educationEntries,
      certifications,
      experience,
    };

    const completionChecks = [
      Boolean(merged.fullName),
      Boolean(merged.professionalHeadline),
      Boolean(merged.country || merged.location),
      Boolean(merged.phone),
      Boolean(merged.bio),
      educationEntries.length > 0,
      skillEntries.length > 0,
      experience.length > 0 || certifications.length > 0,
    ];
    const completionScore = Math.round(
      (completionChecks.filter(Boolean).length / 8) * 100,
    );
    await c.profiles.updateOne(
      { seekerPgId: req.auth!.id },
      {
        $set: {
          ...merged,
          completionScore,
          profileCompletion: completionScore,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true },
    );
    const profile = await c.profiles.findOne({ seekerPgId: req.auth!.id });
    res.json({ profile, completionScore, profileCompletion: completionScore });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to update profile", detail: error.message });
  }
});

router.post("/saved/:opportunityId", async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.opportunityId))
      return res.status(404).json({ error: "Opportunity not found" });
    const c = await collections();
    const opportunity = await c.opportunities.findOne({
      _id: new ObjectId(req.params.opportunityId),
      status: "published",
    });
    if (!opportunity)
      return res.status(404).json({ error: "Opportunity not found" });
    const hash = createOpportunityHash(opportunity);
    await c.saved.updateOne(
      { seekerPgId: req.auth!.id, opportunityId: req.params.opportunityId },
      {
        $set: {
          seekerPgId: req.auth!.id,
          opportunityId: req.params.opportunityId,
          last_seen_hash: hash,
          lastSeenHash: hash,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true },
    );
    res.status(201).json({ saved: true });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to save opportunity", detail: error.message });
  }
});

router.delete("/saved/:opportunityId", async (req, res) => {
  const c = await collections();
  await c.saved.deleteOne({
    seekerPgId: req.auth!.id,
    opportunityId: req.params.opportunityId,
  });
  res.json({ saved: false });
});

router.get("/saved", async (req, res) => {
  const c = await collections();
  const saved = await c.saved
    .find({ seekerPgId: req.auth!.id })
    .sort({ updatedAt: -1 })
    .toArray();
  const ids = saved
    .map((row) => row.opportunityId as string)
    .filter(ObjectId.isValid)
    .map((id) => new ObjectId(id));
  const opportunities = ids.length
    ? await c.opportunities.find({ _id: { $in: ids } }).toArray()
    : [];
  res.json({ saved: opportunities });
});

router.post("/applications/:opportunityId", async (req, res) => {
  if (!ObjectId.isValid(req.params.opportunityId))
    return res.status(404).json({ error: "Opportunity not found" });
  const c = await collections();
  const status = z
    .enum(["in_progress", "submitted", "interview", "offer", "rejected"])
    .safeParse(req.body?.status ?? "in_progress");
  if (!status.success)
    return res.status(400).json({ error: "Invalid application status" });
  const opportunity = await c.opportunities.findOne({
    _id: new ObjectId(req.params.opportunityId),
    status: "published",
  });
  if (!opportunity)
    return res.status(404).json({ error: "Opportunity not found" });
  await c.applications.updateOne(
    { seekerPgId: req.auth!.id, opportunityId: req.params.opportunityId },
    {
      $set: {
        status: status.data,
        notes: typeof req.body?.notes === "string" ? req.body.notes : "",
        updatedAt: new Date(),
      },
      $setOnInsert: {
        seekerPgId: req.auth!.id,
        opportunityId: req.params.opportunityId,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
  res.status(201).json({
    application: await c.applications.findOne({
      seekerPgId: req.auth!.id,
      opportunityId: req.params.opportunityId,
    }),
  });
});

router.patch("/applications/:opportunityId", async (req, res) => {
  const status = z
    .enum(["in_progress", "submitted", "interview", "offer", "rejected"])
    .optional()
    .safeParse(req.body?.status);
  const notes =
    typeof req.body?.notes === "string" ? req.body.notes : undefined;
  if (!status.success)
    return res.status(400).json({ error: "Invalid application status" });
  const c = await collections();
  const update: Record<string, unknown> = { updatedAt: new Date() };
  if (status.data) update.status = status.data;
  if (notes !== undefined) update.notes = notes;
  const result = await c.applications.findOneAndUpdate(
    { seekerPgId: req.auth!.id, opportunityId: req.params.opportunityId },
    { $set: update },
    { returnDocument: "after" },
  );
  if (!result) return res.status(404).json({ error: "Application not found" });
  res.json({ application: result });
});

router.get("/applications", async (req, res) => {
  const c = await collections();
  const rows = await c.applications
    .find({ seekerPgId: req.auth!.id })
    .sort({ updatedAt: -1 })
    .toArray();
  const opportunityIds = rows
    .map((row) => row.opportunityId as string)
    .filter(ObjectId.isValid)
    .map((id) => new ObjectId(id));
  const opportunities = opportunityIds.length
    ? await c.opportunities.find({ _id: { $in: opportunityIds } }).toArray()
    : [];
  const byId = new Map(opportunities.map((item) => [String(item._id), item]));
  const applications = rows
    .map((application) => ({
      ...application,
      status:
        application.status === "interested"
          ? "in_progress"
          : application.status === "completed"
            ? "offer"
            : application.status === "unsuccessful"
              ? "rejected"
              : application.status,
      opportunity: byId.get(String(application.opportunityId)) ?? null,
    }))
    .filter((application) => application.opportunity);
  res.json({ applications });
});

router.delete("/applications/:opportunityId", async (req, res) => {
  const c = await collections();
  const result = await c.applications.deleteOne({
    seekerPgId: req.auth!.id,
    opportunityId: req.params.opportunityId,
  });
  if (!result.deletedCount)
    return res.status(404).json({ error: "Application not found" });
  res.json({ removed: true });
});

router.get("/notifications", async (req, res) => {
  try {
    const c = await collections();
    const seekerPgId = req.auth!.id;
    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 86400000);
    const [tracked, recent, applications, reads] = await Promise.all([
      c.applications
        .find({ seekerPgId })
        .sort({ updatedAt: -1 })
        .limit(100)
        .toArray(),
      c.opportunities
        .find({
          status: "published",
          createdAt: { $gte: new Date(now.getTime() - 7 * 86400000) },
        })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      c.applications.find({ seekerPgId }).toArray(),
      c.notifications.find({ seekerPgId }).toArray(),
    ]);
    const trackedSaved = await c.saved
      .find({ seekerPgId })
      .sort({ updatedAt: -1 })
      .limit(100)
      .toArray();
    const opportunityIds = [
      ...new Set(
        [...tracked, ...trackedSaved]
          .map((row) => String(row.opportunityId))
          .filter(ObjectId.isValid),
      ),
    ].map((id) => new ObjectId(id));
    const trackedOpportunities = opportunityIds.length
      ? await c.opportunities.find({ _id: { $in: opportunityIds } }).toArray()
      : [];
    const opportunityById = new Map(
      trackedOpportunities.map((item) => [String(item._id), item]),
    );
    const notifications: Array<{
      id: string;
      type: string;
      title: string;
      message: string;
      opportunityId: string;
      createdAt: Date | string;
      action: "applications" | "opportunity";
    }> = [];
    const deadlineIds = new Set<string>();
    for (const application of tracked) {
      const opportunity = opportunityById.get(
        String(application.opportunityId),
      );
      const deadline = opportunity?.deadline
        ? new Date(opportunity.deadline)
        : null;
      if (opportunity && deadline && deadline >= now && deadline <= weekAhead) {
        deadlineIds.add(String(opportunity._id));
        notifications.push({
          id: `deadline:${String(opportunity._id)}`,
          type: "deadline",
          title: "Application deadline approaching",
          message: `${opportunity.title} is due ${deadline.toLocaleDateString()}.`,
          opportunityId: String(opportunity._id),
          createdAt: application.updatedAt ?? application.createdAt,
          action: "applications",
        });
      }
      const updatedAt = application.updatedAt
        ? new Date(application.updatedAt)
        : null;
      if (
        opportunity &&
        updatedAt &&
        application.status !== "in_progress" &&
        application.status !== "interested" &&
        updatedAt >= new Date(now.getTime() - 7 * 86400000)
      ) {
        notifications.push({
          id: `application:${String(opportunity._id)}:${updatedAt.getTime()}`,
          type: "application_update",
          title: "Application status updated",
          message: `${opportunity.title}: ${String(application.status).replaceAll("_", " ")}.`,
          opportunityId: String(opportunity._id),
          createdAt: updatedAt,
          action: "applications",
        });
      }
    }
    for (const savedItem of trackedSaved) {
      const opportunity = opportunityById.get(String(savedItem.opportunityId));
      const deadline = opportunity?.deadline
        ? new Date(opportunity.deadline)
        : null;
      if (
        opportunity &&
        deadline &&
        deadline >= now &&
        deadline <= weekAhead &&
        !deadlineIds.has(String(opportunity._id))
      ) {
        notifications.push({
          id: `deadline:${String(opportunity._id)}`,
          type: "deadline",
          title: "Saved opportunity deadline approaching",
          message: `${opportunity.title} is due ${deadline.toLocaleDateString()}.`,
          opportunityId: String(opportunity._id),
          createdAt: savedItem.updatedAt ?? savedItem.createdAt,
          action: "opportunity",
        });
      }
    }
    const appliedIds = new Set(
      applications.map((application) => String(application.opportunityId)),
    );
    for (const opportunity of recent) {
      if (appliedIds.has(String(opportunity._id))) continue;
      notifications.push({
        id: `match:${String(opportunity._id)}`,
        type: "new_match",
        title: "New opportunity match",
        message: `${opportunity.title} from ${opportunity.organizationName}.`,
        opportunityId: String(opportunity._id),
        createdAt: opportunity.createdAt,
        action: "opportunity",
      });
    }
    const readIds = new Set(reads.map((row) => String(row.notificationId)));
    const items = [...notifications]
      .sort(
        (a, b) =>
          new Date(String(b.createdAt)).getTime() -
          new Date(String(a.createdAt)).getTime(),
      )
      .map((notification) => ({
        ...notification,
        read: readIds.has(notification.id),
      }))
      .slice(0, 30);
    res.json({
      notifications: items,
      unreadCount: items.filter((item) => !item.read).length,
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to load notifications", detail: error.message });
  }
});

router.patch("/notifications/read", async (req, res) => {
  const c = await collections();
  const seekerPgId = req.auth!.id;
  const [applications, saved, recent] = await Promise.all([
    c.applications.find({ seekerPgId }).toArray(),
    c.saved.find({ seekerPgId }).toArray(),
    c.opportunities
      .find({
        status: "published",
        createdAt: { $gte: new Date(Date.now() - 7 * 86400000) },
      })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray(),
  ]);
  const ids = [
    ...new Set(
      [...applications, ...saved].map((row) => String(row.opportunityId)),
    ),
  ];
  const opportunities = ids.filter(ObjectId.isValid).length
    ? await c.opportunities
        .find({
          _id: {
            $in: ids.filter(ObjectId.isValid).map((id) => new ObjectId(id)),
          },
        })
        .toArray()
    : [];
  const notifications = [
    ...recent.map((opportunity) => `match:${String(opportunity._id)}`),
    ...opportunities.map((opportunity) => `match:${String(opportunity._id)}`),
    ...opportunities.map(
      (opportunity) => `deadline:${String(opportunity._id)}`,
    ),
    ...applications.flatMap((application) =>
      application.updatedAt
        ? [
            `application:${String(application.opportunityId)}:${new Date(application.updatedAt).getTime()}`,
          ]
        : [],
    ),
  ];
  if (notifications.length) {
    await c.notifications.bulkWrite(
      [...new Set(notifications)].map((notificationId) => ({
        updateOne: {
          filter: { seekerPgId, notificationId },
          update: { $set: { seekerPgId, notificationId, readAt: new Date() } },
          upsert: true,
        },
      })),
    );
  }
  res.json({ markedRead: notifications.length });
});

router.patch("/notifications/:notificationId/read", async (req, res) => {
  const c = await collections();
  await c.notifications.updateOne(
    { seekerPgId: req.auth!.id, notificationId: req.params.notificationId },
    {
      $set: {
        seekerPgId: req.auth!.id,
        notificationId: req.params.notificationId,
        readAt: new Date(),
      },
    },
    { upsert: true },
  );
  res.json({ read: true });
});

export default router;
