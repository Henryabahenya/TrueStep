import assert from "node:assert/strict";
import {
  canApproveAiOpportunity,
  createAiOpportunityEditSet,
  groundedSearchFailureResponse,
  opportunityReviewTransition,
  runAiOpportunityDiscovery,
} from "../services/aiOpportunityDiscovery.js";
import { searchGroundedOpportunities } from "../services/geminiClient.js";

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

async function testGeminiGroundingAndErrors() {
  let requestPayload: any;
  const groundedResponse = await searchGroundedOpportunities(
    { category: "Fellowships", keywords: "data", location: "Kenya", count: 5 },
    async (_url, body) => {
      requestPayload = body;
      return {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify([groundedItem]),
                },
              ],
            },
            groundingMetadata: {
              groundingChunks: [
                { web: { title: citations[0]!.title, uri: citations[0]!.uri } },
                {
                  web: { title: "duplicate citation", uri: citations[0]!.uri },
                },
              ],
            },
          },
        ],
      };
    },
  );
  assert.deepEqual(groundedResponse.opportunities, [groundedItem]);
  assert.equal(groundedResponse.sourceCitations.length, 1);
  assert.equal(groundedResponse.sourceCitations[0]?.uri, citations[0]?.uri);
  assert.ok(JSON.stringify(requestPayload).includes('"google_search":{}'));
  console.log("PASS Gemini Google Search grounding and citation extraction");

  await assert.rejects(
    searchGroundedOpportunities({ location: "Kenya", count: 5 }, async () => ({
      candidates: [
        {
          content: { parts: [{ text: "not valid JSON" }] },
          groundingMetadata: { groundingChunks: [{ web: citations[0] }] },
        },
      ],
    })),
    /malformed opportunity data/,
  );
  console.log("PASS malformed Gemini JSON rejected");

  const upstreamError = Object.assign(new Error("upstream unavailable"), {
    response: { status: 503, data: { error: "temporary" } },
  });
  await assert.rejects(
    searchGroundedOpportunities({ location: "Kenya", count: 5 }, async () => {
      throw upstreamError;
    }),
    (error: unknown) =>
      error === upstreamError &&
      (error as { response?: { status?: number } }).response?.status === 503,
  );
  console.log(
    "PASS Gemini upstream 503 propagated for structured 502 handling",
  );
  const mapped503 = groundedSearchFailureResponse(upstreamError);
  assert.equal(mapped503.status, 502);
  assert.match(mapped503.body.detail ?? "", /temporarily unavailable/);
  assert.equal(
    groundedSearchFailureResponse(new Error("malformed response")).status,
    502,
  );
  console.log(
    "PASS malformed/upstream discovery failures map to structured 502",
  );

  await assert.rejects(
    searchGroundedOpportunities({ location: "Kenya", count: 5 }, async () => ({
      candidates: [
        {
          content: { parts: [{ text: JSON.stringify([groundedItem]) }] },
          groundingMetadata: { groundingChunks: [] },
        },
      ],
    })),
    /grounding citations/,
  );
  console.log("PASS ungrounded Gemini responses rejected");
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

await testGeminiGroundingAndErrors();
await testPendingDedupAuditAndModeration();
