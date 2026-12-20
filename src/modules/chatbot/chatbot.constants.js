// AI providers the chatbot can call. Each has its own encrypted API key,
// model name and per-million-token prices, all edited in admin → AI Chatbot.
export const PROVIDERS = ["gemini", "openai", "anthropic"];

// Starting values for a fresh install. The admin can change every one of
// them; prices are USD per 1 million tokens and are only used to work out
// spend against the budget, so they should match the provider's pricing page.
export const PROVIDER_DEFAULTS = {
  // Flash-Lite: 500 free requests/day vs 20 for Flash; plenty for a portfolio.
  gemini: { model: "gemini-3.5-flash-lite", inputPrice: 0.3, outputPrice: 2.5 },
  openai: { model: "gpt-5-mini", inputPrice: 0.25, outputPrice: 2 },
  anthropic: { model: "claude-haiku-5-5", inputPrice: 0.1, outputPrice: 0.5 },
};

// Portfolio sections the bot's knowledge can be built from.
export const KNOWLEDGE_SECTIONS = [
  "profile",
  "research",
  "experience",
  "education",
  "projects",
  "skills",
  "services",
  "certificates",
  "contact",
];

export const LIMITS = {
  customKnowledgeChars: 20000,
  // Personal notes: a list the admin builds up over time.
  notesMax: 40,
  noteTitleChars: 120,
  noteBodyChars: 3000,
  notesTotalChars: 20000,
  instructionsChars: 3000,
  historyMessageChars: 4000,
  maxHistoryMessages: 20,
};

// Days are counted in UTC: a day's budget resets at 00:00 UTC
// (05:45 in Nepal) and the month's on the 1st.
export const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
export const monthKey = (date = new Date()) => date.toISOString().slice(0, 7);
