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

export async function searchGroundedOpportunities(
  options: {
    category?: string;
    keywords?: string;
    location: string;
    count: number;
  },
  transport: GeminiSearchTransport = async (url, body, config) => {
    const response = await axios.post(url, body, config);
    return response.data;
  },
): Promise<GroundedOpportunitySearch> {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const query = [
    options.category && options.category !== "All"
      ? `Category: ${options.category}`
      : "Any opportunity category",
    options.keywords ? `Keywords: ${options.keywords}` : "",
    `Location: ${options.location}`,
  ]
    .filter(Boolean)
    .join("\n");
  const responseData: any = await transport(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Use Google Search to find up to ${options.count} real, currently active jobs, internships, scholarships, fellowships, or grants. Prefer official organization or application pages and include only opportunities with a verifiable official application URL. Exclude expired, speculative, or fee-based listings where the fee is known. Search constraints:\n${query}\n\nReturn only a JSON array, with each item containing title, organization, category, location, workMode, compensation, deadline (ISO date or null), applicationUrl, description, and skills (string array). Do not include citations in the JSON; they will be collected from grounding metadata. If you cannot verify a field, use an empty string (or [] for skills).`,
            },
          ],
        },
      ],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 6000 },
    },
    {
      headers: {
        "x-goog-api-key": env.GEMINI_API_KEY,
        "content-type": "application/json",
      },
      timeout: 90000,
    },
  );

  const candidate = responseData?.candidates?.[0];
  const text = candidate?.content?.parts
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
  const sourceCitations = (candidate?.groundingMetadata?.groundingChunks ?? [])
    .map((chunk: any) => ({
      title: String(chunk?.web?.title ?? chunk?.title ?? "Web source").trim(),
      uri: String(chunk?.web?.uri ?? chunk?.uri ?? "").trim(),
    }))
    .filter((citation: { title: string; uri: string }) =>
      /^https?:\/\//i.test(citation.uri),
    );
  if (!sourceCitations.length)
    throw new Error(
      "Gemini response did not include Google Search grounding citations",
    );
  const citationsByUri = new Map<string, { title: string; uri: string }>();
  for (const citation of sourceCitations as { title: string; uri: string }[]) {
    if (!citationsByUri.has(citation.uri))
      citationsByUri.set(citation.uri, citation);
  }
  return {
    opportunities: parsed as GroundedOpportunityDraft[],
    sourceCitations: [...citationsByUri.values()],
  };
}

export async function extractOpportunities(
  feedText: string,
): Promise<ExtractedOpportunity[]> {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const response = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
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
  );
  const text =
    response.data?.candidates?.[0]?.content?.parts
      ?.map((part: any) => part.text ?? "")
      .join("") ?? "[]";
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const parsed = JSON.parse(cleaned);
  return Array.isArray(parsed) ? parsed : [];
}
