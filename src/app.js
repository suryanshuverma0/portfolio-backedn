import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import hpp from "hpp";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import logger from "./utils/logger.js";
import openapiSpec from "./docs/openapi.js";

import { notFound, errorHandler } from "./middleware/error.middleware.js";

import authRoutes from "./modules/auth/auth.routes.js";
import profileRoutes from "./modules/profile/profile.routes.js";
import imageRoutes from "./modules/upload/upload.routes.js";
import educationRoutes from "./modules/education/education.routes.js";
import statsRoutes from "./modules/stats/stat.routes.js";
import experienceRoutes from "./modules/experience/experience.routes.js";
import serviceRoutes from "./modules/services/service.routes.js";
import skillsRoutes from "./modules/skills/skills.routes.js";
import certificateRoutes from "./modules/certificates/certificate.routes.js"
import projectRoutes from "./modules/projects/project.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";
import settingsRoutes from "./modules/settings/settings.routes.js";
import appearanceRoutes from "./modules/appearance/appearance.routes.js";
import accountRoutes from "./modules/auth/account.routes.js";
import pushRoutes from "./modules/push/push.routes.js";
import resumeRoutes from "./modules/resume/resume.routes.js";
import researchRoutes from "./modules/research/research.routes.js";
import productRoutes from "./modules/products/products.routes.js";
import lifeRoutes from "./modules/life/life.routes.js";
import plannerRoutes from "./modules/planner/planner.routes.js";
import bookmarkRoutes from "./modules/bookmarks/bookmarks.routes.js";
import vaultRoutes from "./modules/vault/vault.routes.js";
import boardRoutes from "./modules/boards/boards.routes.js";
import googleAuthRoutes from "./modules/google-auth/googleAuth.routes.js";
import blogRoutes from "./modules/blog/blog.routes.js";
import contactRoutes from "./modules/contact/contact.routes.js";
import passkeyRoutes from "./modules/passkey/passkey.routes.js";
import integrationsRoutes from "./modules/integrations/integrations.routes.js";
import storageRoutes from "./modules/storage/storage.routes.js";
import cardRoutes from "./modules/card/card.routes.js";
import notesRoutes from "./modules/notes/notes.routes.js";
import alertsRoutes from "./modules/alerts/alerts.routes.js";
import backupsRoutes from "./modules/backups/backups.routes.js";
import auditRoutes from "./modules/audit/audit.routes.js";
import blocklistRoutes from "./modules/blocklist/blocklist.routes.js";
import systemRoutes from "./modules/system/system.routes.js";
import searchRoutes from "./modules/search/search.routes.js";
import securityRoutes from "./modules/security/security.routes.js";
import adsRoutes from "./modules/ads/ads.routes.js";
import chatbotRoutes from "./modules/chatbot/chatbot.routes.js";
import sanitizeMongo from "./middleware/sanitizeMongo.middleware.js";
import { auditTrail } from "./modules/audit/audit.service.js";

// The site's own origins are always allowed; the Vite dev server only
// outside production, so a developer's localhost can never call the live
// API with credentials.
const ALLOWED_ORIGINS = [
  "https://suryanshuverma.com.np",
  "https://www.suryanshuverma.com.np",
];
if (process.env.NODE_ENV !== "production") {
  ALLOWED_ORIGINS.push("http://localhost:5173");
}

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: ALLOWED_ORIGINS,
    credentials: true,
  }),
);
app.use(compression());
// Blog posts are markdown with no length cap, easily past the 10kb default
// below — scoped larger limit for just this path, applied before the
// global parser so it wins for blog requests (body-parser skips re-parsing
// an already-consumed request).
app.use("/api/v1/blog", express.json({ limit: "2mb" }));
// Journey tracker batches can exceed 10kb, and arrive as text/plain when sent
// via navigator.sendBeacon (parsed into JSON in the analytics routes).
app.use(
  "/api/v1/analytics/collect",
  express.json({ limit: "64kb" }),
  express.text({ type: "text/plain", limit: "64kb" }),
);
// Notes carry full documents and handwriting (vector ink) on autosave.
app.use("/api/v1/notes", express.json({ limit: "8mb" }));
// Resume configs carry item selections and custom bullet text.
app.use("/api/v1/resume", express.json({ limit: "200kb" }));
app.use("/api/v1/research", express.json({ limit: "200kb" }));
app.use("/api/v1/products", express.json({ limit: "100kb" }));
app.use("/api/v1/life", express.json({ limit: "64kb" }));
app.use("/api/v1/planner", express.json({ limit: "128kb" }));
app.use("/api/v1/bookmarks", express.json({ limit: "3mb" }));
// Vault files arrive already encrypted, as raw bytes.
app.use("/api/v1/vault/files", express.raw({ type: "application/octet-stream", limit: "26mb" }));
app.use("/api/v1/vault", express.json({ limit: "1mb" }));
// Board scenes carry pasted images (base64) — same ceiling as notes.
app.use("/api/v1/boards", express.json({ limit: "8mb" }));
// Restoring a notes backup uploads the whole JSON file.
app.use("/api/v1/backups/restore", express.json({ limit: "50mb" }));
// Chat requests carry the recent conversation; settings carry custom notes.
app.use("/api/v1/chatbot", express.json({ limit: "64kb" }));
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());

/*
  CSRF guard. Session cookies are SameSite=None (the API and the site live
  on different domains), so a hostile page could make the browser send
  them along with a cross-site form or fetch. Any state-changing request
  must therefore come from one of our own origins. Requests without an
  Origin header (curl, server-to-server) carry no browser cookies by
  accident and pass; the literal "null" origin (sandboxed frames,
  file://) does not.
*/
const TRUSTED_ORIGINS = new Set(ALLOWED_ORIGINS);
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (origin === undefined) {
    const referer = req.get("referer");
    if (!referer) return next();
    try {
      if (TRUSTED_ORIGINS.has(new URL(referer).origin)) return next();
    } catch {
      /* fall through */
    }
    return res.status(403).json({ success: false, message: "Cross-site request blocked" });
  }
  if (TRUSTED_ORIGINS.has(origin)) return next();
  return res.status(403).json({ success: false, message: "Cross-site request blocked" });
});
app.use(sanitizeMongo);
app.use(hpp());
app.use(pinoHttp({ logger }));

// Raw spec first (tooling/import into Postman etc.), then the interactive
// UI. Helmet's default CSP (script-src 'self', no 'unsafe-inline') blocks
// swagger-ui-express's own inline bootstrap script, so it's relaxed only
// for this one path — every other route keeps the strict default.
// The API map is only published outside production (or when explicitly
// enabled) — in production it just helps an attacker enumerate routes.
if (process.env.NODE_ENV !== "production" || process.env.PUBLIC_API_DOCS === "true") {
  app.get("/api-docs.json", (req, res) => {
    res.status(200).json(openapiSpec);
  });
  app.use("/api-docs", (req, res, next) => {
    res.removeHeader("Content-Security-Policy");
    next();
  });
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapiSpec));
}

app.get("/", (req, res) => {
  res.status(200).json({ success: true, message: "Portfolio API running" });
});
app.get("/api/v1/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "API healthy",
    uptime: process.uptime(),
    timestamp: new Date(),
  });
});

// Logs admin create/update/delete requests after they finish.
app.use("/api/v1", auditTrail);

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/profile", profileRoutes);
app.use("/api/v1/upload", imageRoutes);
app.use("/api/v1/education", educationRoutes);
app.use("/api/v1/stats", statsRoutes);
app.use("/api/v1/experience", experienceRoutes);
app.use("/api/v1/services", serviceRoutes);
app.use("/api/v1/skill", skillsRoutes);
app.use("/api/v1/certificates", certificateRoutes);
app.use("/api/v1/projects", projectRoutes);
app.use("/api/v1/analytics", analyticsRoutes);
app.use("/api/v1/settings", settingsRoutes);
app.use("/api/v1/appearance", appearanceRoutes);
app.use("/api/v1/account", accountRoutes);
app.use("/api/v1/push", pushRoutes);
app.use("/api/v1/resume", resumeRoutes);
app.use("/api/v1/research", researchRoutes);
app.use("/api/v1/products", productRoutes);
app.use("/api/v1/life", lifeRoutes);
app.use("/api/v1/planner", plannerRoutes);
app.use("/api/v1/bookmarks", bookmarkRoutes);
app.use("/api/v1/vault", vaultRoutes);
app.use("/api/v1/boards", boardRoutes);
app.use("/api/v1/google-auth", googleAuthRoutes);
app.use("/api/v1/blog", blogRoutes);
app.use("/api/v1/contact", contactRoutes);
app.use("/api/v1/passkey", passkeyRoutes);
app.use("/api/v1/integrations", integrationsRoutes);
app.use("/api/v1/storage", storageRoutes);
app.use("/api/v1/card", cardRoutes);
app.use("/api/v1/notes", notesRoutes);
app.use("/api/v1/alerts", alertsRoutes);
app.use("/api/v1/backups", backupsRoutes);
app.use("/api/v1/audit", auditRoutes);
app.use("/api/v1/blocklist", blocklistRoutes);
app.use("/api/v1/system", systemRoutes);
app.use("/api/v1/search", searchRoutes);
app.use("/api/v1/security", securityRoutes);
app.use("/api/v1/ads", adsRoutes);
app.use("/api/v1/chatbot", chatbotRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
