import type { Db } from "mongodb";

export const OPPORTUNITY_CATEGORIES = [
  "Jobs",
  "Scholarships",
  "Internships",
  "Fellowships",
  "Grants",
  "Grants and funding",
  "Free courses",
  "Paid courses and training",
  "Apprenticeships",
  "Volunteering",
  "Competitions and challenges",
  "Entrepreneurship programs",
] as const;

export type OpportunityStatus =
  | "pending"
  | "under_review"
  | "flagged"
  | "published"
  | "expired"
  | "rejected";

export interface OpportunityDocument {
  title: string;
  slug: string;
  category: (typeof OPPORTUNITY_CATEGORIES)[number];
  organizationName: string;
  organizationPgId: string | null;
  sourceType: "ai_discovered" | "organization" | "admin";
  source?: "ai_discovery" | "discovery_feed" | "organization" | "admin";
  sourceCitations?: { title: string; uri: string }[];
  zeroFeeConfirmed?: boolean;
  status: OpportunityStatus;
  verificationBadge: boolean;
  isVerified?: boolean;
  curatedByAdmin?: boolean;
  workMode?: string;
  originalUrl?: string;
  lastCheckedAt: Date;
  fraudRiskScore: number;
  fraudRiskLevel?: "low" | "medium" | "high";
  fraudReasons?: string[];
  location: { country?: string; region?: string; isRemote: boolean };
  eligibility: {
    minEducation?: string;
    eligibleCountries: string[];
    ageRange?: { min?: number; max?: number };
    requiredSkills: string[];
    languages: string[];
  };
  financials: {
    isPaid: boolean;
    fundingType?: string;
    amountDisplay?: string;
    hasApplicationFee: boolean;
  };
  deadline?: Date;
  description: string;
  applicationSteps: string[];
  createdAt: Date;
  updatedAt: Date;
}

export async function opportunityModel(db: Db) {
  const collection = db.collection<OpportunityDocument>("opportunities");
  await collection.createIndex(
    { originalUrl: 1 },
    { unique: true, sparse: true, name: "opportunities_original_url_unique" },
  );
  await collection.createIndex(
    { title: "text", description: "text", organizationName: "text" },
    { name: "opportunities_text_search" },
  );
  await collection.createIndex({ status: 1, category: 1, deadline: 1 });
  return collection;
}
