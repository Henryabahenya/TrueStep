import axios from "axios";
import { env } from "../config/env.js";

export interface ExtractedOpportunity {
  title: string;
  organizationName?: string;
  category?: string;
  originalUrl: string;
  country?: string;
  isRemote?: boolean;
  isPaid?: boolean;
  hasApplicationFee?: boolean;
  deadline?: string;
  description?: string;
  applicationSteps?: string[];
}

export interface GroundedOpportunityDraft {
  title: string;
  organization: string;
  category: string;
  location: string;
  workMode: string;
  compensation: string;
  deadline: string | null;
  applicationUrl: string;
  description: string;
  skills: string[];
  zeroFeeConfirmed?: false;
  sourceCitations?: { title: string; uri: string }[];
}

export interface GroundedOpportunitySearch {
  opportunities: GroundedOpportunityDraft[];
  sourceCitations: { title: string; uri: string }[];
}

export type GeminiSearchTransport = (
  url: string,
  body: unknown,
  config: { headers: Record<string, string>; timeout: number },
) => Promise<unknown>;

export type TavilySearchResult = {
  title: string;
  url: string;
  content: string;
};

export async function structureOpportunitiesFromSearchResults(
  results: TavilySearchResult[],
  count: number,
  transport: GeminiSearchTransport = async (url, body, config) => {
    const response = await axios.post(url, body, config);
    return response.data;
  },
  apiKey = env.GEMINI_API_KEY,
): Promise<GroundedOpportunitySearch> {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const cleanResults = results.map(({ title, url, content }) => ({
    title,
    url,
    content,
  }));
  const responseData: any = await callGeminiWithResilience(
    transport,
    {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Extract up to ${count} real, currently active opportunities strictly and only from the Tavily results below. Do not use prior knowledge or invent details. Include an opportunity only if an official application link is present in those results; applicationUrl must exactly match a provided result URL. Return only a JSON array matching this schema: title, organization, category, location, workMode, compensation, deadline (ISO date or null), applicationUrl, description, skills (string array), zeroFeeConfirmed (always false). Use empty strings, [] or null for unknowns. Tavily results JSON:\n${JSON.stringify(cleanResults)}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 6000,
        responseMimeType: "application/json",
      },
    },
    {
      headers: {
        "x-goog-api-key": apiKey,
        "content-type": "application/json",
      },
      timeout: 90000,
    },
    model,
  );

  const text = responseData?.candidates?.[0]?.content?.parts
    ?.map((part: any) => part.text ?? "")
    .join("\n")
    .trim();
  if (!text) throw new Error("Gemini returned no grounded opportunity data");
  const jsonText = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = jsonText.indexOf("[");
  const end = jsonText.lastIndexOf("]");
  if (start < 0 || end < start)
    throw new Error("Gemini returned malformed opportunity data");
  const parsed = JSON.parse(jsonText.slice(start, end + 1));
  if (!Array.isArray(parsed))
    throw new Error("Gemini returned malformed opportunity data");
  const validResults = cleanResults.filter((item) =>
    /^https?:\/\//i.test(item.url),
  );
  const opportunities = (parsed as GroundedOpportunityDraft[])
    .slice(0, count)
    .map((item) => {
      const requestedUrl = normalizeUrl(item.applicationUrl);
      const applicationResult = validResults.find(
        (result) => normalizeUrl(result.url) === requestedUrl,
      );
      if (!applicationResult) return null;
      const terms = `${item.title} ${item.organization}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((term) => term.length > 2);
      const relatedResults = validResults.filter((result) => {
        const text = `${result.title} ${result.content}`.toLowerCase();
        return terms.length > 0 && terms.every((term) => text.includes(term));
      });
      const matches = [
        applicationResult,
        ...relatedResults.filter(
          (result) => result.url !== applicationResult.url,
        ),
      ];
      return {
        ...item,
        zeroFeeConfirmed: false as const,
        sourceCitations: matches.map(({ title, url }) => ({ title, uri: url })),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const citationsByUri = new Map<string, { title: string; uri: string }>();
  for (const item of opportunities) {
    for (const citation of item.sourceCitations ?? []) {
      if (!citationsByUri.has(citation.uri))
        citationsByUri.set(citation.uri, citation);
    }
  }
  return {
    opportunities,
    sourceCitations: [...citationsByUri.values()],
  };
}

function normalizeUrl(value: unknown) {
  try {
    const url = new URL(String(value ?? ""));
    url.hash = "";
    return url.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return String(value ?? "")
      .trim()
      .toLowerCase();
  }
}

export async function extractOpportunities(
  feedText: string,
): Promise<ExtractedOpportunity[]> {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const transport: GeminiSearchTransport = async (url, body, config) => {
    const response = await axios.post(url, body, config);
    return response.data;
  };
  const responseData: any = await callGeminiWithResilience(
    transport,
    {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Extract opportunity listings from this feed. Return ONLY valid JSON as an array. Each item must include title, organizationName, category, originalUrl, country, isRemote, isPaid, hasApplicationFee, deadline (ISO or null), description, applicationSteps. Feed:\n${feedText.slice(0, 12000)}`,
            },
          ],
        },
      ],
      generationConfig: { responseMimeType: "application/json" },
    },
    {
      headers: {
        "x-goog-api-key": env.GEMINI_API_KEY,
        "content-type": "application/json",
      },
      timeout: 90000,
    },
    model,
  );
  const text =
    responseData?.candidates?.[0]?.content?.parts
      ?.map((part: any) => part.text ?? "")
      .join("") ?? "[]";
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const parsed = JSON.parse(cleaned);
  return Array.isArray(parsed) ? parsed : [];
}

export function isGeminiUnavailable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    response?: { status?: unknown; data?: unknown };
    status?: unknown;
    code?: unknown;
  };
  const status = candidate.response?.status ?? candidate.status;
  if (status === 503) return true;
  const data = candidate.response?.data;
  if (data && typeof data === "object" && "error" in data) {
    const apiError = (data as { error?: unknown }).error;
    if (apiError && typeof apiError === "object") {
      const code = (apiError as { code?: unknown }).code;
      if (code === 503 || code === "UNAVAILABLE") return true;
      const statusText = (apiError as { status?: unknown }).status;
      if (statusText === "UNAVAILABLE") return true;
    }
  }
  return candidate.code === "UNAVAILABLE";
}

async function delayGeminiRetry(milliseconds: number) {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function callGeminiWithResilience(
  transport: GeminiSearchTransport,
  body: unknown,
  config: { headers: Record<string, string>; timeout: number },
  primaryModel = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
): Promise<unknown> {
  const fallbackModels =
    primaryModel === "gemini-3.5-flash-lite"
      ? ["gemini-3.1-flash-lite", "gemini-3.8-flash"]
      : [];
  const models = [primaryModel, ...fallbackModels];

  for (const model of models) {
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        return await transport(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          body,
          config,
        );
      } catch (error) {
        if (!isGeminiUnavailable(error)) {
          throw error;
        }
        if (attempt < 2) {
          await delayGeminiRetry(attempt === 0 ? 800 : 1800);
          continue;
        }
        if (model === primaryModel && fallbackModels.length) {
          break;
        }
        throw error;
      }
    }
  }

  throw new Error(
    "Gemini remained unavailable after retries and fallback models",
  );
}
