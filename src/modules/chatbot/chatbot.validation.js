import { PERSONAS } from "./chatbot.prompt.js";
import { z } from "zod";

import { PROVIDERS, KNOWLEDGE_SECTIONS, LIMITS } from "./chatbot.constants.js";

const providerSettings = z
  .object({
    model: z.string().trim().min(1, "Enter a model name").max(100),
    inputPrice: z.number().min(0).max(1000),
    outputPrice: z.number().min(0).max(1000),
  })
  .strict();

const limits = z
  .object({
    perIpPerMinute: z.number().int().min(1).max(100),
    perIpPerDay: z.number().int().min(1).max(1000),
    dailyMessageCap: z.number().int().min(0).max(100000),
    dailyBudgetUsd: z.number().min(0).max(1000),
    monthlyBudgetUsd: z.number().min(0).max(10000),
    alertAtPercent: z.number().int().min(0).max(100),
    maxMessageChars: z.number().int().min(50).max(2000),
    maxOutputTokens: z.number().int().min(64).max(8000),
    historyMessages: z.number().int().min(0).max(LIMITS.maxHistoryMessages),
  })
  .strict();

// Everything on the settings form. API keys have their own endpoint so a
// normal save never sends, logs or overwrites them.
export const chatbotConfigSchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(PROVIDERS),
    fallbackProvider: z.enum([...PROVIDERS, ""]),
    providers: z.object(Object.fromEntries(PROVIDERS.map((name) => [name, providerSettings]))).strict(),
    lowReasoning: z.boolean(),
    limits,
    botName: z.string().trim().min(1).max(60),
    // Optional so an admin page from before this setting still saves.
    persona: z.enum(PERSONAS).optional(),
    greeting: z.string().trim().max(300),
    suggestedQuestions: z.array(z.string().trim().min(1).max(120)).max(6),
    instructions: z.string().trim().max(LIMITS.instructionsChars),
    customKnowledge: z.string().trim().max(LIMITS.customKnowledgeChars),
    // Optional so an admin page from before notes existed still saves.
    notes: z
      .array(
        z
          .object({
            title: z.string().trim().min(1, "Every note needs a title").max(LIMITS.noteTitleChars),
            body: z.string().trim().max(LIMITS.noteBodyChars),
            enabled: z.boolean(),
          })
          .strict(),
      )
      .max(LIMITS.notesMax)
      .refine((notes) => notes.reduce((sum, n) => sum + n.body.length, 0) <= LIMITS.notesTotalChars, {
        message: `Personal notes can total at most ${LIMITS.notesTotalChars.toLocaleString("en-US")} characters`,
      })
      .optional(),
    // Each key optional: an admin page from before a section existed still saves.
    sections: z.object(Object.fromEntries(KNOWLEDGE_SECTIONS.map((key) => [key, z.boolean().optional()]))).strict(),
    pausedMessage: z.string().trim().min(1).max(300),
    position: z.enum(["right", "left"]),
    saveConversations: z.boolean(),
    retentionDays: z.number().int().min(1).max(365),
  })
  .strict()
  .refine((value) => value.fallbackProvider !== value.provider, {
    message: "The fallback provider must be different from the main one",
    path: ["fallbackProvider"],
  });

export const apiKeySchema = z
  .object({
    apiKey: z
      .string()
      .trim()
      .min(10, "That doesn't look like an API key")
      .max(300)
      .regex(/^[\x21-\x7e]+$/, "API keys can't contain spaces or special characters"),
  })
  .strict();

export const testSchema = z
  .object({
    provider: z.enum(PROVIDERS),
  })
  .strict();

const historyItem = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(LIMITS.historyMessageChars),
  })
  .strict();

// Message length is checked against the admin's limit in the service,
// since that limit lives in the database.
export const chatSchema = z
  .object({
    conversationId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "Invalid conversation id"),
    visitorId: z.string().max(100).optional(),
    page: z.string().max(300).optional(),
    message: z.string().trim().min(1, "Type a message").max(2000),
    history: z.array(historyItem).max(LIMITS.maxHistoryMessages).default([]),
  })
  .strict();
