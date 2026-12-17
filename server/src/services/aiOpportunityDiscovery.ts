import { ObjectId } from "mongodb";
import {
  OPPORTUNITY_CATEGORIES,
  type OpportunityDocument,
} from "../models/mongo/opportunity.js";
import {
  structureOpportunitiesFromSearchResults,
  type GroundedOpportunityDraft,
  type TavilySearchResult,
} from "./geminiClient.js";

export type DiscoveryCitation = { title: string; uri: string };

export interface GroundedOpportunitySearchResult {
  opportunities: GroundedOpportunityDraft[];
  sourceCitations: DiscoveryCitation[];
}

export interface AiDiscoveryRepository {
  listExisting(): Promise<
    Pick<OpportunityDocument, "title" | "organizationName" | "originalUrl">[]
  >;
  insert(draft: OpportunityDocument): Promise<unknown>;
  recordAudit(entry: {
    adminId: string;
    targetId: string;
    found: number;
    duplicatesSkipped: number;
  }): Promise<void>;
}

export interface AiDiscoveryOptions {
  category?: string;
  keywords?: string;
  location: string;
  count: number;
}

export class OpportunityDiscoveryUpstreamError extends Error {
  constructor(
    readonly provider: "Tavily" | "Gemini",
    readonly upstreamStatus: number | "not_sent" | "unavailable",
    readonly errorBody: unknown,
  ) {
    super(`${provider} opportunity discovery request failed`);
    this.name = "OpportunityDiscoveryUpstreamError";
  }
}

export type TavilyFetch = (
  url: string,
  init: RequestInit,
) => Promise<Pick<Response, "ok" | "status" | "text">>;

export function buildTavilyQuery(options: AiDiscoveryOptions) {
  return [
    options.category && options.category !== "All"
      ? `open ${options.category.toLowerCase()}`
      : "open opportunities",
    options.keywords,
    options.location,
    "2026 2027 official apply",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function searchTavilyAndStructure(
  options: AiDiscoveryOptions,
  deps: {
    tavilyApiKey?: string;
    fetcher?: TavilyFetch;
    geminiTransport?: Parameters<
      typeof structureOpportunitiesFromSearchResults
    >[2];
    geminiApiKey?: string;
  } = {},
): Promise<GroundedOpportunitySearchResult> {
  const apiKey = deps.tavilyApiKey ?? process.env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new OpportunityDiscoveryUpstreamError(
      "Tavily",
      "not_sent",
      "TAVILY_API_KEY is not configured",
    );
  }
  const fetcher = deps.fetcher ?? fetch;
  const response = await fetcher("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query: buildTavilyQuery(options),
      search_depth: "basic",
      max_results: 5,
    }),
  });
  const responseBody = await response.text();
  if (!response.ok) {
    throw new OpportunityDiscoveryUpstreamError(
      "Tavily",
      response.status,
      responseBody,
    );
  }

  let payload: { results?: unknown };
  try {
    payload = JSON.parse(responseBody) as { results?: unknown };
  } catch {
    throw new OpportunityDiscoveryUpstreamError(
      "Tavily",
      response.status,
      responseBody,
    );
  }
  const results = Array.isArray(payload.results)
    ? payload.results
        .map((result): TavilySearchResult | null => {
          if (!result || typeof result !== "object") return null;
          const item = result as Record<string, unknown>;
          const title = String(item.title ?? "").trim();
          const url = String(item.url ?? "").trim();
          const content = String(item.content ?? "").trim();
          return title && /^https?:\/\//i.test(url) && content
            ? { title, url, content }
            : null;
        })
        .filter((result): result is TavilySearchResult => result !== null)
        .slice(0, 5)
    : [];
  if (!results.length) {
    throw new OpportunityDiscoveryUpstreamError(
      "Tavily",
      response.status,
      responseBody,
    );
  }

  return structureOpportunitiesFromSearchResults(
    results,
    options.count,
    deps.geminiTransport,
    deps.geminiApiKey,
  );
}

export function groundedSearchFailureResponse(error: unknown) {
  const response =
    error && typeof error === "object" && "response" in error
      ? error.response
      : undefined;
  const upstreamStatus =
    response && typeof response === "object" && "status" in response
      ? response.status
      : undefined;
  const responseData =
    response && typeof response === "object" && "data" in response
      ? response.data
      : undefined;
  const providerError =
    error instanceof OpportunityDiscoveryUpstreamError ? error : null;
  const geminiUnavailableBody =
    responseData && typeof responseData === "object" && "error" in responseData
      ? (responseData as { error?: unknown }).error
      : undefined;
  const geminiUnavailable =
    upstreamStatus === 503 ||
    upstreamStatus === "UNAVAILABLE" ||
    (geminiUnavailableBody &&
      typeof geminiUnavailableBody === "object" &&
      (("status" in geminiUnavailableBody &&
        (geminiUnavailableBody as { status?: unknown }).status ===
          "UNAVAILABLE") ||
        ("code" in geminiUnavailableBody &&
          ((geminiUnavailableBody as { code?: unknown }).code === 503 ||
            (geminiUnavailableBody as { code?: unknown }).code ===
              "UNAVAILABLE"))));
  const provider = providerError?.provider ?? "Gemini";
  const status =
    providerError?.upstreamStatus ?? upstreamStatus ?? "unavailable";
  const upstreamMessage =
    responseData && typeof responseData === "object" && "error" in responseData
      ? (() => {
          const apiError = (responseData as { error?: unknown }).error;
          return apiError &&
            typeof apiError === "object" &&
            "message" in apiError
            ? String((apiError as { message?: unknown }).message)
            : String(apiError);
        })()
      : responseData &&
          typeof responseData === "object" &&
          "message" in responseData
        ? String((responseData as { message?: unknown }).message)
        : error && typeof error === "object" && "message" in error
          ? String((error as { message?: unknown }).message)
          : "Unknown Gemini error";
  const errorBody = providerError?.errorBody ?? responseData ?? upstreamMessage;
  console.error(`${provider} opportunity discovery upstream error`, {
    status,
    errorBody,
  });
  return {
    status: 502,
    body: {
      error: "Live web opportunity search is temporarily unavailable",
      ...(status === 503 || geminiUnavailable
        ? {
            detail:
              "Gemini search is temporarily unavailable. Please try again shortly.",
          }
        : {}),
    },
  } as const;
}

export interface AiOpportunityEdit {
  title?: string;
  organizationName?: string;
  category?: OpportunityDocument["category"];
  location?: string;
  workMode?: string;
  compensation?: string;
  description?: string;
  skills?: string[];
  deadline?: Date | null;
  applicationUrl?: string;
  zeroFeeConfirmed?: boolean;
}

export function normalizedListingKey(title: string, organization: string) {
  return `${title} ${organization}`
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function normalizedApplicationUrl(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    url.hostname = url.hostname.toLowerCase();
    url.searchParams.sort();
    const normalized = url.toString();
    return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
  } catch {
    return value.trim().toLowerCase();
  }
}

export function discoveryCategory(value: unknown) {
  const text = String(value ?? "").toLowerCase();
  if (text.includes("scholar")) return "Scholarships";
  if (text.includes("intern")) return "Internships";
  if (text.includes("fellow")) return "Fellowships";
  if (text.includes("grant") || text.includes("fund")) return "Grants";
  if (text.includes("course") || text.includes("training"))
    return "Free courses";
  if (text.includes("volunteer")) return "Volunteering";
  if (text.includes("apprentice")) return "Apprenticeships";
  return "Jobs";
}

export function isGroundedListingDuplicate(
  candidate: Pick<
    GroundedOpportunityDraft,
    "title" | "organization" | "applicationUrl"
  >,
  existingUrls: ReadonlySet<string>,
  existingTitleOrganizationKeys: ReadonlySet<string>,
) {
  return (
    existingUrls.has(normalizedApplicationUrl(candidate.applicationUrl)) ||
    existingTitleOrganizationKeys.has(
      normalizedListingKey(candidate.title, candidate.organization),
    )
  );
}

export function createPendingAiOpportunity(
  candidate: GroundedOpportunityDraft,
  sourceCitations: DiscoveryCitation[],
  defaultLocation: string,
  now = new Date(),
): OpportunityDocument | null {
  const title = String(candidate.title ?? "").trim();
  const organizationName = String(candidate.organization ?? "").trim();
  let applicationUrl = "";
  try {
    const url = new URL(String(candidate.applicationUrl ?? ""));
    if (["http:", "https:"].includes(url.protocol))
      applicationUrl = url.toString();
  } catch {
    return null;
  }
  if (!title || !organizationName || !applicationUrl) return null;
  const deadline = candidate.deadline ? new Date(candidate.deadline) : null;
  if (deadline && (!Number.isFinite(deadline.getTime()) || deadline < now))
    return null;
  const skills = Array.isArray(candidate.skills)
    ? candidate.skills
        .map((skill) => String(skill).trim())
        .filter(Boolean)
        .slice(0, 60)
    : [];
  const location = String(candidate.location ?? defaultLocation).trim();
  const isRemote = /remote/i.test(`${location} ${candidate.workMode ?? ""}`);
  const category = discoveryCategory(candidate.category);
  const slugBase = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return {
    title,
    slug: `${slugBase}-${new ObjectId().toHexString()}`,
    category: category as (typeof OPPORTUNITY_CATEGORIES)[number],
    organizationName,
    organizationPgId: null,
    sourceType: "ai_discovered",
    source: "ai_discovery",
    sourceCitations: candidate.sourceCitations ?? sourceCitations,
    zeroFeeConfirmed: false,
    status: "pending",
    verificationBadge: false,
    isVerified: false,
    curatedByAdmin: false,
    workMode:
      String(candidate.workMode ?? "").trim() ||
      (isRemote ? "remote" : "onsite"),
    originalUrl: applicationUrl,
    lastCheckedAt: now,
    fraudRiskScore: 0,
    fraudRiskLevel: "low",
    fraudReasons: [],
    location: { country: location || defaultLocation, isRemote },
    eligibility: {
      eligibleCountries: location ? [location] : [],
      requiredSkills: skills,
      languages: [],
    },
    financials: {
      isPaid: Boolean(
        candidate.compensation &&
        !/unpaid|volunteer/i.test(candidate.compensation),
      ),
      ...(candidate.compensation
        ? { amountDisplay: String(candidate.compensation).slice(0, 180) }
        : {}),
      hasApplicationFee: false,
    },
    ...(deadline ? { deadline } : {}),
    description:
      String(candidate.description ?? "")
        .trim()
        .slice(0, 12000) ||
      "Discovered from live web search; admin review required.",
    applicationSteps: [
      `Apply through the official opportunity link: ${applicationUrl}`,
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function prepareGroundedOpportunityDrafts(
  candidates: GroundedOpportunityDraft[],
  sourceCitations: DiscoveryCitation[],
  defaultLocation: string,
  existingRows: Pick<
    OpportunityDocument,
    "title" | "organizationName" | "originalUrl"
  >[],
  count: number,
  now = new Date(),
) {
  const urlKeys = new Set(
    existingRows.map((item) =>
      normalizedApplicationUrl(String(item.originalUrl ?? "")),
    ),
  );
  const titleOrganizationKeys = new Set(
    existingRows.map((item) =>
      normalizedListingKey(item.title, item.organizationName),
    ),
  );
  const drafts: OpportunityDocument[] = [];
  let duplicatesSkipped = 0;
  for (const candidate of candidates.slice(0, count)) {
    const draft = createPendingAiOpportunity(
      candidate,
      candidate.sourceCitations ?? sourceCitations,
      defaultLocation,
      now,
    );
    if (!draft) continue;
    if (isGroundedListingDuplicate(candidate, urlKeys, titleOrganizationKeys)) {
      duplicatesSkipped++;
      continue;
    }
    drafts.push(draft);
    urlKeys.add(normalizedApplicationUrl(draft.originalUrl ?? ""));
    titleOrganizationKeys.add(
      normalizedListingKey(draft.title, draft.organizationName),
    );
  }
  return { drafts, duplicatesSkipped };
}

export async function runAiOpportunityDiscovery(
  options: AiDiscoveryOptions,
  dependencies: {
    search: (
      options: AiDiscoveryOptions,
    ) => Promise<GroundedOpportunitySearchResult>;
    repository: AiDiscoveryRepository;
    adminId: string;
  },
) {
  const grounded = await dependencies.search(options);
  const existing = await dependencies.repository.listExisting();
  const prepared = prepareGroundedOpportunityDrafts(
    grounded.opportunities,
    grounded.sourceCitations,
    options.location,
    existing,
    options.count,
  );
  const saved = [];
  for (const draft of prepared.drafts) {
    const inserted = await dependencies.repository.insert(draft);
    saved.push({ ...draft, _id: inserted });
  }
  await dependencies.repository.recordAudit({
    adminId: dependencies.adminId,
    targetId: String(saved[0]?._id ?? `discovery:${Date.now()}`),
    found: saved.length,
    duplicatesSkipped: prepared.duplicatesSkipped,
  });
  return {
    opportunities: saved,
    found: saved.length,
    duplicatesSkipped: prepared.duplicatesSkipped,
    sourceCitations: grounded.sourceCitations,
  };
}

export function opportunityReviewTransition(
  opportunity: Pick<OpportunityDocument, "sourceType" | "zeroFeeConfirmed">,
  action: "approve" | "flag" | "reject",
) {
  if (action === "approve" && !canApproveAiOpportunity(opportunity))
    return null;
  return {
    status:
      action === "approve"
        ? ("published" as const)
        : action === "flag"
          ? ("flagged" as const)
          : ("rejected" as const),
    ...(action === "approve"
      ? { verificationBadge: true, isVerified: true, curatedByAdmin: true }
      : {}),
  };
}

export function createAiOpportunityEditSet(
  opportunityId: string,
  current: Pick<OpportunityDocument, "workMode">,
  data: AiOpportunityEdit,
  now = new Date(),
) {
  const set: Record<string, unknown> = { updatedAt: now };
  if (data.title !== undefined) {
    set.title = data.title;
    set.slug = `${data.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")}-${opportunityId}`;
  }
  if (data.organizationName !== undefined)
    set.organizationName = data.organizationName;
  if (data.category !== undefined) set.category = data.category;
  if (data.location !== undefined) {
    const remote = /remote/i.test(
      `${data.location} ${data.workMode ?? current.workMode ?? ""}`,
    );
    set["location.country"] = data.location;
    set["location.isRemote"] = remote;
    set["eligibility.eligibleCountries"] = data.location ? [data.location] : [];
  }
  if (data.workMode !== undefined) set.workMode = data.workMode;
  if (data.compensation !== undefined) {
    set["financials.amountDisplay"] = data.compensation;
    set["financials.isPaid"] = Boolean(
      data.compensation && !/unpaid|volunteer/i.test(data.compensation),
    );
  }
  if (data.description !== undefined) set.description = data.description;
  if (data.skills !== undefined)
    set["eligibility.requiredSkills"] = data.skills;
  if (data.deadline !== undefined) set.deadline = data.deadline;
  if (data.applicationUrl !== undefined) {
    set.originalUrl = data.applicationUrl;
    set.applicationSteps = [
      `Apply through the official opportunity link: ${data.applicationUrl}`,
    ];
  }
  if (data.zeroFeeConfirmed !== undefined) {
    set.zeroFeeConfirmed = data.zeroFeeConfirmed;
    if (data.zeroFeeConfirmed) set["financials.hasApplicationFee"] = false;
  }
  return set;
}

export function canApproveAiOpportunity(
  opportunity: Pick<OpportunityDocument, "sourceType" | "zeroFeeConfirmed">,
) {
  return (
    opportunity.sourceType !== "ai_discovered" ||
    opportunity.zeroFeeConfirmed === true
  );
}
