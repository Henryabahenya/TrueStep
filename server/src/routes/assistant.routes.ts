import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { getMongoDatabase } from "../config/mongo.js";
import { assistantSessionModel } from "../models/mongo/AssistantSession.js";
import { AssistantServiceError, chatWithAssistant } from "../services/ai/assistantService.js";

const router = Router();
router.use(requireAuth);

router.post("/chat", async (req, res) => {
  const parsed = z
    .object({
      sessionId: z.string().optional(),
      opportunityId: z.string().optional(),
      message: z.string().trim().min(1),
      mode: z
        .enum([
          "discover",
          "eligibility",
          "cv_tailor",
          "cover_letter",
          "essay",
          "interview_prep",
        ])
        .default("discover"),
    })
    .safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({
      error: "Invalid assistant request",
      details: parsed.error.issues,
    });
  try {
    const result = await chatWithAssistant({
      userPgId: req.auth!.id,
      ...parsed.data,
    });
    res.json(result);
  } catch (error: any) {
    if (error instanceof AssistantServiceError) {
      console.error("Assistant route error:", error.message);
      return res.status(error.status).json({ error: error.message, detail: error.message });
    }
    console.error("Assistant route error:", error);
    return res.status(500).json({ error: "Assistant failed unexpectedly", detail: error?.message ?? "Unknown server error" });
  }
});

router.get("/sessions", async (req, res) => {
  try {
    const db = await getMongoDatabase();
    const sessions = await assistantSessionModel(db);
    const rows = await sessions
      .find({ userPgId: req.auth!.id })
      .sort({ updatedAt: -1 })
      .limit(50)
      .toArray();
    res.json({ sessions: rows });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to load sessions", detail: error.message });
  }
});

router.get("/sessions/:id", async (req, res) => {
  if (!ObjectId.isValid(req.params.id))
    return res.status(404).json({ error: "Session not found" });
  try {
    const db = await getMongoDatabase();
    const sessions = await assistantSessionModel(db);
    const session = await sessions.findOne({
      _id: new ObjectId(req.params.id),
      userPgId: req.auth!.id,
    });
    if (!session) return res.status(404).json({ error: "Session not found" });
    res.json({ session });
  } catch (error: any) {
    res
      .status(500)
      .json({ error: "Failed to load session", detail: error.message });
  }
});

export default router;
