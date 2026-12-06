/**
 * Hybrid AI Router
 *
 * Primary:  ibm/granite-4-h-small via watsonx.ai REST (temperature 0)
 * Fallback: gpt-6-luna via OpenAI SDK (reasoning_effort: "low")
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

import https from "node:https";
import OpenAI from "openai";
import { createAdminClient } from "@/lib/supabase/server";

const noKeepAliveAgent = new https.Agent({ keepAlive: false });

/**
 * Custom fetch backed by node:https (keepAlive: false) to bypass Node undici's
 * HTTP/2 session pooling, which can throw "The session has been destroyed" in Next.js dev.
 */
export async function openAiSafeFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const req = new Request(input, init);
  const bodyBuf = req.body ? Buffer.from(await req.arrayBuffer()) : undefined;
  const headers: Record<string, string> = {};
  req.headers.forEach((value, key) => {
    headers[key] = value;
  });
  if (bodyBuf && !headers["content-length"]) {
    headers["content-length"] = String(bodyBuf.byteLength);
  }

  return new Promise<Response>((resolve, reject) => {
    const nodeReq = https.request(
      req.url,
      {
        method: req.method,
        headers,
        agent: noKeepAliveAgent,
        signal: init?.signal ?? undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const resHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (typeof v === "string") {
              resHeaders.set(k, v);
            } else if (Array.isArray(v)) {
              for (const item of v) resHeaders.append(k, item);
            }
          }
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode ?? 200,
              statusText: res.statusMessage ?? "",
              headers: resHeaders,
            })
          );
        });
      }
    );

    nodeReq.on("error", reject);
    if (bodyBuf) {
      nodeReq.write(bodyBuf);
    }
    nodeReq.end();
  });
}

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

const OPENAI_MODEL = process.env.OPENAI_MODEL ?? "gpt-6-luna";
const OPENAI_REASONING_EFFORT = (process.env.OPENAI_REASONING_EFFORT ?? "low") as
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
    signal: AbortSignal.timeout(10_000),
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
function extractTextFromContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const p = part as { type?: string; text?: string };
          if (typeof p.text === "string") return p.text;
          if (p.type === "input_image" || p.type === "image_url") {
            return "[image]";
          }
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function hasImageContent(messages: ChatMessage[]): boolean {
  return messages.some((m) => {
    if (!Array.isArray(m.content)) return false;
    return m.content.some((part) => {
      if (!part || typeof part !== "object") return false;
      const t = (part as { type?: string }).type;
      return t === "input_image" || t === "image_url";
    });
  });
}

function normalizeOpenAiContent(content: unknown): unknown {
  if (!Array.isArray(content)) return content;
  return content.map((part) => {
    if (!part || typeof part !== "object") return part;
    const p = part as {
      type?: string;
      text?: string;
      image_url?: string | { url?: string };
    };
    if (p.type === "text" && typeof p.text === "string") {
      return { type: "input_text", text: p.text };
    }
    if (p.type === "image_url") {
      const url =
        typeof p.image_url === "string"
          ? p.image_url
          : p.image_url?.url ?? "";
      return { type: "input_image", image_url: url };
    }
    return part;
  });
}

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
  /** Optional per-request timeout in milliseconds */
  timeoutMs?: number;
  /** Optional OpenAI model override */
  model?: string;
  /** Optional OpenAI reasoning effort override */
  reasoningEffort?: "low" | "medium" | "high";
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
  const fullText = messages.map((m) => extractTextFromContent(m.content)).join("\n");
  const estimatedInput = estimateTokens(fullText);
  const estimatedTotal = estimatedInput + WATSONX_MAX_NEW_TOKENS;
  const monthlyUsed = await getMonthlyWatsonxTokens();

  let fallbackReason: string | undefined;

  if (opts.forceOpenAI) {
    fallbackReason = "caller requested OpenAI";
  } else if (hasImageContent(messages)) {
    fallbackReason = "multimodal image input requires OpenAI";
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
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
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
  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    timeout: opts.timeoutMs ?? 45_000,
    maxRetries: 1,
    fetch: openAiSafeFetch,
  });

  const selectedModel = opts.model ?? OPENAI_MODEL;
  const payload: {
    model: string;
    reasoning?: { effort: "low" | "medium" | "high" };
    input: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  } = {
    model: selectedModel,
    reasoning: {
      effort: opts.reasoningEffort ?? OPENAI_REASONING_EFFORT,
    },
    input: messages.map((m) => ({
      role: m.role,
      content: normalizeOpenAiContent(m.content) as string,
    })),
  };

  let response;
  try {
    response = await client.responses.create(payload);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("reasoning") && payload.reasoning) {
      delete payload.reasoning;
      response = await client.responses.create(payload);
    } else if (
      msg.includes("connection") ||
      msg.includes("econnreset") ||
      msg.includes("timeout")
    ) {
      await new Promise((r) => setTimeout(r, 800));
      response = await client.responses.create(payload);
    } else {
      throw err;
    }
  }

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
    modelId: selectedModel,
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
    modelId: selectedModel,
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