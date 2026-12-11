import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import mammoth from "mammoth";
import PDFParser from "pdf2json";
import { routeChat } from "@/lib/ai/router";
import { launchChromiumBrowser } from "@/lib/browser/launch-chromium";
import { sanitizeAiOutput } from "@/lib/knowledge/citations";
import { getCriterionByNumber } from "@/lib/knowledge/retrieval";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_DOC_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export type ReadingLevel = "plain" | "easy" | "very_easy";

const LEVEL_INSTRUCTIONS: Record<ReadingLevel, string> = {
  plain: `Target level: PLAIN LANGUAGE (clearer vocabulary and sentence structure).
- Rewrite every paragraph and item into clear, direct sentences (12-18 words) using active voice.
- Preserve EVERY heading, section, list item, table row, statistic, date, name, and markdown link ([Label](https://...)).
- Explain difficult words or abbreviations inline in parentheses when helpful (e.g., CUNY (City University of New York)).
- Only use **Important:**, **Deadline:**, or **Requirement:** if an explicit deadline, requirement, or instruction is actually present in the source section.`,
  easy: `Target level: EASY READ (short sentences, simple vocabulary, clear organization).
- Rewrite every item into short, clear sentences (10-15 words) using everyday words.
- Keep EVERY heading (##, ###), list item (- , 1. ), table row (| ... |), statistic, date, name, and markdown link ([Label](https://...)).
- Explain difficult words and abbreviations in simple language inline.
- Only highlight **Important:**, **Deadline:**, or **Requirement:** when that exact deadline or rule is explicitly stated in the source section.`,
  very_easy: `Target level: VERY EASY READ (basic vocabulary, shorter sentences, additional explanations).
- Rewrite every item into very short, concrete sentences (6-10 words), one idea per sentence.
- Use only basic, everyday words and always explain abbreviations or technical terms in simple words.
- Keep EVERY heading (##, ###), list item (- , 1. ), table row (| ... |), statistic, date, name, and markdown link ([Label](https://...)).
- Only use **Important:** or **Key Date:** when a real deadline or rule is explicitly in the source section.`,
};

async function getReaderKbPolicy(): Promise<string> {
  try {
    const [c315, c131] = await Promise.all([
      getCriterionByNumber("3.1.5", "2.2"),
      getCriterionByNumber("1.3.1", "2.2"),
    ]);
    const parts: string[] = [];
    if (c315) parts.push(`WCAG 3.1.5 (${c315.title}): ${c315.plain_language}`);
    if (c131) parts.push(`WCAG 1.3.1 (${c131.title}): ${c131.plain_language}`);
    return parts.join(" ");
  } catch {
    return "";
  }
}

function splitIntoSectionChunks(text: string, maxChars = 3500): string[] {
  const sections = text
    .split(/(?=^##\s+)/m)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sections.length === 0) return [text];

  const chunks: string[] = [];
  let current = "";

  for (const sec of sections) {
    if (sec.length > maxChars) {
      if (current.trim()) {
        chunks.push(current.trim());
        current = "";
      }
      const paras = sec.split(/\n{2,}/);
      let sub = "";
      for (const p of paras) {
        if (sub && (sub + "\n\n" + p).length > maxChars) {
          chunks.push(sub.trim());
          sub = p;
        } else {
          sub = sub ? `${sub}\n\n${p}` : p;
        }
      }
      if (sub.trim()) chunks.push(sub.trim());
      continue;
    }

    if (current && (current + "\n\n" + sec).length > maxChars) {
      chunks.push(current.trim());
      current = sec;
    } else {
      current = current ? `${current}\n\n${sec}` : sec;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function simplifySectionChunk(
  chunk: string,
  level: ReadingLevel,
  kbPolicy: string
): Promise<string> {
  try {
    const res = await routeChat(
      [
        {
          role: "system",
          content: `You are an Easy-Read & Plain-Language Accessibility Specialist.
${kbPolicy ? `Knowledge Base Standards: ${kbPolicy}\n` : ""}
${LEVEL_INSTRUCTIONS[level]}

CRITICAL COMPLETENESS & ANTI-HALLUCINATION RULES:
1. Simplify EVERY single section, heading, paragraph, list item, table row, statistic, and hyperlink in this chunk. Do NOT summarize, skip, merge away, or omit any item!
2. Preserve 100% of original names, dates, numbers, statistics, addresses, and contextual meaning.
3. NEVER invent unsupported facts, requirements, deadlines, or "No events listed" messages.
4. NEVER present simplified or paraphrased testimonials/quotes in direct quotation marks ("...")—if you simplify a quote, write it in third person without quotation marks.
5. Keep all markdown links ([Label](https://...)) and markdown tables (| ... |) intact.
6. Output ONLY the simplified markdown text (no preamble or code fences).`,
        },
        {
          role: "user",
          content: chunk,
        },
      ],
      { requestType: "explain", timeoutMs: 35_000 }
    );
    const cleaned = sanitizeAiOutput(res.content).trim();
    return cleaned || chunk;
  } catch {
    return chunk;
  }
}

async function simplifyToReadingLevel(
  text: string,
  level: ReadingLevel
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return "";

  const kbPolicy = await getReaderKbPolicy();
  const chunks = splitIntoSectionChunks(trimmed, 3500);
  const results: string[] = [];

  // Process in parallel batches of 4 to stay fast while preserving every section
  const BATCH = 4;
  for (let i = 0; i < chunks.length; i += BATCH) {
    const slice = chunks.slice(i, i + BATCH);
    const batchOut = await Promise.all(
      slice.map((c) => simplifySectionChunk(c, level, kbPolicy))
    );
    results.push(...batchOut);
  }

  return results.join("\n\n").trim() || trimmed;
}

function resolveAbsoluteUrl(href: string | undefined, baseUrl: string): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (
    !trimmed ||
    trimmed.startsWith("#") ||
    /^javascript:/i.test(trimmed) ||
    /^mailto:/i.test(trimmed) ||
    /^tel:/i.test(trimmed)
  ) {
    return null;
  }
  try {
    const abs = new URL(trimmed, baseUrl);
    if (abs.protocol === "http:" || abs.protocol === "https:") {
      return abs.toString();
    }
  } catch {
    // ignore invalid URLs
  }
  return null;
}

/**
 * Extract ALL meaningful user-facing webpage content:
 * navigation menus, headings, sections, paragraphs, lists, tables,
 * news, events, testimonials, statistics, buttons, and hyperlinks.
 */
function extractFullWebpageContent(
  html: string,
  baseUrl: string
): { title: string; structuredText: string } {
  const $ = cheerio.load(html);
  const title =
    $("meta[property='og:title']").attr("content")?.trim() ||
    $("title").first().text().trim() ||
    $("h1").first().text().trim() ||
    new URL(baseUrl).hostname;

  // Remove only scripts, styles, tracking, hidden, and decorative elements
  $(
    "script, style, noscript, svg, iframe, template, [hidden], [aria-hidden='true'], .sr-only, .visually-hidden, #onetrust-banner-sdk, .cookie-banner"
  ).remove();

  const body = $("body");
  const lines: string[] = [];
  const seenBlocks = new Set<string>();

  const pushUnique = (line: string) => {
    const clean = line.replace(/\s+/g, " ").trim();
    if (!clean || clean.length < 2 || /^[/|>•·\-–—]+$/.test(clean)) return;
    if (
      /^(previous|next|sections|last updated\s*[-–—]?|back to top|skip to (main )?content|menu|close|search)$/i.test(
        clean
      )
    ) {
      return;
    }
    const key = clean.toLowerCase();
    if (seenBlocks.has(key)) return;
    seenBlocks.add(key);
    lines.push(clean);
  };

  const formatTextWithLinks = (el: ReturnType<typeof $>): string => {
    const clone = el.clone();
    clone.find("a").each((_i, aEl) => {
      const $a = $(aEl);
      const linkText = $a.text().replace(/\s+/g, " ").trim();
      const absHref = resolveAbsoluteUrl($a.attr("href"), baseUrl);
      if (linkText && absHref && linkText.length >= 2) {
        $a.replaceWith(`[${linkText}](${absHref})`);
      } else if (linkText) {
        $a.replaceWith(linkText);
      } else {
        $a.remove();
      }
    });
    return clone.text().replace(/\s+/g, " ").trim();
  };

  // 1. Extract navigation menus first so users have full site navigation links
  $("nav").each((navIdx, navEl) => {
    const $nav = $(navEl);
    const navLinks: string[] = [];
    $nav.find("a[href]").each((_j, aEl) => {
      const $a = $(aEl);
      const linkText = $a.text().replace(/\s+/g, " ").trim();
      const absHref = resolveAbsoluteUrl($a.attr("href"), baseUrl);
      if (linkText && absHref && !/^[/|>•·\-–—]+$/.test(linkText)) {
        navLinks.push(`- [${linkText}](${absHref})`);
      }
    });
    if (navLinks.length > 0) {
      const ariaLabel = $nav.attr("aria-label")?.trim();
      const navLabel = ariaLabel
        ? `Navigation Menu: ${ariaLabel}`
        : navIdx === 0
          ? "Navigation Menu"
          : `Navigation Menu ${navIdx + 1}`;
      pushUnique(`## ${navLabel}`);
      for (const nl of navLinks) {
        pushUnique(nl);
      }
    }
  });

  // 2. Walk all meaningful content blocks in document order (outside <nav>, which was captured above)
  const emittedElements = new Set<unknown>();
  body
    .find("h1, h2, h3, h4, table, p, li, blockquote, dt, dd, figcaption, button, a, div, span")
    .each((_idx, node) => {
      const tag = (node as { tagName?: string }).tagName?.toLowerCase() ?? "";
      const $node = $(node);

      if ($node.parents("nav").length > 0) return;
      if ($node.parents("table").length > 0 && tag !== "table") return;

      if (tag === "div" || tag === "span") {
        if (
          $node.parents("table, p, li, h1, h2, h3, h4, blockquote, a, button").length > 0 ||
          $node.children("div, span, p, ul, ol, h1, h2, h3, h4, section, article, table, a, button")
            .length > 0
        ) {
          return;
        }
        const text = $node.text().replace(/\s+/g, " ").trim();
        if (text && (text.length >= 3 || /^\d[\d,.+%]*$/.test(text))) {
          pushUnique(text);
        }
        return;
      }

      if (tag === "table") {
        emittedElements.add(node);
        const rows: string[][] = [];
        $node.find("tr").each((_rIdx, tr) => {
          const cells: string[] = [];
          $(tr)
            .find("th, td")
            .each((_cIdx, cell) => {
              cells.push(formatTextWithLinks($(cell)).replace(/\|/g, "/"));
            });
          if (cells.some((c) => c.length > 0)) {
            rows.push(cells);
          }
        });
        if (rows.length > 0) {
          const colCount = Math.max(...rows.map((r) => r.length));
          const pad = (r: string[]) => {
            const copy = [...r];
            while (copy.length < colCount) copy.push("");
            return `| ${copy.join(" | ")} |`;
          };
          lines.push(pad(rows[0]));
          lines.push(`| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`);
          for (let r = 1; r < rows.length; r++) {
            lines.push(pad(rows[r]));
          }
        }
        return;
      }

      if (tag === "h1" || tag === "h2") {
        emittedElements.add(node);
        const t = $node.text().replace(/\s+/g, " ").trim();
        if (t) pushUnique(`## ${t}`);
      } else if (tag === "h3" || tag === "h4") {
        emittedElements.add(node);
        const t = $node.text().replace(/\s+/g, " ").trim();
        if (t) pushUnique(`### ${t}`);
      } else if (tag === "li") {
        emittedElements.add(node);
        const clone = $node.clone();
        clone.children("ul, ol").remove();
        const itemText = formatTextWithLinks(clone);
        if (itemText) {
          const isOrdered = $node.parent().is("ol");
          const idx = isOrdered ? $node.index() + 1 : 0;
          pushUnique(isOrdered ? `${idx}. ${itemText}` : `- ${itemText}`);
        }
      } else if (tag === "blockquote") {
        emittedElements.add(node);
        const q = formatTextWithLinks($node);
        if (q) pushUnique(`> ${q}`);
      } else if (tag === "p" || tag === "figcaption" || tag === "dt" || tag === "dd") {
        if ($node.parents("li, blockquote").length > 0) return;
        emittedElements.add(node);
        const pText = formatTextWithLinks($node);
        if (pText) pushUnique(pText);
      } else if (tag === "button") {
        if ($node.parents("li, p, h1, h2, h3, h4").length > 0) return;
        const btnText = $node.text().replace(/\s+/g, " ").trim();
        if (btnText && btnText.length >= 2) {
          pushUnique(`- Button: ${btnText}`);
        }
      } else if (tag === "a") {
        // Standalone links/CTAs not already inside p, li, h1-h4, blockquote, dt, dd
        if ($node.parents("p, li, h1, h2, h3, h4, blockquote, dt, dd, figcaption").length > 0) {
          return;
        }
        const linkText = $node.text().replace(/\s+/g, " ").trim();
        const absHref = resolveAbsoluteUrl($node.attr("href"), baseUrl);
        if (linkText && absHref && linkText.length >= 2) {
          pushUnique(`- [${linkText}](${absHref})`);
        }
      }
    });

  return {
    title,
    structuredText: lines.join("\n\n"),
  };
}

function buildWebsiteSnapshotHtml(html: string, baseUrl: string): string {
  const $ = cheerio.load(html);
  $(
    "script, noscript, iframe, meta[http-equiv='Content-Security-Policy'], meta[http-equiv='X-Frame-Options']"
  ).remove();

  const escapedBase = baseUrl.replace(/"/g, "&quot;");
  if ($("head").length === 0) {
    $("html").prepend("<head></head>");
  }
  $("head base").remove();
  $("head").prepend(`<base href="${escapedBase}" target="_blank" />`);
  $("head").append(`<style id="equiread-sync-style">
    html, body {
      overflow-x: auto !important;
      overflow-y: auto !important;
    }
    a, button, h1, h2, h3, h4, p, li, blockquote, td, th, dt, dd, figcaption {
      cursor: pointer !important;
    }
    a:hover, button:hover, h1:hover, h2:hover, h3:hover, h4:hover, p:hover, li:hover {
      outline: 2px dashed rgba(15, 98, 254, 0.55) !important;
      outline-offset: 2px !important;
    }
    [data-equiread-highlight="true"] {
      outline: 3px solid #0f62fe !important;
      outline-offset: 2px !important;
      background-color: rgba(15, 98, 254, 0.16) !important;
      box-shadow: 0 0 0 6px rgba(15, 98, 254, 0.12) !important;
      border-radius: 3px !important;
      scroll-margin-top: 90px !important;
      transition: outline 0.2s ease, background-color 0.2s ease;
    }
  </style>`);

  return $.html();
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const pdfParser = new PDFParser(null, true);
    pdfParser.on("pdfParser_dataError", (errData: unknown) => {
      const msg =
        errData && typeof errData === "object" && "parserError" in errData
          ? String((errData as { parserError?: unknown }).parserError)
          : "Failed to parse PDF document.";
      reject(new Error(msg));
    });
    pdfParser.on("pdfParser_dataReady", () => {
      const raw = pdfParser.getRawTextContent() || "";
      const cleaned = raw
        .replace(/----------------Page \(\d+\) Break----------------/g, "\n\n")
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      resolve(cleaned);
    });
    pdfParser.parseBuffer(buffer);
  });
}

async function fetchReadableHtml(
  targetUrl: string
): Promise<{ html: string; screenshotDataUrl: string | null }> {
  // Use Playwright first for full dynamic JS rendering (events, stats, SPAs) + TLS tolerance,
  // and capture a viewport screenshot for the visual preview alongside Easy-Read mode.
  try {
    const browser = await launchChromiumBrowser();
    try {
      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        viewport: { width: 1280, height: 800 },
      });
      const page = await context.newPage();
      await page.goto(targetUrl, {
        waitUntil: "networkidle",
        timeout: 22_000,
      }).catch(async () => {
        await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 15_000 });
      });
      await page.waitForTimeout(1200);

      // Step-scroll to trigger lazy-loaded images and intersection-observer sections
      await page.evaluate(async () => {
        const h = document.body?.scrollHeight || 0;
        for (const frac of [0.35, 0.7, 1]) {
          window.scrollTo(0, Math.floor(h * frac));
          await new Promise((r) => setTimeout(r, 250));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(400);

      // Serialize open Shadow DOM trees & adoptedStyleSheets into Declarative Shadow DOM
      // so modern Web Component sites (IBM, Carbon, Lit, etc.) render accurately in srcDoc.
      const html = await page.evaluate(() => {
        const collectAdoptedCss = (sheets: readonly CSSStyleSheet[] | undefined): string => {
          if (!sheets || sheets.length === 0) return "";
          const parts: string[] = [];
          for (const sheet of Array.from(sheets)) {
            try {
              const rules = Array.from(sheet.cssRules).map((r) => r.cssText);
              parts.push(rules.join("\n"));
            } catch {
              // ignore cross-origin stylesheets
            }
          }
          return parts.join("\n");
        };

        document.querySelectorAll("img").forEach((img) => {
          img.setAttribute("loading", "eager");
          const dataSrc = img.getAttribute("data-src") || img.getAttribute("data-lazy-src");
          if (dataSrc && !img.getAttribute("src")) {
            img.setAttribute("src", dataSrc);
          }
        });

        const docAdopted = collectAdoptedCss(document.adoptedStyleSheets);
        if (docAdopted && document.head) {
          const st = document.createElement("style");
          st.setAttribute("data-equiread-adopted", "true");
          st.textContent = docAdopted;
          document.head.appendChild(st);
        }

        const serializeShadowRoots = (root: Document | ShadowRoot) => {
          const all = root.querySelectorAll("*");
          for (const el of Array.from(all)) {
            if (el.tagName.includes("-") && el instanceof HTMLElement) {
              const disp = getComputedStyle(el).display;
              if (disp && disp !== "none") {
                el.style.setProperty("display", disp, "important");
              }
            }
            if (el.shadowRoot) {
              serializeShadowRoots(el.shadowRoot);
              const existing = el.querySelector(":scope > template[shadowrootmode]");
              if (!existing) {
                const tpl = document.createElement("template");
                tpl.setAttribute("shadowrootmode", "open");
                const shadowCss = collectAdoptedCss(el.shadowRoot.adoptedStyleSheets);
                tpl.innerHTML =
                  (shadowCss ? `<style>${shadowCss}</style>` : "") +
                  el.shadowRoot.innerHTML;
                el.prepend(tpl);
              }
            }
          }
        };

        serializeShadowRoots(document);
        return "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
      });
      let screenshotDataUrl: string | null = null;
      try {
        const shotBuf = await page.screenshot({ type: "jpeg", quality: 75 });
        screenshotDataUrl = `data:image/jpeg;base64,${shotBuf.toString("base64")}`;
      } catch {
        screenshotDataUrl = null;
      }
      if (html.trim().length > 100) {
        return { html, screenshotDataUrl };
      }
    } finally {
      await browser.close();
    }
  } catch {
    // Fallback to fetch if Playwright fails
  }

  const pageRes = await fetch(targetUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,text/plain",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!pageRes.ok) {
    throw new Error(`Failed to fetch URL (HTTP ${pageRes.status}).`);
  }
  return { html: await pageRes.text(), screenshotDataUrl: null };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const contentType = req.headers.get("content-type") || "";

    // 1. Photo upload / camera capture OR Document upload (FormData)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      const simplify = String(formData.get("simplify") ?? "true") !== "false";
      const rawLevel = String(formData.get("readingLevel") ?? "easy") as ReadingLevel;
      const readingLevel: ReadingLevel = ["plain", "easy", "very_easy"].includes(rawLevel)
        ? rawLevel
        : "easy";

      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Please upload a document or capture/upload an image file." },
          { status: 400 }
        );
      }

      const fileName = file.name || "";
      const lowerName = fileName.toLowerCase();
      const mimeType = file.type || "";
      const fallbackTitle = fileName.replace(/\.[^/.]+$/, "") || "Uploaded Content";

      const isPdf = mimeType === "application/pdf" || lowerName.endsWith(".pdf");
      const isDocx =
        mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        lowerName.endsWith(".docx");
      const isHtml =
        mimeType === "text/html" || lowerName.endsWith(".html") || lowerName.endsWith(".htm");
      const isText =
        mimeType === "text/plain" ||
        mimeType === "text/markdown" ||
        lowerName.endsWith(".txt") ||
        lowerName.endsWith(".md");

      if (isPdf || isDocx || isHtml || isText) {
        if (file.size > MAX_DOC_BYTES) {
          return NextResponse.json(
            { error: "Document exceeds the 25 MB size limit." },
            { status: 400 }
          );
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        let docTitle = fallbackTitle;
        let extractedText = "";

        if (isPdf) {
          extractedText = await extractPdfText(buffer);
        } else if (isDocx) {
          const docxRes = await mammoth.extractRawText({ buffer });
          extractedText = (docxRes.value || "").trim();
        } else if (isHtml) {
          const parsedHtml = extractFullWebpageContent(
            buffer.toString("utf-8"),
            "https://local.document"
          );
          if (parsedHtml.title && parsedHtml.title !== "local.document") {
            docTitle = parsedHtml.title;
          }
          extractedText = parsedHtml.structuredText;
        } else {
          extractedText = buffer.toString("utf-8").trim();
        }

        if (!extractedText) {
          return NextResponse.json(
            {
              error:
                "No readable text was found in this document. If it is a scanned PDF, try photographing or screenshotting the page.",
            },
            { status: 422 }
          );
        }

        const simplifiedText = simplify
          ? await simplifyToReadingLevel(extractedText, readingLevel)
          : extractedText;

        return NextResponse.json({
          title: docTitle,
          sourceUrl: null,
          websitePreviewUrl: null,
          originalText: extractedText,
          readingLevel,
          simplifiedText,
          easyReadText: simplifiedText,
        });
      }

      const imageMime = mimeType || "image/jpeg";
      if (!/^image\/(png|jpeg|jpg|webp)$/i.test(imageMime)) {
        return NextResponse.json(
          {
            error:
              "Unsupported file format. Upload a document (PDF, DOCX, TXT, MD, HTML) or an image (PNG, JPEG, WebP).",
          },
          { status: 400 }
        );
      }
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: "Image exceeds the 5 MB size limit." },
          { status: 400 }
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());

      const dataUrl = `data:${imageMime};base64,${buffer.toString("base64")}`;

      let extractedText = "";
      let detectedTitle = fallbackTitle;
      let detectedAltText = "";
      let detectedLongDescription = "";

      try {
        const aiRes = await routeChat(
          [
            {
              role: "system",
              content: `You are an OCR and image-accessibility assistant. Read ALL visible text from the uploaded/captured photo in natural top-to-bottom reading order, preserving headings (## ), lists (- ), numbers, dates, and facts verbatim (use commas or colons instead of raw "|" pipes unless forming a real table).
Also write concise, accurate alternative text (<125 characters) and a clear 2-3 sentence detailed description of what the image shows.
Return ONLY valid JSON:
{
  "title": "Short descriptive title for the photographed content",
  "altText": "Concise alt text under 125 characters describing the image",
  "longDescription": "Clear 2-3 sentence description of the visual subject and key information shown in the image.",
  "originalText": "Exact verbatim transcription of all visible text in reading order, with paragraphs separated by blank lines."
}`,
            },
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: "Extract all visible text from this photo verbatim and generate accurate altText and longDescription.",
                },
                {
                  type: "input_image",
                  image_url: dataUrl,
                },
              ] as unknown as string,
            },
          ],
          { requestType: "explain", forceOpenAI: true, timeoutMs: 45_000 }
        );

        const cleaned = sanitizeAiOutput(aiRes.content)
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        const match = /\{[\s\S]*\}/.exec(cleaned);
        const parsed = JSON.parse(match ? match[0] : cleaned) as {
          title?: string;
          altText?: string;
          longDescription?: string;
          originalText?: string;
        };
        if (parsed.title?.trim()) detectedTitle = parsed.title.trim();
        if (parsed.altText?.trim()) detectedAltText = parsed.altText.trim();
        if (parsed.longDescription?.trim()) detectedLongDescription = parsed.longDescription.trim();
        if (parsed.originalText?.trim()) extractedText = parsed.originalText.trim();
      } catch {
        const { runDeterministicOcr } = await import("@/lib/image-remediation/deterministic");
        const ocr = await runDeterministicOcr(buffer);
        extractedText = ocr.text;
      }

      if (!extractedText) {
        return NextResponse.json(
          { error: "No readable text was detected in this photo. Try a clearer, well-lit photo." },
          { status: 422 }
        );
      }

      const simplifiedText = simplify
        ? await simplifyToReadingLevel(extractedText, readingLevel)
        : extractedText;

      return NextResponse.json({
        title: detectedTitle,
        altText: detectedAltText || null,
        longDescription: detectedLongDescription || null,
        sourceUrl: null,
        websitePreviewUrl: null,
        originalText: extractedText,
        readingLevel,
        simplifiedText,
        easyReadText: simplifiedText,
      });
    }

    // 2. JSON text or URL load / simplify
    const body = await req.json();
    const action = String(body?.action ?? "load");
    const rawText = String(body?.text ?? "").trim();
    const rawUrl = String(body?.url ?? "").trim();
    const simplify = body?.simplify !== false;
    const rawLevel = String(body?.readingLevel ?? "easy") as ReadingLevel;
    const readingLevel: ReadingLevel = ["plain", "easy", "very_easy"].includes(rawLevel)
      ? rawLevel
      : "easy";

    let title = String(body?.title ?? "").trim() || "Reading Content";
    let originalText = rawText;
    let sourceUrl: string | null = null;
    let websitePreviewUrl: string | null = null;
    let websiteSnapshotHtml: string | null = null;

    const looksLikeUrl = /^https?:\/\/\S+$/i.test(rawUrl || rawText);
    const targetUrl = rawUrl || (looksLikeUrl ? rawText : "");

    if (targetUrl) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(targetUrl);
        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
          throw new Error("Only http:// and https:// URLs are supported.");
        }
      } catch {
        return NextResponse.json(
          { error: "Please enter a valid http:// or https:// URL." },
          { status: 400 }
        );
      }

      sourceUrl = parsedUrl.toString();
      const fetched = await fetchReadableHtml(sourceUrl);
      websitePreviewUrl = fetched.screenshotDataUrl;
      websiteSnapshotHtml = buildWebsiteSnapshotHtml(fetched.html, sourceUrl);
      const extracted = extractFullWebpageContent(fetched.html, sourceUrl);
      title = extracted.title;
      originalText = extracted.structuredText;

      if (!originalText) {
        return NextResponse.json(
          { error: "Could not extract readable text from that URL." },
          { status: 422 }
        );
      }
    }

    if (!originalText) {
      return NextResponse.json(
        { error: "Please paste text, enter a URL, upload a document, or upload/take a photo." },
        { status: 400 }
      );
    }

    const simplifiedText =
      action === "simplify" || simplify
        ? await simplifyToReadingLevel(originalText, readingLevel)
        : originalText;

    return NextResponse.json({
      title,
      sourceUrl,
      websitePreviewUrl,
      websiteSnapshotHtml,
      originalText,
      readingLevel,
      simplifiedText,
      easyReadText: simplifiedText,
    });
  } catch (err) {
    console.error("[reader-api] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to process reading content.",
      },
      { status: 500 }
    );
  }
}
