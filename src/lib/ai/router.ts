/**
 * Hybrid AI Router
 *
 * Primary:  ibm/granite-4-h-small via watsonx.ai REST (temperature 0)
 * Fallback: gpt-6.1-terra via OpenAI SDK (reasoning_effort: "medium")
 *
 * Fallback triggers:
 *  - Input tokens > WATSONX_MAX_INPUT_TOKENS (3500)
 *  - Projected total > WATSONX_MAX_TOTAL_TOKENS (5000)
 *  - Monthly token budget exhausted (300 000)
 *  - watsonx errors or times out
 *  - Caller explicitly passes { forceOpenAI: true }
 *
 * Hard constraints:
 *  - WATSONX_CHUNKING_ENABLED=false  → never split user content
 *  - WATSONX_TRUNCATION_ENABLED=false → never truncate user content
 */

import OpenAI from "openai";
import { createAdminClient } from "@/lib/supabase/server";

// ── Config ────────────────────────────────────────────────────────────────────

const WATSONX_API_KEY = process.env.WATSONX_API_KEY!;
const WATSONX_PROJECT_ID = process.env.WATSONX_PROJECT_ID!;
const WATSONX_URL = process.env.WATSONX_URL ?? "https://us-south.ml.cloud.ibm.com";
const WATSONX_API_VERSION = process.env.WATSONX_API_VERSION ?? "2023-05-29";
const WATSONX_MODEL_ID = process.env.WATSONX_MODEL_ID ?? "ibm/granite-4-h-small";
const WATSONX_TEMPERATURE = Number(process.env.WATSONX_TEMPERATURE ?? "0");
const WATSONX_MAX_INPUT_TOKENS = Number(process.env.WATSONX_MAX_INPUT_TOKENS ?? "3500");
const WATSONX_MAX_TOTAL_TOKENS = Number(process.env.WATSONX_MAX_TOTAL_TOKENS ?? "5000");
const WATSONX_MAX_NEW_TOKENS = Number(process.env.WATSONX_MAX_TOKENS ?? "1500");
const WATSONX_MONTHLY_TOKEN_LIMIT = Number(process.env.WATSONX_MONTHLY_TOKEN_LIMIT ?? "300000");
const WATSONX_FALLBACK_ENABLED = process.env.WATSONX_FALLBACK_ENABLED !== "false";

const OPENAI_MODEL = process.env.OPENAI_MODEL ?? "gpt-6.1-terra";
const OPENAI_REASONING_EFFORT = (process.env.OPENAI_REASONING_EFFORT ?? "medium") as
  | "low"
  | "medium"
  | "high";

// ── Token cache: monthly watsonx usage ────────────────────────────────────────
let cachedMonthlyTokens: number | null = null;
let cacheExpiresAt = 0;

async function getMonthlyWatsonxTokens(): Promise<number> {
  const now = Date.now();
  if (cachedMonthlyTokens !== null && now < cacheExpiresAt) {
    return cachedMonthlyTokens;
  }
  try {
    const db = createAdminClient();
    const thisMonth = new Date();
    thisMonth.setDate(1);
    thisMonth.setHours(0, 0, 0, 0);
    const { data } = await db
      .from("ai_token_usage_logs")
      .select("total_tokens")
      .eq("provider", "watsonx")
      .gte("created_at", thisMonth.toISOString());
    const total = (data ?? []).reduce((s, r) => s + (r.total_tokens ?? 0), 0);
    cachedMonthlyTokens = total;
    cacheExpiresAt = now + 60_000; // 1-minute cache
    return total;
  } catch {
    return 0;
  }
}

// ── IAM token cache ───────────────────────────────────────────────────────────
let iamToken: string | null = null;
let iamExpiresAt = 0;

async function getIamToken(): Promise<string> {
  const now = Date.now();
  if (iamToken && now < iamExpiresAt) return iamToken;

  const res = await fetch("https://iam.cloud.ibm.com/identity/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ibm:params:oauth:grant-type:apikey",
      apikey: WATSONX_API_KEY,
    }),
  });

  if (!res.ok) {
    throw new Error(`IAM token fetch failed: ${res.status} ${await res.text()}`);
  }

  const json = (await res.json()) as { access_token: string; expires_in: number };
  iamToken = json.access_token;
  iamExpiresAt = now + (json.expires_in - 60) * 1000; // refresh 60s early
  return iamToken;
}

// ── Rough token estimator (4 chars ≈ 1 token) ────────────────────────────────
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface RouterOptions {
  requestType: "scan" | "explain" | "remediate";
  auditId?: string;
  /** Force the OpenAI path even if watsonx limits are not exceeded */
  forceOpenAI?: boolean;
}

export interface RouterResult {
  content: string;
  provider: "watsonx" | "openai";
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  fallbackReason?: string;
}

// ── Main router ───────────────────────────────────────────────────────────────

export async function routeChat(
  messages: ChatMessage[],
  opts: RouterOptions
): Promise<RouterResult> {
  const fullText = messages.map((m) => m.content).join("\n");
  const estimatedInput = estimateTokens(fullText);
  const estimatedTotal = estimatedInput + WATSONX_MAX_NEW_TOKENS;
  const monthlyUsed = await getMonthlyWatsonxTokens();

  let fallbackReason: string | undefined;

  if (opts.forceOpenAI) {
    fallbackReason = "caller requested OpenAI";
  } else if (estimatedInput > WATSONX_MAX_INPUT_TOKENS) {
    fallbackReason = `input tokens ~${estimatedInput} exceeds watsonx limit ${WATSONX_MAX_INPUT_TOKENS}`;
  } else if (estimatedTotal > WATSONX_MAX_TOTAL_TOKENS) {
    fallbackReason = `total tokens ~${estimatedTotal} exceeds watsonx limit ${WATSONX_MAX_TOTAL_TOKENS}`;
  } else if (monthlyUsed >= WATSONX_MONTHLY_TOKEN_LIMIT) {
    fallbackReason = `monthly watsonx budget exhausted (${monthlyUsed}/${WATSONX_MONTHLY_TOKEN_LIMIT})`;
  }

  if (!fallbackReason) {
    // Attempt watsonx primary
    try {
      return await callWatsonx(messages, opts, estimatedInput);
    } catch (err) {
      if (!WATSONX_FALLBACK_ENABLED) throw err;
      fallbackReason = `watsonx error: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  if (!WATSONX_FALLBACK_ENABLED) {
    throw new Error(`watsonx unavailable and fallback disabled: ${fallbackReason}`);
  }

  return await callOpenAI(messages, opts, fallbackReason);
}

// ── watsonx REST call ─────────────────────────────────────────────────────────

async function callWatsonx(
  messages: ChatMessage[],
  opts: RouterOptions,
  estimatedInput: number
): Promise<RouterResult> {
  const token = await getIamToken();
  const endpoint = `${WATSONX_URL}/ml/v1/text/chat?version=${WATSONX_API_VERSION}`;

  const body = {
    model_id: WATSONX_MODEL_ID,
    project_id: WATSONX_PROJECT_ID,
    messages,
    parameters: {
      temperature: WATSONX_TEMPERATURE,
      max_new_tokens: WATSONX_MAX_NEW_TOKENS,
    },
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    throw new Error(`watsonx ${res.status}: ${await res.text()}`);
  }

  const json = (await res.json()) as {
    choices: { message: { content: string } }[];
    usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  };

  const content = json.choices?.[0]?.message?.content ?? "";
  const inputTokens = json.usage?.prompt_tokens ?? estimatedInput;
  const outputTokens = json.usage?.completion_tokens ?? estimateTokens(content);
  const totalTokens = json.usage?.total_tokens ?? inputTokens + outputTokens;

  await logTokenUsage({
    provider: "watsonx",
    modelId: WATSONX_MODEL_ID,
    inputTokens,
    outputTokens,
    totalTokens,
    requestType: opts.requestType,
    auditId: opts.auditId,
  });
  // Invalidate cache so next call reads fresh count
  cachedMonthlyTokens = null;

  return {
    content,
    provider: "watsonx",
    modelId: WATSONX_MODEL_ID,
    inputTokens,
    outputTokens,
    totalTokens,
  };
}

// ── OpenAI call ───────────────────────────────────────────────────────────────

async function callOpenAI(
  messages: ChatMessage[],
  opts: RouterOptions,
  fallbackReason: string
): Promise<RouterResult> {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  const response = await client.responses.create({
    model: OPENAI_MODEL,
    reasoning: { effort: OPENAI_REASONING_EFFORT },
    input: messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  });

  const content =
    response.output
      ?.filter((o) => o.type === "message")
      .flatMap((o) => (o as { content: { type: string; text: string }[] }).content)
      .filter((c) => c.type === "output_text")
      .map((c) => c.text)
      .join("") ?? "";

  const inputTokens = response.usage?.input_tokens ?? 0;
  const outputTokens = response.usage?.output_tokens ?? 0;
  const totalTokens = response.usage?.total_tokens ?? inputTokens + outputTokens;

  await logTokenUsage({
    provider: "openai",
    modelId: OPENAI_MODEL,
    inputTokens,
    outputTokens,
    totalTokens,
    requestType: opts.requestType,
    auditId: opts.auditId,
    fallbackReason,
  });

  return {
    content,
    provider: "openai",
    modelId: OPENAI_MODEL,
    inputTokens,
    outputTokens,
    totalTokens,
    fallbackReason,
  };
}

// ── Token usage logging ───────────────────────────────────────────────────────

async function logTokenUsage(params: {
  provider: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  requestType: string;
  auditId?: string;
  fallbackReason?: string;
}): Promise<void> {
  try {
    const db = createAdminClient();
    await db.from("ai_token_usage_logs").insert({
      provider: params.provider,
      model_id: params.modelId,
      input_tokens: params.inputTokens,
      output_tokens: params.outputTokens,
      total_tokens: params.totalTokens,
      request_type: params.requestType,
      audit_id: params.auditId ?? null,
      fallback_reason: params.fallbackReason ?? null,
    });
  } catch {
    // Non-fatal — never fail a user request because logging failed
  }
}
