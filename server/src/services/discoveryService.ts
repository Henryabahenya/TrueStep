import axios from "axios";
import crypto from "node:crypto";
import { getMongoDatabase } from "../config/mongo.js";
import { env } from "../config/env.js";
import {
  opportunityModel,
  OPPORTUNITY_CATEGORIES,
} from "../models/mongo/opportunity.js";
import {
  extractOpportunities,
  type ExtractedOpportunity,
} from "./geminiClient.js";

export interface DiscoveryResult {
  sourcesChecked: number;
  duplicatesSkipped: number;
  extracted: number;
  inserted: number;
  suspicious: number;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function normalizeCategory(value?: string) {
  return (
    OPPORTUNITY_CATEGORIES.find(
      (category) => category.toLowerCase() === value?.toLowerCase(),
    ) ?? "Jobs"
  );
}

function fraudScreen(item: ExtractedOpportunity) {
  const text = `${item.title ?? ""} ${item.description ?? ""}`.toLowerCase();
  const reasons: string[] = [];
  let score = 0;
  if (
    item.hasApplicationFee ||
    /application fee|registration fee|processing fee|pay .*fee/.test(text)
  ) {
    score += 55;
    reasons.push("Application or registration fee requested");
  }
  if (
    /wire transfer|crypto|gift card|send money|pay upfront|deposit/.test(text)
  ) {
    score += 35;
    reasons.push("Potential advance-payment request");
  }
  if (
    /guaranteed income|guaranteed visa|no experience required|earn \$/.test(
      text,
    )
  ) {
    score += 20;
    reasons.push("Potentially unrealistic compensation or guarantee");
  }
  return { score: Math.min(100, score), reasons };
}

export async function runDiscovery(feedUrl?: string): Promise<DiscoveryResult> {
  const url = feedUrl ?? env.DISCOVERY_FEED_URL;
  if (!url) throw new Error("DISCOVERY_FEED_URL is not configured");

  const db = await getMongoDatabase();
  const opportunities = await opportunityModel(db);
  const sources = db.collection("source_registry");
  const response = await axios.get(url, {
    timeout: 30000,
    responseType: "text",
  });
  const payload =
    typeof response.data === "string"
      ? response.data
      : JSON.stringify(response.data);

  let preParsed: ExtractedOpportunity[] = [];
  let duplicatesSkipped = 0;
  try {
    const parsed = JSON.parse(payload);
    preParsed = (Array.isArray(parsed) ? parsed : (parsed.opportunities ?? []))
      .map((item: any) => ({
        title: item.title,
        organizationName: item.organizationName,
        category: item.category,
        originalUrl: item.originalUrl ?? item.url,
        country: item.country,
        isRemote: item.isRemote,
        isPaid: item.isPaid,
        hasApplicationFee: item.hasApplicationFee,
        deadline: item.deadline,
        description: item.description,
        applicationSteps: item.applicationSteps,
      }))
      .filter((item: ExtractedOpportunity) => item.title && item.originalUrl);
  } catch {}

  const netNewItems: ExtractedOpportunity[] = [];
  for (const item of preParsed) {
    if (await opportunities.findOne({ originalUrl: item.originalUrl }))
      duplicatesSkipped++;
    else netNewItems.push(item);
  }

  let candidates: ExtractedOpportunity[] = [];
  if (preParsed.length) {
    if (netNewItems.length) {
      try {
        candidates = await extractOpportunities(JSON.stringify(netNewItems));
      } catch {
        candidates = netNewItems;
      }
    }
  } else {
    candidates = await extractOpportunities(payload);
  }

  let inserted = 0;
  let suspicious = 0;
  for (const item of candidates) {
    if (!item.originalUrl) continue;
    const existing = await opportunities.findOne({
      originalUrl: item.originalUrl,
    });
    if (existing) {
      duplicatesSkipped++;
      continue;
    }
    const now = new Date();
    const deadline = item.deadline ? new Date(item.deadline) : undefined;
    const fraud = fraudScreen(item);
    if (fraud.score >= 40) suspicious++;
    const result = await opportunities.insertOne({
      title: item.title,
      slug: `${slugify(item.title)}-${crypto.randomBytes(3).toString("hex")}`,
      category: normalizeCategory(item.category),
      organizationName: item.organizationName ?? "Unknown organization",
      organizationPgId: null,
      sourceType: "ai_discovered",
      status: "pending",
      verificationBadge: false,
      originalUrl: item.originalUrl,
      lastCheckedAt: now,
      fraudRiskScore: fraud.score,
      ...(fraud.reasons.length ? { fraudReasons: fraud.reasons } : {}),
      location: { country: item.country, isRemote: Boolean(item.isRemote) },
      eligibility: {
        eligibleCountries: item.country ? [item.country] : [],
        requiredSkills: [],
        languages: [],
      },
      financials: {
        isPaid: Boolean(item.isPaid),
        hasApplicationFee: Boolean(item.hasApplicationFee),
      },
      ...(deadline && !Number.isNaN(deadline.getTime()) ? { deadline } : {}),
      description:
        item.description ??
        "Discovered through automated opportunity monitoring.",
      applicationSteps: item.applicationSteps ?? [],
      createdAt: now,
      updatedAt: now,
    } as any);
    inserted++;
    await sources.updateOne(
      { url: item.originalUrl },
      {
        $set: {
          url: item.originalUrl,
          lastCheckedAt: now,
          opportunityId: String(result.insertedId),
          trustStatus: fraud.score >= 40 ? "review_required" : "active",
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
  }

  await sources.updateOne(
    { url },
    {
      $set: {
        url,
        sourceType: "discovery_feed",
        lastCheckedAt: new Date(),
        candidatesFound: candidates.length,
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  );
  return {
    sourcesChecked: candidates.length,
    duplicatesSkipped,
    extracted: candidates.length,
    inserted,
    suspicious,
  };
}
