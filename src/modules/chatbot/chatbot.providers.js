import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

/*
  One function per provider, all with the same shape:

    generate({ apiKey, model, system, messages, maxOutputTokens, lowReasoning })
      → { text, inputTokens, outputTokens }

  `messages` is [{ role: "user" | "assistant", content }], oldest first,
  ending with the visitor's question. Output tokens include any thinking
  tokens, because providers bill those as output.

  Failures throw a ProviderError with a message that is safe to show the
  admin (never the API key) and the HTTP status the provider returned.
*/

const TIMEOUT_MS = 30000;

export class ProviderError extends Error {
  constructor(provider, message, status) {
    super(message);
    this.name = "ProviderError";
    this.provider = provider;
    this.status = status;
  }
}

const describeStatus = (status) => {
  if (status === 401 || status === 403) return "The API key was rejected. Check that it's correct and active.";
  if (status === 404) return "The model wasn't found. Check the model name.";
  if (status === 429) return "The provider's rate limit or quota was reached.";
  if (status >= 500) return "The provider is having problems right now.";
  return null;
};

const wrap = (provider, error) => {
  if (error instanceof ProviderError) return error;
  const status = Number(error?.status) || undefined;
  const detail = String(error?.message || "Request failed").slice(0, 300);
  return new ProviderError(provider, describeStatus(status) || detail, status);
};

// Reasoning-effort controls exist only on some model families, and sending
// one to a model that doesn't support it is a 400. So they are added only
// for families known to accept them; other models run on their defaults.
const claudeSupportsEffort = (model) => /^claude-(opus|sonnet|haiku|fable|mythos)-(4-[6-9]|[5-9])/.test(model);
const openaiIsReasoningModel = (model) => /^(gpt-5|o\d)/.test(model);
const geminiThinkingConfig = (model) => {
  if (/^gemini-[3-9]/.test(model)) return { thinkingLevel: ThinkingLevel.LOW };
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  return undefined;
};

/* ---------- Gemini ---------- */

const gemini = async ({ apiKey, model, system, messages, maxOutputTokens, lowReasoning }) => {
  const ai = new GoogleGenAI({ apiKey });
  const thinkingConfig = lowReasoning ? geminiThinkingConfig(model) : undefined;

  const response = await ai.models.generateContent({
    model,
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    config: {
      systemInstruction: system,
      maxOutputTokens,
      ...(thinkingConfig ? { thinkingConfig } : {}),
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    },
  });

  const usage = response.usageMetadata || {};
  return {
    text: response.text || "",
    inputTokens: usage.promptTokenCount || 0,
    outputTokens: (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0),
  };
};

/* ---------- OpenAI ---------- */

const openai = async ({ apiKey, model, system, messages, maxOutputTokens, lowReasoning }) => {
  const client = new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  const reasoning = openaiIsReasoningModel(model);

  const response = await client.chat.completions.create({
    model,
    messages: [{ role: reasoning ? "developer" : "system", content: system }, ...messages],
    max_completion_tokens: maxOutputTokens,
    ...(reasoning && lowReasoning ? { reasoning_effort: "low" } : {}),
  });

  return {
    text: response.choices?.[0]?.message?.content || "",
    inputTokens: response.usage?.prompt_tokens || 0,
    outputTokens: response.usage?.completion_tokens || 0,
  };
};

/* ---------- Anthropic (Claude) ---------- */

const anthropic = async ({ apiKey, model, system, messages, maxOutputTokens, lowReasoning }) => {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });

  const response = await client.messages.create({
    model,
    max_tokens: maxOutputTokens,
    system,
    messages,
    ...(lowReasoning && claudeSupportsEffort(model) ? { output_config: { effort: "low" } } : {}),
  });

  if (response.stop_reason === "refusal") {
    throw new ProviderError("anthropic", "Claude declined to answer this message.", 200);
  }

  return {
    text: response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("")
      .trim(),
    inputTokens: response.usage?.input_tokens || 0,
    outputTokens: response.usage?.output_tokens || 0,
  };
};

const ADAPTERS = { gemini, openai, anthropic };

export const generate = async (provider, options) => {
  const adapter = ADAPTERS[provider];
  if (!adapter) throw new ProviderError(provider, `Unknown provider "${provider}"`);

  let result;
  try {
    result = await adapter(options);
  } catch (error) {
    throw wrap(provider, error);
  }

  if (!result.text.trim()) {
    const error = new ProviderError(
      provider,
      "The model returned an empty answer. Raise \"Max answer tokens\" or turn on \"Keep reasoning low\".",
    );
    // The tokens were still billed, so the budget must still count them.
    error.usage = { inputTokens: result.inputTokens, outputTokens: result.outputTokens };
    throw error;
  }
  return result;
};
