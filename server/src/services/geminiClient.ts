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

export async function extractOpportunities(
  feedText: string,
): Promise<ExtractedOpportunity[]> {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  const model = env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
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
