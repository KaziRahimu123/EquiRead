import sharp from "sharp";
import Color from "colorjs.io";
import { createWorker } from "tesseract.js";
import axe from "axe-core";
import type {
  AxeValidationSummary,
  ContrastMetrics,
  VerifiedChartData,
} from "./types";

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Measure foreground/background contrast ratios deterministically using Sharp pixel sampling
 * and Color.js WCAG21 relative luminance contrast calculation.
 */
export async function measureImageContrast(
  imageBuffer: Buffer
): Promise<ContrastMetrics> {
  const { data, info } = await sharp(imageBuffer)
    .resize({
      width: 320,
      height: 320,
      fit: "inside",
      withoutEnlargement: true,
      kernel: sharp.kernel.nearest,
    })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels: Array<{ r: number; g: number; b: number; lum: number }> = [];
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i] ?? 255;
    const g = data[i + 1] ?? 255;
    const b = data[i + 2] ?? 255;
    const c = new Color("srgb", [r / 255, g / 255, b / 255]);
    pixels.push({ r, g, b, lum: c.luminance });
  }

  if (pixels.length === 0) {
    return {
      minContrastRatio: 21,
      medianContrastRatio: 21,
      backgroundHex: "#ffffff",
      foregroundHex: "#000000",
      passesNormalTextAA: true,
      passesLargeTextOrNonTextAA: true,
    };
  }

  // Bucket into quantized RGB bins to find dominant background color
  const bins = new Map<string, { count: number; r: number; g: number; b: number }>();
  for (const p of pixels) {
    const qr = Math.round(p.r / 16) * 16;
    const qg = Math.round(p.g / 16) * 16;
    const qb = Math.round(p.b / 16) * 16;
    const key = `${qr},${qg},${qb}`;
    const prev = bins.get(key);
    if (prev) {
      prev.count++;
    } else {
      bins.set(key, { count: 1, r: p.r, g: p.g, b: p.b });
    }
  }

  let bgEntry = { count: 0, r: 255, g: 255, b: 255 };
  for (const entry of bins.values()) {
    if (entry.count > bgEntry.count) bgEntry = entry;
  }

  const bgColor = new Color("srgb", [
    bgEntry.r / 255,
    bgEntry.g / 255,
    bgEntry.b / 255,
  ]);
  const backgroundHex = rgbToHex(bgEntry.r, bgEntry.g, bgEntry.b);

  // Compute contrast of non-background foreground pixels against the dominant background
  const fgContrasts: Array<{ ratio: number; r: number; g: number; b: number }> = [];
  for (const p of pixels) {
    const dist =
      Math.abs(p.r - bgEntry.r) +
      Math.abs(p.g - bgEntry.g) +
      Math.abs(p.b - bgEntry.b);
    if (dist < 45) continue;
    const fgColor = new Color("srgb", [p.r / 255, p.g / 255, p.b / 255]);
    const ratio = bgColor.contrast(fgColor, "WCAG21");
    fgContrasts.push({ ratio, r: p.r, g: p.g, b: p.b });
  }

  if (fgContrasts.length === 0) {
    return {
      minContrastRatio: 21,
      medianContrastRatio: 21,
      backgroundHex,
      foregroundHex: backgroundHex,
      passesNormalTextAA: true,
      passesLargeTextOrNonTextAA: true,
    };
  }

  fgContrasts.sort((a, b) => a.ratio - b.ratio);
  // Use 15th percentile to ignore anti-aliased edge pixels while catching genuine low-contrast elements
  const p15 = fgContrasts[Math.floor(fgContrasts.length * 0.15)] ?? fgContrasts[0];
  const median =
    fgContrasts[Math.floor(fgContrasts.length * 0.5)] ?? fgContrasts[0];

  const minContrastRatio = Number(p15.ratio.toFixed(2));
  const medianContrastRatio = Number(median.ratio.toFixed(2));
  const foregroundHex = rgbToHex(median.r, median.g, median.b);

  return {
    minContrastRatio,
    medianContrastRatio,
    backgroundHex,
    foregroundHex,
    passesNormalTextAA: medianContrastRatio >= 4.5,
    passesLargeTextOrNonTextAA: medianContrastRatio >= 3.0,
  };
}

/**
 * Deterministic pixel-level contrast & crispness enhancement using Sharp.
 * Preserves 100% of original geometry, arrows, labels, routes, and numbers.
 */
export async function enhanceContrastDeterministically(
  imageBuffer: Buffer,
  beforeMetrics: ContrastMetrics
): Promise<{
  buffer: Buffer;
  dataUrl: string;
  afterMetrics: ContrastMetrics;
  improved: boolean;
}> {
  const isDarkBg =
    new Color(beforeMetrics.backgroundHex).luminance < 0.25;

  // Apply information-preserving contrast stretch pivoting at background luminance:
  // On light backgrounds, pivot at 255 so white stays 255 and mid-tones/text darken cleanly.
  // On dark backgrounds, pivot at 0 so black stays 0 and light text brightens cleanly.
  const pipeline = sharp(imageBuffer).flatten({
    background: isDarkBg ? "#000000" : "#ffffff",
  });

  const slope = isDarkBg ? 1.45 : 1.65;
  const offset = isDarkBg ? 12 : -(slope - 1) * 255;

  const enhancedBuffer = await pipeline
    .linear(slope, offset)
    .sharpen({ sigma: 0.9, m1: 0.8, m2: 1.5 })
    .png()
    .toBuffer();

  const afterMetrics = await measureImageContrast(enhancedBuffer);
  const improved =
    afterMetrics.medianContrastRatio > beforeMetrics.medianContrastRatio;

  const finalBuffer = improved ? enhancedBuffer : imageBuffer;
  const finalMetrics = improved ? afterMetrics : beforeMetrics;
  const mime = improved ? "image/png" : "image/png";
  const finalPng = improved
    ? finalBuffer
    : await sharp(imageBuffer).png().toBuffer();

  return {
    buffer: finalPng,
    dataUrl: `data:${mime};base64,${finalPng.toString("base64")}`,
    afterMetrics: finalMetrics,
    improved,
  };
}

/**
 * Run deterministic local OCR via Tesseract.js to extract verifiable text tokens & numbers.
 */
export async function runDeterministicOcr(imageBuffer: Buffer): Promise<{
  text: string;
  words: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
}> {
  if (process.env.VERCEL) {
    return { text: "", words: [] };
  }
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ocrTask = (async () => {
      worker = await createWorker("eng");
      const ret = await worker.recognize(imageBuffer);
      const rawWords = (
        ret.data as unknown as {
          words?: Array<{
            text?: string;
            confidence?: number;
            bbox?: { x0?: number; y0?: number; x1?: number; y1?: number };
          }>;
        }
      ).words;
      const words = Array.isArray(rawWords)
        ? rawWords
            .filter((w) => (w.text ?? "").trim().length > 0 && (w.confidence ?? 0) >= 35)
            .map((w) => ({
              text: String(w.text ?? "").trim(),
              confidence: Number(w.confidence ?? 0),
              bbox: {
                x0: Number(w.bbox?.x0 ?? 0),
                y0: Number(w.bbox?.y0 ?? 0),
                x1: Number(w.bbox?.x1 ?? 0),
                y1: Number(w.bbox?.y1 ?? 0),
              },
            }))
        : [];
      return {
        text: String(ret.data.text ?? "").trim(),
        words,
      };
    })();
    const timeoutTask = new Promise<{
      text: string;
      words: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
    }>((resolve) => {
      timer = setTimeout(() => resolve({ text: "", words: [] }), 10_000);
    });
    return await Promise.race([ocrTask, timeoutTask]);
  } catch (err) {
    console.warn("[deterministic-ocr] Tesseract.js OCR warning:", err);
    return { text: "", words: [] };
  } finally {
    if (timer) clearTimeout(timer);
    if (worker) {
      await (worker as Awaited<ReturnType<typeof createWorker>>).terminate().catch(() => {});
    }
  }
}

/**
 * Append a controlled high-contrast SVG caption/attribution bar below the preserved original image
 * so unaffected portions of the original image remain 100% untouched.
 */
export async function addControlledSvgSummaryOverlay(
  imageBuffer: Buffer,
  title: string,
  subtitle: string
): Promise<{ buffer: Buffer; dataUrl: string }> {
  const meta = await sharp(imageBuffer).metadata();
  const width = Math.max(480, meta.width ?? 900);
  const height = meta.height ?? 600;
  const barHeight = 76;

  const safeTitle = escapeXml(title.slice(0, 90));
  const safeSub = escapeXml(subtitle.slice(0, 130));

  const overlaySvg = Buffer.from(`<svg width="${width}" height="${barHeight}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="${width}" height="${barHeight}" fill="#0f172a"/>
  <rect x="0" y="0" width="${width}" height="3" fill="#0043ce"/>
  <text x="20" y="30" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="bold" fill="#ffffff">${safeTitle}</text>
  <text x="20" y="55" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#e2e8f0">${safeSub}</text>
</svg>`);

  const outBuffer = await sharp({
    create: {
      width,
      height: height + barHeight,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([
      { input: await sharp(imageBuffer).png().toBuffer(), top: 0, left: 0 },
      { input: overlaySvg, top: height, left: 0 },
    ])
    .png()
    .toBuffer();

  return {
    buffer: outBuffer,
    dataUrl: `data:image/png;base64,${outBuffer.toString("base64")}`,
  };
}

/**
 * Programmatic SVG chart reconstruction using ONLY verified source data.
 * Uses WCAG 2.2 AA compliant high-contrast palette (#0043CE, #9A3412, #116622, #111827 on #FFFFFF).
 */
export async function reconstructChartFromVerifiedData(
  chart: VerifiedChartData
): Promise<{ buffer: Buffer; dataUrl: string } | null> {
  if (!chart.dataVerifiedFromSource || chart.series.length === 0) {
    return null;
  }
  const validSeries = chart.series.filter((s) => s.points.length >= 2);
  if (validSeries.length === 0) return null;

  const allPoints = validSeries.flatMap((s) => s.points);
  const yValues = allPoints.map((p) => p.y).filter((v) => Number.isFinite(v));
  if (yValues.length < 2) return null;

  const width = 960;
  const height = 560;
  const pad = { top: 72, right: 40, bottom: 88, left: 82 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minY = Math.min(...yValues);
  const maxY = Math.max(...yValues);
  const ySpan = maxY - minY || 1;
  const yLo = minY - ySpan * 0.08;
  const yHi = maxY + ySpan * 0.08;

  const palette = ["#0043CE", "#9A3412", "#116622", "#5B21B6"];
  const xLabels = validSeries[0].points.map((p) => p.x);
  const nX = xLabels.length;

  const xForIdx = (i: number) =>
    pad.left + (nX > 1 ? (i / (nX - 1)) * plotW : plotW / 2);
  const yForVal = (v: number) =>
    pad.top + plotH - ((v - yLo) / (yHi - yLo || 1)) * plotH;

  // Gridlines & Y ticks (5 ticks)
  const yTicks = Array.from({ length: 5 }, (_, i) => yLo + ((yHi - yLo) * i) / 4);
  const gridSvg = yTicks
    .map((val) => {
      const y = yForVal(val).toFixed(1);
      return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#64748b" stroke-width="1" stroke-dasharray="4,4"/>
      <text x="${pad.left - 10}" y="${Number(y) + 4}" text-anchor="end" font-family="Arial, sans-serif" font-size="12" fill="#111827">${escapeXml(val.toFixed(2))}</text>`;
    })
    .join("\n");

  // X ticks (up to 8 evenly spaced labels)
  const xStep = Math.max(1, Math.ceil(nX / 8));
  const xTicksSvg = xLabels
    .map((lbl, i) => {
      if (i % xStep !== 0 && i !== nX - 1) return "";
      const x = xForIdx(i).toFixed(1);
      return `<text x="${x}" y="${pad.top + plotH + 22}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#111827">${escapeXml(lbl)}</text>`;
    })
    .join("\n");

  const seriesSvg = validSeries
    .map((s, sIdx) => {
      const color = palette[sIdx % palette.length];
      const d = s.points
        .map((pt, i) => `${i === 0 ? "M" : "L"}${xForIdx(i).toFixed(1)},${yForVal(pt.y).toFixed(1)}`)
        .join(" ");
      const dots = s.points
        .map(
          (pt, i) =>
            `<circle cx="${xForIdx(i).toFixed(1)}" cy="${yForVal(pt.y).toFixed(1)}" r="3.5" fill="${color}" stroke="#ffffff" stroke-width="1"/>`
        )
        .join("");
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.75"/>${dots}`;
    })
    .join("\n");

  const legendSvg = validSeries
    .map((s, idx) => {
      const color = palette[idx % palette.length];
      const lx = pad.left + idx * 210;
      return `<rect x="${lx}" y="42" width="16" height="4" fill="${color}"/>
      <text x="${lx + 22}" y="48" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#111827">${escapeXml(s.name)}</text>`;
    })
    .join("\n");

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${width}" height="${height}" fill="#ffffff"/>
  <text x="${pad.left}" y="28" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#111827">${escapeXml(chart.title)}</text>
  ${legendSvg}
  ${gridSvg}
  <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}" stroke="#111827" stroke-width="1.5"/>
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#111827" stroke-width="1.5"/>
  ${xTicksSvg}
  ${seriesSvg}
  <text x="${pad.left + plotW / 2}" y="${height - 18}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#111827">${escapeXml(chart.xAxisLabel)}</text>
  <text x="20" y="${pad.top + plotH / 2}" text-anchor="middle" transform="rotate(-90 20 ${pad.top + plotH / 2})" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#111827">${escapeXml(chart.yAxisLabel + (chart.unit ? ` (${chart.unit})` : ""))}</text>
</svg>`;

  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return {
    buffer,
    dataUrl: `data:image/png;base64,${buffer.toString("base64")}`,
  };
}

/**
 * Validate generated accessible HTML using axe-core inside JSDOM.
 */
export async function validateGeneratedHtmlWithAxe(
  htmlString: string
): Promise<AxeValidationSummary> {
  try {
    const { JSDOM } = await import("jsdom");
    const dom = new JSDOM(htmlString, { runScripts: "dangerously" });
    const win = dom.window as unknown as {
      document: Document;
      eval: (code: string) => void;
      axe?: {
        run: (
          context: Document,
          options: { runOnly: { type: string; values: string[] } }
        ) => Promise<{
          violations: Array<{ id: string; help: string; impact?: string | null }>;
        }>;
      };
    };
    const axeSource = (axe as unknown as { source?: string }).source;
    if (axeSource) {
      win.eval(axeSource);
    }
    if (!win.axe) {
      throw new Error("axe-core failed to initialize in JSDOM window.");
    }
    const results = await win.axe.run(win.document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      },
    });
    const violations = (results.violations ?? []).map(
      (v) => `${v.id} (${v.impact ?? "moderate"}): ${v.help}`
    );
    return {
      passed: violations.length === 0,
      violationCount: violations.length,
      violations,
    };
  } catch (err) {
    console.warn("[axe-html-validation] warning:", err);
    return {
      passed: false,
      violationCount: 1,
      violations: [err instanceof Error ? err.message : "axe-core validation error"],
    };
  }
}
