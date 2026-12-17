import assert from "node:assert/strict";
import {
  canApproveAiOpportunity,
  createAiOpportunityEditSet,
  groundedSearchFailureResponse,
  opportunityReviewTransition,
  runAiOpportunityDiscovery,
  searchTavilyAndStructure,
} from "../services/aiOpportunityDiscovery.js";
import type { TavilySearchResult } from "../services/geminiClient.js";

const citations = [
  {
    title: "Official opportunity page",
    uri: "https://official.example/jobs/1",
  },
];
const groundedItem = {
  title: "Data Fellowship 2027",
  organization: "Example Foundation",
  category: "Fellowship",
  location: "Nairobi, Kenya",
  workMode: "Hybrid",
  compensation: "KES 80,000/month",
  deadline: "2027-09-30",
  applicationUrl: "https://official.example/fellowship/2027",
  description: "A paid fellowship for early-career data practitioners.",
  skills: ["SQL", "Research"],
};

async function testTavilyGeminiPipeline() {
  const searchResults: TavilySearchResult[] = [
    {
      title: "Data Fellowship 2027 — Apply",
      url: groundedItem.applicationUrl,
      content:
        "Example Foundation Data Fellowship 2027 is open. Apply online before September 30, 2027.",
    },
    {
      title: "Example Foundation fellowship announcement",
      url: citations[0]!.uri,
      content: "Example Foundation announces its Data Fellowship for 2027.",
    },
  ];
  let tavilyRequest: { url: string; init: RequestInit } | undefined;
  let geminiRequest: { url: string; body: any; config: any } | undefined;
  const result = await searchTavilyAndStructure(
    { category: "Fellowships", keywords: "data", location: "Kenya", count: 5 },
    {
      tavilyApiKey: "tavily-test-key",
      geminiApiKey: "gemini-test-key",
      fetcher: async (url, init) => {
        tavilyRequest = { url, init };
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ results: searchResults }),
        };
      },
      geminiTransport: async (url, body, config) => {
        geminiRequest = { url, body: body as any, config };
        return {
          candidates: [
            {
              content: { parts: [{ text: JSON.stringify([groundedItem]) }] },
            },
          ],
        };
      },
    },
  );

  assert.equal(tavilyRequest?.url, "https://api.tavily.com/search");
  assert.equal(tavilyRequest?.init.method, "POST");
  assert.deepEqual(tavilyRequest?.init.headers, {
    "Content-Type": "application/json",
  });
  const tavilyBody = JSON.parse(String(tavilyRequest?.init.body));
  assert.deepEqual(tavilyBody, {
    api_key: "tavily-test-key",
    query: "open fellowships data Kenya 2026 2027 official apply",
    search_depth: "basic",
    max_results: 5,
  });
  assert.match(
    geminiRequest?.url ?? "",
    /models\/gemini-3\.5-flash-lite:generateContent$/,
  );
  assert.equal(
    geminiRequest?.config.headers["x-goog-api-key"],
    "gemini-test-key",
  );
  assert.equal(
    geminiRequest?.body.generationConfig.responseMimeType,
    "application/json",
  );
  assert.equal("tools" in (geminiRequest?.body ?? {}), false);
  const prompt = geminiRequest?.body.contents[0].parts[0].text ?? "";
  const forwardedResults = JSON.parse(
    prompt.slice(prompt.indexOf("Tavily results JSON:\n") + 21),
  );
  assert.deepEqual(forwardedResults, searchResults);
  assert.deepEqual(Object.keys(forwardedResults[0] ?? {}).sort(), [
    "content",
    "title",
    "url",
  ]);
  assert.equal(result.opportunities.length, 1);
  assert.equal(result.opportunities[0]?.zeroFeeConfirmed, false);
  assert.deepEqual(result.opportunities[0]?.sourceCitations, [
    { title: searchResults[0]!.title, uri: searchResults[0]!.url },
    { title: searchResults[1]!.title, uri: searchResults[1]!.url },
  ]);
  assert.equal(result.sourceCitations.length, 2);
  console.log(
    "PASS Tavily Basic Search and JSON-only Gemini structuring/citations",
  );

  let loggedError: unknown;
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    loggedError = args;
  };
  try {
    await assert.rejects(
      searchTavilyAndStructure(
        { location: "Kenya", count: 5 },
        {
          tavilyApiKey: "bad-key",
          fetcher: async () => ({
            ok: false,
            status: 429,
            text: async () => '{"error":"quota exceeded"}',
          }),
        },
      ),
      (error: unknown) => {
        const mapped = groundedSearchFailureResponse(error);
        assert.equal(mapped.status, 502);
        return true;
      },
    );
  } finally {
    console.error = originalConsoleError;
  }
  assert.deepEqual(loggedError, [
    "Tavily opportunity discovery upstream error",
    { status: 429, errorBody: '{"error":"quota exceeded"}' },
  ]);
  console.log(
    "PASS Tavily status/body are logged and mapped to structured 502",
  );

  await assert.rejects(
    searchTavilyAndStructure(
      { location: "Kenya", count: 5 },
      { tavilyApiKey: "" },
    ),
    (error: unknown) => {
      const mapped = groundedSearchFailureResponse(error);
      assert.equal(mapped.status, 502);
      return true;
    },
  );
  console.log("PASS missing Tavily API key maps to structured 502");

  await assert.rejects(
    searchTavilyAndStructure(
      { location: "Kenya", count: 5 },
      {
        tavilyApiKey: "tavily-test-key",
        geminiApiKey: "gemini-test-key",
        fetcher: async () => ({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ results: searchResults }),
        }),
        geminiTransport: async () => ({
          candidates: [{ content: { parts: [{ text: "not valid JSON" }] } }],
        }),
      },
    ),
    /malformed opportunity data/,
  );
  console.log("PASS malformed Gemini JSON rejected");

  const upstreamError = Object.assign(new Error("upstream unavailable"), {
    response: { status: 503, data: { error: "temporary" } },
  });
  const mapped503 = groundedSearchFailureResponse(upstreamError);
  assert.equal(mapped503.status, 502);
  assert.match(mapped503.body.detail ?? "", /temporarily unavailable/);
  assert.equal(
    groundedSearchFailureResponse(new Error("malformed response")).status,
    502,
  );
  console.log("PASS Gemini/malformed upstream failures map to structured 502");
}

async function testPendingDedupAuditAndModeration() {
  const existing = [
    {
      title: "Existing Fellowship",
      organizationName: "Example Foundation",
      originalUrl: "https://apply.example/existing",
    },
    {
      title: "Café Research Internship",
      organizationName: "Research Org",
      originalUrl: "https://research.example/apply",
    },
  ];
  const candidates = [
    {
      ...groundedItem,
      title: "Existing Fellowship",
      organization: "Example Foundation",
      applicationUrl: "https://APPLY.example/existing/#apply",
    },
    {
      ...groundedItem,
      title: "Cafe Research Internship",
      organization: "Research Org",
      applicationUrl: "https://research.example/another-path",
    },
    groundedItem,
    {
      ...groundedItem,
      title: "Data Fellowship duplicate",
      applicationUrl: "https://official.example/fellowship/2027#apply",
    },
  ];
  const inserted: any[] = [];
  const audits: any[] = [];
  let nextId = 0;
  const result = await runAiOpportunityDiscovery(
    { category: "Fellowships", keywords: "data", location: "Kenya", count: 5 },
    {
      adminId: "admin-test-id",
      search: async () => ({
        opportunities: candidates,
        sourceCitations: citations,
      }),
      repository: {
        listExisting: async () => existing,
        insert: async (draft) => {
          const id = `draft-${++nextId}`;
          inserted.push({ ...draft, _id: id });
          return id;
        },
        recordAudit: async (entry) => {
          audits.push(entry);
        },
      },
    },
  );
  assert.equal(result.found, 1);
  assert.equal(result.duplicatesSkipped, 3);
  assert.equal(inserted.length, 1);
  const draft = inserted[0];
  assert.equal(draft.status, "pending");
  assert.equal(draft.sourceType, "ai_discovered");
  assert.equal(draft.source, "ai_discovery");
  assert.equal(draft.zeroFeeConfirmed, false);
  assert.equal(draft.category, "Fellowships");
  assert.equal(draft.financials.hasApplicationFee, false);
  assert.equal(draft.sourceCitations[0].uri, citations[0]?.uri);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].adminId, "admin-test-id");
  assert.equal(audits[0].found, 1);
  assert.equal(audits[0].duplicatesSkipped, 3);
  assert.equal(
    [draft].filter((item) => item.status === "published").length,
    0,
    "pending drafts must not enter public/Seeker published listings",
  );
  console.log(
    "PASS deduplication, pending draft defaults, citation and audit logging",
  );

  assert.equal(canApproveAiOpportunity(draft), false);
  assert.equal(opportunityReviewTransition(draft, "approve"), null);
  console.log("PASS zero-fee guard blocks approval before admin confirmation");

  const editedFields = createAiOpportunityEditSet("mock-object-id", draft, {
    title: "Reviewed data fellowship",
    deadline: new Date("2027-10-15T00:00:00.000Z"),
    applicationUrl: "https://official.example/reviewed-application",
    zeroFeeConfirmed: true,
  });
  assert.equal(editedFields.title, "Reviewed data fellowship");
  assert.equal(
    editedFields.originalUrl,
    "https://official.example/reviewed-application",
  );
  assert.equal(editedFields.zeroFeeConfirmed, true);
  assert.ok(editedFields.deadline instanceof Date);
  assert.equal("status" in editedFields, false);
  const editedDraft = { ...draft, ...editedFields };
  assert.equal(
    editedDraft.status,
    "pending",
    "editing must not publish the draft",
  );
  const publishedTransition = opportunityReviewTransition(
    editedDraft,
    "approve",
  );
  assert.equal(publishedTransition?.status, "published");
  assert.equal(publishedTransition?.verificationBadge, true);
  assert.equal(publishedTransition?.isVerified, true);
  assert.equal(publishedTransition?.curatedByAdmin, true);
  const published = { ...editedDraft, ...publishedTransition };
  assert.equal(
    [published].filter((item) => item.status === "published").length,
    1,
    "approved listing should appear in public/Seeker published listings",
  );
  assert.equal(
    opportunityReviewTransition(draft, "reject")?.status,
    "rejected",
  );
  console.log(
    "PASS edit/fee-confirm/approve-and-publish and reject transitions",
  );
}

await testTavilyGeminiPipeline();
await testPendingDedupAuditAndModeration();
