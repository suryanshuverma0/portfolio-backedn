import redis from "../../config/redis.js";
import { frontendUrl } from "../../utils/frontendUrl.js";
import Profile from "../profile/profile.model.js";
import Experience from "../experience/experience.model.js";
import Education from "../education/education.model.js";
import Project from "../projects/project.model.js";
import Skill from "../skills/skills.model.js";
import Service from "../services/service.model.js";
import Certificate from "../certificates/certificate.model.js";
import Settings from "../settings/settings.model.js";
import { Research } from "../research/research.routes.js";

/*
  Builds the text the chatbot answers from: the visible portfolio content in
  MongoDB (the same items visitors can see on the site) plus the admin's
  custom notes. A portfolio is small enough to send whole with every
  question, so no vector search is needed. Cached in Redis for 10 minutes;
  saving chatbot settings clears the cache.
*/

const CACHE_KEY = "chatbot:knowledge";
const CACHE_TTL_SECONDS = 600;

const visible = { isVisible: { $ne: false } };
const byOrder = { order: 1, createdAt: -1 };

const clean = (value, max = 1500) =>
  String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const list = (items) => (items || []).map((item) => clean(item, 100)).filter(Boolean).join(", ");

const monthYear = (date) =>
  date ? new Date(date).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "";

const sectionBuilders = {
  profile: async () => {
    const p = await Profile.findOne(visible).lean();
    if (!p) return "";
    return [
      `Name: ${clean(p.name)}`,
      `Headline: ${clean(p.headline)}`,
      p.roles?.length ? `Roles: ${list(p.roles)}` : "",
      p.availability ? `Availability: ${clean(p.availability)}` : "",
      `About: ${clean(p.description, 4000)}`,
    ]
      .filter(Boolean)
      .join("\n");
  },

  research: async () => {
    const items = await Research.find(visible).sort(byOrder).lean();
    return items
      .map((r) => {
        const authors = (r.authors || []).map((a) => (a.self ? `${clean(a.name, 80)} (me)` : clean(a.name, 80))).filter(Boolean);
        const results = (r.highlights || [])
          .map((h) => `${clean(h.environment, 80)}: ${(h.results || []).map((x) => `${clean(x.label, 200)} ${clean(x.value, 60)}`).join("; ")}`)
          .filter(Boolean);
        return [
          `- "${clean(r.title, 300)}"${r.venue ? ` — ${clean(r.venue, 120)}` : ""}${r.status ? ` (${clean(r.status, 80)})` : ""}`,
          r.schedule ? `  Schedule: ${clean(r.schedule, 120)}` : "",
          authors.length ? `  Authors: ${authors.join(", ")}` : "",
          r.summary ? `  Summary: ${clean(r.summary, 3000)}` : "",
          ...results.map((line) => `  Results — ${line}`),
          r.contributions?.length ? `  Contributions: ${r.contributions.map((c) => clean(c, 300)).join(" | ")}` : "",
          r.limitations?.length ? `  Limitations: ${r.limitations.map((c) => clean(c, 300)).join(" | ")}` : "",
          r.technologies?.length ? `  Technologies: ${list(r.technologies)}` : "",
          r.paperUrl ? `  Paper: ${clean(r.paperUrl, 300)}` : "",
          r.doiUrl ? `  DOI: ${clean(r.doiUrl, 300)}` : "",
          r.githubUrl ? `  Code: ${clean(r.githubUrl, 300)}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n");
  },

  experience: async () => {
    const items = await Experience.find(visible).sort({ startDate: -1 }).lean();
    return items
      .map((e) => {
        const end = e.isCurrent ? "present" : monthYear(e.endDate);
        return [
          `- ${clean(e.role)} at ${clean(e.company)} (${[clean(e.employmentType), clean(e.location)].filter(Boolean).join(", ")}), ${monthYear(e.startDate)} – ${end}`,
          `  ${clean(e.description)}`,
          e.technologies?.length ? `  Technologies: ${list(e.technologies)}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n");
  },

  education: async () => {
    const items = await Education.find(visible).sort({ startYear: -1 }).lean();
    return items
      .map((e) =>
        [
          `- ${clean(e.degree)}, ${clean(e.institution)} (${e.startYear} – ${e.current ? "present" : e.endYear || ""})`,
          e.description ? `  ${clean(e.description)}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      )
      .join("\n");
  },

  projects: async () => {
    const items = await Project.find(visible).sort({ featured: -1, ...byOrder }).limit(30).lean();
    const site = frontendUrl();
    return items
      .map((p) =>
        [
          `- ${clean(p.title)} [${clean(p.category)}]${p.featured ? " (featured)" : ""}`,
          `  ${clean(p.description, 1200)}`,
          p.features?.length ? `  Features: ${list(p.features.slice(0, 8))}` : "",
          p.technologies?.length ? `  Technologies: ${list(p.technologies)}` : "",
          `  Details: ${site}/projects/${p.slug}`,
          p.liveUrl ? `  Live: ${clean(p.liveUrl, 300)}` : "",
          p.githubUrl ? `  Code: ${clean(p.githubUrl, 300)}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      )
      .join("\n");
  },

  skills: async () => {
    const items = await Skill.find(visible).sort(byOrder).lean();
    const groups = {};
    items.forEach((s) => {
      (groups[s.category] ||= []).push(s.name);
    });
    return Object.entries(groups)
      .map(([category, names]) => `- ${category}: ${list(names)}`)
      .join("\n");
  },

  services: async () => {
    const items = await Service.find(visible).sort(byOrder).lean();
    return items
      .map((s) =>
        [`- ${clean(s.title)} [${clean(s.category)}]: ${clean(s.description, 800)}`, s.technologies?.length ? `  Technologies: ${list(s.technologies)}` : ""]
          .filter(Boolean)
          .join("\n"),
      )
      .join("\n");
  },

  certificates: async () => {
    const items = await Certificate.find(visible).sort({ year: -1, ...byOrder }).lean();
    return items.map((c) => `- ${clean(c.title)} — ${clean(c.issuer)} (${c.year})`).join("\n");
  },

  // Public contact details only. The phone number is left out on purpose:
  // visitors are pointed to email, socials and the contact form instead.
  contact: async () => {
    const s = await Settings.findOne({}).lean();
    const site = frontendUrl();
    const socials = Object.entries(s?.socials || {}).filter(([, url]) => url);
    return [
      s?.contactEmail ? `Email: ${clean(s.contactEmail, 200)}` : "",
      `Contact form: ${site}/#contact`,
      s?.resumeUrl ? `Resume: ${clean(s.resumeUrl, 300)}` : "",
      ...socials.map(([name, url]) => `${name}: ${clean(url, 300)}`),
    ]
      .filter(Boolean)
      .join("\n");
  },
};

const TITLES = {
  profile: "PROFILE",
  research: "RESEARCH & PUBLICATIONS",
  experience: "WORK EXPERIENCE",
  education: "EDUCATION",
  projects: "PROJECTS",
  skills: "SKILLS",
  services: "SERVICES OFFERED",
  certificates: "CERTIFICATES",
  contact: "CONTACT",
};

export const buildKnowledge = async (config, { fresh = false } = {}) => {
  if (!fresh) {
    const cached = await redis.get(CACHE_KEY);
    if (cached) return cached;
  }

  const enabled = Object.keys(sectionBuilders).filter((key) => config.sections?.[key] !== false);
  const parts = await Promise.all(enabled.map(async (key) => [key, await sectionBuilders[key]()]));

  const blocks = parts.filter(([, text]) => text).map(([key, text]) => `## ${TITLES[key]}\n${text}`);
  const notes = (config.notes || []).filter((n) => n.enabled !== false && n.body?.trim());
  if (notes.length) {
    blocks.push(`## PERSONAL NOTES FROM THE OWNER\n${notes.map((n) => `### ${n.title.trim()}\n${n.body.trim()}`).join("\n\n")}`);
  }
  if (config.customKnowledge) blocks.push(`## ADDITIONAL NOTES FROM THE OWNER\n${config.customKnowledge}`);

  const knowledge = blocks.join("\n\n");
  await redis.setEx(CACHE_KEY, CACHE_TTL_SECONDS, knowledge);
  return knowledge;
};

export const clearKnowledgeCache = () => redis.del(CACHE_KEY);

// Rough size for the admin panel: ~4 characters per token for English text.
export const estimateTokens = (text) => Math.ceil(String(text || "").length / 4);
