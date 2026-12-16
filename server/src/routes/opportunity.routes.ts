import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getMongoDatabase } from "../config/mongo.js";
import { opportunityModel } from "../models/mongo/opportunity.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  evaluateEligibility,
  findSkillGapBridge,
} from "../services/ai/matchingEngine.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const filter: Record<string, unknown> = { status: "published" };
    const keyword =
      typeof req.query.keyword === "string"
        ? req.query.keyword.trim()
        : typeof req.query.search === "string"
          ? req.query.search.trim()
          : "";
    if (keyword) filter.$text = { $search: keyword };
    if (typeof req.query.category === "string")
      filter.category = req.query.category;
    if (typeof req.query.country === "string")
      filter["location.country"] = req.query.country;
    if (req.query.remote === "true") filter["location.isRemote"] = true;
    if (typeof req.query.education === "string")
      filter["eligibility.minEducation"] = req.query.education;
    if (req.query.paid === "true") filter["financials.isPaid"] = true;
    if (req.query.free === "true") filter["financials.isPaid"] = false;
    if (req.query.upcoming === "true") filter.deadline = { $gte: new Date() };
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const rows = await opportunities
      .find(filter)
      .sort({ deadline: 1, createdAt: -1 })
      .limit(limit)
      .toArray();
    res.json({ opportunities: rows });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to list opportunities", detail: error.message });
  }
});

router.get("/stats/categories", async (_req, res) => {
  try {
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const categories = await opportunities
      .aggregate([
        { $match: { status: "published" } },
        { $group: { _id: "$category", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ])
      .toArray();
    res.json({ categories });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to load category stats", detail: error.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const id = typeof req.params.id === "string" ? req.params.id : "";
    if (!ObjectId.isValid(id))
      return res.status(404).json({ error: "Opportunity not found" });
    const db = await getMongoDatabase();
    const opportunities = await opportunityModel(db);
    const opportunity = await opportunities.findOne({
      _id: new ObjectId(id),
      status: "published",
    });
    if (!opportunity)
      return res.status(404).json({ error: "Opportunity not found" });
    res.json({ opportunity });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to load opportunity", detail: error.message });
  }
});

router.get(
  "/:id/eligibility",
  requireAuth,
  requireRole("seeker"),
  async (req, res) => {
    try {
      const id = typeof req.params.id === "string" ? req.params.id : "";
      if (!ObjectId.isValid(id))
        return res.status(404).json({ error: "Opportunity not found" });
      const db = await getMongoDatabase();
      const opportunities = await opportunityModel(db);
      const opportunity = await opportunities.findOne({
        _id: new ObjectId(id),
        status: "published",
      });
      if (!opportunity)
        return res.status(404).json({ error: "Opportunity not found" });
      const profile = await db
        .collection("seeker_profiles")
        .findOne({ seekerPgId: req.auth!.id });
      const eligibility = evaluateEligibility(profile ?? {}, opportunity);
      const skillGapCourses = await findSkillGapBridge(
        eligibility.missingSkills,
        opportunity.category,
      );
      res.json({ eligibility, skillGapCourses });
    } catch (error: any) {
      res
        .status(500)
        .json({ error: "Failed to assess eligibility", detail: error.message });
    }
  },
);

export default router;
