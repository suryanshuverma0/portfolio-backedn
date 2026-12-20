import { PERSONAS } from "./chatbot.prompt.js";
import mongoose from "mongoose";

import { PROVIDERS, PROVIDER_DEFAULTS, KNOWLEDGE_SECTIONS, LIMITS } from "./chatbot.constants.js";

/* ---------- config: single shared document, like Ads and Settings ---------- */

const providerSchema = (name) =>
  new mongoose.Schema(
    {
      // AES-256-GCM sealed with utils/secretBox.js. Never sent to the browser.
      apiKeyEnc: { type: String, default: "" },
      // Last 4 characters, so the admin can tell which key is saved.
      keyHint: { type: String, default: "" },
      model: { type: String, trim: true, maxlength: 100, default: PROVIDER_DEFAULTS[name].model },
      inputPrice: { type: Number, min: 0, max: 1000, default: PROVIDER_DEFAULTS[name].inputPrice },
      outputPrice: { type: Number, min: 0, max: 1000, default: PROVIDER_DEFAULTS[name].outputPrice },
      keyUpdatedAt: { type: Date, default: null },
    },
    { _id: false },
  );

const providersSchema = new mongoose.Schema(
  Object.fromEntries(PROVIDERS.map((name) => [name, { type: providerSchema(name), default: () => ({}) }])),
  { _id: false },
);

const limitsSchema = new mongoose.Schema(
  {
    perIpPerMinute: { type: Number, min: 1, max: 100, default: 10 },
    perIpPerDay: { type: Number, min: 1, max: 1000, default: 30 },
    dailyMessageCap: { type: Number, min: 0, max: 100000, default: 100 },
    dailyBudgetUsd: { type: Number, min: 0, max: 1000, default: 0 },
    monthlyBudgetUsd: { type: Number, min: 0, max: 10000, default: 1 },
    alertAtPercent: { type: Number, min: 0, max: 100, default: 80 },
    maxMessageChars: { type: Number, min: 50, max: 2000, default: 500 },
    maxOutputTokens: { type: Number, min: 64, max: 8000, default: 600 },
    historyMessages: { type: Number, min: 0, max: 20, default: 6 },
  },
  { _id: false },
);

const sectionsSchema = new mongoose.Schema(
  Object.fromEntries(KNOWLEDGE_SECTIONS.map((key) => [key, { type: Boolean, default: true }])),
  { _id: false },
);

const chatbotSchema = new mongoose.Schema(
  {
    // Master switch: off hides the widget and refuses every chat request.
    enabled: { type: Boolean, default: false },

    provider: { type: String, enum: PROVIDERS, default: "gemini" },
    // Tried once when the main provider errors (bad key, outage, quota).
    fallbackProvider: { type: String, enum: [...PROVIDERS, ""], default: "" },
    providers: { type: providersSchema, default: () => ({}) },

    // Ask reasoning models to think as little as possible. Thinking tokens
    // are billed as output, so this keeps answers fast and cheap.
    lowReasoning: { type: Boolean, default: true },

    limits: { type: limitsSchema, default: () => ({}) },

    botName: { type: String, trim: true, maxlength: 60, default: "Portfolio assistant" },
    // "owner": answers in the first person as the portfolio owner.
    // "assistant": a named assistant that talks about the owner.
    persona: { type: String, enum: PERSONAS, default: "owner" },
    greeting: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "Hi! Ask me anything about my experience, projects or skills.",
    },
    suggestedQuestions: {
      type: [{ type: String, trim: true, maxlength: 120 }],
      default: ["What do you work on?", "Which projects are you proudest of?", "How can I contact you?"],
    },
    instructions: { type: String, trim: true, maxlength: 3000, default: "" },
    customKnowledge: { type: String, trim: true, maxlength: 20000, default: "" },
    // Personal notes, one topic each ("What I'm looking for", "How I work"…).
    // A note with an empty body is kept as a reminder but not sent to the AI.
    notes: {
      type: [
        new mongoose.Schema(
          {
            title: { type: String, trim: true, maxlength: LIMITS.noteTitleChars, required: true },
            body: { type: String, trim: true, maxlength: LIMITS.noteBodyChars, default: "" },
            enabled: { type: Boolean, default: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    sections: { type: sectionsSchema, default: () => ({}) },
    // Shown instead of an answer when the bot is paused by a limit.
    pausedMessage: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "The assistant is taking a break right now. Please use the contact form and I'll get back to you.",
    },
    position: { type: String, enum: ["right", "left"], default: "right" },

    saveConversations: { type: Boolean, default: true },
    retentionDays: { type: Number, min: 1, max: 365, default: 90 },

    updatedBy: { type: String, default: "" },
  },
  { timestamps: true },
);

export const Chatbot = mongoose.model("Chatbot", chatbotSchema);

/* ---------- usage: one document per UTC day ---------- */

const chatbotUsageSchema = new mongoose.Schema(
  {
    day: { type: String, required: true, unique: true }, // YYYY-MM-DD
    month: { type: String, required: true, index: true }, // YYYY-MM
    messages: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    failures: { type: Number, default: 0 },
    // Requests turned away, by reason: rate_limited, daily_cap, budget, disabled.
    blocked: { type: mongoose.Schema.Types.Mixed, default: {} },
    // { gemini: { messages, costUsd }, ... }
    byProvider: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false },
);

export const ChatbotUsage = mongoose.model("ChatbotUsage", chatbotUsageSchema);

/* ---------- conversations (optional, auto-expiring) ---------- */

const chatMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, maxlength: 8000, required: true },
    at: { type: Date, default: Date.now },
    provider: String,
    model: String,
    inputTokens: Number,
    outputTokens: Number,
    costUsd: Number,
  },
  { _id: false },
);

const chatConversationSchema = new mongoose.Schema(
  {
    conversationId: { type: String, required: true, unique: true },
    visitorId: { type: String, maxlength: 100, index: true },
    ip: { type: String, maxlength: 64 },
    country: { type: String, maxlength: 4 },
    page: { type: String, maxlength: 300 },
    messages: { type: [chatMessageSchema], default: [] },
    messageCount: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    // MongoDB's TTL monitor deletes the document once this passes.
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

chatConversationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
chatConversationSchema.index({ updatedAt: -1 });

export const ChatConversation = mongoose.model("ChatConversation", chatConversationSchema);
