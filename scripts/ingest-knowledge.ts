/**
 * Knowledge Ingestion Script
 *
 * Fetches verified regulatory sources, parses HTML with cheerio,
 * computes SHA-256 checksums, and upserts idempotently into Supabase.
 *
 * Usage: npm run ingest:knowledge
 *
 * Allowed domains:
 *   www.w3.org, www.ada.gov, www.access-board.gov,
 *   www.nyc.gov, www.schools.nyc.gov (specific path only)
 *
 * Hard constraints:
 *   - Never crawls www.schools.nyc.gov indiscriminately (allowlist enforced)
 *   - Deterministic cheerio parse first; Browserbase + Playwright fallback for JS-rendered pages
 *   - SHA-256 deduplication prevents duplicate upserts
 *   - Sanitizes content against indirect prompt injection before storing
 */

import { createHash } from "crypto";
import { createClient } from "@supabase/supabase-js";
import * as cheerio from "cheerio";
import type { Database } from "../src/types/database";

// ── Environment ───────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_SECRET = process.env.SUPABASE_SECRET_KEY!;
const BROWSERBASE_API_KEY = process.env.BROWSERBASE_API_KEY;
const BROWSERBASE_PROJECT_ID = process.env.BROWSERBASE_PROJECT_ID;

if (!SUPABASE_URL || !SUPABASE_SECRET) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY");
  process.exit(1);
}

const db = createClient<Database>(SUPABASE_URL, SUPABASE_SECRET, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ── Allowed domain / path allowlist ───────────────────────────────────────────

const ALLOWED_ORIGINS = new Set([
  "https://www.w3.org",
  "https://www.ada.gov",
  "https://www.access-board.gov",
  "https://www.nyc.gov",
]);

// Schools.nyc.gov: only this exact path prefix is allowed
const SCHOOLS_NYC_ALLOWED_PREFIX =
  "https://www.schools.nyc.gov/about-us/policies/website-accessibility";

function isAllowedUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "https:") return false;
    const origin = `${u.protocol}//${u.host}`;
    if (ALLOWED_ORIGINS.has(origin)) return true;
    if (urlStr.startsWith(SCHOOLS_NYC_ALLOWED_PREFIX)) return true;
    return false;
  } catch {
    return false;
  }
}

// ── Injection sanitization ────────────────────────────────────────────────────

const INJECTION_PATTERNS = [
  /ignore (previous|prior|above|all) instructions/i,
  /system prompt/i,
  /jailbreak/i,
  /DAN mode/i,
  /</,
];

function sanitizeText(text: string): string {
  let out = text;
  for (const p of INJECTION_PATTERNS) {
    out = out.replace(p, "[removed]");
  }
  return out;
}

// ── SHA-256 checksum ──────────────────────────────────────────────────────────

function sha256(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

// ── HTML fetching ─────────────────────────────────────────────────────────────

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": "EquiRead-KnowledgeBot/1.0 (+https://equiread.app)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.text();
}

async function fetchHtmlWithBrowserbase(url: string): Promise<string> {
  if (!BROWSERBASE_API_KEY || !BROWSERBASE_PROJECT_ID) {
    throw new Error("Browserbase credentials not configured");
  }

  // Create a session
  const sessRes = await fetch("https://www.browserbase.com/v1/sessions", {
    method: "POST",
    headers: {
      "X-BB-API-Key": BROWSERBASE_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ projectId: BROWSERBASE_PROJECT_ID }),
  });
  if (!sessRes.ok) throw new Error(`Browserbase session: ${sessRes.status}`);
  const sess = (await sessRes.json()) as { id: string; connectUrl: string };

  // Use playwright via Browserbase WS
  const { chromium } = await import("playwright");
  const browser = await chromium.connectOverCDP(sess.connectUrl);
  try {
    const ctx = browser.contexts()[0] ?? (await browser.newContext());
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(2000);
    return await page.content();
  } finally {
    await browser.close();
  }
}

// ── HTML → plain text via cheerio ─────────────────────────────────────────────

function parseHtmlToText(html: string): { title: string; plainText: string } {
  const $ = cheerio.load(html);

  // Strip noise elements
  $("nav, header, footer, script, style, noscript, aside, [role=banner], [role=navigation]").remove();

  const title = $("title").first().text().trim() || $("h1").first().text().trim() || "Untitled";

  // Preserve section anchors by keeping id attributes in the text
  const lines: string[] = [];
  $("h1, h2, h3, h4, h5, h6, p, li, dt, dd, blockquote, pre, td, th").each((_i, el) => {
    const id = $(el).attr("id");
    const text = $(el).text().trim();
    if (text) {
      lines.push(id ? `[#${id}] ${text}` : text);
    }
  });

  return { title, plainText: sanitizeText(lines.join("\n")) };
}

// ── Upsert a document ─────────────────────────────────────────────────────────

async function upsertDocument(params: {
  sourceId: string;
  url: string;
  html: string;
  title: string;
  plainText: string;
}): Promise<{ docId: string; wasNew: boolean }> {
  const checksum = sha256(params.html);

  // Check if this checksum already exists
  const { data: existing } = await db
    .from("regulatory_documents")
    .select("id")
    .eq("url", params.url)
    .eq("sha256_checksum", checksum)
    .maybeSingle();

  if (existing) {
    return { docId: existing.id, wasNew: false };
  }

  const { data, error } = await db
    .from("regulatory_documents")
    .upsert(
      {
        source_id: params.sourceId,
        url: params.url,
        title: params.title,
        raw_html: params.html,
        plain_text: params.plainText,
        sha256_checksum: checksum,
        verified: true,
        fetched_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "url,sha256_checksum", ignoreDuplicates: true }
    )
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`upsertDocument error: ${error.message}`);
  return { docId: data?.id ?? "", wasNew: true };
}

// ── Chunk and upsert knowledge chunks ────────────────────────────────────────

async function upsertChunks(
  docId: string,
  plainText: string,
  contentType: string
): Promise<number> {
  // Split on blank lines to get paragraph-level chunks
  const rawChunks = plainText
    .split(/\n{2,}/)
    .map((c) => c.trim())
    .filter((c) => c.length > 50);

  let upserted = 0;
  for (let i = 0; i < rawChunks.length; i++) {
    const content = rawChunks[i];
    const checksum = sha256(content);

    // Extract anchor from [#anchor] prefix if present
    const anchorMatch = content.match(/^\[#([^\]]+)\]/);
    const sectionAnchor = anchorMatch ? `#${anchorMatch[1]}` : null;

    const { error } = await db.from("knowledge_chunks").upsert(
      {
        document_id: docId,
        content_type: contentType as never,
        chunk_index: i,
        content,
        section_anchor: sectionAnchor,
        sha256_checksum: checksum,
        verified: true,
      },
      { onConflict: "document_id,sha256_checksum", ignoreDuplicates: true }
    );
    if (!error) upserted++;
  }
  return upserted;
}

// ── Main ingestion loop ───────────────────────────────────────────────────────

async function run(): Promise<void> {
  console.log("EquiRead Knowledge Ingestion — starting");

  // Load all verified sources from DB
  const { data: sources, error: srcErr } = await db
    .from("regulatory_sources")
    .select("id, name, base_url, content_type")
    .eq("verified", true);

  if (srcErr) {
    console.error("Failed to load sources:", srcErr.message);
    process.exit(1);
  }

  for (const source of sources ?? []) {
    const url = source.base_url;

    if (!isAllowedUrl(url)) {
      console.warn(`SKIP (not in allowlist): ${url}`);
      continue;
    }

    // Create ingestion log entry
    const { data: logEntry } = await db
      .from("knowledge_ingestion_logs")
      .insert({
        source_id: source.id,
        url,
        status: "pending",
        started_at: new Date().toISOString(),
      })
      .select("id")
      .maybeSingle();

    const logId = logEntry?.id;

    try {
      console.log(`Fetching: ${url}`);

      let html: string;
      try {
        html = await fetchHtml(url);
      } catch (staticErr) {
        console.log(`  static fetch failed (${(staticErr as Error).message}), trying Browserbase…`);
        html = await fetchHtmlWithBrowserbase(url);
      }

      const { title, plainText } = parseHtmlToText(html);
      const { docId, wasNew } = await upsertDocument({
        sourceId: source.id,
        url,
        html,
        title,
        plainText,
      });

      let chunksUpserted = 0;
      if (wasNew) {
        chunksUpserted = await upsertChunks(docId, plainText, source.content_type);
      }

      console.log(`  ✓ ${title} (${wasNew ? "new" : "unchanged"}, ${chunksUpserted} chunks)`);

      if (logId) {
        await db
          .from("knowledge_ingestion_logs")
          .update({
            status: "success",
            documents_upserted: wasNew ? 1 : 0,
            chunks_upserted: chunksUpserted,
            completed_at: new Date().toISOString(),
          })
          .eq("id", logId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  ✗ ${url}: ${msg}`);
      if (logId) {
        await db
          .from("knowledge_ingestion_logs")
          .update({
            status: "failed",
            error_message: msg,
            completed_at: new Date().toISOString(),
          })
          .eq("id", logId);
      }
    }
  }

  console.log("Knowledge ingestion complete.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
