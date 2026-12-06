/**
 * POST & GET /api/accessibility/image
 *
 * Feature 3: Image Accessibility (WCAG 1.1.1 & 1.4.5)
 *  - Analyzes uploaded images (flyers, charts, diagrams, photographs) using EquiRead AI router
 *  - Extracts visible text (OCR), concise alt text (<125 chars), detailed description, and structured data
 *  - Supports optional supplementary visual generation & regeneration (OpenAI Images API, medium quality)
 *  - Enforces original preservation & editable text for dates, names, and numbers
 *  - Persists results in Supabase accessibility_audits (audit_type: "image")
 */

import { NextRequest, NextResponse } from "next/server";
import OpenAI, { toFile } from "openai";
import DOMPurify from "isomorphic-dompurify";
import sharp from "sharp";
import { routeChat, openAiSafeFetch } from "@/lib/ai/router";
import { sanitizeAiOutput } from "@/lib/knowledge/citations";
import { getCriterionByNumber } from "@/lib/knowledge/retrieval";
import { auth0 } from "@/lib/auth0";
import { createAdminClient } from "@/lib/supabase/server";
import {
  DEFAULT_REMEDIATION_CHECKBOXES,
  selectRemediationRoute,
  type ImageCategory,
  type RemediationCheckboxes,
  type RemediationRoutePlan,
  type VerifiedChartData,
} from "@/lib/image-remediation/types";
import {
  measureImageContrast,
  runDeterministicOcr,
  validateGeneratedHtmlWithAxe,
} from "@/lib/image-remediation/deterministic";
import { validateRemediatedImageContent } from "@/lib/image-remediation/validation";
import {
  assessWcag22AAImageCompliance,
  buildEvidenceBasedVerification,
  fetchWcag22ImageKnowledgeBase,
} from "@/lib/image-remediation/wcag";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ImageAnalysisResult {
  imageType: "flyer" | "chart" | "diagram" | "photograph" | "decorative" | "other";
  imageCategory: ImageCategory;
  isDecorative: boolean;
  altText: string;
  longDescription: string;
  extractedVisibleText: string;
  structuredRows: string[][];
  uncertainties: string[];
  hasArrowsWithShapeOrDirection: boolean;
  usesColorAloneForMeaning: boolean;
  verifiedChartData: VerifiedChartData | null;
  accessibilityNotes: string[];
  missingComplianceItems: string[];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildCopyReadySnippet(
  fileName: string,
  altText: string,
  longDescription: string,
  isDecorative: boolean
): string {
  const safeAlt = isDecorative ? "" : escapeHtml(altText.trim());
  const safeFile = escapeHtml(fileName || "image.png");
  if (isDecorative) {
    return `<img src="${safeFile}" alt="" aria-hidden="true" />`;
  }
  if (longDescription.trim()) {
    return `<figure>\n  <img src="${safeFile}" alt="${safeAlt}" aria-describedby="img-long-desc" />\n  <figcaption id="img-long-desc">${escapeHtml(longDescription.trim())}</figcaption>\n</figure>`;
  }
  return `<img src="${safeFile}" alt="${safeAlt}" />`;
}

function buildAccessibleImageHtmlDocument(payload: {
  title: string;
  originalDataUrl?: string;
  supplementaryDataUrl?: string;
  altText: string;
  longDescription: string;
  extractedVisibleText: string;
  structuredRows: string[][];
  isDecorative: boolean;
}): Buffer {
  const safeTitle = escapeHtml(payload.title || "Accessible Image Package");
  const safeAlt = payload.isDecorative ? "" : escapeHtml(payload.altText.trim());
  const safeLong = escapeHtml(payload.longDescription.trim());

  const accessibleImageSrc = payload.supplementaryDataUrl || payload.originalDataUrl;

  const longParagraphsHtml = payload.longDescription
    .split(/\n{2,}|\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p, idx) => `<p${idx === 0 ? ' id="desc-text"' : ""}>${escapeHtml(p)}</p>`)
    .join("\n      ");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.65; max-width: 840px; margin: 0 auto; padding: 2rem 1.5rem; color: #161616; background: #ffffff; }
    h1 { font-size: 1.85rem; margin-bottom: 0.75rem; }
    h2 { font-size: 1.25rem; margin-top: 1.75rem; color: #0043ce; }
    figure { margin: 1.25rem 0; padding: 1rem; border: 1px solid #e0e0e0; background: #f8fafc; }
    img { max-width: 100%; height: auto; display: block; }
    figcaption { margin-top: 0.75rem; font-size: 0.95rem; color: #393939; }
    .skip-link { position: absolute; left: -9999px; top: auto; width: 1px; height: 1px; overflow: hidden; }
    .skip-link:focus { position: static; width: auto; height: auto; display: inline-block; margin-bottom: 1rem; padding: 0.5rem 0.75rem; background: #0043ce; color: #ffffff; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to main content</a>
  <main id="main-content" tabindex="-1">
    <h1>${safeTitle}</h1>
    ${
      accessibleImageSrc
        ? `<figure>
      <img src="${accessibleImageSrc}" alt="${safeAlt}"${payload.isDecorative ? ' aria-hidden="true"' : safeLong ? ' aria-describedby="desc-text"' : ""} />
      <figcaption><strong>Alternative Text:</strong> ${safeAlt || "(Marked as decorative)"}</figcaption>
    </figure>`
        : `<p><strong>Alternative Text:</strong> ${safeAlt || "(Marked as decorative)"}</p>`
    }
    ${
      longParagraphsHtml
        ? `<section aria-labelledby="desc-heading">
      <h2 id="desc-heading">Detailed Description</h2>
      ${longParagraphsHtml}
    </section>`
        : ""
    }
  </main>
</body>
</html>`;
  return Buffer.from(html, "utf-8");
}

function buildAccessibleImageTextDocument(payload: {
  title: string;
  altText: string;
  longDescription: string;
  extractedVisibleText: string;
  structuredRows: string[][];
  isDecorative: boolean;
}): Buffer {
  const lines: string[] = [
    payload.title || "Accessible Image Package",
    "=".repeat((payload.title || "Accessible Image Package").length),
    "",
    `Alternative Text (WCAG 1.1.1): ${
      payload.isDecorative ? '(Decorative image: alt="")' : payload.altText
    }`,
    "",
    "Detailed Description:",
    payload.longDescription || "None provided.",
    "",
    "Extracted Visible Text:",
    payload.extractedVisibleText || "No visible text detected.",
  ];

  if (payload.structuredRows.length > 0) {
    lines.push("", "Structured Data:");
    for (const row of payload.structuredRows) {
      lines.push(`- ${row.join(" | ")}`);
    }
  }

  return Buffer.from(lines.join("\n"), "utf-8");
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      const body = await req.json();
      const action = String(body?.action ?? "");

      if (action === "generate_visual" || action === "edit_visual") {
        const auditId = typeof body?.auditId === "string" ? body.auditId : null;
        const isCustomEdit = action === "edit_visual";
        const editInstruction = String(body?.editInstruction ?? "").trim();
        const promptContext = String(body?.description ?? body?.altText ?? "").trim();
        const altText = String(body?.altText ?? "").trim();
        const extractedText = String(body?.extractedVisibleText ?? "").trim();
        const imageType = String(body?.imageType ?? "diagram");
        const imageCategory = (String(body?.imageCategory ?? "").trim() ||
          (imageType === "chart"
            ? "chart_graph"
            : imageType === "diagram"
              ? "scientific_diagram"
              : imageType === "photograph"
                ? "photograph"
                : imageType === "decorative"
                  ? "decorative"
                  : "other")) as ImageCategory;
        const verifiedChartData = (body?.verifiedChartData ?? null) as VerifiedChartData | null;
        const isDecorative = imageCategory === "decorative" || Boolean(body?.isDecorative);
        const hasArrowsWithShapeOrDirection = Boolean(body?.hasArrowsWithShapeOrDirection);
        const usesColorAloneForMeaning = Boolean(body?.usesColorAloneForMeaning);
        const uncertainties = Array.isArray(body?.uncertainties)
          ? (body.uncertainties as unknown[]).map((u) => String(u ?? "")).filter(Boolean)
          : [];
        const structuredRows = Array.isArray(body?.structuredRows)
          ? (body.structuredRows as string[][])
          : [];
        const remediationCheckboxes: RemediationCheckboxes = {
          ...DEFAULT_REMEDIATION_CHECKBOXES,
          ...(body?.remediationCheckboxes && typeof body.remediationCheckboxes === "object"
            ? (body.remediationCheckboxes as Partial<RemediationCheckboxes>)
            : {}),
        };

        const sourceDataUrl =
          typeof body?.originalDataUrl === "string" && body.originalDataUrl
            ? body.originalDataUrl
            : typeof body?.currentImageDataUrl === "string"
              ? body.currentImageDataUrl
              : "";

        if (isCustomEdit && !editInstruction) {
          return NextResponse.json(
            { error: "Describe what you want to change in the image." },
            { status: 400 }
          );
        }

        if (!isCustomEdit && !promptContext) {
          return NextResponse.json(
            { error: "Provide an image description or alt text before generating a supplementary visual." },
            { status: 400 }
          );
        }

        const parseDataUrl = (url: string) =>
          url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        const srcMatch = parseDataUrl(sourceDataUrl);
        if (!srcMatch) {
          return NextResponse.json(
            { error: "Original image data is required for content-preserving remediation." },
            { status: 400 }
          );
        }

        const sourceBuffer = Buffer.from(srcMatch[2], "base64");
        const contrastBefore = await measureImageContrast(sourceBuffer);
        const kbCriteria = await fetchWcag22ImageKnowledgeBase();
        const kbSummary = Array.from(kbCriteria.entries())
          .map(([num, c]) => `WCAG ${num} (${c.title}): ${c.plain_language}`)
          .join(" ");

        let dataUrl: string | null = null;
        let remediatedBuffer: Buffer = sourceBuffer;
        let contrastAfter = contrastBefore;
        let usedModel = process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-2.5-sunburst";

        const apiKey = process.env.OPENAI_API_KEY;
        if (!apiKey) {
          return NextResponse.json(
            { error: "OPENAI_API_KEY is not configured for image generation." },
            { status: 500 }
          );
        }
        const imageQuality = (process.env.OPENAI_IMAGE_QUALITY ?? "medium") as
          | "low"
          | "medium"
          | "high"
          | "auto";

        const openai = new OpenAI({
          apiKey,
          timeout: 90_000,
          maxRetries: 2,
          fetch: openAiSafeFetch,
        });

        const complianceFixList =
          Array.isArray(body?.missingComplianceItems) && body.missingComplianceItems.length > 0
            ? `Specifically fix ALL of these identified WCAG compliance gaps: ${(body.missingComplianceItems as unknown[])
                .map((i) => String(i ?? "").trim())
                .filter(Boolean)
                .slice(0, 6)
                .join("; ")}.`
            : "";

        const isPhoto = imageCategory === "photograph" || imageType === "photograph";
        const visualPrompt = isCustomEdit
          ? `Edit this accessible ${imageType} according to the user's instruction: "${editInstruction}". Preserve the original aspect ratio and orientation without cropping. Keep all existing facts, numbers, dates, labels, and WCAG 2.2 AA compliance intact (>= 4.5:1 text contrast, >= 3:1 non-text contrast for bars/icons, clean white #FFFFFF background, zero typos or garbled text).`
          : isPhoto
            ? `Enhance the clarity, lighting, and contrast of this uploaded photograph while preserving the original photographic scene, sky, background, and subjects faithfully. Do NOT replace the scene with a white card layout and do NOT add any new text, signs, or labels that were not in the original photograph.`
            : `Redesign and upgrade this uploaded ${imageType} into a polished, modern, WCAG 2.2 Level AA + 1.4.11 Non-text Contrast accessible visual. ${complianceFixList} Do NOT just copy the original unchanged—visibly upgrade the typography, contrast, and layout while preserving every original number, date, axis, curve, arrow direction, station name, terminal route badge (never duplicate or substitute route letters/numbers), wheelchair accessibility icon, legend symbol, and label 100% verbatim (${promptContext})${extractedText ? `; exact text to spell verbatim: ${extractedText.slice(0, 2400)}` : ""}. Design & accessibility requirements: (1) clean pure white (#FFFFFF) canvas with generous whitespace and crisp, sharp, non-overlapping sans-serif typography in #111827 or #000000 (>= 15:1 contrast); (2) darken any pale cyan, yellow, or light-green chart/route lines, bars, arrows, and icons so ALL meaningful graphical elements have >= 3:1 contrast against white; (3) do NOT redraw a blurry or broken QR code—omit the QR graphic and display the clean readable URL text (e.g. mta.info) instead; (4) for charts/graphs, keep the exact plotted data and axes at the top and add 2–3 clean #F4F6F9 summary/legend/data-detail cards below using dark high-contrast numbered badges (#0043CE blue, #116622 dark green, #9A3412 deep rust with white text—NEVER bright orange or yellow); (5) for maps/diagrams/infographics, keep every station name, transfer connection, route badge, wheelchair icon, and arrow direction crisp, legible, and accurate with solid #003A8C accent/footer bars.`;

        const isDenseMap =
          imageCategory === "transportation_map" || imageCategory === "geographic_map";

        if (!isCustomEdit && isDenseMap) {
          // Dense maps (e.g. NYC Subway Map) contain hundreds of small station labels, route badges,
          // wheelchair icons, legend symbols, and QR codes that generative pixel synthesis distorts.
          // Preserve 100% of original map pixels while enhancing contrast and sharpness with Sharp.
          usedModel = "sharp-contrast-preserve";
          remediatedBuffer = await sharp(sourceBuffer)
            .flatten({ background: "#ffffff" })
            .linear(1.12, -16)
            .sharpen({ sigma: 0.7, m1: 0.7, m2: 1.5 })
            .png()
            .toBuffer();
          dataUrl = `data:image/png;base64,${remediatedBuffer.toString("base64")}`;
          contrastAfter = await measureImageContrast(remediatedBuffer);
        } else {
          const rawMime = srcMatch[1].toLowerCase();
          const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
          const ext = mimeType === "image/jpeg" ? "jpg" : "png";
          const imageFile = await toFile(sourceBuffer, `source.${ext}`, {
            type: mimeType,
          });

          let imgRes;
          try {
            imgRes = await openai.images.edit({
              model: usedModel,
              image: imageFile,
              prompt: visualPrompt,
              n: 1,
              size: "auto",
              quality: imageQuality,
            });
          } catch (modelErr: unknown) {
            const msg = modelErr instanceof Error ? modelErr.message.toLowerCase() : "";
            if (usedModel !== "gpt-image-2" && (msg.includes("model") || msg.includes("not found"))) {
              usedModel = "gpt-image-2";
              imgRes = await openai.images.edit({
                model: usedModel,
                image: imageFile,
                prompt: visualPrompt,
                n: 1,
                size: "auto",
                quality: imageQuality,
              });
            } else {
              throw modelErr;
            }
          }

          const item = imgRes.data?.[0];
          if (item?.b64_json) {
            remediatedBuffer = Buffer.from(item.b64_json, "base64");
            dataUrl = `data:image/png;base64,${item.b64_json}`;
          } else if (item?.url) {
            const fetched = await fetch(item.url);
            remediatedBuffer = Buffer.from(await fetched.arrayBuffer());
            dataUrl = `data:image/png;base64,${remediatedBuffer.toString("base64")}`;
          }
          if (dataUrl) {
            remediatedBuffer = await sharp(remediatedBuffer)
              .sharpen({ sigma: 0.65, m1: 0.6, m2: 1.4 })
              .png()
              .toBuffer();
            dataUrl = `data:image/png;base64,${remediatedBuffer.toString("base64")}`;
            contrastAfter = await measureImageContrast(remediatedBuffer);
          }
        }

        // Concise WCAG 2.2 AA audit comparing Original (Image 1) vs Generated (Image 2)
        const runAudit = async (candidateUrl: string, metrics: typeof contrastAfter) => {
          let result: { compliant: boolean; summary: string } = {
            compliant: isPhoto || isDecorative ? true : metrics.passesLargeTextOrNonTextAA,
            summary: `Measured contrast ${metrics.medianContrastRatio}:1 (${metrics.foregroundHex} on ${metrics.backgroundHex}).`,
          };
          try {
            const verifyRes = await routeChat(
              [
                {
                  role: "system",
                  content:
                    'You are a strict WCAG 2.2 Level AA Visual Accessibility Auditor. Compare Image 1 (Original) and Image 2 (Generated) for: (1) verbatim station names, route/train badges, numbers, and labels; (2) preserved routes, transfers, wheelchair icons, legend symbols, and arrow directions; (3) crisp text readability without blurry/garbled words or broken QR codes; and (4) WCAG 1.4.3 (>= 4.5:1 text) & 1.4.11 (>= 3:1 graphical elements). Return ONLY valid JSON: { "compliant": boolean, "summary": "1-2 short plain-language sentences." }',
                },
                {
                  role: "user",
                  content: [
                    {
                      type: "input_text",
                      text: `Image type: ${imageType} (${imageCategory}). Decorative: ${isDecorative}. Expected text: ${extractedText.slice(0, 600) || promptContext}`,
                    },
                    { type: "input_image", image_url: sourceDataUrl },
                    { type: "input_image", image_url: candidateUrl },
                  ] as unknown as string,
                },
              ],
              { requestType: "explain", forceOpenAI: true, timeoutMs: 30_000 }
            );
            const cleanedVerify = sanitizeAiOutput(verifyRes.content)
              .replace(/^```(?:json)?\s*/i, "")
              .replace(/\s*```$/i, "")
              .trim();
            const verifyMatch = /\{[\s\S]*\}/.exec(cleanedVerify);
            const parsedVerify = JSON.parse(
              verifyMatch ? verifyMatch[0] : cleanedVerify
            ) as { compliant?: boolean; summary?: string };
            if (typeof parsedVerify.summary === "string" && parsedVerify.summary) {
              const contrastOk = isPhoto || isDecorative || metrics.passesLargeTextOrNonTextAA;
              result = {
                compliant: Boolean(parsedVerify.compliant) && contrastOk,
                summary: `${parsedVerify.summary} (Measured contrast: ${metrics.medianContrastRatio}:1).`,
              };
            }
          } catch {
            // keep contrast-based summary if verification call fails
          }
          return result;
        };

        let afterVerification = await runAudit(dataUrl ?? sourceDataUrl, contrastAfter);

        // If factual/label/contrast issues are detected on a non-custom generation, run 1 targeted repair pass
        if (!isCustomEdit && !isDenseMap && !isPhoto && !isDecorative && dataUrl && !afterVerification.compliant) {
          try {
            const repairPrompt = `Fix these exact accuracy, readability, and WCAG 2.2 AA contrast issues while keeping the clean layout: ${afterVerification.summary} Preserve all original station names, train badges, labels, routes, wheelchair icons, and numbers verbatim${extractedText ? ` (${extractedText.slice(0, 1200)})` : ""}, make all text sharp and non-overlapping, remove any broken QR code, and ensure >= 4.5:1 text contrast and >= 3:1 line/icon contrast.`;
            const repairFile = await toFile(remediatedBuffer, "candidate.png", { type: "image/png" });
            const repairRes = await openai.images.edit({
              model: usedModel,
              image: repairFile,
              prompt: repairPrompt,
              n: 1,
              size: "auto",
              quality: imageQuality,
            });
            const rItem = repairRes.data?.[0];
            let repairedBuf: Buffer | null = null;
            if (rItem?.b64_json) {
              repairedBuf = Buffer.from(rItem.b64_json, "base64");
            } else if (rItem?.url) {
              const fetched = await fetch(rItem.url);
              repairedBuf = Buffer.from(await fetched.arrayBuffer());
            }
            if (repairedBuf) {
              remediatedBuffer = await sharp(repairedBuf)
                .sharpen({ sigma: 0.65, m1: 0.6, m2: 1.4 })
                .png()
                .toBuffer();
              dataUrl = `data:image/png;base64,${remediatedBuffer.toString("base64")}`;
              contrastAfter = await measureImageContrast(remediatedBuffer);
              afterVerification = await runAudit(dataUrl, contrastAfter);
            }
          } catch {
            // keep first generated image if repair pass fails
          }
        }

        if (auditId) {
          try {
            const session = await auth0.getSession();
            const auth0Sub = session?.user?.sub ?? null;
            const db = createAdminClient();
            let query = db
              .from("accessibility_audits")
              .select("findings")
              .eq("id", auditId);
            query = auth0Sub
              ? query.eq("auth0_sub", auth0Sub)
              : query.is("auth0_sub", null);
            const { data: existing } = await query.maybeSingle();

            if (existing) {
              const prev =
                existing.findings &&
                typeof existing.findings === "object" &&
                !Array.isArray(existing.findings)
                  ? (existing.findings as Record<string, unknown>)
                  : {};
              let updateQuery = db
                .from("accessibility_audits")
                .update({
                  findings: {
                    ...prev,
                    supplementaryDataUrl: dataUrl,
                    afterVerification,
                  } as never,
                })
                .eq("id", auditId);
              updateQuery = auth0Sub
                ? updateQuery.eq("auth0_sub", auth0Sub)
                : updateQuery.is("auth0_sub", null);
              await updateQuery;
            }
          } catch (persistErr) {
            console.error("[image-accessibility] auto-save visual failed:", persistErr);
          }
        }

        return NextResponse.json({
          supplementaryDataUrl: dataUrl,
          modelUsed: usedModel,
          afterVerification,
        });
      }

      if (action === "save" || action === "export") {
        const auditId = typeof body?.auditId === "string" ? body.auditId : null;
        const title = String(body?.title ?? "Accessible Image").trim() || "Accessible Image";
        const altText = String(body?.altText ?? "");
        const longDescription = String(body?.longDescription ?? "");
        const extractedVisibleText = String(body?.extractedVisibleText ?? "");
        const structuredRows = Array.isArray(body?.structuredRows)
          ? (body.structuredRows as string[][])
          : [];
        const remediationCheckboxes: RemediationCheckboxes = {
          ...DEFAULT_REMEDIATION_CHECKBOXES,
          ...(body?.remediationCheckboxes && typeof body.remediationCheckboxes === "object"
            ? (body.remediationCheckboxes as Partial<RemediationCheckboxes>)
            : {}),
        };
        const isDecorative = Boolean(body?.isDecorative);
        const verified = Boolean(body?.verified);
        const hasSupplementaryField = "supplementaryDataUrl" in (body ?? {});
        const supplementaryDataUrl =
          typeof body?.supplementaryDataUrl === "string"
            ? body.supplementaryDataUrl
            : undefined;
        const hasAfterVerificationField = "afterVerification" in (body ?? {});
        const afterVerification =
          body?.afterVerification && typeof body.afterVerification === "object"
            ? body.afterVerification
            : undefined;
        const originalDataUrl =
          typeof body?.originalDataUrl === "string"
            ? body.originalDataUrl
            : undefined;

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

              const prev =
                existing?.findings &&
                typeof existing.findings === "object" &&
                !Array.isArray(existing.findings)
                  ? (existing.findings as Record<string, unknown>)
                  : {};

              await db
                .from("accessibility_audits")
                .update({
                  target_url: title,
                  findings: {
                    ...prev,
                    title,
                    altText,
                    longDescription,
                    extractedVisibleText,
                    structuredRows,
                    isDecorative,
                    verified,
                    htmlSnippet: buildCopyReadySnippet(
                      String(prev.sourceFileName ?? `${title}.png`),
                      altText,
                      longDescription,
                      isDecorative
                    ),
                    ...(hasSupplementaryField
                      ? { supplementaryDataUrl: supplementaryDataUrl ?? null }
                      : {}),
                    ...(hasAfterVerificationField
                      ? { afterVerification: afterVerification ?? null }
                      : {}),
                    findings: [],
                  } as never,
                })
                .eq("id", auditId)
                .eq("auth0_sub", auth0Sub);
            }
          } catch (err) {
            console.error("[image-accessibility] save failed:", err);
          }
        }

        if (action === "save") {
          return NextResponse.json({ ok: true, auditId });
        }

        const format = String(body?.format ?? "html").toLowerCase();
        const safeBase = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");

        if (format === "png" || format === "jpeg" || format === "jpg") {
          const activeSrc = supplementaryDataUrl || originalDataUrl || "";
          const match = activeSrc.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
          if (!match) {
            return NextResponse.json(
              { error: "No image available to export." },
              { status: 400 }
            );
          }
          const srcBuf = Buffer.from(match[1], "base64");
          const isJpeg = format === "jpeg" || format === "jpg";
          const exifDescription = isDecorative
            ? ""
            : [altText.trim(), longDescription.trim()].filter(Boolean).join(" — ");
          let pipeline = sharp(srcBuf).flatten({ background: "#ffffff" });
          pipeline = isJpeg ? pipeline.jpeg({ quality: 95 }) : pipeline.png();
          const outBuf = await pipeline
            .withMetadata({
              exif: {
                IFD0: {
                  ImageDescription: exifDescription || title,
                  XPTitle: title,
                  ...(longDescription.trim() ? { XPComment: longDescription.trim() } : {}),
                },
              },
            })
            .toBuffer();
          return NextResponse.json({
            downloadFileName: `${safeBase || "accessible-image"}.${isJpeg ? "jpg" : "png"}`,
            mimeType: isJpeg ? "image/jpeg" : "image/png",
            fileBase64: outBuf.toString("base64"),
          });
        }

        if (format === "txt") {
          const buf = buildAccessibleImageTextDocument({
            title,
            altText,
            longDescription,
            extractedVisibleText,
            structuredRows,
            isDecorative,
          });
          return NextResponse.json({
            downloadFileName: `${safeBase || "accessible-image"}.txt`,
            mimeType: "text/plain; charset=utf-8",
            fileBase64: buf.toString("base64"),
          });
        }

        const buf = buildAccessibleImageHtmlDocument({
          title,
          originalDataUrl,
          supplementaryDataUrl,
          altText,
          longDescription,
          extractedVisibleText,
          structuredRows,
          isDecorative,
        });
        const axeValidation = await validateGeneratedHtmlWithAxe(buf.toString("utf-8"));
        return NextResponse.json({
          downloadFileName: `${safeBase || "accessible-image"}.html`,
          mimeType: "text/html; charset=utf-8",
          fileBase64: buf.toString("base64"),
          axeValidation,
        });
      }

      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }

    // FormData upload & multimodal AI analysis
    const formData = await req.formData();
    const file = formData.get("file");
    const contextHint = String(formData.get("context") ?? "").trim();
    const rawCheckboxes = String(formData.get("remediationCheckboxes") ?? "").trim();
    let remediationCheckboxes: RemediationCheckboxes = { ...DEFAULT_REMEDIATION_CHECKBOXES };
    if (rawCheckboxes) {
      try {
        const parsedCb = JSON.parse(rawCheckboxes) as Partial<RemediationCheckboxes>;
        remediationCheckboxes = { ...DEFAULT_REMEDIATION_CHECKBOXES, ...parsedCb };
      } catch {
        // use defaults
      }
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach an image file (.png or .jpg/.jpeg)." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image exceeds the 5 MB size limit." },
        { status: 400 }
      );
    }

    const mimeType = file.type || "image/png";
    if (!/^image\/(png|jpeg|jpg)$/i.test(mimeType)) {
      return NextResponse.json(
        { error: "Unsupported image type. Please upload a PNG or JPEG image." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const base64 = buffer.toString("base64");
    const originalDataUrl = `data:${mimeType};base64,${base64}`;
    const title = file.name.replace(/\.[^/.]+$/, "") || "Uploaded Image";

    // Fetch WCAG 1.1.1 & 1.4.5 from Knowledge Base for policy alignment
    let kbGuidance = "";
    let wcagCitation: {
      criterionNumber: string;
      title: string;
      officialSourceUrl: string;
      sectionAnchor: string;
      verified: boolean;
    } | null = null;
    try {
      const c111 = await getCriterionByNumber("1.1.1", "2.2");
      if (c111) {
        kbGuidance = `WCAG 1.1.1 (${c111.title}): ${c111.plain_language}`;
        wcagCitation = {
          criterionNumber: c111.criterion_number,
          title: c111.title,
          officialSourceUrl: c111.official_source_url,
          sectionAnchor: c111.section_anchor,
          verified: true,
        };
      }
    } catch {
      // ignore if KB unavailable
    }

    const systemPrompt = `You are a WCAG 2.2 Level AA Image Accessibility Specialist (WCAG 1.1.1 Non-text Content, 1.3.1 Info & Relationships, 1.4.1 Use of Color, 1.4.3 Contrast Minimum, 1.4.5 Images of Text, 1.4.11 Non-text Contrast). Do NOT treat 1.4.6 (AAA) as an AA requirement.
${kbGuidance ? `Knowledge Base Policy: ${kbGuidance}\n` : ""}
CRITICAL PRESERVATION & ACCURACY RULES:
- Never fabricate exact numerical values from an unlabeled chart or unreadable text.
- If any text, number, label, or route is blurry/unreadable/ambiguous, list it in "uncertainties" rather than guessing.
- Do NOT flag colored arrows as a WCAG 1.4.1 Use of Color violation when their shape and direction independently communicate meaning.
- Classify "imageCategory" accurately as one of: "photograph" | "decorative" | "low_contrast" | "text_heavy" | "chart_graph" | "scientific_diagram" | "geographic_map" | "transportation_map" | "infographic" | "other".
- Populate "verifiedChartData" ONLY if this is a chart_graph with explicitly labeled numeric data points visible in the image; otherwise return null.

Analyze the uploaded image and return ONLY valid JSON:
{
  "imageType": "flyer" | "chart" | "diagram" | "photograph" | "decorative" | "other",
  "imageCategory": "photograph" | "decorative" | "low_contrast" | "text_heavy" | "chart_graph" | "scientific_diagram" | "geographic_map" | "transportation_map" | "infographic" | "other",
  "isDecorative": false,
  "altText": "Concise, context-aware screen-reader alt text under 125 characters. Do not start with 'Image of' or 'Picture of'.",
  "longDescription": "Comprehensive, structured plain-language equivalent providing full access to all essential information: for transit/geographic maps, list routes with terminals, major transfer hubs, accessible stations, service patterns, and legend; for diagrams, list every component and directional flow/relationship; for charts, state title, axes, units, key values, and trend. Separate sections with newlines for screen-reader navigation.",
  "extractedVisibleText": "Exact OCR transcription of all visible text, dates, names, numbers, units, and labels in reading order.",
  "structuredRows": [["Header 1", "Header 2"], ["...", "..."]],
  "uncertainties": ["Any unreadable, cropped, or ambiguous label/value if present, otherwise []"],
  "hasArrowsWithShapeOrDirection": false,
  "usesColorAloneForMeaning": false,
  "verifiedChartData": null,
  "accessibilityNotes": ["Objective note on readability, contrast, or structure"],
  "missingComplianceItems": [
    "Specific WCAG 2.2 A/AA gaps found in THIS exact image (citing only 1.1.1, 1.3.1, 1.4.1, 1.4.3, 1.4.5, or 1.4.11 where genuinely applicable)."
  ]
}`;

    const [contrastBefore, deterministicOcr, aiRes] = await Promise.all([
      measureImageContrast(buffer),
      runDeterministicOcr(buffer),
      routeChat(
        [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            content: [
              {
                type: "input_text",
                text: contextHint
                  ? `File: "${file.name}". Surrounding page/section context: "${contextHint}". Classify the image, extract all visible text verbatim, note any uncertainties, and generate accessible alt text, detailed description, and structured data.`
                  : `File: "${file.name}". Classify the image, extract all visible text verbatim, note any uncertainties, and generate accessible alt text, detailed description, and structured data.`,
              },
              {
                type: "input_image",
                image_url: originalDataUrl,
              },
            ] as unknown as string,
          },
        ],
        { requestType: "explain", forceOpenAI: true }
      ),
    ]);

    const cleaned = sanitizeAiOutput(aiRes.content);
    let parsed: Partial<ImageAnalysisResult> = {};
    try {
      parsed = JSON.parse(cleaned) as Partial<ImageAnalysisResult>;
    } catch {
      const jsonMatch = /\{[\s\S]*\}/.exec(cleaned);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]) as Partial<ImageAnalysisResult>;
      }
    }

    const validCategories: ImageCategory[] = [
      "photograph",
      "decorative",
      "low_contrast",
      "text_heavy",
      "chart_graph",
      "scientific_diagram",
      "geographic_map",
      "transportation_map",
      "infographic",
      "other",
    ];
    const rawCat = String(parsed.imageCategory ?? "").trim() as ImageCategory;
    const inferredCat: ImageCategory = validCategories.includes(rawCat)
      ? rawCat
      : parsed.isDecorative
        ? "decorative"
        : parsed.imageType === "photograph"
          ? "photograph"
          : parsed.imageType === "chart"
            ? "chart_graph"
            : parsed.imageType === "diagram"
              ? "scientific_diagram"
              : parsed.imageType === "flyer"
                ? "infographic"
                : !contrastBefore.passesNormalTextAA
                  ? "low_contrast"
                  : "other";

    const visionText = String(parsed.extractedVisibleText ?? "").trim();
    const combinedVisibleText =
      visionText || deterministicOcr.text
        ? visionText || deterministicOcr.text
        : "";

    const analysis: ImageAnalysisResult = {
      imageType: parsed.imageType ?? "other",
      imageCategory: inferredCat,
      isDecorative: Boolean(parsed.isDecorative) || inferredCat === "decorative",
      altText: String(parsed.altText ?? `${title} visual`).slice(0, 200),
      longDescription: String(parsed.longDescription ?? ""),
      extractedVisibleText: combinedVisibleText,
      structuredRows: Array.isArray(parsed.structuredRows)
        ? parsed.structuredRows.map((r) =>
            Array.isArray(r) ? r.map((c) => String(c ?? "")) : []
          )
        : [],
      uncertainties: Array.isArray(parsed.uncertainties)
        ? parsed.uncertainties.map((u) => String(u ?? "").trim()).filter(Boolean)
        : [],
      hasArrowsWithShapeOrDirection: Boolean(parsed.hasArrowsWithShapeOrDirection),
      usesColorAloneForMeaning: Boolean(parsed.usesColorAloneForMeaning),
      verifiedChartData:
        parsed.verifiedChartData &&
        typeof parsed.verifiedChartData === "object" &&
        parsed.verifiedChartData.dataVerifiedFromSource
          ? (parsed.verifiedChartData as VerifiedChartData)
          : null,
      accessibilityNotes: Array.isArray(parsed.accessibilityNotes)
        ? parsed.accessibilityNotes.map((n) => String(n))
        : [],
      missingComplianceItems: Array.isArray(parsed.missingComplianceItems)
        ? parsed.missingComplianceItems.map((m) => String(m)).filter(Boolean)
        : [],
    };

    const remediationPlan: RemediationRoutePlan = selectRemediationRoute(
      analysis.imageCategory,
      !contrastBefore.passesNormalTextAA
    );

    // Respect user-selected remediation checkboxes; AI visual generation runs via generate_visual
    const supplementaryDataUrl: string | null = null;
    const remediatedBuffer: Buffer = buffer;
    const contrastAfter = contrastBefore;
    if (!remediationCheckboxes.extractVisibleText) {
      analysis.structuredRows = [];
    }

    const htmlSnippet = buildCopyReadySnippet(
      file.name,
      analysis.altText,
      analysis.longDescription,
      analysis.isDecorative
    );

    const htmlDocBuf = buildAccessibleImageHtmlDocument({
      title,
      originalDataUrl,
      supplementaryDataUrl: supplementaryDataUrl ?? undefined,
      altText: analysis.altText,
      longDescription: analysis.longDescription,
      extractedVisibleText: analysis.extractedVisibleText,
      structuredRows: analysis.structuredRows,
      isDecorative: analysis.isDecorative,
    });

    const [axeValidation, wcagAssessments, validationOutcome] = await Promise.all([
      validateGeneratedHtmlWithAxe(htmlDocBuf.toString("utf-8")),
      assessWcag22AAImageCompliance({
        category: analysis.imageCategory,
        isDecorative: analysis.isDecorative,
        altText: analysis.altText,
        longDescription: analysis.longDescription,
        extractedVisibleText: analysis.extractedVisibleText,
        structuredRows: analysis.structuredRows,
        hasArrowsWithShapeOrDirection: analysis.hasArrowsWithShapeOrDirection,
        usesColorAloneForMeaning: analysis.usesColorAloneForMeaning,
        contrastMetrics: contrastAfter,
      }),
      validateRemediatedImageContent({
        category: analysis.imageCategory,
        originalDataUrl,
        remediatedDataUrl: supplementaryDataUrl ?? originalDataUrl,
        remediatedBuffer,
        originalVisibleText: `${analysis.extractedVisibleText} ${deterministicOcr.text}`.trim(),
        generativeUsed: false,
      }),
    ]);

    const evidenceVerification = buildEvidenceBasedVerification({
      category: analysis.imageCategory,
      remediationMethod: remediationPlan.method,
      generativeUsed: false,
      rejectedGeneratedImage: false,
      isDecorative: analysis.isDecorative,
      altText: analysis.altText,
      longDescription: analysis.longDescription,
      hasUncertainties: analysis.uncertainties.length > 0,
      contrastBefore,
      contrastAfter,
      validation: validationOutcome,
      axeValidation,
      humanVerified: false,
    });

    const afterVerification = {
      compliant: evidenceVerification.overallApproved,
      summary: evidenceVerification.summary,
    };

    // Store thumbnail/dataUrl only if <= 1.5 MB base64 to keep DB rows fast
    const storedPreviewUrl = originalDataUrl.length <= 1_500_000 ? originalDataUrl : null;

    let auditId: string | null = null;
    try {
      const session = await auth0.getSession();
      const auth0Sub = session?.user?.sub ?? null;
      const db = createAdminClient();
      const { data: saved } = await db
        .from("accessibility_audits")
        .insert({
          auth0_sub: auth0Sub,
          target_url: title,
          audit_type: "image",
          findings: {
            title,
            sourceFileName: file.name,
            contextHint,
            ...analysis,
            remediationPlan,
            wcagAssessments,
            evidenceVerification,
            afterVerification,
            htmlSnippet,
            wcagCitation,
            originalDataUrl: storedPreviewUrl,
            supplementaryDataUrl,
            verified: false,
            findings: [],
          } as never,
          is_private: false,
        })
        .select("id")
        .single();
      auditId = saved?.id ?? null;
    } catch (err) {
      console.error("[image-accessibility] persist failed:", err);
    }

    return NextResponse.json({
      auditId,
      title,
      sourceFileName: file.name,
      originalDataUrl,
      supplementaryDataUrl,
      remediationPlan,
      wcagAssessments,
      evidenceVerification,
      afterVerification,
      htmlSnippet,
      wcagCitation,
      ...analysis,
    });
  } catch (err) {
    console.error("[image-accessibility] error:", err);
    const cause1 = err instanceof Error ? (err.cause as unknown) : null;
    const cause2 =
      cause1 instanceof Error ? (cause1.cause as unknown) : null;
    const deepDetail =
      cause2 instanceof Error
        ? cause2.message
        : cause1 instanceof Error
          ? cause1.message
          : "";
    const baseMsg =
      err instanceof Error ? err.message : "Failed to analyze image accessibility.";
    const isNetworkDrop =
      baseMsg.toLowerCase().includes("connection error") ||
      deepDetail.toLowerCase().includes("fetch failed") ||
      deepDetail.toLowerCase().includes("enotfound") ||
      deepDetail.toLowerCase().includes("etimedout") ||
      deepDetail.toLowerCase().includes("econnreset");
    return NextResponse.json(
      {
        error: isNetworkDrop
          ? `Could not reach OpenAI API (${deepDetail || baseMsg}). Please check your internet connection, VPN, or firewall and try again.`
          : deepDetail
            ? `${baseMsg} (${deepDetail})`
            : baseMsg,
      },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const session = await auth0.getSession();
    const auth0Sub = session?.user?.sub ?? null;
    if (!auth0Sub) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const auditId = req.nextUrl.searchParams.get("auditId");
    const db = createAdminClient();

    if (!auditId) {
      const { data: rows, error } = await db
        .from("accessibility_audits")
        .select("id, target_url, findings, created_at")
        .eq("auth0_sub", auth0Sub)
        .eq("audit_type", "image")
        .order("created_at", { ascending: false })
        .limit(30);

      if (error) {
        return NextResponse.json(
          { error: "Failed to load recent images." },
          { status: 500 }
        );
      }

      const images = (rows ?? []).map((r) => {
        const blob =
          r.findings &&
          typeof r.findings === "object" &&
          !Array.isArray(r.findings)
            ? (r.findings as Record<string, unknown>)
            : {};
        return {
          auditId: r.id,
          title: String(blob.title ?? r.target_url ?? "Image"),
          imageType: String(blob.imageType ?? "image"),
          verified: Boolean(blob.verified),
          createdAt: r.created_at,
        };
      });

      return NextResponse.json({ images });
    }

    const { data, error } = await db
      .from("accessibility_audits")
      .select("id, target_url, findings, created_at")
      .eq("id", auditId)
      .eq("auth0_sub", auth0Sub)
      .eq("audit_type", "image")
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(
        { error: "Saved image analysis not found." },
        { status: 404 }
      );
    }

    const blob =
      data.findings &&
      typeof data.findings === "object" &&
      !Array.isArray(data.findings)
        ? (data.findings as Record<string, unknown>)
        : {};

    return NextResponse.json({
      auditId: data.id,
      title: String(blob.title ?? data.target_url ?? "Image"),
      sourceFileName: String(blob.sourceFileName ?? ""),
      imageType: String(blob.imageType ?? "other"),
      imageCategory: String(blob.imageCategory ?? "other"),
      isDecorative: Boolean(blob.isDecorative),
      altText: String(blob.altText ?? ""),
      longDescription: String(blob.longDescription ?? ""),
      extractedVisibleText: String(blob.extractedVisibleText ?? ""),
      structuredRows: Array.isArray(blob.structuredRows) ? blob.structuredRows : [],
      uncertainties: Array.isArray(blob.uncertainties) ? blob.uncertainties : [],
      hasArrowsWithShapeOrDirection: Boolean(blob.hasArrowsWithShapeOrDirection),
      usesColorAloneForMeaning: Boolean(blob.usesColorAloneForMeaning),
      verifiedChartData: blob.verifiedChartData ?? null,
      remediationPlan: blob.remediationPlan ?? null,
      wcagAssessments: Array.isArray(blob.wcagAssessments) ? blob.wcagAssessments : [],
      evidenceVerification: blob.evidenceVerification ?? null,
      accessibilityNotes: Array.isArray(blob.accessibilityNotes)
        ? blob.accessibilityNotes
        : [],
      missingComplianceItems: Array.isArray(blob.missingComplianceItems)
        ? blob.missingComplianceItems
        : [],
      wcagCitation: blob.wcagCitation ?? null,
      originalDataUrl: blob.originalDataUrl ?? null,
      supplementaryDataUrl: blob.supplementaryDataUrl ?? null,
      afterVerification: blob.afterVerification ?? null,
      verified: Boolean(blob.verified),
      createdAt: data.created_at,
    });
  } catch (err) {
    console.error("[image-accessibility] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load saved image." },
      { status: 500 }
    );
  }
}
