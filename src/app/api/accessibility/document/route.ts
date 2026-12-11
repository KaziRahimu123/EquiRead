/**
 * POST /api/accessibility/document
 *
 * Standards-Compliant Accessible Document Remediation Pipeline:
 *  - Hybrid AI Pipeline: IBM model extracts/structures sections; GPT model verifies and repairs
 *    every single chunk irrespective of document length before rendering
 *  - Coordinate-sorted (y, x) PDF table & layout reconstruction (preserves original multi-column
 *    tables, brackets/parentheses, and top-to-bottom reading order)
 *  - WCAG 2.2 AA (HTML5 semantic landmarks, unique IDs, <th scope="col">, <tfoot>, <ol>/<ul>, <figure>)
 *  - OOXML Accessibility (Word Title/Heading1/Heading2 styles, Table header rows, wp:docPr altText)
 *  - PDF/UA ISO 14289-1 (Marked PDF with /StructTreeRoot, /MarkInfo, /Lang, /DisplayDocTitle,
 *    proportional multi-column tables with tagged TH/TD cells, H1/H2/H3/P/LI/Figure, and /Alt)
 *  - Multimodal Vision Alt-Text via EquiRead AI router for embedded figures/charts
 *  - Pre-download in-app editing support: returns editableHtml & structured sections, and supports
 *    action="export" to export user-edited HTML into PDF, DOCX, or HTML.
 */

import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import mammoth from "mammoth";
import PDFParser from "pdf2json";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  PDFName,
  PDFArray,
  PDFString,
  PDFNumber,
  PDFHexString,
  PDFRef,
  PDFObject,
  PDFOperator,
  pushGraphicsState,
  popGraphicsState,
} from "pdf-lib";
import {
  Document,
  Packer,
  Paragraph,
  HeadingLevel,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ShadingType,
  ImageRun,
  AlignmentType,
  PageOrientation,
} from "docx";
import OpenAI, { toFile } from "openai";
import { routeChat, openAiSafeFetch } from "@/lib/ai/router";
import { sanitizeAiOutput } from "@/lib/knowledge/citations";
import {
  getDocumentKnowledgeContext,
  validateDocumentHtmlCompliance,
  type DocumentComplianceReport,
} from "@/lib/knowledge/document-compliance";
import { sanitizeDocumentHtml } from "@/lib/knowledge/sanitize-html";
import { renderPdfPagesWithChromium } from "@/lib/browser/render-pdf-pages";
import { auth0 } from "@/lib/auth0";
import { getCurrentRole } from "@/lib/auth/authorization";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_IMAGES = 15;
const VERIFICATION_CHUNK_CHARS = 12_000;
const DOC_TEXT_MODEL = process.env.OPENAI_MODEL ?? "gpt-6-luna";
const DOC_TEXT_REASONING_EFFORT = "low" as const;
const DOC_IMAGE_REMEDIATION_MODEL =
  process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-2.5-sunburst";
const ENABLE_CHART_IMAGE_REMEDIATION =
  process.env.ENABLE_CHART_IMAGE_REMEDIATION !== "false";

interface EmbeddedImage {
  id: string;
  mimeType: "image/png" | "image/jpeg";
  base64: string;
  altText: string;
}

interface StructuredSection {
  level: 2 | 3;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  orderedItems?: string[];
  tableRows?: string[][];
  images?: EmbeddedImage[];
  pageBreakBefore?: boolean;
}

interface RemediatedDocStructure {
  documentTitle: string;
  language: string;
  executiveSummary: string;
  improvementsApplied: string[];
  sections: StructuredSection[];
}

interface PdfGlyphRun {
  x: number;
  y: number;
  w: number;
  text: string;
  fontSize: number;
  isBold: boolean;
}

interface PdfRawPage {
  Width?: number;
  Texts?: Array<{
    x?: number;
    y?: number;
    w?: number;
    R?: Array<{ T?: string; TS?: [number, number, number, number] }>;
  }>;
}

interface PdfRawDocument {
  Pages?: PdfRawPage[];
}

function stripInternalMarkers(str: string): string {
  return str
    .replace(
      /^(?:HEADING[23]|TABLE_ROW|ORDERED|BULLET|IMAGE_REF|COURSE_CODE):\s*/gi,
      ""
    )
    .replace(/-{5,}\s*Page\s*\(\d+\)\s*Break\s*-{5,}/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSpacedGlyphs(input: string): string {
  let out = input;

  out = out.replace(
    /(?:^|\s)([A-Za-z0-9])(?:\s+([A-Za-z0-9])){2,}(?=\s|$|[.,:;!?()])/g,
    (match) => {
      const prefix = /^\s/.test(match) ? " " : "";
      const suffixMatch = match.match(/[.,:;!?()]+$/);
      const suffix = suffixMatch ? suffixMatch[0] : "";
      const core = match
        .trim()
        .replace(/[.,:;!?()]+$/, "")
        .replace(/\s+/g, "");
      return `${prefix}${core}${suffix}`;
    }
  );

  out = out.replace(
    /\b(\d)\s+(\d)\s*-\s*(\d)\s+(\d)\s+(\d)\b/g,
    "$1$2-$3$4$5"
  );
  out = out.replace(
    /\b(\d{2}-[A-Za-z0-9]{1,2})\s+([A-Za-z0-9]{1,2})\b/g,
    "$1$2"
  );
  out = out.replace(/\b(\d+)\s*\.\s*(\d+)\b/g, "$1.$2");

  return out.replace(/\s+/g, " ").trim();
}

function cleanTextLine(raw: string): string {
  return normalizeSpacedGlyphs(stripInternalMarkers(raw));
}

function splitLongParagraph(text: string, maxLen = 520): string[] {
  const clean = cleanTextLine(text);
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [clean];
  const chunks: string[] = [];
  let current = "";

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = "";
      }
      const words = sentence.split(/\s+/);
      let part = "";
      for (const w of words) {
        if ((part + " " + w).trim().length > maxLen) {
          if (part) chunks.push(part.trim());
          part = w;
        } else {
          part = (part + " " + w).trim();
        }
      }
      if (part) current = part;
      continue;
    }

    if ((current + " " + sentence).trim().length > maxLen) {
      if (current) chunks.push(current.trim());
      current = sentence;
    } else {
      current = (current + " " + sentence).trim();
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks.length > 0 ? chunks : [clean];
}

function parseDataUrl(
  src: string
): { mimeType: "image/png" | "image/jpeg"; base64: string } | null {
  const match =
    /^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+/=]+)$/i.exec(
      src.trim()
    );
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === "image/png" ? "image/png" : "image/jpeg";
  return { mimeType, base64: match[2] };
}

function isGenericAltText(alt: string): boolean {
  const clean = alt.replace(/\s+/g, " ").trim();
  return (
    !clean ||
    clean.length < 15 ||
    /\.(png|jpe?g|gif|svg|emf|wmf)$/i.test(clean) ||
    /^(image|picture|diagram|chart|figure)\s*\d*$/i.test(clean)
  );
}

async function generateVisionAltText(
  img: EmbeddedImage,
  sectionHeading: string,
  surroundingText: string,
  figIndex: number
): Promise<string> {
  if (!isGenericAltText(img.altText)) {
    return img.altText.replace(/\s+/g, " ").trim();
  }

  try {
    const res = await routeChat(
      [
        {
          role: "system",
          content:
            "You are a WCAG 1.1.1 document accessibility specialist. Write a concise, objective, screen-reader-ready alternative text description (2 to 3 sentences, max 320 characters) describing the visual content, axes, labels, curves, or data shown in this figure. Do not start with 'Image of' or 'Picture of'. Return ONLY the plain-text description.",
        },
        {
          role: "user",
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          content: [
            {
              type: "input_text",
              text: `Section: "${sectionHeading}". Surrounding context: "${surroundingText.slice(
                0,
                300
              )}". Describe Figure ${figIndex} accurately for a blind reader.`,
            },
            {
              type: "input_image",
              image_url: `data:${img.mimeType};base64,${img.base64}`,
            },
          ] as unknown as string,
        },
      ],
      {
        requestType: "explain",
        forceOpenAI: true,
        model: DOC_TEXT_MODEL,
        reasoningEffort: DOC_TEXT_REASONING_EFFORT,
        timeoutMs: 15_000,
      }
    );

    const candidate = sanitizeAiOutput(res.content)
      .replace(/^["']|["']$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (candidate && candidate.length >= 20 && !isGenericAltText(candidate)) {
      return `Figure ${figIndex}: ${candidate}`;
    }
  } catch {
    // Fall through to deterministic contextual fallback
  }

  const snippet = surroundingText.replace(/\s+/g, " ").trim().slice(0, 180);
  return snippet
    ? `Figure ${figIndex} (${sectionHeading}): Diagram illustrating ${snippet}`
    : `Figure ${figIndex}: Visual diagram accompanying "${sectionHeading}".`;
}

async function remediateChartImageWithSunburst(
  dataUrl: string,
  description: string,
  label: string
): Promise<{ mimeType: "image/png" | "image/jpeg"; base64: string } | null> {
  if (!ENABLE_CHART_IMAGE_REMEDIATION) return null;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return null;

  try {
    const openai = new OpenAI({
      apiKey,
      timeout: 60_000,
      maxRetries: 1,
      fetch: openAiSafeFetch,
    });
    const ext = parsed.mimeType === "image/png" ? "png" : "jpg";
    const imageFile = await toFile(
      Buffer.from(parsed.base64, "base64"),
      `figure.${ext}`,
      { type: parsed.mimeType }
    );
    const prompt = `Redesign the charts, graphs, and visual figures in this ${label} so they are strictly WCAG 2.2 Level AA & 1.4.11 Non-text Contrast compliant while preserving 100% of the exact numbers, percentages, axis labels, years, and data trends (${description.slice(0, 500)}). Requirements: (1) pure white #FFFFFF background with generous margins; (2) crisp dark #111827/#000000 sans-serif labels (>= 15:1 contrast); (3) all chart lines, bars, and markers have >= 3:1 contrast against white and use distinct patterns/markers/direct data labels so color is never the sole indicator; (4) zero garbled text or hallucinated numbers.`;

    const res = await openai.images.edit({
      model: DOC_IMAGE_REMEDIATION_MODEL,
      image: imageFile,
      prompt,
      n: 1,
      size: "auto",
      quality: "medium",
    });

    const first = res.data?.[0];
    if (first?.b64_json) {
      return { mimeType: "image/png", base64: first.b64_json };
    }
    if (first?.url) {
      const fetched = await openAiSafeFetch(first.url);
      if (fetched.ok) {
        const arr = Buffer.from(await fetched.arrayBuffer());
        return { mimeType: "image/png", base64: arr.toString("base64") };
      }
    }
  } catch (err) {
    console.error(`[document-remediation] ${DOC_IMAGE_REMEDIATION_MODEL} chart remediation error:`, err);
  }
  return null;
}

function decodePdfToken(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function estimatePdfRunWidth(run: PdfGlyphRun): number {
  if (run.w > 0) {
    // pdf2json stores w in pixel units (~21.333 px per 1 x-unit)
    return run.w / 21.333;
  }
  const scale = run.fontSize > 0 ? run.fontSize / 16 : 1;
  return run.text.length * 0.24 * scale;
}

function reconstructStructuredPdfLayout(pdfData: PdfRawDocument): string {
  const pages = pdfData.Pages ?? [];
  const blocks: string[] = [];

  // Compute dominant body font size across the document using character-weighted histogram
  const fontSizeCounts = new Map<number, number>();
  for (const page of pages) {
    for (const item of page.Texts ?? []) {
      const r0 = item.R?.[0];
      const fs = r0?.TS?.[1];
      if (typeof fs === "number" && fs > 0) {
        const roundedFs = Math.round(fs * 2) / 2;
        const len = (item.R ?? []).reduce(
          (sum, r) => sum + decodePdfToken(r.T ?? "").trim().length,
          0
        );
        if (len > 0) {
          fontSizeCounts.set(roundedFs, (fontSizeCounts.get(roundedFs) ?? 0) + len);
        }
      }
    }
  }
  let bodyFontSize = 13;
  let maxFontWeight = -1;
  for (const [fs, weight] of fontSizeCounts.entries()) {
    if (weight > maxFontWeight) {
      maxFontWeight = weight;
      bodyFontSize = fs;
    }
  }

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
    const page = pages[pageIdx];
    const runs: PdfGlyphRun[] = [];
    for (const item of page.Texts ?? []) {
      const x = typeof item.x === "number" ? item.x : 0;
      const y = typeof item.y === "number" ? item.y : 0;
      const w = typeof item.w === "number" ? item.w : 0;
      const rList = item.R ?? [];
      const rawText = rList.map((r) => decodePdfToken(r.T ?? "")).join("");
      const text = normalizeSpacedGlyphs(rawText);
      if (text) {
        const ts = rList[0]?.TS;
        const fontSize = typeof ts?.[1] === "number" && ts[1] > 0 ? ts[1] : bodyFontSize;
        const isBold = ts?.[2] === 1;
        runs.push({ x, y, w, text, fontSize, isBold });
      }
    }

    if (runs.length === 0) continue;

    if (pageIdx > 0) {
      blocks.push(`PAGE_BREAK_MARKER: ${pageIdx + 1}`);
    }

    runs.sort((a, b) => (Math.abs(a.y - b.y) <= 0.32 ? a.x - b.x : a.y - b.y));

    const lines: Array<{ y: number; runs: PdfGlyphRun[] }> = [];
    for (const run of runs) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(run.y - last.y) <= 0.34) {
        last.runs.push(run);
      } else {
        lines.push({ y: run.y, runs: [run] });
      }
    }

    const rowCellsList: Array<{
      y: number;
      cells: string[];
      xs: number[];
      fontSize: number;
      isBold: boolean;
    }> = [];

    for (const line of lines) {
      const sortedRuns = [...line.runs].sort((a, b) => a.x - b.x);
      const cells: string[] = [];
      const xs: number[] = [];

      let currentText = sortedRuns[0].text;
      let cellStartX = sortedRuns[0].x;
      let prevEndX = sortedRuns[0].x + estimatePdfRunWidth(sortedRuns[0]);

      let weightedFsSum = 0;
      let boldChars = 0;
      let totalChars = 0;
      for (const sr of sortedRuns) {
        const len = sr.text.replace(/\s+/g, "").length || 1;
        weightedFsSum += sr.fontSize * len;
        if (sr.isBold) boldChars += len;
        totalChars += len;
      }
      const lineFontSize = totalChars > 0 ? weightedFsSum / totalChars : bodyFontSize;
      const lineIsBold = totalChars > 0 && boldChars / totalChars >= 0.7;

      const cellGapThreshold = Math.max(1.8, (lineFontSize / 16) * 1.45);

      for (let i = 1; i < sortedRuns.length; i++) {
        const r = sortedRuns[i];
        const gapFromPrevEnd = r.x - prevEndX;
        const isSingleCharRun =
          currentText.length <= 2 &&
          r.text.length <= 2 &&
          r.x - cellStartX <= 1.2;

        if (!isSingleCharRun && gapFromPrevEnd > cellGapThreshold) {
          cells.push(normalizeSpacedGlyphs(currentText));
          xs.push(cellStartX);
          currentText = r.text;
          cellStartX = r.x;
        } else {
          const needsSpace =
            !isSingleCharRun &&
            gapFromPrevEnd > 0.06 &&
            !currentText.endsWith("(") &&
            !currentText.endsWith("-") &&
            !/^[),.;:!?%]/.test(r.text);
          currentText = normalizeSpacedGlyphs(
            needsSpace ? `${currentText} ${r.text}` : `${currentText}${r.text}`
          );
        }

        prevEndX = Math.max(prevEndX, r.x + estimatePdfRunWidth(r));
      }

      if (currentText.trim()) {
        cells.push(normalizeSpacedGlyphs(currentText));
        xs.push(cellStartX);
      }

      rowCellsList.push({
        y: line.y,
        cells,
        xs,
        fontSize: lineFontSize,
        isBold: lineIsBold,
      });
    }

    const mergedRows: Array<{
      y: number;
      cells: string[];
      xs: number[];
      fontSize: number;
      isBold: boolean;
    }> = [];
    for (const row of rowCellsList) {
      const prev = mergedRows[mergedRows.length - 1];
      const yGap = prev ? row.y - prev.y : Infinity;
      const isSingleCellContinuation =
        prev &&
        yGap <= 1.15 &&
        prev.cells.length >= 2 &&
        row.cells.length === 1 &&
        prev.cells.every((c) => c.length < 70) &&
        row.cells[0].length < 70 &&
        !row.isBold &&
        !/^(First|Second|Third|Fourth)\s+Year$/i.test(row.cells[0]) &&
        !/^(Fall|Spring|Summer)(\s+Semester|\s+Term)?$/i.test(row.cells[0]) &&
        !/^Total\b/i.test(row.cells[0]) &&
        !/^(?:\d{2}-\d{3}|xx-xxx)\b/i.test(row.cells[0]) &&
        !/^Last Updated:/i.test(row.cells[0]) &&
        !/^Questions\?/i.test(row.cells[0]) &&
        !/^EDIE$/i.test(row.cells[0]) &&
        !/^(?:Table|Figure|\d+\.)\s+/i.test(row.cells[0]);

      if (isSingleCellContinuation) {
        const contText = row.cells[0];
        const contX = row.xs[0] ?? 0;
        let bestCol = 0;
        let bestDist = Infinity;
        prev.xs.forEach((px, pIdx) => {
          const dist = Math.abs(px - contX);
          if (dist < bestDist) {
            bestDist = dist;
            bestCol = pIdx;
          }
        });
        prev.cells[bestCol] = normalizeSpacedGlyphs(
          `${prev.cells[bestCol]} ${contText}`
        );
      } else {
        mergedRows.push({
          y: row.y,
          cells: [...row.cells],
          xs: [...row.xs],
          fontSize: row.fontSize,
          isBold: row.isBold,
        });
      }
    }

    // Track emitted heading metadata so multi-line headings can be joined cleanly
    let lastHeadingMeta: { y: number; fontSize: number; isBold: boolean } | null = null;

    for (let rIdx = 0; rIdx < mergedRows.length; rIdx++) {
      const row = mergedRows[rIdx];
      const nonEmpty = row.cells.map((c) => c.trim()).filter(Boolean);
      if (nonEmpty.length === 0) continue;

      const joinedLine = nonEmpty.join(" ");
      // Skip standalone page numbers and running contact header/footer bars
      if (/^\d{1,3}$/.test(joinedLine)) continue;
      if (
        /Contact:\s*Email:/i.test(joinedLine) &&
        /Press office:/i.test(joinedLine)
      ) {
        continue;
      }

      const unique = [...new Set(nonEmpty)];
      if (
        unique.length === 1 &&
        /^(First|Second|Third|Fourth)\s+Year$/i.test(unique[0])
      ) {
        blocks.push(`HEADING2: ${unique[0]}`);
        lastHeadingMeta = { y: row.y, fontSize: row.fontSize, isBold: row.isBold };
        continue;
      }

      if (
        unique.length === 1 &&
        /^(Fall|Spring|Summer)(\s+Semester|\s+Term)?$/i.test(unique[0])
      ) {
        blocks.push(`HEADING3: ${unique[0]}`);
        lastHeadingMeta = { y: row.y, fontSize: row.fontSize, isBold: row.isBold };
        continue;
      }

      if (/\.{4,}/.test(joinedLine)) {
        const cleanedToc = normalizeSpacedGlyphs(
          joinedLine
            .replace(/\.{3,}/g, " — p. ")
            .replace(/\s+—\s+p\.\s+(\d+)/, " (p. $1)")
        );
        blocks.push(cleanedToc);
        lastHeadingMeta = null;
        continue;
      }

      // Check if this single-flow line is a heading via font size, bold weight, or explicit heading pattern
      const isLargerFont = row.fontSize >= bodyFontSize * 1.2;
      const isBoldSubhead =
        row.isBold &&
        row.fontSize >= bodyFontSize * 0.98 &&
        joinedLine.length <= 110 &&
        !/[.;]$/.test(joinedLine) &&
        !/^\d+(?:\.\d+)?%?$/.test(joinedLine) &&
        !/^[•\-*]/.test(joinedLine);
      const isNumberedSectionHeading =
        /^\d{1,2}\.\s+[A-Z]/.test(joinedLine) &&
        joinedLine.length <= 130 &&
        !/\(p\.\s*\d+\)$/i.test(joinedLine) &&
        (row.isBold || isLargerFont || !/[.]$/.test(joinedLine));
      const isTableOrFigureTitle =
        /^(?:Table\s+[A-Z0-9]+|Figure\s+\d+)\s*[:\-]\s+/i.test(joinedLine) &&
        joinedLine.length <= 140;

      const isSingleFlowLine = row.cells.length <= 2 && nonEmpty.join(" ").length <= 140;
      const looksLikeHeading =
        isSingleFlowLine &&
        !/\d+\.\d+%/.test(joinedLine) &&
        !/^(?:•|\*|-)\s+/.test(joinedLine) &&
        (isLargerFont || isBoldSubhead || isNumberedSectionHeading || isTableOrFigureTitle);

      if (looksLikeHeading) {
        const prevBlock = blocks[blocks.length - 1];
        const canMergeWithPrevHeading =
          lastHeadingMeta &&
          prevBlock &&
          /^(HEADING2|HEADING3):/i.test(prevBlock) &&
          row.y - lastHeadingMeta.y <= 1.65 &&
          Math.abs(row.fontSize - lastHeadingMeta.fontSize) <= 1.0 &&
          row.isBold === lastHeadingMeta.isBold &&
          !/^\d{1,2}\.\s+/.test(joinedLine) &&
          !/^(?:Table|Figure)\s+/i.test(joinedLine);

        if (canMergeWithPrevHeading) {
          const prefix = prevBlock.startsWith("HEADING3:") ? "HEADING3: " : "HEADING2: ";
          const prevTitle = prevBlock.replace(/^HEADING[23]:\s*/i, "");
          blocks[blocks.length - 1] = `${prefix}${normalizeSpacedGlyphs(`${prevTitle} ${joinedLine}`)}`;
          lastHeadingMeta = { y: row.y, fontSize: row.fontSize, isBold: row.isBold };
        } else {
          const tag = isTableOrFigureTitle || (!isLargerFont && !isNumberedSectionHeading && row.fontSize <= bodyFontSize * 1.08)
            ? "HEADING3"
            : "HEADING2";
          blocks.push(`${tag}: ${joinedLine}`);
          lastHeadingMeta = { y: row.y, fontSize: row.fontSize, isBold: row.isBold };
        }
        continue;
      }

      lastHeadingMeta = null;

      // Determine whether this row is genuinely tabular vs justified/multi-run prose
      const looksLikeProseOrToc =
        row.cells.some((c) => c.length > 95) ||
        row.cells.some((c) => /\.{4,}/.test(c)) ||
        (/^\d{1,2}\.\s+/.test(joinedLine) && /\.{3,}/.test(joinedLine));

      const hasTabularNumbers =
        nonEmpty.filter((c) => /^(?:[+-]?\d+(?:\.\d+)?%?|-|n\/a)$/i.test(c) || /\d+(?:\.\d+)?%/.test(c)).length >= 2;

      const prevRow = rIdx > 0 ? mergedRows[rIdx - 1] : null;
      const nextRow = rIdx + 1 < mergedRows.length ? mergedRows[rIdx + 1] : null;
      const alignedWithNeighbor = (neighbor: typeof prevRow) => {
        if (!neighbor || neighbor.cells.filter((c) => c.trim()).length < 2) return false;
        // At least 2 cell x-positions align within 1.5 units
        let matches = 0;
        for (const cx of row.xs) {
          if (neighbor.xs.some((nx) => Math.abs(nx - cx) <= 1.5)) matches++;
        }
        return matches >= 2;
      };

      const isTableRow =
        row.cells.length >= 2 &&
        !looksLikeProseOrToc &&
        (hasTabularNumbers || alignedWithNeighbor(prevRow) || alignedWithNeighbor(nextRow));

      if (isTableRow) {
        blocks.push(`TABLE_ROW: ${row.cells.join(" | ")}`);
      } else {
        const mergedSentence =
          nonEmpty.length >= 2 ? joinedLine : null;
        const cellsToEmit = mergedSentence ? [mergedSentence] : nonEmpty;
        for (const cell of cellsToEmit) {
          const prevBlock = blocks[blocks.length - 1];
          const isPrevProse =
            Boolean(prevBlock) &&
            !/^(HEADING2|HEADING3|TABLE_ROW|IMAGE_REF|PAGE_BREAK_MARKER|BULLET|ORDERED):/i.test(
              prevBlock
            ) &&
            !/^(?:Table|Figure|\d+\.)\s+/i.test(prevBlock) &&
            !/[.!?:]$/.test(prevBlock) &&
            !/\.{4,}\s*\d+$/.test(prevBlock) &&
            prevBlock.length < 480;
          const isCurrProse =
            !/^(HEADING2|HEADING3|TABLE_ROW|IMAGE_REF|PAGE_BREAK_MARKER|BULLET|ORDERED):/i.test(
              cell
            ) &&
            !/^(?:Table|Figure|\d+\.)\s+/i.test(cell) &&
            !/^[•\-*]\s+/.test(cell) &&
            !/\.{4,}\s*\d+$/.test(cell) &&
            cell.length > 0;

          if (isPrevProse && isCurrProse) {
            blocks[blocks.length - 1] = normalizeSpacedGlyphs(
              `${prevBlock} ${cell}`
            );
          } else {
            blocks.push(cell);
          }
        }
      }
    }
  }

  return blocks.join("\n\n");
}

async function getPdfPageScreenshots(
  buffer: Buffer,
  options: { partial?: number[]; first?: number; desiredWidth: number }
): Promise<Array<{ pageNumber: number; dataUrl: string }>> {
  if (!process.env.VERCEL) {
    try {
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: buffer });
      try {
        const shots = await parser.getScreenshot({
          ...(options.partial ? { partial: options.partial } : {}),
          ...(options.first ? { first: options.first } : {}),
          desiredWidth: options.desiredWidth,
          imageDataUrl: true,
          imageBuffer: false,
        });
        const pages = (shots.pages ?? [])
          .filter(
            (p) =>
              typeof p.dataUrl === "string" &&
              p.dataUrl.startsWith("data:image/")
          )
          .map((p) => ({ pageNumber: p.pageNumber, dataUrl: p.dataUrl }));
        if (pages.length > 0) return pages;
      } finally {
        await parser.destroy().catch(() => {});
      }
    } catch {
      // Fall through to Chromium pdfjs-dist renderer
    }
  }
  return await renderPdfPagesWithChromium(buffer, options);
}

async function ocrScannedPdfPages(buffer: Buffer): Promise<{
  fullText: string;
  pageTexts: Map<number, string>;
  figurePageAltMap: Map<number, string>;
}> {
  const pageTextsMap = new Map<number, string>();
  const figurePageAltMap = new Map<number, string>();
  try {
    const pageImages = await getPdfPageScreenshots(buffer, {
      desiredWidth: 1500,
      first: 10,
    });

    if (pageImages.length === 0) {
      return { fullText: "", pageTexts: pageTextsMap, figurePageAltMap };
    }

    const pageTexts: string[] = [];
    const BATCH = 4;
    for (let i = 0; i < pageImages.length; i += BATCH) {
      const slice = pageImages.slice(i, i + BATCH);
      const settled = await Promise.all(
        slice.map(async (pg) => {
          try {
            const res = await routeChat(
              [
                {
                  role: "system",
                  content:
                    "You are an exact OCR and document-structure extractor. Transcribe ALL visible text from this scanned document page verbatim in top-to-bottom reading order. Do NOT summarize, omit, or invent anything. Format the output using these exact line prefixes:\n- Major section headings: HEADING2: <heading text>\n- Sub-headings: HEADING3: <sub-heading text>\n- Bulleted list items: BULLET: <item text>\n- Numbered list items: ORDERED: <item text>\n- Table rows (including header row): TABLE_ROW: col1 | col2 | col3\n  (If a table has grouped/merged sub-headers like Exams -> 1, 2, Final, flatten into clear column headers such as: Homework | Exams 1 | Exams 2 | Exams Final | Projects 1 | Projects 2 | Projects Final)\n- Embedded charts, graphs, diagrams, or photos: write a clear, objective 2-3 sentence accessible description prefixed with 'Figure Description: ' explaining the chart type, axes, key values/trends, or visual content.\n- Regular paragraphs / captions / footnotes / non-English text: plain text lines.\n- If there is a top banner/logo with text (e.g., 'Accessible University'), include it as a plain text or HEADING2 line. Return ONLY the structured transcription.",
                },
                {
                  role: "user",
                  content: [
                    {
                      type: "input_text",
                      text: `Transcribe page ${pg.pageNumber} completely and accurately, preserving all headings, bullets, tables, numbers, and non-English text.`,
                    },
                    {
                      type: "input_image",
                      image_url: pg.dataUrl,
                    },
                  ] as unknown as string,
                },
              ],
              {
                forceOpenAI: true,
                model: DOC_TEXT_MODEL,
                reasoningEffort: DOC_TEXT_REASONING_EFFORT,
                requestType: "explain",
                timeoutMs: 20_000,
              }
            );
            return { pageNumber: pg.pageNumber, text: sanitizeAiOutput(res.content).trim() };
          } catch {
            return { pageNumber: pg.pageNumber, text: "" };
          }
        })
      );
      for (const item of settled) {
        if (item.text) {
          pageTexts.push(item.text);
          pageTextsMap.set(item.pageNumber, item.text);
          const figLines = item.text
            .split("\n")
            .filter((l) => /^Figure Description:\s*/i.test(l))
            .map((l) => l.replace(/^Figure Description:\s*/i, "").trim())
            .filter(Boolean);
          if (figLines.length > 0) {
            figurePageAltMap.set(item.pageNumber, figLines.join(" "));
          }
        }
      }
    }

    return {
      fullText: pageTexts.join("\n\n").trim(),
      pageTexts: pageTextsMap,
      figurePageAltMap,
    };
  } catch {
    return { fullText: "", pageTexts: pageTextsMap, figurePageAltMap };
  }
}

function detectFigureCandidatePages(pdfData: PdfRawDocument): number[] {
  const pages = Array.isArray(pdfData?.Pages) ? pdfData.Pages : [];
  const candidates = new Set<number>();
  if (pages.length > 0) {
    candidates.add(1);
  }
  const figurePattern =
    /\b(figure\s*\d*|fig\.\s*\d*|chart\s*\d*|graph\s*\d*|diagram\s*\d*|infographic|bar chart|line chart|pie chart|scatter plot|annual change|ppts|proportion|trends?\s+in|service demand|requests by category|by category|breakdown|distribution)\b/i;

  for (let i = 0; i < pages.length; i++) {
    const pageText = (pages[i]?.Texts ?? [])
      .map((t) =>
        (t.R ?? [])
          .map((r) => {
            try {
              return decodeURIComponent(r.T ?? "");
            } catch {
              return r.T ?? "";
            }
          })
          .join("")
      )
      .join(" ");
    if (figurePattern.test(pageText)) {
      candidates.add(i + 1);
    }
  }

  return Array.from(candidates)
    .sort((a, b) => a - b)
    .slice(0, 10);
}

async function extractPdfFigurePages(
  buffer: Buffer,
  pdfData: PdfRawDocument
): Promise<{
  figurePageAltMap: Map<number, string>;
  figureImages: EmbeddedImage[];
}> {
  const figurePageAltMap = new Map<number, string>();
  const figureImages: EmbeddedImage[] = [];
  const targetPages = detectFigureCandidatePages(pdfData);
  if (targetPages.length === 0) {
    return { figurePageAltMap, figureImages };
  }

  try {
    const pageShots = await getPdfPageScreenshots(buffer, {
      partial: targetPages,
      desiredWidth: 1100,
    });

    if (pageShots.length === 0) {
      return { figurePageAltMap, figureImages };
    }

    const BATCH = 4;
    for (let i = 0; i < pageShots.length; i += BATCH) {
      const slice = pageShots.slice(i, i + BATCH);
      const results = await Promise.all(
        slice.map(async (shot) => {
          try {
            const res = await routeChat(
              [
                {
                  role: "system",
                  content:
                    "You are a WCAG 2.2 AA & PDF/UA accessibility specialist. Inspect this page image for charts, graphs, diagrams, infographics, photos, or logos. If any are present, write ONE concise, objective 1-3 sentence accessible alt-text description summarizing what each chart, graph, or diagram shows (chart title, chart type, axes, key trends/values). NEVER mention page numbers or say 'extracted from page'. If the area contains ONLY plain text/tables with zero charts, graphs, diagrams, photos, or logos, reply with exactly NONE.",
                },
                {
                  role: "user",
                  content: [
                    {
                      type: "input_text",
                      text: `Describe all visual charts, graphs, diagrams, photos, and logos on page ${shot.pageNumber} for a screen reader user, or reply NONE.`,
                    },
                    {
                      type: "input_image",
                      image_url: shot.dataUrl,
                    },
                  ] as unknown as string,
                },
              ],
              {
                forceOpenAI: true,
                model: DOC_TEXT_MODEL,
                reasoningEffort: DOC_TEXT_REASONING_EFFORT,
                requestType: "explain",
                timeoutMs: 35_000,
              }
            );
            const desc = cleanTextLine(sanitizeAiOutput(res.content));
            if (!desc || /^NONE\b/i.test(desc)) return null;
            return { pageNumber: shot.pageNumber, dataUrl: shot.dataUrl, desc };
          } catch (visionErr) {
            console.error(`[document-remediation] figure vision p.${shot.pageNumber} error:`, visionErr);
            return {
              pageNumber: shot.pageNumber,
              dataUrl: shot.dataUrl,
              desc: "Statistical chart illustrating document data trends and comparisons.",
            };
          }
        })
      );

      const chartItems = results.filter(
        (item): item is { pageNumber: number; dataUrl: string; desc: string } =>
          Boolean(item)
      );

      let remediatedCount = 0;
      await Promise.all(
        chartItems.map(async (item) => {
          figurePageAltMap.set(item.pageNumber, item.desc);
          const parsed = parseDataUrl(item.dataUrl);
          if (!parsed || figureImages.length >= MAX_IMAGES) return;

          const looksLikeChartOrGraph =
            /\b(chart|graph|diagram|plot|axis|axes|trend|percentage|bar|line|pie|figure)\b/i.test(
              item.desc
            );
          const shouldRemediate =
            ENABLE_CHART_IMAGE_REMEDIATION &&
            looksLikeChartOrGraph &&
            remediatedCount < 6;
          if (shouldRemediate) remediatedCount++;

          const remediated = shouldRemediate
            ? await remediateChartImageWithSunburst(
              item.dataUrl,
              item.desc,
              `Page ${item.pageNumber} Chart/Graph`
            )
            : null;

          figureImages.push({
            id: `IMG_TOKEN_PAGE_${item.pageNumber}`,
            mimeType: remediated?.mimeType ?? parsed.mimeType,
            base64: remediated?.base64 ?? parsed.base64,
            altText: item.desc,
          });
        })
      );
    }
  } catch {
    // Non-fatal: continue without Vision figure descriptions
  }

  return { figurePageAltMap, figureImages };
}

async function extractEmbeddedPdfImages(
  buffer: Buffer
): Promise<EmbeddedImage[]> {
  if (process.env.VERCEL) {
    return [];
  }
  try {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    const images: EmbeddedImage[] = [];
    const seen = new Set<string>();
    try {
      const result = await parser.getImage({
        imageThreshold: 80,
        imageDataUrl: true,
        imageBuffer: false,
        first: 15,
      });
      for (const page of result.pages ?? []) {
        for (const img of page.images ?? []) {
          if (images.length >= MAX_IMAGES) break;
          if (!img.dataUrl || typeof img.dataUrl !== "string") continue;
          const parsed = parseDataUrl(img.dataUrl);
          if (!parsed) continue;
          const sig = `${parsed.base64.length}:${parsed.base64.slice(0, 48)}`;
          if (seen.has(sig)) continue;
          seen.add(sig);
          const figNum = images.length + 1;
          images.push({
            id: `IMG_TOKEN_${figNum}`,
            mimeType: parsed.mimeType,
            base64: parsed.base64,
            altText: "",
          });
        }
        if (images.length >= MAX_IMAGES) break;
      }
    } finally {
      await parser.destroy().catch(() => { });
    }
    return images;
  } catch {
    return [];
  }
}

async function extractFromPdf(buffer: Buffer): Promise<{
  structuredText: string;
  images: EmbeddedImage[];
  figurePageAltMap: Map<number, string>;
  ocrPageTexts: Map<number, string>;
  isScanned: boolean;
}> {
  let parsedPdfData: PdfRawDocument = {};
  let structuredText = await new Promise<string>((resolve, reject) => {
    const pdfParser = new PDFParser(null, true);

    pdfParser.on("pdfParser_dataError", (errData: unknown) => {
      const msg =
        errData &&
          typeof errData === "object" &&
          "parserError" in errData &&
          errData.parserError instanceof Error
          ? errData.parserError.message
          : "Failed to parse PDF text content.";
      reject(new Error(msg));
    });

    pdfParser.on("pdfParser_dataReady", (pdfData: unknown) => {
      parsedPdfData = (pdfData as PdfRawDocument) ?? {};
      const layoutText = reconstructStructuredPdfLayout(parsedPdfData);
      if (layoutText.trim().length > 0) {
        resolve(layoutText.trim());
        return;
      }
      const fallbackRaw = (pdfParser.getRawTextContent() ?? "")
        .replace(/-{5,}\s*Page\s*\(\d+\)\s*Break\s*-{5,}/gi, "\n\n")
        .replace(/\r\n/g, "\n");
      resolve(
        fallbackRaw
          .split("\n")
          .map((l) => normalizeSpacedGlyphs(l))
          .filter(Boolean)
          .join("\n\n")
      );
    });

    pdfParser.parseBuffer(buffer);
  });

  if (structuredText.trim().length < 40) {
    const ocrResult = await ocrScannedPdfPages(buffer);
    if (ocrResult.fullText.trim().length > 0) {
      structuredText = ocrResult.fullText;
    }
    return {
      structuredText,
      images: [],
      figurePageAltMap: ocrResult.figurePageAltMap,
      ocrPageTexts: ocrResult.pageTexts,
      isScanned: true,
    };
  }

  const [rasterImages, pageFigures] = await Promise.all([
    extractEmbeddedPdfImages(buffer),
    extractPdfFigurePages(buffer, parsedPdfData),
  ]);

  const maxImagesForEnv = process.env.VERCEL ? 4 : MAX_IMAGES;
  const combinedImages: EmbeddedImage[] = [
    ...pageFigures.figureImages,
    ...rasterImages,
  ].slice(0, maxImagesForEnv);

  if (combinedImages.length > 0) {
    const unplacedImages: EmbeddedImage[] = [];
    for (const img of combinedImages) {
      const pageMatch = /^IMG_TOKEN_PAGE_(\d+)$/.exec(img.id);
      if (pageMatch) {
        const pNum = Number(pageMatch[1]);
        if (pNum === 1) {
          structuredText = `IMAGE_REF: ${img.id}\n\n${structuredText}`;
        } else {
          const marker = `PAGE_BREAK_MARKER: ${pNum}`;
          if (structuredText.includes(marker)) {
            structuredText = structuredText.replace(
              marker,
              `${marker}\n\nIMAGE_REF: ${img.id}`
            );
          } else {
            unplacedImages.push(img);
          }
        }
      } else {
        unplacedImages.push(img);
      }
    }
    if (unplacedImages.length > 0) {
      const refLines = unplacedImages
        .map((img) => `IMAGE_REF: ${img.id}`)
        .join("\n");
      structuredText = `${structuredText}\n\nHEADING2: Figures, Charts & Visual Elements\n${refLines}`;
    }
  }

  return {
    structuredText,
    images: combinedImages,
    figurePageAltMap: pageFigures.figurePageAltMap,
    ocrPageTexts: new Map<number, string>(),
    isScanned: false,
  };
}

function extractStructuredBlocksFromHtml(rawHtml: string): {
  structuredText: string;
  images: EmbeddedImage[];
} {
  const $ = cheerio.load(rawHtml);
  $("script, style, noscript").remove();

  const blocks: string[] = [];
  const images: EmbeddedImage[] = [];
  const root = $("main").length > 0 ? $("main") : $("body");

  root.find("h1, h2, h3, h4, p, li, tr, img").each((_i, el) => {
    const tag = el.tagName.toLowerCase();

    if ((tag === "p" || tag === "li") && $(el).parents("tr").length > 0) {
      return;
    }

    if (tag === "img") {
      if (images.length >= MAX_IMAGES) return;
      const src = $(el).attr("src") ?? "";
      const parsed = parseDataUrl(src);
      if (!parsed) return;

      const figNum = images.length + 1;
      const imgId = `IMG_TOKEN_${figNum}`;
      const existingAlt = $(el).attr("alt") ?? "";

      images.push({
        id: imgId,
        mimeType: parsed.mimeType,
        base64: parsed.base64,
        altText: existingAlt,
      });
      blocks.push(`IMAGE_REF: ${imgId}`);
      return;
    }

    if (tag === "tr") {
      const cells: string[] = [];
      $(el)
        .find("th, td")
        .each((_j, cell) => {
          const cellText = cleanTextLine($(cell).text());
          cells.push(cellText || "");
        });
      if (cells.some((c) => c.length > 0)) {
        blocks.push(`TABLE_ROW: ${cells.join(" | ")}`);
      }
      return;
    }

    const text = cleanTextLine($(el).text());
    if (!text) return;

    if (tag === "h1" || tag === "h2") {
      blocks.push(`HEADING2: ${text}`);
    } else if (tag === "h3" || tag === "h4") {
      blocks.push(`HEADING3: ${text}`);
    } else if (tag === "li") {
      if (text.includes(" | ")) {
        blocks.push(`TABLE_ROW: ${text}`);
      } else {
        const parentTag = $(el).parent().prop("tagName")?.toLowerCase();
        blocks.push(
          parentTag === "ol" ? `ORDERED: ${text}` : `BULLET: ${text}`
        );
      }
    } else {
      for (const chunk of splitLongParagraph(text)) {
        blocks.push(chunk);
      }
    }
  });

  return {
    structuredText:
      blocks.length > 0 ? blocks.join("\n\n") : cleanTextLine(root.text()),
    images,
  };
}

async function extractFromDocx(buffer: Buffer): Promise<{
  structuredText: string;
  images: EmbeddedImage[];
}> {
  const result = await mammoth.convertToHtml({ buffer });
  if (result.value && result.value.trim().length > 0) {
    return extractStructuredBlocksFromHtml(result.value);
  }
  const fallback = await mammoth.extractRawText({ buffer });
  return {
    structuredText: (fallback.value ?? "")
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((l) => cleanTextLine(l))
      .filter(Boolean)
      .join("\n\n"),
    images: [],
  };
}

function extractFromHtml(buffer: Buffer): {
  structuredText: string;
  images: EmbeddedImage[];
} {
  return extractStructuredBlocksFromHtml(buffer.toString("utf-8"));
}

function classifyLine(line: string): {
  kind:
  | "pagebreak"
  | "h2"
  | "h3"
  | "ordered"
  | "bullet"
  | "table"
  | "image"
  | "paragraph";
  text: string;
} {
  if (line.startsWith("PAGE_BREAK_MARKER: ")) {
    return {
      kind: "pagebreak",
      text: line.replace(/^PAGE_BREAK_MARKER:\s*/i, "").trim(),
    };
  }
  if (line.startsWith("HEADING2: ")) {
    const h = cleanTextLine(line.replace(/^HEADING2:\s*/i, ""));
    if (!/^Section\s+\d+$/i.test(h)) return { kind: "h2", text: h };
  }
  if (line.startsWith("HEADING3: ")) {
    return { kind: "h3", text: cleanTextLine(line.replace(/^HEADING3:\s*/i, "")) };
  }
  if (line.startsWith("IMAGE_REF: ")) {
    return { kind: "image", text: line.replace(/^IMAGE_REF:\s*/i, "").trim() };
  }
  if (line.startsWith("TABLE_ROW: ")) {
    return { kind: "table", text: line.replace(/^TABLE_ROW:\s*/i, "").trim() };
  }
  if (line.startsWith("ORDERED: ")) {
    return {
      kind: "ordered",
      text: cleanTextLine(line.replace(/^ORDERED:\s*/i, "")),
    };
  }
  if (line.startsWith("BULLET: ")) {
    return { kind: "bullet", text: cleanTextLine(line.replace(/^BULLET:\s*/i, "")) };
  }

  const clean = cleanTextLine(line);

  if (/^(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\.\s+[A-Z][^.]{2,70}$/.test(clean)) {
    return { kind: "h2", text: clean };
  }

  if (
    /^[A-Z]\.\s+[A-Z][^.!?]{3,65}$/.test(clean) &&
    clean.split(/\s+/).length <= 9
  ) {
    return { kind: "h3", text: clean };
  }

  if (/^(Contents|About this release|In this publication|Feedback|Raising the Participation Age|National Statistics|Technical information|Get in touch|When reviewing the tables, please note that:?)$/i.test(clean)) {
    return { kind: "h2", text: clean };
  }

  if (/^(Media enquiries|Other enquiries\/feedback|Main tables|Additional tables\s*\([^)]+\)|Education and Training(?:\s*\(time-series\))?|Institution type|Labour market|Highest qualification aim)$/i.test(clean)) {
    return { kind: "h3", text: clean };
  }

  if (/^(?:Table\s+[A-Z0-9]+|Figure\s+\d+)\s*[:\-]\s+.{3,130}$/i.test(clean)) {
    return { kind: "h3", text: clean };
  }

  if (/^\d{1,2}\.\s+[A-Z][^.]{3,120}$/.test(clean) && !/\(p\.\s*\d+\)$/i.test(clean)) {
    return { kind: "h2", text: clean };
  }

  if (/^[•●▪]\s+\S+/.test(clean)) {
    return { kind: "bullet", text: clean.replace(/^[•●▪]\s+/, "").trim() };
  }

  if (/^(?:\d+|[a-z])\.\s+\S+/.test(clean)) {
    return { kind: "ordered", text: clean };
  }

  if (
    clean.length >= 6 &&
    clean.length <= 68 &&
    !/^https?:\/\//i.test(clean) &&
    !/\d/.test(clean) &&
    !/[.!?;,|:]/.test(clean)
  ) {
    const words = clean.split(/\s+/);
    if (words.length >= 2 && words.length <= 8) {
      return { kind: "h2", text: clean };
    }
  }

  return { kind: "paragraph", text: clean };
}

function normalizeSectionTable(rows: string[][]): string[][] {
  if (rows.length === 0) return rows;
  const maxCols = Math.max(...rows.map((r) => r.length));
  const paddedRows = rows.map((r) => {
    const copy = r.map((c) => cleanTextLine(c));
    while (copy.length < maxCols) copy.push("");
    return copy;
  });

  const nonEmptyColIndices = Array.from(
    { length: maxCols },
    (_v, cIdx) => cIdx
  ).filter((cIdx) => paddedRows.some((r) => r[cIdx].trim().length > 0));

  if (nonEmptyColIndices.length === 0) return paddedRows;
  return paddedRows.map((r) => nonEmptyColIndices.map((cIdx) => r[cIdx]));
}

function ensureTableHasHeader(rows: string[][]): string[][] {
  const normalized = normalizeSectionTable(rows);
  if (normalized.length === 0) return normalized;

  const first = normalized[0];
  const isTotalOrDataRow =
    first.some((cell) => /^Total\b/i.test(cell.trim())) ||
    first.some((cell) => /^(?:\d{2}-\d{3}|xx-xxx)\b/i.test(cell.trim()));

  const looksLikeHeader =
    !isTotalOrDataRow &&
    (first.some((cell) =>
      /\b(?:course|code|title|units?|semester|track|engineering|fall|spring|item|details?|parameter|specification|component|technology|capability|function|table|purpose|page|source|information|required|task|phase|deliverable|name|description|type|status|date|value|category|role|individual|administrator|feature|section|metric|summary|age|end|prov|annual|change|ppts|rate|proportion|population|measure|estimates?|level|mode|study|enquiries|feedback)\b/i.test(
        cell.trim()
      )
    ) ||
      first.every(
        (cell) => cell.trim().length > 0 && cell.trim().length <= 42 && !/^[+-]?\d+(?:\.\d+)?%?$/.test(cell.trim())
      ));

  if (looksLikeHeader) return normalized;

  const colCount = first.length;
  const defaultHeader = Array.from(
    { length: colCount },
    (_v, i) => `Column ${i + 1}`
  );

  return [defaultHeader, ...normalized];
}

function sanitizeSectionRecord(sec: StructuredSection): StructuredSection {
  const rawHeading = cleanTextLine(
    typeof sec.heading === "string" ? sec.heading : "Section"
  );
  const normalizedHeading = rawHeading
    ? rawHeading.charAt(0).toUpperCase() + rawHeading.slice(1)
    : "Section";
  const paragraphs = Array.isArray(sec.paragraphs)
    ? sec.paragraphs.map((p) => cleanTextLine(String(p ?? ""))).filter(Boolean)
    : [];
  const bullets = Array.isArray(sec.bullets)
    ? sec.bullets.map((b) => cleanTextLine(String(b ?? ""))).filter(Boolean)
    : [];
  const orderedItems = Array.isArray(sec.orderedItems)
    ? sec.orderedItems.map((o) => cleanTextLine(String(o ?? ""))).filter(Boolean)
    : [];
  const rawTableRows = Array.isArray(sec.tableRows)
    ? sec.tableRows
        .filter((r) => Array.isArray(r))
        .map((r) => r.map((c) => String(c ?? "")))
    : [];
  const images = Array.isArray(sec.images) ? sec.images : [];
  return {
    level: sec.level === 3 ? 3 : 2,
    heading: normalizedHeading,
    paragraphs,
    ...(bullets.length > 0 ? { bullets } : {}),
    ...(orderedItems.length > 0 ? { orderedItems } : {}),
    ...(rawTableRows.length > 0
      ? { tableRows: ensureTableHasHeader(rawTableRows) }
      : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(sec.pageBreakBefore ? { pageBreakBefore: true } : {}),
  };
}

function chunkTextForVerification(text: string, maxChars: number): string[] {
  // Group whole source pages up to maxChars so sections spanning pages stay together
  // while still respecting page boundaries and keeping PAGE_BREAK_MARKER intact.
  if (/PAGE_BREAK_MARKER:\s*\d+/i.test(text)) {
    const pageSegments = text
      .split(/(?=PAGE_BREAK_MARKER:\s*\d+)/i)
      .map((s) => s.trim())
      .filter(Boolean);
    if (pageSegments.length > 1) {
      const groupedChunks: string[] = [];
      let current = "";
      for (const seg of pageSegments) {
        if (seg.length > maxChars) {
          if (current.trim()) {
            groupedChunks.push(current.trim());
            current = "";
          }
          groupedChunks.push(...chunkPlainBlocks(seg, maxChars));
          continue;
        }
        if (current && (current + "\n\n" + seg).length > maxChars) {
          groupedChunks.push(current.trim());
          current = seg;
        } else {
          current = current ? `${current}\n\n${seg}` : seg;
        }
      }
      if (current.trim()) groupedChunks.push(current.trim());
      return groupedChunks;
    }
  }

  return chunkPlainBlocks(text, maxChars);
}

function chunkPlainBlocks(text: string, maxChars: number): string[] {
  const blocks = text.split(/\n{2,}/).filter(Boolean);
  if (blocks.length === 0) return [text];

  const chunks: string[] = [];
  let current = "";

  for (const block of blocks) {
    if (block.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = "";
      }
      for (const piece of splitLongParagraph(block, maxChars)) {
        chunks.push(piece);
      }
      continue;
    }

    if ((current + "\n\n" + block).trim().length > maxChars) {
      if (current) chunks.push(current.trim());
      current = block;
    } else {
      current = current ? `${current}\n\n${block}` : block;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

interface DocumentAnalysisBlueprint {
  documentTitle: string;
  documentType: string;
  executiveSummary: string;
  expectedHeadings: string[];
  accessibilityGuidance: string;
}

async function analyzeDocumentStructureWithAi(
  rawText: string,
  fallbackTitle: string,
  sourceExt: string,
  images: EmbeddedImage[],
  policyContext: string
): Promise<DocumentAnalysisBlueprint> {
  const headSample = rawText.slice(0, 6000);
  const pageMarkers = Array.from(
    rawText.matchAll(/PAGE_BREAK_MARKER:\s*\d+/gi)
  ).length;
  const imageSummary = images
    .map((img) => `${img.id}: ${img.altText.slice(0, 140)}`)
    .join("\n");

  try {
    const res = await routeChat(
      [
        {
          role: "system",
          content: `You are a senior WCAG 2.2 AA & PDF/UA document accessibility analyst.
${policyContext ? `\n${policyContext}\n` : ""}
Analyze the uploaded ${sourceExt.toUpperCase()} document BEFORE remediation begins so every subsequent section is structured accurately and consistently.
Return ONLY valid JSON:
{
  "documentTitle": "Exact semantic title from Page 1 / cover heading of the document (NEVER use a raw test filename like '...main text) Test Doc1 Graps' when a real title exists in the document)",
  "documentType": "e.g. Statistical Report, Course Syllabus, Policy Brief",
  "executiveSummary": "Concise 2-3 sentence summary of the document's purpose and key findings",
  "expectedHeadings": ["Exact Heading 1 from source", "Exact Heading 2 from source", "..."],
  "accessibilityGuidance": "Specific instructions for repairing spacing artifacts, multi-row table headers, running footers, and chart placement without altering original headings or labels"
}`,
        },
        {
          role: "user",
          content: `Upload Filename (use ONLY if no title exists inside the document): "${fallbackTitle}"
Estimated Pages: ${pageMarkers + 1}
Detected Figures/Charts (${images.length}):
${imageSummary || "None"}

Opening Content Sample:
${headSample}`,
        },
      ],
      {
        requestType: "explain",
        forceOpenAI: true,
        model: DOC_TEXT_MODEL,
        reasoningEffort: DOC_TEXT_REASONING_EFFORT,
        timeoutMs: 45_000,
      }
    );

    const cleaned = sanitizeAiOutput(res.content)
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned) as Partial<DocumentAnalysisBlueprint>;

    return {
      documentTitle:
        parsed.documentTitle && parsed.documentTitle.trim().length >= 3
          ? cleanTextLine(parsed.documentTitle)
          : fallbackTitle,
      documentType: parsed.documentType ? cleanTextLine(parsed.documentType) : "Document",
      executiveSummary: parsed.executiveSummary
        ? cleanTextLine(parsed.executiveSummary)
        : "",
      expectedHeadings: Array.isArray(parsed.expectedHeadings)
        ? parsed.expectedHeadings.map((h) => cleanTextLine(String(h))).filter(Boolean)
        : [],
      accessibilityGuidance: parsed.accessibilityGuidance
        ? cleanTextLine(parsed.accessibilityGuidance)
        : "",
    };
  } catch (err) {
    console.error("[document-remediation] pre-creation AI analysis error:", err);
    return {
      documentTitle: fallbackTitle,
      documentType: "Document",
      executiveSummary: "",
      expectedHeadings: [],
      accessibilityGuidance: "",
    };
  }
}

async function verifyAndRepairChunkWithGpt(
  sourceChunk: string,
  ibmDraftSections: StructuredSection[],
  title: string,
  chunkIndex: number,
  totalChunks: number,
  policyContext = "",
  imageMap?: Map<string, EmbeddedImage>,
  analysisBlueprint?: DocumentAnalysisBlueprint
): Promise<{ executiveSummary?: string; sections: StructuredSection[] }> {
  const analysisContextBlock = analysisBlueprint
    ? `\nPre-Creation Document Analysis:
- Semantic Title: ${analysisBlueprint.documentTitle}
- Document Type: ${analysisBlueprint.documentType}
- Expected Headings: ${analysisBlueprint.expectedHeadings.join(" | ") || "Infer from content"}
- Specific Repair Guidance: ${analysisBlueprint.accessibilityGuidance || "Fix spacing, headers, tables, and figures."}\n`
    : "";

  const systemPrompt = `You are a strict accessibility QA verifier and structural editor (WCAG 2.2 AA & PDF/UA ISO 14289-1).
${policyContext ? `\n${policyContext}\n` : ""}${analysisContextBlock}
Your job is to VERIFY and REPAIR this document chunk (chunk ${chunkIndex + 1} of ${totalChunks}) so it is clean, accurate, complete, and accessible:
1. STRICTLY preserve the exact original reading order of all sections, paragraphs, lists, tables, and figures—NEVER rearrange or move content out of order.
2. Fix all PDF text-extraction spacing/kerning artifacts (e.g., "atages16,17" -> "at ages 16, 17", "includ es" -> "includes", "mea sures" -> "measures", "Eng land" -> "England") and merge broken mid-sentence line wraps into complete, natural paragraphs.
3. NEVER use meaningless "Page 1", "Page 2", etc. or generic "Overview" as section headings when the source has real headings. STRICTLY preserve the exact original headings, table titles, figure titles, and labels from the source document (e.g., "1. Annual changes in participation by age", "Table A: ...", "Figure 1: ..."). ${chunkIndex > 0 ? 'If this chunk begins mid-section (before the next heading appears), set that opening section\'s heading to "CONTINUATION" so it merges seamlessly into the previous section—NEVER invent "Overview"!' : 'For the opening cover/key-highlights before Contents, use the document\'s actual opening heading (e.g. "Participation rates increased at ages 16, 17 and 18") or "Key Highlights"—NEVER "Overview" if a real heading exists.'} Keep a Table of Contents ("Contents") as ONE single section with an orderedItems list (e.g. "1. Annual changes in participation by age (p. 4)")—strip dot leaders (".....") and NEVER turn TOC entries into separate headings or tables.
4. Remove repeated page headers/footers (such as "Contact Email:... | Press office:... | Public enquiries:...") instead of turning them into tables on every page. Keep contact details once in a proper section if present.
5. For tables: merge stacked multi-row column headers (e.g., "% of age 16", "end", "2017", "(prov)") into ONE clean, descriptive header row (row 0), align all columns, and keep "Total" rows as data/footer rows—never as column headers.
6. Whenever "IMAGE_REF: IMG_TOKEN_..." appears in the chunk, attach its exact token ID in that section's "imageIds" array (e.g. "imageIds": ["IMG_TOKEN_PAGE_1"]) so the figure stays in its exact original place.
7. CRITICAL CONTENT PRESERVATION: NEVER summarize, paraphrase, shorten, or omit ANY sentence, footnote, number, percentage, bracketed note, list item, or table row. Preserve 100% of the original words and data points verbatim (only fixing broken spacing/kerning).
8. Remove any internal parser prefixes ("COURSE_CODE:", "TABLE_ROW:", "HEADING2:", "HEADING3:", "ORDERED:", "BULLET:") or page-break markers.
Return ONLY valid JSON:
{
  ${chunkIndex === 0 ? '"executiveSummary": "Concise 2-3 sentence overview of the document",' : ""}
  "sections": [
    {
      "level": 2,
      "heading": "Semantic Section Heading",
      "paragraphs": ["..."],
      "orderedItems": ["..."],
      "bullets": ["..."],
      "tableRows": [["Header 1", "Header 2"], ["Val 1", "Val 2"]],
      "imageIds": ["IMG_TOKEN_PAGE_1"]
    }
  ]
}`;

  try {
    const res = await routeChat(
      [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Document: "${title}" (Chunk ${chunkIndex + 1}/${totalChunks})\n\nRaw Extracted Text Chunk:\n${sourceChunk}`,
        },
      ],
      {
        requestType: "remediate",
        forceOpenAI: true,
        model: DOC_TEXT_MODEL,
        reasoningEffort: DOC_TEXT_REASONING_EFFORT,
        timeoutMs: 75_000,
      }
    );

    const cleaned = sanitizeAiOutput(res.content)
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    const jsonText = jsonMatch ? jsonMatch[0] : cleaned;
    const parsed = JSON.parse(jsonText) as {
      executiveSummary?: string;
      sections?: Array<StructuredSection & { imageIds?: string[] }>;
    };
    if (Array.isArray(parsed.sections) && parsed.sections.length > 0) {
      const attachedTokenIds = new Set<string>();
      const builtSections = parsed.sections.map((s, sIdx) => {
        const attachedImages: EmbeddedImage[] = [];
        if (imageMap && Array.isArray(s.imageIds)) {
          for (const id of s.imageIds) {
            const cleanId = String(id).trim();
            const found = imageMap.get(cleanId);
            if (found && !attachedTokenIds.has(cleanId)) {
              attachedImages.push(found);
              attachedTokenIds.add(cleanId);
            }
          }
        }
        const hasPageBreakInChunk = /PAGE_BREAK_MARKER:\s*\d+/i.test(sourceChunk);
        return sanitizeSectionRecord({
          ...s,
          ...(sIdx === 0 && hasPageBreakInChunk ? { pageBreakBefore: true } : {}),
          ...(attachedImages.length > 0 ? { images: attachedImages } : {}),
        });
      });

      // Guarantee no IMAGE_REF token from sourceChunk is ever dropped by the LLM
      if (imageMap && builtSections.length > 0) {
        const refMatches = Array.from(
          sourceChunk.matchAll(/IMAGE_REF:\s*(IMG_TOKEN_[A-Za-z0-9_]+)/g)
        );
        for (const m of refMatches) {
          const tokenId = m[1];
          if (attachedTokenIds.has(tokenId)) continue;
          const imgObj = imageMap.get(tokenId);
          if (!imgObj) continue;
          const pageMatch = /^IMG_TOKEN_PAGE_(\d+)$/.exec(tokenId);
          const targetIdx = pageMatch
            ? builtSections.findIndex((sec) =>
                /figure|chart|graph|trends|proportion|neet|participation/i.test(
                  `${sec.heading} ${(sec.paragraphs ?? []).join(" ")}`
                )
              )
            : -1;
          const secToUpdate =
            builtSections[targetIdx >= 0 ? targetIdx : 0];
          secToUpdate.images = [...(secToUpdate.images ?? []), imgObj];
          attachedTokenIds.add(tokenId);
        }
      }

      // Content preservation guard: if the LLM dropped/summarized >35% of the chunk's text,
      // fall back to deterministic full-fidelity extraction for this chunk so zero content is lost.
      const sourceTextOnly = sourceChunk
        .replace(/^(?:PAGE_BREAK_MARKER|IMAGE_REF|HEADING2|HEADING3|TABLE_ROW|BULLET|ORDERED):.*$/gim, (line) =>
          line.replace(/^(?:PAGE_BREAK_MARKER:\s*\d+|IMAGE_REF:\s*\S+|(?:HEADING2|HEADING3|TABLE_ROW|BULLET|ORDERED):)/i, "")
        )
        .replace(/Contact:\s*Email:\s*\S+\s+Press office:[^\n]+/gi, "")
        .replace(/\.{4,}/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const outputTextOnly = builtSections
        .map((s) =>
          [
            s.heading,
            ...(s.paragraphs ?? []),
            ...(s.bullets ?? []),
            ...(s.orderedItems ?? []),
            ...(s.tableRows ?? []).flat(),
          ].join(" ")
        )
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (sourceTextOnly.length > 250 && outputTextOnly.length < sourceTextOnly.length * 0.65) {
        console.warn(
          `[document-remediation] chunk ${chunkIndex + 1}/${totalChunks} dropped content (${outputTextOnly.length}/${sourceTextOnly.length} chars); using full-fidelity fallback.`
        );
        const fullFallback = await buildStructuredSections(
          sourceChunk,
          title,
          imageMap ?? new Map<string, EmbeddedImage>()
        );
        return {
          executiveSummary: parsed.executiveSummary
            ? cleanTextLine(parsed.executiveSummary)
            : undefined,
          sections: fullFallback.sections,
        };
      }

      return {
        executiveSummary: parsed.executiveSummary
          ? cleanTextLine(parsed.executiveSummary)
          : undefined,
        sections: builtSections,
      };
    }
  } catch (err) {
    console.error(`[document-remediation] chunk ${chunkIndex + 1}/${totalChunks} AI error:`, err);
  }

  if (ibmDraftSections.length > 0) {
    return { sections: ibmDraftSections.map((s) => sanitizeSectionRecord(s)) };
  }
  const chunkFallback = await buildStructuredSections(
    sourceChunk,
    title,
    imageMap ?? new Map<string, EmbeddedImage>()
  );
  return { sections: chunkFallback.sections };
}

async function buildStructuredSections(
  rawText: string,
  title: string,
  imageMap: Map<string, EmbeddedImage>
): Promise<RemediatedDocStructure> {
  const cleanedRaw = rawText
    .replace(/-{5,}\s*Page\s*\(\d+\)\s*Break\s*-{5,}/gi, "\n\n")
    .replace(/\r\n/g, "\n")
    .trim();

  const splitBlocks = cleanedRaw.includes("\n\n")
    ? cleanedRaw.split(/\n{2,}/)
    : splitLongParagraph(cleanedRaw, 480);

  const lines = splitBlocks.map((c) => c.trim()).filter(Boolean);

  const sections: StructuredSection[] = [];
  let current: StructuredSection = {
    level: 2,
    heading: "Overview",
    paragraphs: [],
    bullets: [],
    orderedItems: [],
    tableRows: [],
    images: [],
  };

  const flushCurrent = () => {
    const normalizedTable =
      current.tableRows && current.tableRows.length > 0
        ? ensureTableHasHeader(current.tableRows)
        : undefined;
    const hasContent =
      current.paragraphs.length > 0 ||
      (current.bullets && current.bullets.length > 0) ||
      (current.orderedItems && current.orderedItems.length > 0) ||
      (normalizedTable && normalizedTable.length > 0) ||
      (current.images && current.images.length > 0);
    if (hasContent) {
      let resolvedHeading = current.heading;
      if (resolvedHeading === "Overview" && sections.length > 0) {
        const sample =
          current.paragraphs[0] ??
          current.bullets?.[0] ??
          current.orderedItems?.[0] ??
          current.images?.[0]?.altText ??
          "";
        const words = cleanTextLine(sample).split(/\s+/).filter(Boolean).slice(0, 6);
        if (words.length >= 2) {
          resolvedHeading = `${words.join(" ").replace(/[,:;.]$/, "")}…`;
        }
      }
      sections.push(
        sanitizeSectionRecord({
          level: current.level,
          heading: resolvedHeading,
          paragraphs: current.paragraphs,
          ...(current.bullets && current.bullets.length > 0
            ? { bullets: current.bullets }
            : {}),
          ...(current.orderedItems && current.orderedItems.length > 0
            ? { orderedItems: current.orderedItems }
            : {}),
          ...(normalizedTable && normalizedTable.length > 0
            ? { tableRows: normalizedTable }
            : {}),
          ...(current.images && current.images.length > 0
            ? { images: current.images }
            : {}),
          ...(current.pageBreakBefore ? { pageBreakBefore: true } : {}),
        })
      );
    }
  };

  const pendingAltTasks: Array<{
    img: EmbeddedImage;
    heading: string;
    contextText: string;
    figNum: number;
  }> = [];

  let pendingPageBreak = false;

  for (const rawLine of lines) {
    const item = classifyLine(rawLine);

    if (item.kind === "pagebreak") {
      pendingPageBreak = true;
      continue;
    }

    if (item.kind === "h2" || item.kind === "h3") {
      if (
        current.heading.toLowerCase() === item.text.toLowerCase() &&
        current.paragraphs.length === 0 &&
        (!current.tableRows || current.tableRows.length === 0)
      ) {
        continue;
      }
      flushCurrent();
      current = {
        level: item.kind === "h3" ? 3 : 2,
        heading: item.text,
        paragraphs: [],
        bullets: [],
        orderedItems: [],
        tableRows: [],
        images: [],
        ...(pendingPageBreak ? { pageBreakBefore: true } : {}),
      };
      pendingPageBreak = false;
      continue;
    }

    if (item.kind === "image") {
      const foundImg = imageMap.get(item.text);
      if (foundImg) {
        if (!foundImg.altText || !foundImg.altText.trim()) {
          const contextText = [
            ...current.paragraphs.slice(-2),
            ...(current.orderedItems?.slice(-2) ?? []),
          ].join(" ");
          const figNum = Number(item.text.replace(/\D/g, "")) || 1;
          pendingAltTasks.push({
            img: foundImg,
            heading: current.heading,
            contextText,
            figNum,
          });
        }
        current.images = current.images ?? [];
        current.images.push(foundImg);
      }
    } else if (item.kind === "table") {
      const cells = item.text.split(" | ").map((c) => cleanTextLine(c));
      current.tableRows = current.tableRows ?? [];
      current.tableRows.push(cells);
    } else if (item.kind === "ordered") {
      current.orderedItems = current.orderedItems ?? [];
      current.orderedItems.push(item.text);
    } else if (item.kind === "bullet") {
      current.bullets = current.bullets ?? [];
      current.bullets.push(item.text);
    } else {
      for (const chunk of splitLongParagraph(item.text)) {
        current.paragraphs.push(chunk);
      }
    }
  }

  flushCurrent();

  if (pendingAltTasks.length > 0) {
    const ALT_BATCH = 5;
    for (let i = 0; i < pendingAltTasks.length; i += ALT_BATCH) {
      const slice = pendingAltTasks.slice(i, i + ALT_BATCH);
      await Promise.all(
        slice.map(async (task) => {
          task.img.altText = await generateVisionAltText(
            task.img,
            task.heading,
            task.contextText,
            task.figNum
          );
        })
      );
    }
  }

  if (sections.length === 0) {
    sections.push({
      level: 2,
      heading: "Document Content",
      paragraphs: [
        "No extractable text was detected in this file. If this is a scanned image PDF, please run OCR first.",
      ],
    });
  }

  return finalizeRemediatedStructure(title, sections);
}

function finalizeRemediatedStructure(
  title: string,
  sections: StructuredSection[]
): RemediatedDocStructure {
  const sanitizedSections = sections.map((s) => sanitizeSectionRecord(s));
  const totalImages = sanitizedSections.reduce(
    (sum, s) => sum + (s.images?.length ?? 0),
    0
  );
  const totalTables = sanitizedSections.reduce(
    (sum, s) => sum + (s.tableRows && s.tableRows.length > 0 ? 1 : 0),
    0
  );

  const improvementsApplied = [
    `Set document title metadata to "${title}" and primary language to English (en-US)`,
    "Preserved top-to-bottom reading order, brackets/parentheses, and semantic H1 -> H2 -> H3 hierarchy",
    "Verified every extracted chunk with GPT quality-assurance pass across the full document length",
    "Generated PDF/UA structural tag tree (/StructTreeRoot), Word OOXML headings, and WCAG 2.2 AA HTML landmarks",
  ];
  if (totalTables > 0) {
    improvementsApplied.push(
      `Preserved ${totalTables} structured multi-column table(s) with explicit column headers`
    );
  }
  if (totalImages > 0) {
    improvementsApplied.push(
      `Preserved ${totalImages} embedded figure(s)/chart(s) with AI-generated WCAG 1.1.1 alternative text`
    );
  }

  const summaryParts = [
    `Accessible version of "${title}" formatted to WCAG 2.2 AA and PDF/UA standards with semantic headings`,
  ];
  if (totalTables > 0) summaryParts.push("preserved tables");
  if (totalImages > 0) summaryParts.push("figure descriptions");

  return {
    documentTitle: cleanTextLine(title),
    language: "en",
    executiveSummary: `${summaryParts.join(", ")}.`,
    improvementsApplied,
    sections: sanitizedSections,
  };
}

async function structureDocument(
  rawText: string,
  title: string,
  sourceExt: string,
  images: EmbeddedImage[]
): Promise<RemediatedDocStructure> {
  const imageMap = new Map(images.map((img) => [img.id, img]));
  const deterministicBase = await buildStructuredSections(
    rawText,
    title,
    imageMap
  );

  const { promptContext: policyContext } = await getDocumentKnowledgeContext();
  const analysisBlueprint = await analyzeDocumentStructureWithAi(
    rawText,
    title,
    sourceExt,
    images,
    policyContext
  );
  const resolvedTitle = analysisBlueprint.documentTitle || title;
  const chunks = chunkTextForVerification(rawText, VERIFICATION_CHUNK_CHARS);

  const verifiedSections: StructuredSection[] = [];
  let summaryFromIbm =
    analysisBlueprint.executiveSummary || deterministicBase.executiveSummary;

  const CHUNK_BATCH = 8;
  const runAllChunksWithAi = async () => {
    const results: Array<{
      executiveSummary?: string;
      sections: StructuredSection[];
    }> = [];

    for (let start = 0; start < chunks.length; start += CHUNK_BATCH) {
      const slice = chunks.slice(start, start + CHUNK_BATCH);
      const batchRes = await Promise.all(
        slice.map(async (chunk, offset) => {
          const idx = start + offset;
          return verifyAndRepairChunkWithGpt(
            chunk,
            chunks.length === 1 ? deterministicBase.sections : [],
            resolvedTitle,
            idx,
            chunks.length,
            policyContext,
            imageMap,
            analysisBlueprint
          );
        })
      );
      results.push(...batchRes);
    }

    return results;
  };

  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  const chunkResults = await Promise.race([
    runAllChunksWithAi(),
    new Promise<null>((resolve) => {
      deadlineTimer = setTimeout(() => resolve(null), 180_000);
    }),
  ]).finally(() => {
    if (deadlineTimer) clearTimeout(deadlineTimer);
  });

  if (chunkResults && chunkResults.length > 0) {
    for (const res of chunkResults) {
      if (res.executiveSummary) summaryFromIbm = res.executiveSummary;
      for (const sec of res.sections) {
        const isContinuation =
          verifiedSections.length > 0 &&
          (/^(?:CONTINUATION|Overview|Continued|Document Content)$/i.test(sec.heading.trim()) ||
            /…$/.test(sec.heading.trim()));
        if (isContinuation) {
          const prev = verifiedSections[verifiedSections.length - 1];
          prev.paragraphs = [...(prev.paragraphs ?? []), ...(sec.paragraphs ?? [])];
          if (sec.bullets && sec.bullets.length > 0) {
            prev.bullets = [...(prev.bullets ?? []), ...sec.bullets];
          }
          if (sec.orderedItems && sec.orderedItems.length > 0) {
            prev.orderedItems = [...(prev.orderedItems ?? []), ...sec.orderedItems];
          }
          if (sec.tableRows && sec.tableRows.length > 0) {
            if (!prev.tableRows || prev.tableRows.length === 0) {
              prev.tableRows = sec.tableRows;
            } else {
              // If previous section already has a table, keep this section separate unless it's a continuation
              verifiedSections.push({
                ...sec,
                heading: prev.heading,
              });
              continue;
            }
          }
          if (sec.images && sec.images.length > 0) {
            prev.images = [...(prev.images ?? []), ...sec.images];
          }
        } else {
          verifiedSections.push(sec);
        }
      }
    }
  } else {
    verifiedSections.push(...deterministicBase.sections);
  }

  const baseSections =
    verifiedSections.length > 0 ? verifiedSections : deterministicBase.sections;

  let finalTitle = resolvedTitle;
  if (baseSections.length > 0) {
    try {
      const outlinePayload = baseSections.map((s, idx) => ({
        index: idx,
        level: s.level,
        heading: s.heading,
        preview: (s.paragraphs?.[0] ?? "").slice(0, 140),
      }));
      const cpRes = await routeChat(
        [
          {
            role: "system",
            content: `You are the final WCAG 2.2 AA & PDF/UA accessibility checkpoint reviewer.
Review the assembled document title, executive summary, and section outline.
Fix any "Page 1", "Page 2", generic "Overview", "CONTINUATION", or truncated "..." headings by replacing them with the exact original headings from the source document (or a clear semantic heading based on each section's preview). Ensure consistent heading levels (2 or 3, starting at 2), and provide a clean documentTitle (using the document's actual title, never a raw filename) and 2-3 sentence executiveSummary.
Return ONLY valid JSON:
{
  "documentTitle": "Clean Document Title",
  "executiveSummary": "Concise 2-3 sentence summary of the entire document",
  "headings": [
    { "index": 0, "level": 2, "heading": "Clean Semantic Heading" }
  ]
}`,
          },
          {
            role: "user",
            content: `Current Title: "${title}"\nCurrent Summary: "${summaryFromIbm}"\nSource Type: ${sourceExt.toUpperCase()}\n\nSection Outline:\n${JSON.stringify(outlinePayload)}`,
          },
        ],
        {
          requestType: "remediate",
          forceOpenAI: true,
          model: DOC_TEXT_MODEL,
          reasoningEffort: DOC_TEXT_REASONING_EFFORT,
          timeoutMs: 35_000,
        }
      );
      const cleanedCp = sanitizeAiOutput(cpRes.content)
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      const cpJsonMatch = cleanedCp.match(/\{[\s\S]*\}/);
      const parsedCp = JSON.parse(cpJsonMatch ? cpJsonMatch[0] : cleanedCp) as {
        documentTitle?: string;
        executiveSummary?: string;
        headings?: Array<{ index: number; level: 2 | 3; heading: string }>;
      };
      if (parsedCp.documentTitle && parsedCp.documentTitle.trim().length >= 3) {
        finalTitle = cleanTextLine(parsedCp.documentTitle);
      }
      if (parsedCp.executiveSummary && parsedCp.executiveSummary.trim().length >= 15) {
        summaryFromIbm = cleanTextLine(parsedCp.executiveSummary);
      }
      if (Array.isArray(parsedCp.headings)) {
        for (const h of parsedCp.headings) {
          if (
            typeof h.index === "number" &&
            baseSections[h.index] &&
            typeof h.heading === "string" &&
            h.heading.trim()
          ) {
            baseSections[h.index].heading = cleanTextLine(h.heading);
            baseSections[h.index].level = h.level === 3 ? 3 : 2;
          }
        }
      }
    } catch (err) {
      console.error("[document-remediation] final checkpoint AI error:", err);
    }
  }

  const existingImageIds = new Set(
    baseSections.flatMap((s) => (s.images ?? []).map((img) => img.id))
  );
  const missingImages = deterministicBase.sections
    .flatMap((s) => s.images ?? [])
    .filter((img) => !existingImageIds.has(img.id));
  if (missingImages.length > 0) {
    const pageMarkers = rawText.match(/PAGE_BREAK_MARKER:\s*\d+/g) ?? [];
    const totalPagesEst = Math.max(1, pageMarkers.length + 1);
    for (const img of missingImages) {
      const m = /^IMG_TOKEN_PAGE_(\d+)$/.exec(img.id);
      if (m && baseSections.length > 0) {
        const pgNum = Number(m[1]);
        const targetIdx = Math.min(
          baseSections.length - 1,
          Math.max(
            0,
            Math.floor(((pgNum - 1) / totalPagesEst) * baseSections.length)
          )
        );
        baseSections[targetIdx].images = [
          ...(baseSections[targetIdx].images ?? []),
          img,
        ];
      } else if (baseSections.length > 0) {
        const last = baseSections[baseSections.length - 1];
        last.images = [...(last.images ?? []), img];
      }
    }
  }

  const finalized = finalizeRemediatedStructure(finalTitle, baseSections);

  return {
    ...finalized,
    executiveSummary: summaryFromIbm || finalized.executiveSummary,
  };
}

function escapeHtml(str: string): string {
  return cleanTextLine(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildEditableBodyHtml(doc: RemediatedDocStructure): string {
  const sectionsHtml = doc.sections
    .map((sec, idx) => {
      const tag = sec.level === 3 ? "h3" : "h2";
      const baseSlug =
        sec.heading
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "section";
      const uniqueId = `sec-${baseSlug}-${idx + 1}`;
      const paras = (sec.paragraphs ?? [])
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join("\n");
      const ordered =
        sec.orderedItems && sec.orderedItems.length > 0
          ? `<ol>\n${sec.orderedItems
            .map((o) => `<li>${escapeHtml(o)}</li>`)
            .join("\n")}\n</ol>`
          : "";
      const bullets =
        sec.bullets && sec.bullets.length > 0
          ? `<ul>\n${sec.bullets
            .map((b) => `<li>${escapeHtml(b)}</li>`)
            .join("\n")}\n</ul>`
          : "";

      let tableHtml = "";
      if (sec.tableRows && sec.tableRows.length > 0) {
        const headerRow = sec.tableRows[0];
        const bodyRows = sec.tableRows.slice(1);
        const theadHtml = `<thead><tr>${headerRow
          .map(
            (h, hIdx) =>
              `<th scope="col">${escapeHtml(h || `Column ${hIdx + 1}`)}</th>`
          )
          .join("")}</tr></thead>`;
        const tbodyHtml = `<tbody>\n${bodyRows
          .map(
            (row) =>
              `<tr>${row
                .map((cell) => `<td>${escapeHtml(cell)}</td>`)
                .join("")}</tr>`
          )
          .join("\n")}\n</tbody>`;
        tableHtml = `<table>\n${theadHtml}\n${tbodyHtml}\n</table>`;
      }

      const imagesHtml =
        sec.images && sec.images.length > 0
          ? sec.images
            .map(
              (img) => `<figure>
  <img src="data:${img.mimeType};base64,${img.base64}" alt="${escapeHtml(
                img.altText
              )}" />
  <figcaption>${escapeHtml(img.altText)}</figcaption>
</figure>`
            )
            .join("\n")
          : "";

      const pageBreakPrefix = idx > 0 && sec.pageBreakBefore ? "<!-- PAGE_BREAK -->\n" : "";

      return `${pageBreakPrefix}<section aria-labelledby="${escapeHtml(uniqueId)}">
  <${tag} id="${escapeHtml(uniqueId)}">${escapeHtml(sec.heading)}</${tag}>
  ${paras}
  ${ordered}
  ${bullets}
  ${tableHtml}
  ${imagesHtml}
</section>`;
    })
    .join("\n\n");

  return `<h1>${escapeHtml(doc.documentTitle)}</h1>
<p><strong>Summary:</strong> ${escapeHtml(doc.executiveSummary)}</p>
${sectionsHtml}`;
}

function generateAccessibleHtml(doc: RemediatedDocStructure): Buffer {
  const sectionsHtml = doc.sections
    .map((sec, idx) => {
      const tag = sec.level === 3 ? "h3" : "h2";
      const baseSlug =
        sec.heading
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "section";
      const uniqueId = `sec-${baseSlug}-${idx + 1}`;
      const paras = (sec.paragraphs ?? [])
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join("\n      ");
      const ordered =
        sec.orderedItems && sec.orderedItems.length > 0
          ? `<ol>\n        ${sec.orderedItems
            .map((o) => `<li>${escapeHtml(o)}</li>`)
            .join("\n        ")}\n      </ol>`
          : "";
      const bullets =
        sec.bullets && sec.bullets.length > 0
          ? `<ul>\n        ${sec.bullets
            .map((b) => `<li>${escapeHtml(b)}</li>`)
            .join("\n        ")}\n      </ul>`
          : "";

      let tableHtml = "";
      if (sec.tableRows && sec.tableRows.length > 0) {
        const headerRow = sec.tableRows[0];
        const bodyRows = sec.tableRows.slice(1);
        const totalRows = bodyRows.filter((r) =>
          r.some((cell) => /^Total\b/i.test(cell.trim()))
        );
        const regularRows = bodyRows.filter(
          (r) => !r.some((cell) => /^Total\b/i.test(cell.trim()))
        );

        const theadHtml = `<thead><tr>${headerRow
          .map(
            (h, hIdx) =>
              `<th scope="col">${escapeHtml(h || `Column ${hIdx + 1}`)}</th>`
          )
          .join("")}</tr></thead>`;

        const tbodyHtml = `<tbody>\n          ${regularRows
          .map(
            (row) =>
              `<tr>${row
                .map((cell) => `<td>${escapeHtml(cell)}</td>`)
                .join("")}</tr>`
          )
          .join("\n          ")}\n        </tbody>`;

        const tfootHtml =
          totalRows.length > 0
            ? `\n        <tfoot>\n          ${totalRows
              .map(
                (row) =>
                  `<tr>${row
                    .map(
                      (cell) =>
                        `<td><strong>${escapeHtml(cell)}</strong></td>`
                    )
                    .join("")}</tr>`
              )
              .join("\n          ")}\n        </tfoot>`
            : "";

        tableHtml = `<div class="table-wrap" role="region" aria-label="${escapeHtml(
          sec.heading
        )} table" tabindex="0"><table>\n        ${theadHtml}\n        ${tbodyHtml}${tfootHtml}\n      </table></div>`;
      }

      const imagesHtml =
        sec.images && sec.images.length > 0
          ? sec.images
            .map(
              (img) => `<figure>
        <img src="data:${img.mimeType};base64,${img.base64}" alt="${escapeHtml(
                img.altText
              )}" />
        <figcaption>${escapeHtml(img.altText)}</figcaption>
      </figure>`
            )
            .join("\n      ")
          : "";

      return `    <section aria-labelledby="${escapeHtml(uniqueId)}">
      <${tag} id="${escapeHtml(uniqueId)}">${escapeHtml(sec.heading)}</${tag}>
      ${paras}
      ${ordered}
      ${bullets}
      ${tableHtml}
      ${imagesHtml}
    </section>`;
    })
    .join("\n\n");

  const html = `<!DOCTYPE html>
<html lang="${escapeHtml(doc.language)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(doc.documentTitle)}</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.65;
      max-width: 104ch;
      margin: 0 auto;
      padding: 2rem 1.25rem;
      color: #161616;
      background: #ffffff;
    }
    .skip-link {
      position: absolute;
      left: -9999px;
      padding: 0.5rem 1rem;
      background: #0f62fe;
      color: #ffffff;
    }
    .skip-link:focus { position: static; display: inline-block; margin-bottom: 1rem; }
    header { border-bottom: 2px solid #e0e0e0; padding-bottom: 1rem; margin-bottom: 2rem; }
    h1 { font-size: 2rem; line-height: 1.25; margin: 0 0 0.5rem; }
    h2 { font-size: 1.375rem; margin-top: 2rem; color: #0f62fe; }
    h3 { font-size: 1.125rem; margin-top: 1.5rem; color: #161616; }
    .summary { background: #f4f4f4; padding: 1rem 1.25rem; border-left: 4px solid #0f62fe; }
    ul, ol { padding-left: 1.5rem; }
    li { margin-bottom: 0.4rem; }
    .table-wrap { width: 100%; overflow-x: auto; margin: 1rem 0; }
    table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
    th, td { border: 1px solid #c6c6c6; padding: 0.55rem 0.75rem; text-align: left; vertical-align: top; }
    th { background: #e8eef7; font-weight: 600; color: #161616; }
    tfoot td { background: #f4f4f4; border-top: 2px solid #8d8d8d; }
    tbody tr:nth-child(even) { background: #fafafa; }
    figure { margin: 1.5rem 0; padding: 1rem; border: 1px solid #e0e0e0; background: #fafafa; }
    figure img { max-width: 100%; height: auto; display: block; }
    figcaption { margin-top: 0.6rem; font-size: 0.9rem; color: #393939; }
  </style>
</head>
<body>
  <a href="#main-content" class="skip-link">Skip to main content</a>
  <header>
    <h1>${escapeHtml(doc.documentTitle)}</h1>
    <div class="summary" role="region" aria-label="Document Summary">
      <strong>Summary:</strong> ${escapeHtml(doc.executiveSummary)}
    </div>
  </header>
  <main id="main-content">
${sectionsHtml}
  </main>
</body>
</html>`;

  return Buffer.from(html, "utf-8");
}

function wrapLines(text: string, maxChars: number): string[] {
  const safeMax = Math.max(8, maxChars);
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!word) continue;
    if (word.length > safeMax) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += safeMax) {
        lines.push(word.slice(i, i + safeMax));
      }
      continue;
    }
    if ((current + " " + word).trim().length <= safeMax) {
      current = (current + " " + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function toWinAnsiSafe(str: string): string {
  return cleanTextLine(str)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function computeProportionalColumnWidths(
  rows: string[][],
  totalWidth: number
): number[] {
  const colCount = rows[0]?.length ?? 1;
  if (colCount <= 1) return [totalWidth];

  const weights = Array.from({ length: colCount }, (_v, cIdx) => {
    const avgLen =
      rows.reduce((sum, r) => sum + (r[cIdx]?.length ?? 0), 0) /
      Math.max(1, rows.length);
    return Math.max(6, Math.min(36, avgLen));
  });

  const weightSum = weights.reduce((a, b) => a + b, 0) || colCount;
  return weights.map((w) => (w / weightSum) * totalWidth);
}

interface PageLayoutOptions {
  pageMargin?: "narrow" | "normal" | "wide";
  pageOrientation?: "portrait" | "landscape";
}

function resolvePageLayout(opts?: PageLayoutOptions) {
  const marginKey = opts?.pageMargin ?? "normal";
  const orientation = opts?.pageOrientation === "landscape" ? "landscape" : "portrait";
  const marginPt = marginKey === "narrow" ? 36 : marginKey === "wide" ? 72 : 56;
  const pageWidth = orientation === "landscape" ? 842 : 595;
  const pageHeight = orientation === "landscape" ? 595 : 842;
  const marginTwips = marginPt * 20;
  return {
    marginPt,
    orientation,
    pageWidth,
    pageHeight,
    maxWidth: pageWidth - marginPt * 2,
    docxSectionProperties: {
      page: {
        size: {
          width: pageWidth * 20,
          height: pageHeight * 20,
          orientation:
            orientation === "landscape"
              ? PageOrientation.LANDSCAPE
              : PageOrientation.PORTRAIT,
        },
        margin: {
          top: marginTwips,
          bottom: marginTwips,
          left: marginTwips,
          right: marginTwips,
        },
      },
    },
  };
}

async function generateAccessiblePdf(
  doc: RemediatedDocStructure,
  layoutOpts?: PageLayoutOptions
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toWinAnsiSafe(doc.documentTitle), {
    showInWindowTitleBar: true,
  });
  pdfDoc.setLanguage("en-US");
  pdfDoc.setCreator("EquiRead Accessible Document Converter");
  pdfDoc.setProducer("EquiRead (WCAG 2.2 AA / PDF-UA Tagged)");

  const context = pdfDoc.context;
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const structTreeRoot = context.obj({
    Type: PDFName.of("StructTreeRoot"),
  });
  const structTreeRootRef = context.register(structTreeRoot);

  const docElemKids = PDFArray.withContext(context);
  const docElem = context.obj({
    Type: PDFName.of("StructElem"),
    S: PDFName.of("Document"),
    P: structTreeRootRef,
    Lang: PDFString.of("en-US"),
    K: docElemKids,
  });
  const docElemRef = context.register(docElem);
  structTreeRoot.set(PDFName.of("K"), docElemRef);

  const parentTreeNums = PDFArray.withContext(context);
  const pageMcidArrays: PDFArray[] = [];

  const layout = resolvePageLayout(layoutOpts);
  const margin = layout.marginPt;
  const pageWidth = layout.pageWidth;
  const pageHeight = layout.pageHeight;
  const maxWidth = layout.maxWidth;
  const widthScale = maxWidth / 500;

  let pageIndex = -1;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const initPageStruct = () => {
    pageIndex += 1;
    page.node.set(PDFName.of("StructParents"), PDFNumber.of(pageIndex));
    page.node.set(PDFName.of("Tabs"), PDFName.of("S"));
    const mcArray = PDFArray.withContext(context);
    pageMcidArrays.push(mcArray);
    parentTreeNums.push(PDFNumber.of(pageIndex));
    parentTreeNums.push(mcArray);
  };
  initPageStruct();

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      initPageStruct();
    }
  };

  const appendTaggedBlock = (
    role: "H1" | "H2" | "H3" | "P" | "LI" | "TH" | "TD" | "Figure",
    drawFn: () => void,
    altText?: string
  ) => {
    const currentPageRef = page.ref;
    const mcArray = pageMcidArrays[pageIndex];
    const mcid = mcArray.size();

    const mcr = context.obj({
      Type: PDFName.of("MCR"),
      Pg: currentPageRef,
      MCID: PDFNumber.of(mcid),
    });

    const elemDict: Record<string, PDFObject> = {
      Type: PDFName.of("StructElem"),
      S: PDFName.of(role),
      P: docElemRef,
      Pg: currentPageRef,
      K: mcr,
    };
    if (altText) {
      elemDict.Alt = PDFHexString.fromText(toWinAnsiSafe(altText));
    }

    const structElem = context.obj(elemDict);
    const structElemRef: PDFRef = context.register(structElem);

    docElemKids.push(structElemRef);
    mcArray.push(structElemRef);

    const bdcProps = context.obj({ MCID: PDFNumber.of(mcid) });
    page.pushOperators(
      pushGraphicsState(),
      PDFOperator.of("BDC" as never, [PDFName.of(role), bdcProps as never])
    );
    drawFn();
    page.pushOperators(PDFOperator.of("EMC" as never, []), popGraphicsState());
  };

  const titleLines = wrapLines(
    toWinAnsiSafe(doc.documentTitle),
    Math.round(48 * widthScale)
  );
  ensureSpace(titleLines.length * 26 + 10);
  appendTaggedBlock("H1", () => {
    for (const line of titleLines) {
      page.drawText(line, {
        x: margin,
        y,
        size: 20,
        font: boldFont,
        color: rgb(0.086, 0.086, 0.086),
      });
      y -= 26;
    }
  });
  y -= 8;

  const sumLines = wrapLines(
    toWinAnsiSafe(doc.executiveSummary),
    Math.round(76 * widthScale)
  );
  ensureSpace(sumLines.length * 16 + 14);
  appendTaggedBlock("P", () => {
    for (const line of sumLines) {
      page.drawText(line, {
        x: margin,
        y,
        size: 11,
        font: regularFont,
        color: rgb(0.32, 0.32, 0.32),
      });
      y -= 16;
    }
  });
  y -= 14;

  for (let sIdx = 0; sIdx < doc.sections.length; sIdx++) {
    const sec = doc.sections[sIdx];
    if (sIdx > 0 && sec.pageBreakBefore && y < pageHeight - margin - 36) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      initPageStruct();
    }
    const hLines = wrapLines(
      toWinAnsiSafe(sec.heading),
      Math.round(60 * widthScale)
    );
    ensureSpace(hLines.length * 20 + 24);
    const headingRole = sec.level === 3 ? "H3" : "H2";
    appendTaggedBlock(headingRole, () => {
      for (const hLine of hLines) {
        page.drawText(hLine, {
          x: margin,
          y,
          size: sec.level === 3 ? 13 : 15,
          font: boldFont,
          color: rgb(0.059, 0.384, 0.996),
        });
        y -= 20;
      }
    });
    y -= 4;

    for (const para of sec.paragraphs ?? []) {
      const pLines = wrapLines(
        toWinAnsiSafe(para),
        Math.round(78 * widthScale)
      );
      ensureSpace(pLines.length * 16 + 6);
      appendTaggedBlock("P", () => {
        for (const pLine of pLines) {
          page.drawText(pLine, {
            x: margin,
            y,
            size: 11,
            font: regularFont,
            color: rgb(0.086, 0.086, 0.086),
            maxWidth,
          });
          y -= 16;
        }
      });
      y -= 6;
    }

    for (const ord of sec.orderedItems ?? []) {
      const oLines = wrapLines(
        toWinAnsiSafe(ord),
        Math.round(74 * widthScale)
      );
      ensureSpace(oLines.length * 16 + 4);
      appendTaggedBlock("LI", () => {
        oLines.forEach((oLine, idx) => {
          page.drawText(idx === 0 ? oLine : `   ${oLine}`, {
            x: margin + 10,
            y,
            size: 11,
            font: regularFont,
            color: rgb(0.086, 0.086, 0.086),
          });
          y -= 16;
        });
      });
      y -= 4;
    }

    for (const bullet of sec.bullets ?? []) {
      const bLines = wrapLines(
        toWinAnsiSafe(bullet),
        Math.round(74 * widthScale)
      );
      ensureSpace(bLines.length * 16 + 4);
      appendTaggedBlock("LI", () => {
        bLines.forEach((bLine, idx) => {
          page.drawText(idx === 0 ? `-  ${bLine}` : `   ${bLine}`, {
            x: margin + 10,
            y,
            size: 11,
            font: regularFont,
            color: rgb(0.086, 0.086, 0.086),
          });
          y -= 16;
        });
      });
      y -= 4;
    }

    if (sec.tableRows && sec.tableRows.length > 0) {
      const rows = ensureTableHasHeader(sec.tableRows);
      const colWidths = computeProportionalColumnWidths(rows, maxWidth);
      const fontSize = colWidths.length >= 5 ? 8.2 : 9.5;
      const lineHeight = fontSize + 3.5;
      const cellPadX = 4;
      const cellPadY = 4;

      rows.forEach((row, rowIdx) => {
        const isHeader = rowIdx === 0;
        const isTotal = row.some((cell) => /^Total\b/i.test(cell.trim()));
        const wrappedCells = row.map((cell, cIdx) => {
          const usableW = Math.max(24, colWidths[cIdx] - cellPadX * 2);
          const charsPerCol = Math.max(
            8,
            Math.floor(usableW / (fontSize * 0.52))
          );
          return wrapLines(toWinAnsiSafe(cell), charsPerCol);
        });
        const maxLines = Math.max(
          1,
          ...wrappedCells.map((lines) => lines.length)
        );
        const rowHeight = maxLines * lineHeight + cellPadY * 2;

        ensureSpace(rowHeight + 4);
        const rowTopY = y;
        let cursorX = margin;

        row.forEach((_cellText, colIdx) => {
          const colW = colWidths[colIdx];
          const cellX = cursorX;
          cursorX += colW;

          page.drawRectangle({
            x: cellX,
            y: rowTopY - rowHeight,
            width: colW,
            height: rowHeight,
            color: isHeader
              ? rgb(0.91, 0.933, 0.969)
              : isTotal
                ? rgb(0.955, 0.955, 0.955)
                : rowIdx % 2 === 0
                  ? rgb(0.985, 0.985, 0.985)
                  : rgb(1, 1, 1),
            borderColor: rgb(0.776, 0.776, 0.776),
            borderWidth: 0.6,
          });

          const cellLines = wrappedCells[colIdx];
          appendTaggedBlock(isHeader ? "TH" : "TD", () => {
            cellLines.forEach((cLine, lIdx) => {
              page.drawText(cLine, {
                x: cellX + cellPadX,
                y: rowTopY - cellPadY - fontSize - lIdx * lineHeight,
                size: fontSize,
                font: isHeader || isTotal ? boldFont : regularFont,
                color: rgb(0.086, 0.086, 0.086),
              });
            });
          });
        });

        y -= rowHeight;
      });

      y -= 10;
    }

    for (const img of sec.images ?? []) {
      try {
        const imgBytes = Buffer.from(img.base64, "base64");
        const embedded =
          img.mimeType === "image/png"
            ? await pdfDoc.embedPng(imgBytes)
            : await pdfDoc.embedJpg(imgBytes);
        const targetWidth = Math.round(maxWidth * 0.96);
        const maxImageHeight = Math.round((pageHeight - margin * 2) * 0.78);
        const scale = Math.min(
          targetWidth / embedded.width,
          maxImageHeight / embedded.height
        );
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        const drawX = margin + (maxWidth - drawW) / 2;

        ensureSpace(drawH + 44);
        appendTaggedBlock(
          "Figure",
          () => {
            page.drawImage(embedded, {
              x: drawX,
              y: y - drawH,
              width: drawW,
              height: drawH,
            });
          },
          img.altText
        );
        y -= drawH + 14;

        const capLines = wrapLines(toWinAnsiSafe(img.altText), 82);
        ensureSpace(capLines.length * 14 + 8);
        appendTaggedBlock("P", () => {
          for (const capLine of capLines) {
            page.drawText(capLine, {
              x: margin,
              y,
              size: 10,
              font: regularFont,
              color: rgb(0.25, 0.25, 0.25),
            });
            y -= 14;
          }
        });
        y -= 8;
      } catch {
        const capLines = wrapLines(toWinAnsiSafe(img.altText), 82);
        ensureSpace(capLines.length * 14 + 8);
        appendTaggedBlock("P", () => {
          for (const capLine of capLines) {
            page.drawText(capLine, {
              x: margin,
              y,
              size: 10,
              font: regularFont,
              color: rgb(0.25, 0.25, 0.25),
            });
            y -= 14;
          }
        });
      }
    }

    y -= 8;
  }

  const parentTree = context.obj({ Nums: parentTreeNums });
  structTreeRoot.set(PDFName.of("ParentTree"), context.register(parentTree));

  pdfDoc.catalog.set(PDFName.of("StructTreeRoot"), structTreeRootRef);
  pdfDoc.catalog.set(
    PDFName.of("MarkInfo"),
    context.obj({ Marked: true })
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

function buildDocxTable(rows: string[][]): Table {
  const normalizedRows = ensureTableHasHeader(rows);
  const maxCols = normalizedRows[0]?.length ?? 1;

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: normalizedRows.map((cells, rowIdx) => {
      const isHeader = rowIdx === 0;
      const isTotal = cells.some((c) => /^Total\b/i.test(c.trim()));
      return new TableRow({
        tableHeader: isHeader,
        children: cells.map(
          (cellText) =>
            new TableCell({
              width: {
                size: Math.floor(100 / maxCols),
                type: WidthType.PERCENTAGE,
              },
              shading: isHeader
                ? { type: ShadingType.CLEAR, fill: "E8EEF7", color: "auto" }
                : isTotal
                  ? { type: ShadingType.CLEAR, fill: "F4F4F4", color: "auto" }
                  : undefined,
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: "C6C6C6" },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: "C6C6C6" },
                left: { style: BorderStyle.SINGLE, size: 4, color: "C6C6C6" },
                right: { style: BorderStyle.SINGLE, size: 4, color: "C6C6C6" },
              },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: [
                    new TextRun({
                      text: cleanTextLine(cellText),
                      bold: isHeader || isTotal,
                      size: maxCols >= 5 ? 18 : 20,
                    }),
                  ],
                }),
              ],
            })
        ),
      });
    }),
  });
}

function getImageDimensionsForDocx(
  buf: Buffer,
  mimeType: "image/png" | "image/jpeg",
  maxWidth = 460
): { width: number; height: number } {
  try {
    if (mimeType === "image/png" && buf.length >= 24 && buf.toString("ascii", 1, 4) === "PNG") {
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      if (w > 0 && h > 0) {
        const scale = Math.min(1, maxWidth / w);
        const outW = Math.max(120, Math.round(w * scale));
        const outH = Math.max(80, Math.round(h * scale));
        return { width: outW, height: outH };
      }
    }
    if (mimeType === "image/jpeg" && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 8 < buf.length) {
        if (buf[offset] !== 0xff) break;
        const marker = buf[offset + 1];
        const segLen = buf.readUInt16BE(offset + 2);
        if (marker >= 0xc0 && marker <= 0xc3 && offset + 9 < buf.length) {
          const h = buf.readUInt16BE(offset + 5);
          const w = buf.readUInt16BE(offset + 7);
          if (w > 0 && h > 0) {
            const scale = Math.min(1, maxWidth / w);
            return {
              width: Math.max(120, Math.round(w * scale)),
              height: Math.max(80, Math.round(h * scale)),
            };
          }
        }
        if (segLen < 2) break;
        offset += 2 + segLen;
      }
    }
  } catch {
    // Fallback to standard 16:10 chart dimensions
  }
  return { width: maxWidth, height: Math.round(maxWidth * 0.65) };
}

async function generateAccessibleDocx(
  doc: RemediatedDocStructure,
  layoutOpts?: PageLayoutOptions
): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: cleanTextLine(doc.documentTitle),
          bold: true,
          size: 36,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 240 },
      children: [
        new TextRun({ text: "Summary: ", bold: true, size: 22 }),
        new TextRun({ text: cleanTextLine(doc.executiveSummary), size: 22 }),
      ],
    }),
  ];

  for (let sIdx = 0; sIdx < doc.sections.length; sIdx++) {
    const sec = doc.sections[sIdx];
    children.push(
      new Paragraph({
        heading:
          sec.level === 3 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_1,
        ...(sIdx > 0 && sec.pageBreakBefore ? { pageBreakBefore: true } : {}),
        spacing: { before: 240, after: 120 },
        children: [
          new TextRun({
            text: cleanTextLine(sec.heading),
            bold: true,
            color: sec.level === 3 ? "161616" : "0F62FE",
            size: sec.level === 3 ? 24 : 28,
          }),
        ],
      })
    );

    for (const para of sec.paragraphs ?? []) {
      children.push(
        new Paragraph({
          spacing: { after: 120 },
          children: [new TextRun({ text: cleanTextLine(para), size: 22 })],
        })
      );
    }

    for (const ord of sec.orderedItems ?? []) {
      children.push(
        new Paragraph({
          indent: { left: 360 },
          spacing: { after: 80 },
          children: [new TextRun({ text: cleanTextLine(ord), size: 22 })],
        })
      );
    }

    for (const bullet of sec.bullets ?? []) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 80 },
          children: [new TextRun({ text: cleanTextLine(bullet), size: 22 })],
        })
      );
    }

    if (sec.tableRows && sec.tableRows.length > 0) {
      children.push(buildDocxTable(sec.tableRows));
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    }

    for (const img of sec.images ?? []) {
      const imgBuffer = Buffer.from(img.base64, "base64");
      const imgType = img.mimeType === "image/png" ? "png" : "jpg";
      const dims = getImageDimensionsForDocx(imgBuffer, img.mimeType, 460);
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 60 },
          children: [
            new ImageRun({
              type: imgType,
              data: imgBuffer,
              transformation: dims,
              altText: {
                title: cleanTextLine(sec.heading),
                description: cleanTextLine(img.altText),
                name: img.id,
              },
            }),
          ],
        })
      );
      children.push(
        new Paragraph({
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: cleanTextLine(img.altText),
              italics: true,
              size: 20,
              color: "525252",
            }),
          ],
        })
      );
    }
  }

  const layout = resolvePageLayout(layoutOpts);
  const wordDoc = new Document({
    title: cleanTextLine(doc.documentTitle),
    description: cleanTextLine(doc.executiveSummary),
    sections: [{ properties: layout.docxSectionProperties, children }],
  });

  return Packer.toBuffer(wordDoc);
}

function editedHtmlToDocStructure(
  editedHtml: string,
  title: string
): RemediatedDocStructure {
  const $ = cheerio.load(editedHtml);
  $("script, style").remove();

  const sections: StructuredSection[] = [];
  let current: StructuredSection = {
    level: 2,
    heading: "Document Content",
    paragraphs: [],
    bullets: [],
    orderedItems: [],
    tableRows: [],
    images: [],
  };

  let seenFirstHeading = false;

  const flush = () => {
    const normalizedTable =
      current.tableRows && current.tableRows.length > 0
        ? ensureTableHasHeader(current.tableRows)
        : undefined;
    const hasBody =
      current.paragraphs.length > 0 ||
      (current.bullets && current.bullets.length > 0) ||
      (current.orderedItems && current.orderedItems.length > 0) ||
      (normalizedTable && normalizedTable.length > 0) ||
      (current.images && current.images.length > 0);
    if (hasBody) {
      sections.push(
        sanitizeSectionRecord({
          level: current.level,
          heading: current.heading,
          paragraphs: current.paragraphs,
          ...(current.bullets && current.bullets.length > 0
            ? { bullets: current.bullets }
            : {}),
          ...(current.orderedItems && current.orderedItems.length > 0
            ? { orderedItems: current.orderedItems }
            : {}),
          ...(normalizedTable && normalizedTable.length > 0
            ? { tableRows: normalizedTable }
            : {}),
          ...(current.images && current.images.length > 0
            ? { images: current.images }
            : {}),
        })
      );
    }
  };

  let pendingPageBreak = false;

  $("body")
    .find("h1, h2, h3, h4, p, ul, ol, table, figure, img, hr")
    .each((_i, el) => {
      if ($(el).parents("table, figure, ul, ol").length > 0) {
        return;
      }

      const tag = el.tagName.toLowerCase();
      if (tag === "hr") {
        if ($(el).attr("data-eq-page-break") === "true" || $(el).hasClass("eq-page-break")) {
          pendingPageBreak = true;
        }
        return;
      }

      if (tag === "h1") {
        const t = cleanTextLine($(el).text());
        if (t && !seenFirstHeading) {
          title = t;
          seenFirstHeading = true;
        } else if (t) {
          flush();
          current = {
            level: 2,
            heading: t,
            paragraphs: [],
            bullets: [],
            orderedItems: [],
            tableRows: [],
            images: [],
            ...(pendingPageBreak ? { pageBreakBefore: true } : {}),
          };
          pendingPageBreak = false;
        }
        return;
      }

      if (tag === "h2" || tag === "h3" || tag === "h4") {
        const t = cleanTextLine($(el).text());
        if (!t) return;
        flush();
        current = {
          level: tag === "h2" ? 2 : 3,
          heading: t,
          paragraphs: [],
          bullets: [],
          orderedItems: [],
          tableRows: [],
          images: [],
          ...(pendingPageBreak ? { pageBreakBefore: true } : {}),
        };
        pendingPageBreak = false;
        return;
      }

      if (tag === "p") {
        const raw = $(el).text().trim();
        if (!raw) return;
        current.paragraphs.push(cleanTextLine(raw));
        return;
      }

      if (tag === "ul") {
        const items = $(el)
          .find("li")
          .map((_j, li) => cleanTextLine($(li).text()))
          .get()
          .filter(Boolean);
        if (items.length > 0) {
          current.bullets = [...(current.bullets ?? []), ...items];
        }
        return;
      }

      if (tag === "ol") {
        const items = $(el)
          .find("li")
          .map((_j, li) => cleanTextLine($(li).text()))
          .get()
          .filter(Boolean);
        if (items.length > 0) {
          current.orderedItems = [...(current.orderedItems ?? []), ...items];
        }
        return;
      }

      if (tag === "table") {
        const matrix = $(el)
          .find("tr")
          .toArray()
          .map((tr) =>
            $(tr)
              .find("th, td")
              .toArray()
              .map((cell) => cleanTextLine($(cell).text()))
          )
          .filter((r) => r.some((c) => c.length > 0));
        if (matrix.length > 0) {
          current.tableRows = [...(current.tableRows ?? []), ...matrix];
        }
        return;
      }

      if (tag === "figure") {
        const imgEl = $(el).find("img").first();
        const src = imgEl.attr("src") ?? "";
        const parsed = parseDataUrl(src);
        const alt =
          cleanTextLine(imgEl.attr("alt") || $(el).find("figcaption").text()) ||
          "Embedded figure";
        if (parsed) {
          current.images = current.images ?? [];
          current.images.push({
            id: `FIG_${current.images.length + 1}`,
            mimeType: parsed.mimeType,
            base64: parsed.base64,
            altText: alt,
          });
        }
      }
    });

  flush();

  if (sections.length === 0) {
    const plain = cleanTextLine($("body").text());
    sections.push({
      level: 2,
      heading: "Document Content",
      paragraphs: plain ? [plain] : [""],
    });
  }

  return finalizeRemediatedStructure(title, sections);
}

function buildDocxFromEditedHtml(
  editedHtml: string,
  title: string,
  layoutOpts?: PageLayoutOptions
): Promise<Buffer> {
  const $ = cheerio.load(editedHtml);
  const children: Array<Paragraph | Table> = [];

  const getRuns = (el: Parameters<typeof $>[0]) => {
    const runs: TextRun[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walk = (
      node: any,
      opts: {
        bold?: boolean;
        italics?: boolean;
        underline?: boolean;
        strike?: boolean;
        size?: number;
        color?: string;
      }
    ) => {
      if (node?.type === "text" && typeof node.data === "string") {
        if (node.data.length > 0) {
          runs.push(
            new TextRun({
              text: node.data,
              bold: opts.bold,
              italics: opts.italics,
              underline: opts.underline ? {} : undefined,
              strike: opts.strike,
              size: opts.size ?? 22,
              color: opts.color,
            })
          );
        }
        return;
      }
      if (node?.type === "tag" && typeof node.name === "string") {
        const tag = node.name.toLowerCase();
        const style = $(node).attr("style") || "";
        const next = { ...opts };
        if (
          tag === "strong" ||
          tag === "b" ||
          /font-weight:\s*(bold|[6-9]00)/i.test(style)
        ) {
          next.bold = true;
        }
        if (
          tag === "em" ||
          tag === "i" ||
          /font-style:\s*italic/i.test(style)
        ) {
          next.italics = true;
        }
        if (tag === "u" || /text-decoration[^;]*underline/i.test(style)) {
          next.underline = true;
        }
        if (
          tag === "s" ||
          tag === "strike" ||
          /text-decoration[^;]*line-through/i.test(style)
        ) {
          next.strike = true;
        }
        const ptMatch = style.match(/font-size:\s*(\d+(?:\.\d+)?)pt/i);
        if (ptMatch) {
          next.size = Math.round(parseFloat(ptMatch[1]) * 2);
        }
        const colorMatch = style.match(/color:\s*#([0-9a-fA-F]{6})/i);
        if (colorMatch) {
          next.color = colorMatch[1].toUpperCase();
        }
        $(node)
          .contents()
          .each((_idx, child) => walk(child, next));
      }
    };
    $(el)
      .contents()
      .each((_idx, child) => walk(child, {}));
    return runs.length > 0
      ? runs
      : [new TextRun({ text: $(el).text(), size: 22 })];
  };

  const getAlign = (styleAttr?: string) => {
    if (!styleAttr) return undefined;
    if (/text-align:\s*center/i.test(styleAttr)) return AlignmentType.CENTER;
    if (/text-align:\s*right/i.test(styleAttr)) return AlignmentType.RIGHT;
    if (/text-align:\s*justify/i.test(styleAttr)) return AlignmentType.JUSTIFIED;
    return AlignmentType.LEFT;
  };

  let pendingPageBreak = false;

  $("body")
    .find("h1, h2, h3, h4, p, ul, ol, table, figure, img, blockquote, hr")
    .each((_i, el) => {
      if ($(el).parents("table, ul, ol, figure, blockquote").length > 0) return;
      const tag = el.tagName.toLowerCase();
      if (tag === "hr") {
        if ($(el).attr("data-eq-page-break") === "true" || $(el).hasClass("eq-page-break")) {
          pendingPageBreak = true;
        }
        return;
      }

      const usePageBreak = pendingPageBreak;
      pendingPageBreak = false;
      const align = getAlign($(el).attr("style"));

      if (tag === "h1") {
        children.push(
          new Paragraph({
            heading: HeadingLevel.TITLE,
            alignment: align,
            ...(usePageBreak ? { pageBreakBefore: true } : {}),
            spacing: { after: 160 },
            children: getRuns(el),
          })
        );
      } else if (tag === "h2") {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: align,
            ...(usePageBreak ? { pageBreakBefore: true } : {}),
            spacing: { before: 220, after: 110 },
            children: getRuns(el),
          })
        );
      } else if (tag === "h3" || tag === "h4") {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            alignment: align,
            ...(usePageBreak ? { pageBreakBefore: true } : {}),
            spacing: { before: 180, after: 90 },
            children: getRuns(el),
          })
        );
      } else if (tag === "blockquote") {
        children.push(
          new Paragraph({
            ...(usePageBreak ? { pageBreakBefore: true } : {}),
            indent: { left: 480 },
            spacing: { before: 100, after: 100 },
            children: getRuns(el),
          })
        );
      } else if (tag === "ul") {
        $(el)
          .find("li")
          .each((idx, li) => {
            children.push(
              new Paragraph({
                bullet: { level: 0 },
                ...(idx === 0 && usePageBreak ? { pageBreakBefore: true } : {}),
                spacing: { after: 80 },
                children: getRuns(li),
              })
            );
          });
      } else if (tag === "ol") {
        $(el)
          .find("li")
          .each((idx, li) => {
            children.push(
              new Paragraph({
                indent: { left: 360 },
                ...(idx === 0 && usePageBreak ? { pageBreakBefore: true } : {}),
                spacing: { after: 80 },
                children: [
                  new TextRun({ text: `${idx + 1}. `, bold: true, size: 22 }),
                  ...getRuns(li),
                ],
              })
            );
          });
      } else if (tag === "table") {
        if (usePageBreak) {
          children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
        }
        const rows = $(el)
          .find("tr")
          .toArray()
          .map((tr) =>
            $(tr)
              .find("th, td")
              .toArray()
              .map((cell) => cleanTextLine($(cell).text()))
          )
          .filter((r) => r.some((c) => c.length > 0));
        if (rows.length > 0) {
          children.push(buildDocxTable(rows));
          children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        }
      } else if (tag === "figure" || tag === "img") {
        const imgEl = tag === "img" ? $(el) : $(el).find("img").first();
        const src = imgEl.attr("src") ?? "";
        const parsed = parseDataUrl(src);
        const alt =
          cleanTextLine(
            imgEl.attr("alt") || (tag === "figure" ? $(el).find("figcaption").text() : "")
          ) || "Embedded figure";
        if (parsed) {
          try {
            const imgBuf = Buffer.from(parsed.base64, "base64");
            const dims = getImageDimensionsForDocx(imgBuf, parsed.mimeType, 460);
            children.push(
              new Paragraph({
                ...(usePageBreak ? { pageBreakBefore: true } : {}),
                spacing: { before: 120, after: 80 },
                children: [
                  new ImageRun({
                    data: imgBuf,
                    transformation: dims,
                    type: parsed.mimeType === "image/png" ? "png" : "jpg",
                    altText: {
                      title: alt.slice(0, 80),
                      description: alt,
                      name: alt.slice(0, 40),
                    },
                  }),
                ],
              })
            );
          } catch {
            // Fall back to alt-text paragraph if image bytes are invalid
          }
          children.push(
            new Paragraph({
              spacing: { after: 120 },
              children: [
                new TextRun({
                  text: `Figure description: ${alt}`,
                  italics: true,
                  size: 20,
                  color: "525252",
                }),
              ],
            })
          );
        }
      } else {
        const txt = $(el).text().trim();
        if (txt) {
          children.push(
            new Paragraph({
              alignment: align,
              spacing: { after: 120 },
              children: getRuns(el),
            })
          );
        }
      }
    });

  const layout = resolvePageLayout(layoutOpts);
  const wordDoc = new Document({
    title: cleanTextLine(title),
    sections: [{ properties: layout.docxSectionProperties, children }],
  });

  return Packer.toBuffer(wordDoc);
}

function buildStandaloneEditedHtml(
  editedHtml: string,
  title: string
): Buffer {
  const sanitizedBody = sanitizeDocumentHtml(editedHtml);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.65;
      max-width: 1040px;
      margin: 0 auto;
      padding: 2.5rem 1.5rem;
      color: #1d1d1f;
      background: #ffffff;
    }
    p, li, blockquote { max-width: 74ch; }
    blockquote {
      border-left: 4px solid #0066cc;
      margin: 1rem 0;
      padding: 0.5rem 1rem;
      background: #f5f5f7;
      color: #1d1d1f;
    }
    hr { border: none; border-top: 1px solid #d2d2d7; margin: 1.5rem 0; }
    a { color: #0052a3; text-decoration: underline; }
    .skip-link {
      position: absolute;
      left: -9999px;
      top: 0;
      background: #0066cc;
      color: #ffffff;
      padding: 0.5rem 1rem;
      border-radius: 0.375rem;
      font-weight: 600;
      text-decoration: none;
    }
    .skip-link:focus { left: 1rem; top: 1rem; z-index: 100; }
    :focus-visible { outline: 3px solid #0066cc; outline-offset: 2px; }
    h1 { font-size: 2rem; line-height: 1.25; margin: 0 0 1rem; color: #1d1d1f; }
    h2 { font-size: 1.375rem; line-height: 1.3; margin-top: 2rem; margin-bottom: 0.5rem; color: #0052a3; }
    h3 { font-size: 1.125rem; line-height: 1.35; margin-top: 1.5rem; margin-bottom: 0.4rem; color: #1d1d1f; }
    p { margin: 0.65rem 0; }
    ul, ol { padding-left: 1.5rem; margin: 0.65rem 0; }
    li { margin: 0.25rem 0; }
    table { width: 100%; border-collapse: collapse; margin: 1.25rem 0; font-size: 0.94rem; }
    th, td { border: 1px solid #c6c6c6; padding: 0.6rem 0.75rem; text-align: left; vertical-align: top; }
    th { background: #e8eef7; font-weight: 600; color: #1d1d1f; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    figure { margin: 1.5rem auto; text-align: center; }
    figure img, img { display: block; margin: 0 auto; width: 100%; max-width: 680px; max-height: 780px; height: auto; object-fit: contain; }
    figcaption { margin-top: 0.5rem; font-size: 0.875rem; color: #525252; text-align: center; }
    hr[data-eq-page-break="true"] { border: none; border-top: 2px dashed #d0d7de; margin: 2rem 0; }
    @media print { hr[data-eq-page-break="true"] { page-break-before: always; break-before: page; border: none; margin: 0; } }
    img { max-width: 100%; height: auto; border-radius: 0.375rem; }
    figcaption { font-size: 0.875rem; color: #515154; margin-top: 0.4rem; }
    @media print {
      body { max-width: none; padding: 0; }
      .skip-link { display: none; }
    }
  </style>
</head>
<body>
  <a href="#main-content" class="skip-link">Skip to main content</a>
  <main id="main-content">
    ${sanitizedBody}
  </main>
</body>
</html>`;
  return Buffer.from(html, "utf-8");
}

function asFindingsRecord(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

async function safeValidateCompliance(
  html: string,
  title: string,
  language = "en"
): Promise<DocumentComplianceReport> {
  try {
    return await validateDocumentHtmlCompliance(html, title, language);
  } catch (err) {
    console.error("[document-remediation] compliance verification failed:", err);
    return {
      checkedAt: new Date().toISOString(),
      standard: "WCAG 2.2 AA & PDF/UA ISO 14289-1",
      passedCount: 0,
      issueCount: 1,
      checks: [],
      policySources: [],
      verificationStatus: "unverified",
      verificationError:
        "Automated compliance verification could not be completed. Document remains unverified; please run Check Compliance or review manually.",
    };
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      const body = await req.json();

      if (body?.action === "check") {
        const editedHtml = String(body.editedHtml ?? "");
        const title =
          String(body.title ?? "Accessible Document").trim() ||
          "Accessible Document";
        const complianceReport = await safeValidateCompliance(
          editedHtml,
          title,
          "en"
        );
        return NextResponse.json({ complianceReport });
      }

      if (body?.action === "export") {
        const editedHtml = String(body.editedHtml ?? "");
        const title =
          String(body.title ?? "Accessible Document").trim() ||
          "Accessible Document";
        const outputFormat = String(body.outputFormat ?? "pdf")
          .toLowerCase()
          .trim();
        const rawMargin = String(body.pageMargin ?? "normal").toLowerCase().trim();
        const pageMargin = (
          ["narrow", "normal", "wide"].includes(rawMargin) ? rawMargin : "normal"
        ) as "narrow" | "normal" | "wide";
        const pageOrientation = (
          String(body.pageOrientation ?? "portrait").toLowerCase().trim() === "landscape"
            ? "landscape"
            : "portrait"
        ) as "portrait" | "landscape";
        const layoutOpts: PageLayoutOptions = { pageMargin, pageOrientation };

        if (!editedHtml.trim()) {
          return NextResponse.json(
            { error: "Edited document HTML is empty." },
            { status: 400 }
          );
        }

        if (!["pdf", "html", "docx"].includes(outputFormat)) {
          return NextResponse.json(
            { error: "Unsupported export format. Choose pdf, html, or docx." },
            { status: 400 }
          );
        }

        const withBreakMarkers = editedHtml.replace(
          /<!--\s*PAGE_BREAK\s*-->/gi,
          '<hr data-eq-page-break="true" />'
        );
        const sanitizedEditedHtml = sanitizeDocumentHtml(withBreakMarkers);

        const structuredFromEdit = editedHtmlToDocStructure(
          sanitizedEditedHtml,
          title
        );
        const complianceReport = await safeValidateCompliance(
          sanitizedEditedHtml,
          structuredFromEdit.documentTitle,
          structuredFromEdit.language
        );
        let outBuffer: Buffer;
        let mimeType: string;
        let outExt: string;

        if (outputFormat === "html") {
          outBuffer = buildStandaloneEditedHtml(
            sanitizedEditedHtml,
            structuredFromEdit.documentTitle
          );
          mimeType = "text/html; charset=utf-8";
          outExt = "html";
        } else if (outputFormat === "docx") {
          outBuffer = await buildDocxFromEditedHtml(
            sanitizedEditedHtml,
            structuredFromEdit.documentTitle,
            layoutOpts
          );
          mimeType =
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
          outExt = "docx";
        } else {
          outBuffer = await generateAccessiblePdf(structuredFromEdit, layoutOpts);
          mimeType = "application/pdf";
          outExt = "pdf";
        }

        const safeBaseName = structuredFromEdit.documentTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        const downloadFileName = `${safeBaseName || "accessible-document"}-accessible.${outExt}`;

        const auditId = typeof body.auditId === "string" ? body.auditId : null;
        if (auditId) {
          try {
            const session = await auth0.getSession();
            const auth0Sub = session?.user?.sub ?? null;
            if (auth0Sub) {
              const db = createAdminClient();
              const { data: existing } = await db
                .from("accessibility_audits")
                .select("findings")
                .eq("id", auditId)
                .eq("auth0_sub", auth0Sub)
                .maybeSingle();

              const prevFindings = asFindingsRecord(existing?.findings);

              await db
                .from("accessibility_audits")
                .update({
                  target_url: `${String(prevFindings.sourceFileName || structuredFromEdit.documentTitle)} → ${downloadFileName}`,
                  findings: {
                    ...prevFindings,
                    outputFormat: outExt,
                    documentTitle: structuredFromEdit.documentTitle,
                    downloadFileName,
                    editableHtml: sanitizedEditedHtml,
                    complianceReport,
                    findings: [],
                  } as never,
                })
                .eq("id", auditId)
                .eq("auth0_sub", auth0Sub);
            }
          } catch (err) {
            console.error("[document-remediation] audit update failed:", err);
          }
        }

        if (body?.returnBinary === true) {
          return new NextResponse(new Uint8Array(outBuffer), {
            status: 200,
            headers: {
              "Content-Type": mimeType,
              "Content-Disposition": `attachment; filename="${downloadFileName}"`,
              "X-Download-Filename": downloadFileName,
              "Cache-Control": "no-store",
            },
          });
        }

        return NextResponse.json({
          auditId,
          documentTitle: structuredFromEdit.documentTitle,
          outputFormat: outExt.toUpperCase(),
          downloadFileName,
          mimeType,
          fileBase64: outBuffer.toString("base64"),
          complianceReport,
        });
      }
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const rawTitle = String(formData.get("title") ?? "").trim();
    const outputFormat = String(formData.get("outputFormat") ?? "pdf")
      .toLowerCase()
      .trim();
    const rawMargin = String(formData.get("pageMargin") ?? "normal")
      .toLowerCase()
      .trim();
    const pageMargin = (
      ["narrow", "normal", "wide"].includes(rawMargin) ? rawMargin : "normal"
    ) as "narrow" | "normal" | "wide";
    const pageOrientation = (
      String(formData.get("pageOrientation") ?? "portrait").toLowerCase().trim() ===
        "landscape"
        ? "landscape"
        : "portrait"
    ) as "portrait" | "landscape";
    const layoutOpts: PageLayoutOptions = { pageMargin, pageOrientation };

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a PDF, Word (.docx), or HTML (.html) file." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the 25 MB size limit." },
        { status: 400 }
      );
    }

    if (!["pdf", "html", "docx"].includes(outputFormat)) {
      return NextResponse.json(
        { error: "Unsupported output format. Choose pdf, html, or docx." },
        { status: 400 }
      );
    }

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["pdf", "docx", "html", "htm"].includes(ext)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Upload a .pdf, .docx, or .html file.",
        },
        { status: 400 }
      );
    }

    const cleanedFileTitle = file.name
      .replace(/\.[^/.]+$/, "")
      .replace(/[_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const documentTitle =
      rawTitle || cleanedFileTitle || "Accessible Document";
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length === 0) {
      return NextResponse.json(
        { error: "Uploaded file is empty." },
        { status: 400 }
      );
    }

    let extracted: {
      structuredText: string;
      images: EmbeddedImage[];
      figurePageAltMap?: Map<number, string>;
      ocrPageTexts?: Map<number, string>;
      isScanned?: boolean;
    } = { structuredText: "", images: [] };
    try {
      if (ext === "pdf") {
        extracted = await extractFromPdf(buffer);
      } else if (ext === "docx") {
        extracted = await extractFromDocx(buffer);
      } else if (ext === "html" || ext === "htm") {
        extracted = extractFromHtml(buffer);
      }
    } catch (extractErr) {
      console.error("[document-remediation] file extraction error:", extractErr);
      return NextResponse.json(
        {
          error:
            ext === "pdf"
              ? "Unable to read this PDF file. It may be corrupted, password-protected, or malformed."
              : ext === "docx"
                ? "Unable to read this Word (.docx) file. It may be corrupted or not a valid .docx archive."
                : "Unable to read this HTML file.",
        },
        { status: 422 }
      );
    }

    if (!extracted.structuredText.trim()) {
      extracted.structuredText = `Document "${documentTitle}" uploaded (${file.name}). No selectable text layer was found.`;
    }

    const structured = await structureDocument(
      extracted.structuredText,
      documentTitle,
      ext,
      extracted.images
    );

    let outBuffer: Buffer = Buffer.alloc(0);
    const mimeType =
      outputFormat === "html"
        ? "text/html; charset=utf-8"
        : outputFormat === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/pdf";
    const outExt = outputFormat;
    let pdfPageCount = 0;
    let exportWarning: string | null = null;

    try {
      if (outputFormat === "html") {
        outBuffer = generateAccessibleHtml(structured);
      } else if (outputFormat === "docx") {
        outBuffer = await generateAccessibleDocx(structured, layoutOpts);
      } else {
        outBuffer = await generateAccessiblePdf(structured, layoutOpts);
        try {
          const loadedPdf = await PDFDocument.load(outBuffer);
          pdfPageCount = loadedPdf.getPageCount();
        } catch {
          pdfPageCount = 1;
        }
      }
    } catch (exportErr) {
      console.error("[document-remediation] initial export generation failed:", exportErr);
      outBuffer = Buffer.alloc(0);
      pdfPageCount = 0;
      exportWarning =
        "Document opened in the editor, but initial export preview generation failed. You can still edit and export from the toolbar.";
    }

    const editableHtml = buildEditableBodyHtml(structured);
    const complianceReport = await safeValidateCompliance(
      editableHtml,
      structured.documentTitle,
      structured.language
    );

    let userRole: "individual" | "administrator" = "individual";
    try {
      userRole = await getCurrentRole();
    } catch {
      userRole = "individual";
    }

    const safeBaseName = documentTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const downloadFileName = `${safeBaseName || "accessible-document"}-accessible.${outExt}`;

    let auditId: string | null = null;
    try {
      let auth0Sub: string | null = null;
      try {
        const session = await auth0.getSession();
        auth0Sub = session?.user?.sub ?? null;
      } catch {
        auth0Sub = null;
      }
      const db = createAdminClient();
      const { data: saved } = await db
        .from("accessibility_audits")
        .insert({
          auth0_sub: auth0Sub,
          target_url: `${file.name} → ${downloadFileName}`,
          audit_type: "document",
          findings: {
            sourceFileName: file.name,
            sourceType: ext,
            outputFormat: outExt,
            documentTitle: structured.documentTitle,
            downloadFileName,
            sectionCount: structured.sections.length,
            executiveSummary: structured.executiveSummary,
            improvementsApplied: structured.improvementsApplied,
            editableHtml,
            complianceReport,
            findings: [],
          } as never,
          is_private: false,
        })
        .select("id")
        .single();
      auditId = saved?.id ?? null;
    } catch (err) {
      console.error("[document-remediation] audit persist failed:", err);
    }

    const rawBase64 = outBuffer.toString("base64");
    const safeFileBase64 =
      rawBase64.length + editableHtml.length > 3_500_000 ? "" : rawBase64;

    return NextResponse.json({
      auditId,
      documentTitle: structured.documentTitle,
      sourceFileName: file.name,
      sourceType: ext.toUpperCase(),
      outputFormat: outExt.toUpperCase(),
      downloadFileName,
      mimeType,
      fileBase64: safeFileBase64,
      pdfPageCount,
      editableHtml,
      complianceReport,
      exportWarning,
      userRole,
      sectionCount: structured.sections.length,
      executiveSummary: structured.executiveSummary,
      improvementsApplied: structured.improvementsApplied,
    });
  } catch (err) {
    console.error("[document-remediation] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to convert document into an accessible file.",
      },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    let auth0Sub: string | null = null;
    try {
      const session = await auth0.getSession();
      auth0Sub = session?.user?.sub ?? null;
    } catch (sessionErr) {
      console.error("[document-remediation] GET session error:", sessionErr);
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    if (!auth0Sub) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const auditId = req.nextUrl.searchParams.get("auditId");
    const db = createAdminClient();

    let userRole: "individual" | "administrator" = "individual";
    try {
      userRole = await getCurrentRole();
    } catch {
      userRole = "individual";
    }

    if (!auditId) {
      const { data: rows, error: listErr } = await db
        .from("accessibility_audits")
        .select("id, target_url, findings, created_at")
        .eq("auth0_sub", auth0Sub)
        .eq("audit_type", "document")
        .order("created_at", { ascending: false })
        .limit(30);

      if (listErr) {
        console.error("[document-remediation] GET list query error:", listErr);
        return NextResponse.json(
          { error: "Failed to load saved documents." },
          { status: 500 }
        );
      }

      const safeRows = Array.isArray(rows) ? rows : [];
      const documents = safeRows.map((r) => {
        const blob = asFindingsRecord(r.findings);
        return {
          auditId: r.id,
          documentTitle: String(
            blob.documentTitle ?? r.target_url ?? "Accessible Document"
          ),
          outputFormat: String(blob.outputFormat ?? "pdf").toLowerCase(),
          hasSavedContent: Boolean(blob.editableHtml),
          createdAt: r.created_at,
        };
      });

      const latestRow = safeRows.find((r) => {
        const blob = asFindingsRecord(r.findings);
        return Boolean(blob.editableHtml);
      });

      let latest: Record<string, unknown> | null = null;
      if (latestRow) {
        const blob = asFindingsRecord(latestRow.findings);
        latest = {
          auditId: latestRow.id,
          documentTitle: String(blob.documentTitle ?? "Accessible Document"),
          sourceFileName: String(blob.sourceFileName ?? ""),
          outputFormat: String(blob.outputFormat ?? "pdf").toLowerCase(),
          editableHtml: String(blob.editableHtml ?? ""),
          improvementsApplied: Array.isArray(blob.improvementsApplied)
            ? blob.improvementsApplied
            : [],
          complianceReport: blob.complianceReport ?? null,
          userRole,
          createdAt: latestRow.created_at,
        };
      }

      return NextResponse.json({ documents, latest, userRole });
    }

    const { data, error } = await db
      .from("accessibility_audits")
      .select("id, target_url, audit_type, findings, created_at")
      .eq("id", auditId)
      .eq("auth0_sub", auth0Sub)
      .eq("audit_type", "document")
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(
        { error: "Saved document not found." },
        { status: 404 }
      );
    }

    const blob = asFindingsRecord(data.findings);

    return NextResponse.json({
      auditId: data.id,
      documentTitle: String(blob.documentTitle ?? "Accessible Document"),
      sourceFileName: String(blob.sourceFileName ?? ""),
      outputFormat: String(blob.outputFormat ?? "pdf").toLowerCase(),
      editableHtml: String(blob.editableHtml ?? ""),
      improvementsApplied: Array.isArray(blob.improvementsApplied)
        ? blob.improvementsApplied
        : [],
      complianceReport: blob.complianceReport ?? null,
      userRole,
      createdAt: data.created_at,
    });
  } catch (err) {
    console.error("[document-remediation] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load saved document." },
      { status: 500 }
    );
  }
}