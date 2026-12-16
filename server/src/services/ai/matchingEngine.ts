import { getMongoDatabase } from "../../config/mongo.js";
import { opportunityModel } from "../../models/mongo/opportunity.js";

const DISCLAIMER =
  "This assessment is based on listed criteria and does not guarantee selection.";
const educationRank: Record<string, number> = {
  none: 0,
  primary: 1,
  secondary: 2,
  "secondary school": 2,
  certificate: 3,
  diploma: 4,
  bachelor: 5,
  undergraduate: 5,
  master: 6,
  phd: 7,
};

function rank(value?: string) {
  return (
    educationRank[
      String(value ?? "")
        .trim()
        .toLowerCase()
    ] ?? 0
  );
}
function normalize(values?: string[]) {
  return new Set(
    (values ?? [])
      .map((value) => String(value).trim().toLowerCase())
      .filter(Boolean),
  );
}

export function evaluateEligibility(profile: any, opportunity: any) {
  const eligibleCountries = opportunity.eligibility?.eligibleCountries ?? [];
  const country = String(profile?.country ?? "")
    .trim()
    .toLowerCase();
  let geographic: "met" | "unmet" | "partial" | "not_specified";
  if (opportunity.location?.isRemote) geographic = "met";
  else if (!eligibleCountries.length) geographic = "not_specified";
  else
    geographic = eligibleCountries
      .map((value: string) => value.toLowerCase())
      .includes(country)
      ? "met"
      : "unmet";

  const requiredEducation = opportunity.eligibility?.minEducation;
  let education: "met" | "unmet" | "partial" | "not_specified";
  if (!requiredEducation) education = "not_specified";
  else if (rank(profile?.educationLevel) >= rank(requiredEducation))
    education = "met";
  else if (rank(profile?.educationLevel) > 0) education = "partial";
  else education = "unmet";

  const requiredSkills = normalize(opportunity.eligibility?.requiredSkills);
  const requiredSkillNames = opportunity.eligibility?.requiredSkills ?? [];
  const userSkills = normalize(profile?.skills);
  const matchedSkills = requiredSkillNames.filter((skill: string) =>
    userSkills.has(String(skill).trim().toLowerCase()),
  );
  const missingSkills = requiredSkillNames.filter(
    (skill: string) => !userSkills.has(String(skill).trim().toLowerCase()),
  );
  let skills: "met" | "unmet" | "partial" | "not_specified";
  if (!requiredSkills.size) skills = "not_specified";
  else if (!matchedSkills.length) skills = "unmet";
  else if (missingSkills.length) skills = "partial";
  else skills = "met";

  const requiredLanguages = normalize(opportunity.eligibility?.languages);
  const userLanguages = normalize(profile?.languages);
  let languages: "met" | "unmet" | "partial" | "not_specified";
  if (!requiredLanguages.size) languages = "not_specified";
  else if (
    [...requiredLanguages].every((language) => userLanguages.has(language))
  )
    languages = "met";
  else if (
    [...requiredLanguages].some((language) => userLanguages.has(language))
  )
    languages = "partial";
  else languages = "unmet";

  const statuses = [geographic, education, skills, languages];
  const readiness = statuses.includes("unmet")
    ? "low"
    : statuses.includes("partial")
      ? "partial"
      : statuses.every((status) => status === "met")
        ? "ready"
        : "needs_review";
  return {
    criteria: { geography: geographic, education, skills, languages },
    matchedSkills,
    missingSkills,
    readiness,
    summary:
      readiness === "ready"
        ? "Your listed profile matches all specified criteria."
        : readiness === "low"
          ? "Some listed requirements are not met."
          : "Some criteria need more information or upskilling.",
    disclaimer: DISCLAIMER,
  };
}

export async function findSkillGapBridge(
  missingSkills: string[],
  targetCategory?: string,
) {
  if (!missingSkills.length) return [];
  const db = await getMongoDatabase();
  const opportunities = await opportunityModel(db);
  const escaped = missingSkills.map((skill) =>
    skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  const regex = new RegExp(escaped.join("|"), "i");
  const rows = await opportunities
    .find({
      status: "published",
      category: {
        $in: ["Free courses", "Paid courses and training", "Apprenticeships"],
      },
      $or: [
        { title: regex },
        { description: regex },
        { "eligibility.requiredSkills": regex },
      ],
    })
    .limit(12)
    .toArray();
  if (targetCategory)
    return rows.filter((row) => row.category !== targetCategory).slice(0, 8);
  return rows;
}
