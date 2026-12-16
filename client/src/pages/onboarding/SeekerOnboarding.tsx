import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

type Skill = {
  name: string;
  proficiency: "Beginner" | "Intermediate" | "Advanced";
};
type Education = {
  id: string;
  institution: string;
  qualification: string;
  field: string;
  year: string;
  inProgress: boolean;
};
type Certification = {
  id: string;
  name: string;
  organization: string;
  year: string;
  credentialUrl: string;
};
type Experience = {
  id: string;
  role: string;
  organization: string;
  period: string;
  summary: string;
};
type Language = {
  name: string;
  proficiency: "Beginner" | "Intermediate" | "Advanced" | "Native";
};

const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
const inputClass =
  "mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600";

export default function SeekerOnboarding({ onDone }: { onDone: () => void }) {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [fullName, setFullName] = useState("");
  const [professionalHeadline, setProfessionalHeadline] = useState("");
  const [country, setCountry] = useState("");
  const [location, setLocation] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [links, setLinks] = useState({
    github: "",
    linkedin: "",
    portfolio: "",
  });
  const [skills, setSkills] = useState<Skill[]>([]);
  const [skillName, setSkillName] = useState("");
  const [skillLevel, setSkillLevel] =
    useState<Skill["proficiency"]>("Beginner");
  const [education, setEducation] = useState<Education[]>([]);
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [experience, setExperience] = useState<Experience[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [languageName, setLanguageName] = useState("");
  const [languageLevel, setLanguageLevel] =
    useState<Language["proficiency"]>("Intermediate");

  useEffect(() => {
    void api
      .get("/seeker/profile")
      .then(({ data }) => {
        const p = data.profile ?? {};
        setFullName(p.fullName ?? "");
        setProfessionalHeadline(p.professionalHeadline ?? "");
        setCountry(p.country ?? "");
        setLocation(p.location ?? "");
        setPhone(p.phone ?? "");
        setBio(p.bio ?? "");
        setLinks(p.links ?? { github: "", linkedin: "", portfolio: "" });
        setAvatarUrl(p.avatarUrl ?? p.googleAvatarUrl ?? "");
        setSkills(
          p.skillEntries?.length
            ? p.skillEntries
            : (p.skills?.map((name: string) => ({
                name,
                proficiency: "Intermediate" as const,
              })) ?? []),
        );
        setEducation(
          (p.education ?? []).map((row: any) => ({
            ...row,
            id: row.id ?? newId(),
          })),
        );
        setCertifications(
          (p.certifications ?? []).map((row: any) => ({
            ...row,
            id: row.id ?? newId(),
            credentialUrl: row.credentialUrl ?? "",
          })),
        );
        setExperience(
          (p.experience ?? []).map((row: any) => ({
            ...row,
            id: row.id ?? newId(),
            summary: row.summary ?? "",
          })),
        );
        setLanguages(
          p.languageEntries?.length
            ? p.languageEntries
            : (p.languages?.map((name: string) => ({
                name,
                proficiency: "Intermediate" as const,
              })) ?? []),
        );
      })
      .catch((e) =>
        setError(e?.response?.data?.error ?? "Could not load profile"),
      )
      .finally(() => setLoading(false));
  }, []);

  async function compressAvatar(file: File) {
    if (!file.type.startsWith("image/"))
      throw new Error("Please choose an image file.");
    if (file.size > 8 * 1024 * 1024)
      throw new Error("Image must be smaller than 8MB.");
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is unavailable.");
    const size = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - size) / 2,
      sy = (bitmap.height - size) / 2;
    ctx.drawImage(bitmap, sx, sy, size, size, 0, 0, 256, 256);
    let quality = 0.88;
    let blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    while (blob && blob.size > 500 * 1024 && quality > 0.5) {
      quality -= 0.1;
      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
    }
    if (!blob || blob.size > 500 * 1024)
      throw new Error("Could not compress image below 500KB.");
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read image."));
      reader.readAsDataURL(blob);
    });
  }
  async function handleAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      setAvatarUrl(await compressAvatar(file));
      setMessage("Profile photo ready. Save your profile to apply it.");
    } catch (e: any) {
      setError(e.message || "Could not process photo");
    }
  }

  async function save() {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const completeEducation = education.filter(
        (row) =>
          row.institution.trim() &&
          row.qualification.trim() &&
          row.field.trim(),
      );
      const completeCertifications = certifications.filter(
        (row) => row.name.trim() && row.organization.trim(),
      );
      const completeExperience = experience.filter(
        (row) =>
          row.role.trim() && row.organization.trim() && row.period.trim(),
      );
      const res = await api.put("/seeker/profile", {
        fullName,
        professionalHeadline,
        country,
        location,
        phone,
        bio,
        links,
        avatarUrl,
        skillEntries: skills,
        skills: skills.map((skill) => skill.name),
        education: completeEducation,
        certifications: completeCertifications,
        experience: completeExperience,
        languageEntries: languages,
        languages: languages.map((language) => language.name),
      });
      setMessage(`Profile saved — ${res.data.profileCompletion}% complete.`);
    } catch (e: any) {
      setError(e?.response?.data?.error ?? "Could not save profile");
    } finally {
      setSaving(false);
    }
  }

  function addSkill() {
    const name = skillName.trim();
    if (!name) return;
    setSkills((current) => [
      ...current.filter(
        (skill) => skill.name.toLowerCase() !== name.toLowerCase(),
      ),
      { name, proficiency: skillLevel },
    ]);
    setSkillName("");
  }
  function addLanguage() {
    const name = languageName.trim();
    if (!name) return;
    setLanguages((current) => [
      ...current.filter(
        (language) => language.name.toLowerCase() !== name.toLowerCase(),
      ),
      { name, proficiency: languageLevel },
    ]);
    setLanguageName("");
  }

  if (loading)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm text-slate-500">Loading profile…</p>
      </main>
    );

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-start justify-between">
          <div>
            <p className="text-xs font-black text-blue-600">
              PROFILE & CREDENTIALS
            </p>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Build your TrueStep profile
            </h1>
          </div>
          <button
            type="button"
            onClick={onDone}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600"
          >
            Back to dashboard
          </button>
        </header>
        {message && (
          <div className="mt-5 rounded-lg border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">
            {message}
          </div>
        )}
        {error && (
          <div className="mt-5 rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600">
            {error}
          </div>
        )}
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 text-xl font-black text-blue-600">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Profile"
                  className="h-full w-full object-cover"
                />
              ) : (
                (fullName || user?.email || "S").slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <h2 className="text-sm font-black">Profile photo</h2>
              <p className="mt-1 text-xs text-slate-500">
                Optional · JPEG or WebP · 256 × 256 · maximum 500KB
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleAvatar}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-black text-white"
                >
                  Upload photo
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarUrl("");
                      setMessage("Photo removed. Save to apply.");
                    }}
                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600"
                  >
                    Remove photo
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-black">Basic details</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-bold">
              Full name
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className={inputClass}
              />
            </label>
            <label className="text-sm font-bold">
              Professional headline
              <input
                value={professionalHeadline}
                onChange={(e) => setProfessionalHeadline(e.target.value)}
                placeholder="e.g. Frontend Developer"
                className={inputClass}
              />
            </label>
            <label className="text-sm font-bold">
              Location
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City, Country"
                className={inputClass}
              />
            </label>
            <label className="text-sm font-bold">
              Country
              <input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-bold">
              Phone number
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-bold sm:col-span-2">
              Bio
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={3000}
                className={`${inputClass} min-h-28 resize-y`}
              />
            </label>
            {(["github", "linkedin", "portfolio"] as const).map((key) => (
              <label key={key} className="text-sm font-bold capitalize">
                {key} link
                <input
                  type="url"
                  value={links[key]}
                  onChange={(e) =>
                    setLinks((current) => ({
                      ...current,
                      [key]: e.target.value,
                    }))
                  }
                  placeholder={`https://${key}.com/...`}
                  className={inputClass}
                />
              </label>
            ))}
          </div>
        </section>

        <CredentialSection title="Skills" subtitle="Add skills and proficiency">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSkill();
                }
              }}
              placeholder="Add a skill"
              className={`${inputClass} mt-0 flex-1`}
            />
            <select
              value={skillLevel}
              onChange={(e) =>
                setSkillLevel(e.target.value as Skill["proficiency"])
              }
              className="mt-0 rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
            >
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
            <button
              type="button"
              onClick={addSkill}
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-black text-white"
            >
              Add
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {skills.map((skill) => {
              const index = skills.indexOf(skill);
              return (
                <span
                  key={`${skill.name}-${index}`}
                  className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                >
                  <span>{skill.name}</span>
                  <select
                    value={skill.proficiency}
                    onChange={(e) =>
                      setSkills((current) =>
                        current.map((row, i) =>
                          i === index
                            ? {
                                ...row,
                                proficiency: e.target
                                  .value as Skill["proficiency"],
                              }
                            : row,
                        ),
                      )
                    }
                    className="border-0 bg-transparent text-[11px] text-slate-500 outline-none"
                  >
                    <option>Beginner</option>
                    <option>Intermediate</option>
                    <option>Advanced</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSkills((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                    className="text-slate-400"
                  >
                    ×
                  </button>
                </span>
              );
            })}
            {skills.length === 0 && (
              <p className="text-xs text-slate-500">No skills added yet.</p>
            )}
          </div>
        </CredentialSection>

        <CredentialSection
          title="Education"
          subtitle="Add institutions and qualifications"
        >
          <button
            type="button"
            onClick={() =>
              setEducation((current) => [
                ...current,
                {
                  id: newId(),
                  institution: "",
                  qualification: "",
                  field: "",
                  year: "",
                  inProgress: false,
                },
              ])
            }
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-blue-600"
          >
            + Add education
          </button>
          <div className="mt-4 space-y-3">
            {education.map((row, index) => (
              <div
                key={row.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    aria-label="Institution"
                    value={row.institution}
                    onChange={(e) =>
                      setEducation((current) =>
                        current.map((r, i) =>
                          i === index
                            ? { ...r, institution: e.target.value }
                            : r,
                        ),
                      )
                    }
                    placeholder="Institution"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    aria-label="Qualification level"
                    value={row.qualification}
                    onChange={(e) =>
                      setEducation((current) =>
                        current.map((r, i) =>
                          i === index
                            ? { ...r, qualification: e.target.value }
                            : r,
                        ),
                      )
                    }
                    placeholder="Qualification level"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    aria-label="Field of study"
                    value={row.field}
                    onChange={(e) =>
                      setEducation((current) =>
                        current.map((r, i) =>
                          i === index ? { ...r, field: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Field of study"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <input
                      aria-label="Graduation year"
                      value={row.year}
                      disabled={row.inProgress}
                      onChange={(e) =>
                        setEducation((current) =>
                          current.map((r, i) =>
                            i === index ? { ...r, year: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="Graduation year"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                    />
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={row.inProgress}
                        onChange={(e) =>
                          setEducation((current) =>
                            current.map((r, i) =>
                              i === index
                                ? {
                                    ...r,
                                    inProgress: e.target.checked,
                                    year: e.target.checked ? "" : r.year,
                                  }
                                : r,
                            ),
                          )
                        }
                      />
                      In progress
                    </label>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEducation((current) =>
                      current.filter((_, i) => i !== index),
                    )
                  }
                  className="mt-3 text-xs font-bold text-rose-600"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </CredentialSection>

        <CredentialSection
          title="Certifications & training"
          subtitle="Add certificates and short courses"
        >
          <button
            type="button"
            onClick={() =>
              setCertifications((current) => [
                ...current,
                {
                  id: newId(),
                  name: "",
                  organization: "",
                  year: "",
                  credentialUrl: "",
                },
              ])
            }
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-blue-600"
          >
            + Add certification
          </button>
          <div className="mt-4 space-y-3">
            {certifications.map((row, index) => (
              <div
                key={row.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={row.name}
                    onChange={(e) =>
                      setCertifications((current) =>
                        current.map((r, i) =>
                          i === index ? { ...r, name: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Course / certificate name"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    value={row.organization}
                    onChange={(e) =>
                      setCertifications((current) =>
                        current.map((r, i) =>
                          i === index
                            ? { ...r, organization: e.target.value }
                            : r,
                        ),
                      )
                    }
                    placeholder="Issuing organization"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    value={row.year}
                    onChange={(e) =>
                      setCertifications((current) =>
                        current.map((r, i) =>
                          i === index ? { ...r, year: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Year"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    type="url"
                    value={row.credentialUrl}
                    onChange={(e) =>
                      setCertifications((current) =>
                        current.map((r, i) =>
                          i === index
                            ? { ...r, credentialUrl: e.target.value }
                            : r,
                        ),
                      )
                    }
                    placeholder="Credential URL (optional)"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCertifications((current) =>
                      current.filter((_, i) => i !== index),
                    )
                  }
                  className="mt-3 text-xs font-bold text-rose-600"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </CredentialSection>

        <CredentialSection
          title="Experience"
          subtitle="Add roles and organizations"
        >
          <button
            type="button"
            onClick={() =>
              setExperience((current) => [
                ...current,
                {
                  id: newId(),
                  role: "",
                  organization: "",
                  period: "",
                  summary: "",
                },
              ])
            }
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-blue-600"
          >
            + Add experience
          </button>
          <div className="mt-4 space-y-3">
            {experience.map((row, index) => (
              <div
                key={row.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={row.role}
                    onChange={(e) =>
                      setExperience((current) =>
                        current.map((r, i) =>
                          i === index ? { ...r, role: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Role"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    value={row.organization}
                    onChange={(e) =>
                      setExperience((current) =>
                        current.map((r, i) =>
                          i === index
                            ? { ...r, organization: e.target.value }
                            : r,
                        ),
                      )
                    }
                    placeholder="Organization"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    value={row.period}
                    onChange={(e) =>
                      setExperience((current) =>
                        current.map((r, i) =>
                          i === index ? { ...r, period: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Period e.g. 2023 — Present"
                    className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <textarea
                    value={row.summary}
                    onChange={(e) =>
                      setExperience((current) =>
                        current.map((r, i) =>
                          i === index ? { ...r, summary: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Summary"
                    className="sm:col-span-2 min-h-24 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setExperience((current) =>
                      current.filter((_, i) => i !== index),
                    )
                  }
                  className="mt-3 text-xs font-bold text-rose-600"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </CredentialSection>

        <CredentialSection
          title="Languages"
          subtitle="Add spoken languages and proficiency"
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={languageName}
              onChange={(e) => setLanguageName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addLanguage();
                }
              }}
              placeholder="Language"
              className={`${inputClass} mt-0 flex-1`}
            />
            <select
              value={languageLevel}
              onChange={(e) =>
                setLanguageLevel(e.target.value as Language["proficiency"])
              }
              className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
            >
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
              <option>Native</option>
            </select>
            <button
              type="button"
              onClick={addLanguage}
              className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-black text-white"
            >
              Add
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {languages.map((language, index) => (
              <span
                key={`${language.name}-${index}`}
                className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
              >
                <span>{language.name}</span>
                <select
                  value={language.proficiency}
                  onChange={(e) =>
                    setLanguages((current) =>
                      current.map((row, i) =>
                        i === index
                          ? {
                              ...row,
                              proficiency: e.target
                                .value as Language["proficiency"],
                            }
                          : row,
                      ),
                    )
                  }
                  className="border-0 bg-transparent text-[11px] text-slate-500 outline-none"
                >
                  <option>Beginner</option>
                  <option>Intermediate</option>
                  <option>Advanced</option>
                  <option>Native</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setLanguages((current) =>
                      current.filter((_, i) => i !== index),
                    )
                  }
                  className="text-slate-400"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </CredentialSection>

        <div className="sticky bottom-4 mt-5 flex justify-end rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-blue-600 px-5 py-3 text-xs font-black text-white disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save profile"}
          </button>
        </div>
      </div>
    </main>
  );
}

function CredentialSection({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-black">{title}</h2>
        <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
