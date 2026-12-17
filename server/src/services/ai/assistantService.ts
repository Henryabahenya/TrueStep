import axios from "axios";
import { ObjectId } from "mongodb";
import { env } from "../../config/env.js";
import { getMongoDatabase } from "../../config/mongo.js";
import { opportunityModel } from "../../models/mongo/opportunity.js";
import { assistantSessionModel } from "../../models/mongo/AssistantSession.js";

export type AssistantMode =
  | "discover"
  | "eligibility"
  | "cv_tailor"
  | "cover_letter"
  | "essay"
  | "interview_prep";

export class AssistantServiceError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "AssistantServiceError";
    this.status = status;
  }
}

export async function chatWithAssistant(input: {
  userPgId: string;
  message: string;
  sessionId?: string;
  opportunityId?: string;
  mode: AssistantMode;
}) {
  const db = await getMongoDatabase();
  const opportunities = await opportunityModel(db);
  const profiles = db.collection("seeker_profiles");
  const applications = db.collection("seeker_applications");
  const saved = db.collection("seeker_saved");
  const sessions = await assistantSessionModel(db);
  const profile = await profiles.findOne({ seekerPgId: input.userPgId });

  const [matches, target, savedRows, applicationRows] = await Promise.all([
    opportunities
      .find({ status: "published" })
      .sort({ createdAt: -1 })
      .limit(8)
      .toArray(),
    input.opportunityId && ObjectId.isValid(input.opportunityId)
      ? opportunities.findOne({
          _id: new ObjectId(input.opportunityId),
          status: "published",
        })
      : null,
    saved
      .find({ seekerPgId: input.userPgId })
      .sort({ updatedAt: -1 })
      .limit(8)
      .toArray(),
    applications
      .find({ seekerPgId: input.userPgId })
      .sort({ updatedAt: -1 })
      .limit(8)
      .toArray(),
  ]);

  const savedIds = savedRows
    .map((row: any) => String(row.opportunityId))
    .filter(ObjectId.isValid);
  const applicationIds = applicationRows
    .map((row: any) => String(row.opportunityId))
    .filter(ObjectId.isValid);
  const [savedOpportunities, applicationOpportunities] = await Promise.all([
    savedIds.length
      ? opportunities
          .find({ _id: { $in: savedIds.map((id) => new ObjectId(id)) } })
          .toArray()
      : [],
    applicationIds.length
      ? opportunities
          .find({ _id: { $in: applicationIds.map((id) => new ObjectId(id)) } })
          .toArray()
      : [],
  ]);

  const groundedListings = (
    target
      ? [
          target,
          ...matches.filter((row) => String(row._id) !== String(target._id)),
        ]
      : [
          ...new Map(
            [
              ...applicationOpportunities,
              ...savedOpportunities,
              ...matches,
            ].map((row) => [String(row._id), row]),
          ).values(),
        ]
  ).slice(0, 8);

  const normalizeProfile = (row: any) =>
    row
      ? {
          name: row.fullName ?? null,
          headline: row.professionalHeadline ?? null,
          location: row.location ?? row.country ?? null,
          skills:
            row.skills ??
            row.skillEntries
              ?.map((skill: any) =>
                typeof skill === "string" ? skill : skill?.name,
              )
              .filter(Boolean) ??
            [],
          education:
            row.education ??
            (row.educationLevel
              ? [
                  {
                    level: row.educationLevel,
                    qualifications: row.qualifications ?? [],
                  },
                ]
              : []),
          certifications: row.certifications ?? [],
          experience: row.experience ?? [],
          languages:
            row.languages ??
            row.languageEntries
              ?.map((language: any) =>
                typeof language === "string" ? language : language?.name,
              )
              .filter(Boolean) ??
            [],
        }
      : null;

  const context = {
    seeker: normalizeProfile(profile),
    targetOpportunity: target
      ? {
          id: String(target._id),
          title: target.title,
          organizationName: target.organizationName,
          category: target.category,
          location: target.location,
          deadline: target.deadline ?? null,
          description: target.description,
          eligibility: target.eligibility,
          financials: target.financials,
          applicationSteps: target.applicationSteps ?? [],
          originalUrl: target.originalUrl ?? null,
          verificationBadge: target.verificationBadge ?? false,
        }
      : null,
    savedOpportunities: savedOpportunities.map((row) => ({
      id: String(row._id),
      title: row.title,
      organizationName: row.organizationName,
      category: row.category,
      description: row.description,
      deadline: row.deadline ?? null,
      eligibility: row.eligibility ?? null,
    })),
    applicationOpportunities: applicationOpportunities.map((row) => ({
      id: String(row._id),
      title: row.title,
      organizationName: row.organizationName,
      category: row.category,
      description: row.description,
      deadline: row.deadline ?? null,
      eligibility: row.eligibility ?? null,
      status:
        applicationRows.find(
          (item: any) => String(item.opportunityId) === String(row._id),
        )?.status ?? null,
    })),
    recommendedOrPublishedOpportunities: groundedListings.map((row) => ({
      id: String(row._id),
      title: row.title,
      organizationName: row.organizationName,
      category: row.category,
      description: row.description,
      location: row.location,
      deadline: row.deadline ?? null,
      eligibility: row.eligibility ?? null,
      originalUrl: row.originalUrl ?? null,
    })),
  };

  let session;
  if (input.sessionId && ObjectId.isValid(input.sessionId)) {
    session = await sessions.findOne({
      _id: new ObjectId(input.sessionId),
      userPgId: input.userPgId,
    });
  }
  if (!session) {
    const now = new Date();
    const result = await sessions.insertOne({
      userPgId: input.userPgId,
      title: input.message.trim().slice(0, 60) || "Opportunity conversation",
      messages: [],
      createdAt: now,
      updatedAt: now,
    });
    session = await sessions.findOne({ _id: result.insertedId });
  }
  if (!session)
    throw new AssistantServiceError(
      "Failed to create or retrieve an assistant conversation",
      500,
    );

  const history = (session.messages ?? [])
    .slice(-12)
    .map(
      (message: any) =>
        `${message.role === "assistant" ? "Assistant" : "Seeker"}: ${message.content}`,
    )
    .join("\n");

  let reply: string;
  if (!env.GEMINI_API_KEY) {
    console.error("Assistant configuration error: GEMINI_API_KEY is missing");
    throw new AssistantServiceError(
      "AI assistant is not configured: GEMINI_API_KEY is missing. Add it to the server environment and restart.",
      503,
    );
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const modeInstructions: Record<AssistantMode, string> = {
    discover:
      "Recommend only opportunities present in the context. Explain concise fit and next steps.",
    eligibility:
      "Assess eligibility only from real profile credentials and real opportunity requirements. Show eligibility score/fit, matching strengths, skill gaps, and bridge steps.",
    cv_tailor:
      "Create a tailored CV guidance section or draft using only real experience, education, certifications, skills, and languages from the seeker profile.",
    cover_letter:
      "Write a concise tailored cover letter using only real seeker credentials and real opportunity details. Mark missing details rather than inventing them.",
    essay:
      "Draft practical response guidance without inventing achievements or credentials.",
    interview_prep:
      "Prepare realistic interview questions and talking points strictly grounded in real profile and opportunity information.",
  };
  const systemPrompt = `You are the TrueStep Opportunity Assistant.
Strict grounding rules:
- Use ONLY the seeker profile and opportunity data supplied in the JSON context.
- Never invent degrees, employers, job titles, certifications, skills, achievements, application results, or requirements.
- If a fact is missing, state that it is missing and suggest a clear next step.
- Keep answers concise and practical with Markdown bold headings and clean bullet lists.
- Mode: ${input.mode}. ${modeInstructions[input.mode]}
- For fit advice, use these sections when applicable: **Eligibility Score / Fit**, **Matching Strengths**, **Skill Gaps & Bridge Steps**, and **Tailored Draft**.

Context JSON:
${JSON.stringify(context)}

Recent conversation:
${history || "No previous turns."}

Seeker message:
${input.message}`;

  try {
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: input.message }] }],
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
    reply =
      response.data?.candidates?.[0]?.content?.parts
        ?.map((part: any) => part.text ?? "")
        .join("\n")
        .trim() || "";
    if (!reply) throw new Error("Gemini returned no generated text");
  } catch (error: any) {
    const status = error?.response?.status;
    const apiMessage =
      error?.response?.data?.error?.message ??
      error?.message ??
      "Unknown Gemini API error";
    console.error("Gemini assistant call failed", {
      model,
      status,
      error: apiMessage,
      data: error?.response?.data,
    });
    throw new AssistantServiceError(
      `AI provider request failed (${status ?? "network error"}) using model ${model}: ${apiMessage}`,
      status && status >= 400 && status < 500 ? 502 : 502,
    );
  }

  const referencedIds = groundedListings.map((row) => String(row._id));
  const now = new Date();
  const messages = [
    ...(session.messages ?? []),
    {
      role: "user" as const,
      content: input.message,
      referencedOpportunityIds: referencedIds,
      createdAt: now,
    },
    {
      role: "assistant" as const,
      content: reply,
      referencedOpportunityIds: referencedIds,
      createdAt: new Date(),
    },
  ].slice(-40);
  await sessions.updateOne(
    { _id: session._id },
    { $set: { title: session.title, messages, updatedAt: new Date() } },
  );
  const savedSession = await sessions.findOne({ _id: session._id });
  return {
    sessionId: String(savedSession!._id),
    reply,
    referencedOpportunities: groundedListings,
    title: savedSession!.title,
  };
}
