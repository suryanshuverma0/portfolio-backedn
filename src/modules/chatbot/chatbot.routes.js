import express from "express";

import protectAdmin from "../../middleware/protectAdmin.middleware.js";
import validate from "../../middleware/validate.middleware.js";
import { slidingWindowLimiter } from "../../middleware/rateLimiter.middleware.js";
import { PROVIDERS } from "./chatbot.constants.js";
import { chatbotConfigSchema, apiKeySchema, testSchema, chatSchema } from "./chatbot.validation.js";
import * as service from "./chatbot.service.js";

/*
  AI chatbot for the public portfolio, run entirely from admin → AI Chatbot.

  Public
    GET    /public                 widget config ({ enabled:false } when off)
    POST   /chat                   ask a question
  Admin
    GET    /                       settings (API keys masked)
    PUT    /                       save settings
    PUT    /keys/:provider         save an API key (encrypted at rest)
    DELETE /keys/:provider         remove an API key
    POST   /test                   send a test prompt to a provider
    GET    /usage?days=30          spend, limits, status, daily series
    GET    /knowledge              what the bot is told, with size/cost estimate
    GET    /conversations          saved chats (paged)
    GET    /conversations/:id      one chat
    DELETE /conversations/:id      delete one chat
    DELETE /conversations          delete all chats
*/

const router = express.Router();

const handle = (fn) => async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await fn(req, res) });
  } catch (error) {
    if (error.retryAfter) res.setHeader("Retry-After", error.retryAfter);
    next(error);
  }
};

const providerParam = (req, res, next) =>
  PROVIDERS.includes(req.params.provider)
    ? next()
    : res.status(400).json({ success: false, message: "Unknown provider" });

// Coarse flood guard in front of everything public. The per-visitor limits
// the admin sets are enforced inside the service on top of this.
const publicLimiter = slidingWindowLimiter({
  prefix: "chatbot-public",
  limit: 60,
  windowInSeconds: 60,
  countsAsOffense: false,
});

router.get(
  "/public",
  publicLimiter,
  handle(async (req, res) => {
    res.set("Cache-Control", "no-cache");
    return service.publicView();
  }),
);

router.post(
  "/chat",
  publicLimiter,
  validate(chatSchema),
  handle(async (req) => service.chat(req, req.validatedData)),
);

router.get("/", protectAdmin, handle(async () => service.adminView(await service.getConfig({ fresh: true }))));

router.put(
  "/",
  protectAdmin,
  validate(chatbotConfigSchema),
  handle(async (req) => service.saveConfig(req.validatedData, req.user?.email)),
);

router.put(
  "/keys/:provider",
  protectAdmin,
  providerParam,
  validate(apiKeySchema),
  handle(async (req) => service.setApiKey(req.params.provider, req.validatedData.apiKey, req.user?.email)),
);

router.delete(
  "/keys/:provider",
  protectAdmin,
  providerParam,
  handle(async (req) => service.removeApiKey(req.params.provider, req.user?.email)),
);

router.post(
  "/test",
  protectAdmin,
  validate(testSchema),
  handle(async (req) => service.testProvider(req.validatedData.provider)),
);

router.get(
  "/usage",
  protectAdmin,
  handle(async (req) => service.usageSummary(Math.min(Math.max(Number.parseInt(req.query.days, 10) || 30, 1), 90))),
);

router.get("/knowledge", protectAdmin, handle(async () => service.knowledgePreview()));

router.get(
  "/conversations",
  protectAdmin,
  handle(async (req) =>
    service.listConversations({
      page: Math.max(Number.parseInt(req.query.page, 10) || 1, 1),
      limit: Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100),
    }),
  ),
);

router.get("/conversations/:id", protectAdmin, handle(async (req) => service.getConversation(String(req.params.id))));

router.delete(
  "/conversations/:id",
  protectAdmin,
  handle(async (req) => {
    await service.deleteConversation(String(req.params.id));
    return { deleted: true };
  }),
);

router.delete(
  "/conversations",
  protectAdmin,
  handle(async () => {
    const result = await service.deleteAllConversations();
    return { deleted: result.deletedCount };
  }),
);

export default router;
