"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  FileUploaderDropContainer,
  FileUploaderItem,
  TextArea,
  TextInput,
  Button,
  Tile,
  Tag,
  InlineNotification,
  InlineLoading,
  CodeSnippet,
  Checkbox,
} from "@carbon/react";
import {
  Image as ImageIcon,
  Renew,
  Download,
  CheckmarkFilled,
  Launch,
  Add,
  TrashCan,
} from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";
import {
  DEFAULT_REMEDIATION_CHECKBOXES,
  type EvidenceBasedVerification,
  type ImageCategory,
  type RemediationCheckboxes,
  type RemediationRoutePlan,
  type VerificationStatusValue,
  type VerifiedChartData,
  type WcagCriterionAssessment,
} from "@/lib/image-remediation/types";

async function readJsonSafe(
  res: Response,
  fallbackError: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const raw = await res.text();
  let data: Record<string, unknown> | null = null;
  if (raw) {
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const errMsg =
      data && typeof data.error === "string" && data.error.trim()
        ? data.error
        : raw.trim()
          ? `${fallbackError} (HTTP ${res.status}): ${raw.trim().slice(0, 140)}`
          : `${fallbackError} (HTTP ${res.status})`;
    throw new Error(errMsg);
  }
  if (!data) {
    throw new Error(fallbackError);
  }
  return data;
}

async function compactDataUrl(
  dataUrl: string | null | undefined,
  maxChars = 1_300_000
): Promise<string | null> {
  if (!dataUrl) return null;
  if (dataUrl.length <= maxChars || typeof window === "undefined") {
    return dataUrl;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = dataUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 600) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const q85 = canvas.toDataURL("image/jpeg", 0.85);
    if (q85.length <= maxChars) return q85;
    return canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    return dataUrl;
  }
}

function statusTagType(
  status: VerificationStatusValue
): "green" | "red" | "warm-gray" | "cool-gray" | "purple" {
  switch (status) {
    case "Passed":
      return "green";
    case "Failed":
      return "red";
    case "Human Review Required":
      return "warm-gray";
    case "Pending Verification":
      return "purple";
    default:
      return "cool-gray";
  }
}

interface RecentImageItem {
  auditId: string;
  title: string;
  imageType: string;
  verified: boolean;
  createdAt: string;
}

interface WcagCitation {
  criterionNumber: string;
  title: string;
  officialSourceUrl: string;
  sectionAnchor: string;
  verified: boolean;
}

function escapeAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildLiveHtmlSnippet(
  fileName: string,
  altText: string,
  longDescription: string,
  isDecorative: boolean
): string {
  const safeFile = escapeAttr(fileName || "image.png");
  if (isDecorative) {
    return `<img src="${safeFile}" alt="" aria-hidden="true" />`;
  }
  const safeAlt = escapeAttr(altText.trim());
  if (longDescription.trim()) {
    return `<figure>\n  <img src="${safeFile}" alt="${safeAlt}" aria-describedby="img-long-desc" />\n  <figcaption id="img-long-desc">${escapeAttr(longDescription.trim())}</figcaption>\n</figure>`;
  }
  return `<img src="${safeFile}" alt="${safeAlt}" />`;
}

function ImageAccessibilityContent() {
  const searchParams = useSearchParams();
  const initialAuditId = searchParams.get("auditId");

  const [auditId, setAuditId] = useState<string | null>(initialAuditId);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [contextHint, setContextHint] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [sourceFileName, setSourceFileName] = useState<string>("image.png");
  const [imageType, setImageType] = useState<string>("other");
  const [imageCategory, setImageCategory] = useState<ImageCategory>("other");
  const [remediationPlan, setRemediationPlan] = useState<RemediationRoutePlan | null>(null);
  const [uncertainties, setUncertainties] = useState<string[]>([]);
  const [hasArrowsWithShapeOrDirection, setHasArrowsWithShapeOrDirection] = useState<boolean>(false);
  const [usesColorAloneForMeaning, setUsesColorAloneForMeaning] = useState<boolean>(false);
  const [verifiedChartData, setVerifiedChartData] = useState<VerifiedChartData | null>(null);
  const [wcagAssessments, setWcagAssessments] = useState<WcagCriterionAssessment[]>([]);
  const [evidenceVerification, setEvidenceVerification] = useState<EvidenceBasedVerification | null>(null);
  const [remediationCheckboxes, setRemediationCheckboxes] = useState<RemediationCheckboxes>({
    ...DEFAULT_REMEDIATION_CHECKBOXES,
  });
  const [isDecorative, setIsDecorative] = useState<boolean>(false);
  const [altText, setAltText] = useState<string>("");
  const [longDescription, setLongDescription] = useState<string>("");
  const [extractedVisibleText, setExtractedVisibleText] = useState<string>("");
  const [structuredRows, setStructuredRows] = useState<string[][]>([]);
  const [accessibilityNotes, setAccessibilityNotes] = useState<string[]>([]);
  const [missingComplianceItems, setMissingComplianceItems] = useState<string[]>([]);
  const [wcagCitation, setWcagCitation] = useState<WcagCitation | null>(null);
  const [originalDataUrl, setOriginalDataUrl] = useState<string | null>(null);
  const [supplementaryDataUrl, setSupplementaryDataUrl] = useState<string | null>(
    null
  );
  const [afterVerification, setAfterVerification] = useState<{
    compliant: boolean;
    summary: string;
  } | null>(null);
  const [verified, setVerified] = useState<boolean>(false);
  const [zoomedImage, setZoomedImage] = useState<{
    src: string;
    label: string;
    alt: string;
  } | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);

  const [loading, setLoading] = useState<boolean>(false);
  const [imageStageIndex, setImageStageIndex] = useState<number>(0);
  const [loadingSaved, setLoadingSaved] = useState<boolean>(false);
  const [generatingVisual, setGeneratingVisual] = useState<boolean>(false);
  const [visualStageIndex, setVisualStageIndex] = useState<number>(0);

  const imageAnalysisStages = [
    "Reading uploaded image...",
    "Extracting visible text, dates, and numbers (OCR)...",
    "Generating WCAG 1.1.1 alt text and detailed description...",
    "Structuring key details and checking contrast compliance...",
    "Finalizing accessible image analysis...",
  ];

  const visualGenStages = [
    "Designing high-contrast accessible layout...",
    "Rendering legible text, badges, and data elements...",
    "Verifying WCAG 2.2 AA & 1.4.11 visual contrast...",
    "Finalizing accessible visual...",
  ];

  useEffect(() => {
    if (!loading) return;
    const id = window.setInterval(() => {
      setImageStageIndex((prev) =>
        prev < imageAnalysisStages.length - 1 ? prev + 1 : prev
      );
    }, 2400);
    return () => window.clearInterval(id);
  }, [loading, imageAnalysisStages.length]);

  useEffect(() => {
    if (!generatingVisual) return;
    const id = window.setInterval(() => {
      setVisualStageIndex((prev) =>
        prev < visualGenStages.length - 1 ? prev + 1 : prev
      );
    }, 2800);
    return () => window.clearInterval(id);
  }, [generatingVisual, visualGenStages.length]);
  const [imageEditPrompt, setImageEditPrompt] = useState<string>("");
  const [activeEditorTab, setActiveEditorTab] = useState<"alt" | "html">("alt");
  const [saving, setSaving] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<
    "html" | "png" | "jpeg" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [recentImages, setRecentImages] = useState<RecentImageItem[]>([]);
  const closeModalBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastFocusedBeforeModalRef = useRef<HTMLElement | null>(null);

  const hasResult = Boolean(
    altText || longDescription || extractedVisibleText
  );

  const loadRecentList = useCallback(() => {
    fetch("/api/accessibility/image")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.images)) {
          setRecentImages(data.images);
        }
      })
      .catch(() => {});
  }, []);

  const loadSavedImage = useCallback((id: string) => {
    setLoadingSaved(true);
    setError(null);
    setSaveMessage(null);
    fetch(`/api/accessibility/image?auditId=${encodeURIComponent(id)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load saved image.");
        return data;
      })
      .then((data) => {
        setAuditId(data.auditId || id);
        setTitle(data.title || "Uploaded Image");
        setSourceFileName(data.sourceFileName || "image.png");
        setImageType(data.imageType || "other");
        setImageCategory((data.imageCategory as ImageCategory) || "other");
        setRemediationPlan(data.remediationPlan || null);
        setUncertainties(Array.isArray(data.uncertainties) ? data.uncertainties : []);
        setHasArrowsWithShapeOrDirection(Boolean(data.hasArrowsWithShapeOrDirection));
        setUsesColorAloneForMeaning(Boolean(data.usesColorAloneForMeaning));
        setVerifiedChartData(data.verifiedChartData || null);
        setWcagAssessments(Array.isArray(data.wcagAssessments) ? data.wcagAssessments : []);
        setEvidenceVerification(data.evidenceVerification || null);
        setIsDecorative(Boolean(data.isDecorative));
        setAltText(data.altText || "");
        setLongDescription(data.longDescription || "");
        setExtractedVisibleText(data.extractedVisibleText || "");
        setStructuredRows(
          Array.isArray(data.structuredRows) ? data.structuredRows : []
        );
        setAccessibilityNotes(
          Array.isArray(data.accessibilityNotes) ? data.accessibilityNotes : []
        );
        setMissingComplianceItems(
          Array.isArray(data.missingComplianceItems)
            ? data.missingComplianceItems
            : []
        );
        setWcagCitation(data.wcagCitation || null);
        setOriginalDataUrl(data.originalDataUrl || null);
        setSupplementaryDataUrl(data.supplementaryDataUrl || null);
        setAfterVerification(data.afterVerification || null);
        setVerified(Boolean(data.verified));
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Failed to load saved image."
        );
      })
      .finally(() => setLoadingSaved(false));
  }, []);

  useEffect(() => {
    loadRecentList();
    if (initialAuditId) {
      loadSavedImage(initialAuditId);
    }
  }, [initialAuditId, loadRecentList, loadSavedImage]);

  useEffect(() => {
    if (!zoomedImage) {
      if (lastFocusedBeforeModalRef.current) {
        lastFocusedBeforeModalRef.current.focus();
        lastFocusedBeforeModalRef.current = null;
      }
      return;
    }
    lastFocusedBeforeModalRef.current = document.activeElement as HTMLElement | null;
    closeModalBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoomedImage(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomedImage]);

  const optimizeImageForApi = (file: File): Promise<{ file: File; dataUrl: string }> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const rawDataUrl = String(reader.result || "");
        const img = new window.Image();
        img.onload = () => {
          const maxDim = 2048;
          const needsResize =
            img.naturalWidth > maxDim ||
            img.naturalHeight > maxDim ||
            file.size > 3_000_000;
          if (!needsResize) {
            resolve({ file, dataUrl: rawDataUrl });
            return;
          }
          const scale = Math.min(
            1,
            maxDim / Math.max(img.naturalWidth, img.naturalHeight)
          );
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve({ file, dataUrl: rawDataUrl });
            return;
          }
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const outMime =
            file.type === "image/png" && rawDataUrl.length < 1_800_000
              ? "image/png"
              : "image/jpeg";
          const outUrl = canvas.toDataURL(outMime, 0.9);
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                resolve({ file, dataUrl: rawDataUrl });
                return;
              }
              const nextFile = new File([blob], file.name, { type: outMime });
              resolve({ file: nextFile, dataUrl: outUrl });
            },
            outMime,
            0.9
          );
        };
        img.onerror = () => resolve({ file, dataUrl: rawDataUrl });
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleAddFiles = async (
    _: React.SyntheticEvent<HTMLElement>,
    { addedFiles }: { addedFiles: File[] }
  ) => {
    if (addedFiles && addedFiles.length > 0) {
      const file = addedFiles[0];
      const isPngOrJpeg =
        /^image\/(png|jpeg|jpg)$/i.test(file.type) ||
        /\.(png|jpe?g)$/i.test(file.name);
      if (!isPngOrJpeg) {
        setError("Unsupported file type. Please upload a PNG or JPEG image.");
        return;
      }
      setError(null);
      setSaveMessage(null);
      const optimized = await optimizeImageForApi(file);
      setSelectedFile(optimized.file);
      setOriginalDataUrl(optimized.dataUrl);
    }
  };

  const handleStartOver = () => {
    setAuditId(null);
    setSelectedFile(null);
    setContextHint("");
    setTitle("");
    setSourceFileName("image.png");
    setImageType("other");
    setImageCategory("other");
    setRemediationPlan(null);
    setUncertainties([]);
    setHasArrowsWithShapeOrDirection(false);
    setUsesColorAloneForMeaning(false);
    setVerifiedChartData(null);
    setWcagAssessments([]);
    setEvidenceVerification(null);
    setIsDecorative(false);
    setAltText("");
    setLongDescription("");
    setExtractedVisibleText("");
    setStructuredRows([]);
    setAccessibilityNotes([]);
    setMissingComplianceItems([]);
    setWcagCitation(null);
    setOriginalDataUrl(null);
    setSupplementaryDataUrl(null);
    setAfterVerification(null);
    setVerified(false);
    setError(null);
    setSaveMessage(null);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/accessibility/image");
    }
  };

  const invalidateVerification = () => {
    if (verified) setVerified(false);
    if (saveMessage) setSaveMessage(null);
  };

  const generateVisualWithSunburst = async (params: {
    targetAuditId?: string | null;
    description: string;
    altText: string;
    imageType: string;
    imageCategory?: ImageCategory;
    originalDataUrl: string | null;
    extractedVisibleText: string;
    missingComplianceItems: string[];
  }) => {
    setVisualStageIndex(0);
    setGeneratingVisual(true);
    setError(null);
    try {
      const compactOriginal = await compactDataUrl(params.originalDataUrl, 2_200_000);
      const res = await fetch("/api/accessibility/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_visual",
          auditId: params.targetAuditId !== undefined ? params.targetAuditId : auditId,
          description: params.description,
          altText: params.altText,
          imageType: params.imageType,
          imageCategory: params.imageCategory ?? imageCategory,
          isDecorative,
          hasArrowsWithShapeOrDirection,
          usesColorAloneForMeaning,
          verifiedChartData,
          uncertainties,
          structuredRows,
          remediationCheckboxes,
          originalDataUrl: compactOriginal,
          extractedVisibleText: params.extractedVisibleText,
          missingComplianceItems: params.missingComplianceItems,
        }),
      });
      const data = await readJsonSafe(
        res,
        "Failed to generate supplementary visual."
      );
      setSupplementaryDataUrl(data.supplementaryDataUrl || null);
      setAfterVerification(data.afterVerification || null);
      if (data.remediationPlan) setRemediationPlan(data.remediationPlan);
      if (data.evidenceVerification) setEvidenceVerification(data.evidenceVerification);
      if (Array.isArray(data.wcagAssessments)) setWcagAssessments(data.wcagAssessments);
      invalidateVerification();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate supplementary visual."
      );
    } finally {
      setGeneratingVisual(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedFile) return;

    setImageStageIndex(0);
    setLoading(true);
    setError(null);
    setSaveMessage(null);
    setVerified(false);
    setSupplementaryDataUrl(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (contextHint.trim()) {
        formData.append("context", contextHint.trim());
      }
      formData.append("remediationCheckboxes", JSON.stringify(remediationCheckboxes));

      const res = await fetch("/api/accessibility/image", {
        method: "POST",
        body: formData,
      });
      const data = await readJsonSafe(res, "Failed to analyze image.");

      const nextAlt = data.altText || "";
      const nextDesc = data.longDescription || "";
      const nextType = data.imageType || "other";
      const nextExtracted = data.extractedVisibleText || "";
      const nextMissing = Array.isArray(data.missingComplianceItems)
        ? data.missingComplianceItems
        : [];

      setAuditId(data.auditId || null);
      setTitle(data.title || selectedFile.name.replace(/\.[^/.]+$/, ""));
      setSourceFileName(data.sourceFileName || selectedFile.name);
      setImageType(nextType);
      setImageCategory((data.imageCategory as ImageCategory) || "other");
      setRemediationPlan(data.remediationPlan || null);
      setUncertainties(Array.isArray(data.uncertainties) ? data.uncertainties : []);
      setHasArrowsWithShapeOrDirection(Boolean(data.hasArrowsWithShapeOrDirection));
      setUsesColorAloneForMeaning(Boolean(data.usesColorAloneForMeaning));
      setVerifiedChartData(data.verifiedChartData || null);
      setWcagAssessments(Array.isArray(data.wcagAssessments) ? data.wcagAssessments : []);
      setEvidenceVerification(data.evidenceVerification || null);
      setAfterVerification(data.afterVerification || null);
      setSupplementaryDataUrl(data.supplementaryDataUrl || null);
      setIsDecorative(Boolean(data.isDecorative));
      setAltText(nextAlt);
      setLongDescription(nextDesc);
      setExtractedVisibleText(nextExtracted);
      setStructuredRows(
        Array.isArray(data.structuredRows) ? data.structuredRows : []
      );
      setAccessibilityNotes(
        Array.isArray(data.accessibilityNotes) ? data.accessibilityNotes : []
      );
      setMissingComplianceItems(nextMissing);
      setWcagCitation(data.wcagCitation || null);
      if (data.originalDataUrl) {
        setOriginalDataUrl(data.originalDataUrl);
      }
      loadRecentList();
      setLoading(false);

      // Automatically generate accessible After image when highContrastVisual checkbox is selected
      if (!data.isDecorative && remediationCheckboxes.highContrastVisual && (nextDesc || nextAlt)) {
        void generateVisualWithSunburst({
          targetAuditId: data.auditId || null,
          description: nextDesc || nextAlt,
          altText: nextAlt,
          imageType: nextType,
          imageCategory: (data.imageCategory as ImageCategory) || "other",
          originalDataUrl: data.originalDataUrl || originalDataUrl || null,
          extractedVisibleText: nextExtracted,
          missingComplianceItems: nextMissing,
        });
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to analyze image."
      );
      setLoading(false);
    }
  };

  const handleGenerateSupplementaryVisual = async () => {
    await generateVisualWithSunburst({
      description: longDescription || altText,
      altText,
      imageType,
      originalDataUrl,
      extractedVisibleText,
      missingComplianceItems,
    });
  };

  const handleRemoveSupplementaryVisual = () => {
    setSupplementaryDataUrl(null);
    setAfterVerification(null);
    setImageEditPrompt("");
    invalidateVerification();
    if (auditId) {
      void fetch("/api/accessibility/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          auditId,
          title,
          altText,
          longDescription,
          extractedVisibleText,
          structuredRows,
          isDecorative,
          verified: false,
          supplementaryDataUrl: null,
          afterVerification: null,
        }),
      }).catch(() => {});
    }
  };

  const handleApplyImageEdit = async () => {
    const instruction = imageEditPrompt.trim();
    if (!instruction) return;
    setVisualStageIndex(0);
    setGeneratingVisual(true);
    setError(null);
    try {
      const [compactOriginal, compactCurrent] = await Promise.all([
        compactDataUrl(originalDataUrl, 1_300_000),
        compactDataUrl(supplementaryDataUrl || originalDataUrl, 1_300_000),
      ]);
      const res = await fetch("/api/accessibility/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_visual",
          auditId,
          editInstruction: instruction,
          originalDataUrl: compactOriginal,
          currentImageDataUrl: compactCurrent,
          description: longDescription || altText,
          altText,
          imageType,
          imageCategory,
          isDecorative,
          hasArrowsWithShapeOrDirection,
          usesColorAloneForMeaning,
          verifiedChartData,
          uncertainties,
          structuredRows,
          remediationCheckboxes,
          extractedVisibleText,
        }),
      });
      const data = await readJsonSafe(res, "Failed to apply image edit.");
      setSupplementaryDataUrl(data.supplementaryDataUrl || null);
      setAfterVerification(data.afterVerification || null);
      if (data.remediationPlan) setRemediationPlan(data.remediationPlan);
      if (data.evidenceVerification) setEvidenceVerification(data.evidenceVerification);
      if (Array.isArray(data.wcagAssessments)) setWcagAssessments(data.wcagAssessments);
      setImageEditPrompt("");
      invalidateVerification();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to apply image edit."
      );
    } finally {
      setGeneratingVisual(false);
    }
  };

  const handleSaveEdits = async (nextVerified?: boolean) => {
    const finalVerified =
      typeof nextVerified === "boolean" ? nextVerified : verified;
    setSaving(true);
    setError(null);
    setSaveMessage(null);

    try {
      const compactSupp = await compactDataUrl(supplementaryDataUrl, 2_200_000);
      const res = await fetch("/api/accessibility/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          auditId,
          title,
          altText,
          longDescription,
          extractedVisibleText,
          structuredRows,
          isDecorative,
          verified: finalVerified,
          supplementaryDataUrl: compactSupp,
          afterVerification,
        }),
      });
      await readJsonSafe(res, "Failed to save edits.");
      setSaveMessage(
        finalVerified
          ? "Saved and marked as Human Verified."
          : "Edits saved to your Dashboard."
      );
      loadRecentList();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save edits.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportHtml = async () => {
    setExportingFormat("html");
    setError(null);
    try {
      const [compactOriginal, compactSupp] = await Promise.all([
        compactDataUrl(originalDataUrl, 1_300_000),
        compactDataUrl(supplementaryDataUrl, 1_300_000),
      ]);
      const res = await fetch("/api/accessibility/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export",
          format: "html",
          auditId,
          title: title || "Accessible Image",
          altText,
          longDescription,
          extractedVisibleText,
          structuredRows,
          isDecorative,
          verified,
          originalDataUrl: compactOriginal,
          supplementaryDataUrl: compactSupp,
        }),
      });
      const data = await readJsonSafe(res, "Failed to export.");

      const binary = atob(data.fileBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = data.downloadFileName || "accessible-image.html";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to export.");
    } finally {
      setExportingFormat(null);
    }
  };

  const handleDownloadImage = async (fmt: "png" | "jpeg") => {
    const src = supplementaryDataUrl || originalDataUrl;
    if (!src) {
      setError("No image available to download.");
      return;
    }
    setExportingFormat(fmt);
    setError(null);
    try {
      const compactTarget = await compactDataUrl(src, 2_200_000);
      const res = await fetch("/api/accessibility/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export",
          format: fmt,
          auditId,
          title: title || "Accessible Image",
          altText,
          longDescription,
          isDecorative,
          originalDataUrl: supplementaryDataUrl ? null : compactTarget,
          supplementaryDataUrl: supplementaryDataUrl ? compactTarget : null,
        }),
      });
      const data = await readJsonSafe(res, "Failed to export image.");

      const binary = atob(data.fileBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download =
        data.downloadFileName ||
        `accessible-image.${fmt === "jpeg" ? "jpg" : "png"}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to download image.");
    } finally {
      setExportingFormat(null);
    }
  };

  const updateCell = (rIdx: number, cIdx: number, val: string) => {
    setStructuredRows((prev) =>
      prev.map((row, ri) =>
        ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row
      )
    );
    invalidateVerification();
  };

  const liveSnippet = buildLiveHtmlSnippet(
    sourceFileName,
    altText,
    longDescription,
    isDecorative
  );

  return (
    <PageShell
      title="Image Accessibility"
      description="Upload educational flyers, charts, diagrams, or photographs to extract visible text, generate WCAG-compliant alt text and detailed descriptions, optionally create supplementary visuals, and export editable accessible output."
      badge="Alt Text & Vision"
      badgeVariant="blue"
    >
      <div className="flex flex-col gap-6">
        <div className="grid items-stretch gap-6 lg:grid-cols-3">
          <div className="flex flex-col lg:col-span-2">
            <Card title="Upload Image" className="h-full">
              <form className="flex flex-col justify-between gap-5 h-full" onSubmit={handleAnalyze}>
                <div>
                  <p className="text-sm font-medium text-[#161616] mb-2">
                    1. Choose an image (PNG or JPEG — up to 5 MB)
                  </p>
                  <div
                    style={{
                      border: "2px dashed #0f62fe",
                      backgroundColor: "#f4f4f4",
                      padding: "1rem",
                    }}
                  >
                    <FileUploaderDropContainer
                      accept={[".png", ".jpg", ".jpeg", "image/png", "image/jpeg"]}
                      labelText="Drop your PNG or JPEG image here, or click to choose from your computer"
                      multiple={false}
                      onAddFiles={handleAddFiles}
                    />
                  </div>

                  {selectedFile && (
                    <div className="mt-3">
                      <FileUploaderItem
                        name={selectedFile.name}
                        status="edit"
                        size="lg"
                        onDelete={() => setSelectedFile(null)}
                      />
                    </div>
                  )}
                </div>

                <TextArea
                  id="image-context"
                  labelText="2. Page or Section Context (optional)"
                  placeholder="Describe where this image appears (e.g., 'Fall enrollment bar chart in Admissions brochure') to make alt text more accurate..."
                  rows={3}
                  value={contextHint}
                  onChange={(e) => setContextHint(e.target.value)}
                  disabled={loading}
                />

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="submit"
                    kind="primary"
                    size="lg"
                    renderIcon={ImageIcon}
                    disabled={!selectedFile || loading}
                  >
                    {loading ? "Analyzing Image..." : "Generate Alt Text"}
                  </Button>
                  {(selectedFile || hasResult || error) && (
                    <Button
                      type="button"
                      kind="ghost"
                      size="lg"
                      renderIcon={Renew}
                      disabled={loading}
                      onClick={handleStartOver}
                    >
                      Start Over
                    </Button>
                  )}
                  {loading && (
                    <div className="flex flex-col gap-0.5" aria-live="polite">
                      <InlineLoading
                        description={
                          imageAnalysisStages[
                            Math.min(imageStageIndex, imageAnalysisStages.length - 1)
                          ]
                        }
                      />
                      <p className="pl-7 text-xs text-[#525252]">
                        Step {Math.min(imageStageIndex + 1, imageAnalysisStages.length)} of{" "}
                        {imageAnalysisStages.length}
                      </p>
                    </div>
                  )}
                </div>
              </form>
            </Card>
          </div>

          <aside className="flex flex-col gap-4">
            <Card title="Output Includes">
              <ul className="mt-1 flex flex-col gap-1.5">
                {[
                  "Concise screen-reader alt text (<125 chars)",
                  "Detailed plain-language description",
                  "OCR extraction of dates, names & numbers",
                  "Structured table for charts & flyers",
                  "Optional high-contrast accessible visual",
                  "Copy-ready HTML snippet, HTML, PNG & JPEG export",
                ].map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-xs leading-relaxed text-[#525252]"
                  >
                    <CheckmarkFilled
                      size={15}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-[#198038]"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card title="Recent Images" className="flex-1">
              {recentImages.length === 0 ? (
                <p className="text-xs text-[#525252]">
                  Processed images are saved here and on your Dashboard.
                </p>
              ) : (
                <div className="max-h-[120px] overflow-y-auto flex flex-col divide-y divide-[#e0e0e0] border border-[#e0e0e0]">
                  {recentImages.map((img) => {
                    const isActive = img.auditId === auditId;
                    return (
                      <button
                        key={img.auditId}
                        type="button"
                        onClick={() => loadSavedImage(img.auditId)}
                        className={`flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition cursor-pointer ${
                          isActive
                            ? "bg-[#edf5ff] font-semibold text-[#0f62fe]"
                            : "bg-[#ffffff] text-[#161616] hover:bg-[#f4f4f4]"
                        }`}
                      >
                        <span className="truncate">{img.title}</span>
                        <span className="shrink-0 rounded bg-[#e8eef7] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#0043ce]">
                          {img.imageType}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </aside>
        </div>

        {error && (
          <InlineNotification
            kind="error"
            title="Error:"
            subtitle={error}
            lowContrast
            onCloseButtonClick={() => setError(null)}
          />
        )}

        {loadingSaved && (
          <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-6">
            <InlineLoading description="Loading saved image analysis..." />
          </Tile>
        )}

        {!hasResult && !loading && !loadingSaved && (
          <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#161616]">
                Accessible Image Workspace
              </h2>
              <Tag type="cool-gray" size="sm">
                Waiting for Image
              </Tag>
            </div>
            <div className="mt-4">
              <InlineNotification
                kind="info"
                title="Nothing analyzed yet:"
                subtitle="Upload an image above and click Generate Alt Text to extract visible text, edit descriptions, and export."
                lowContrast
                hideCloseButton
              />
            </div>
          </Tile>
        )}

        {/* Editable Results Workspace */}
        {hasResult && (
          <div className="flex flex-col gap-6">
            <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-6">
              <div
                className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e0e0e0]"
                style={{ paddingBottom: "1rem", marginBottom: "1.25rem" }}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-semibold text-[#161616]">
                    Edit &amp; Verify Image Accessibility
                  </h2>
                  <Tag type="blue" size="sm">
                    Type: {imageType}
                  </Tag>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    kind="tertiary"
                    size="sm"
                    disabled={saving}
                    onClick={() => handleSaveEdits()}
                  >
                    {saving ? "Saving..." : "Save Edits"}
                  </Button>
                  <Button
                    kind="primary"
                    size="sm"
                    renderIcon={Download}
                    disabled={exportingFormat !== null}
                    onClick={handleExportHtml}
                  >
                    {exportingFormat === "html"
                      ? "Exporting..."
                      : "Download HTML"}
                  </Button>
                  <Button
                    kind="secondary"
                    size="sm"
                    renderIcon={Download}
                    disabled={
                      exportingFormat !== null ||
                      (!supplementaryDataUrl && !originalDataUrl)
                    }
                    onClick={() => void handleDownloadImage("png")}
                  >
                    {exportingFormat === "png" ? "Exporting..." : "Download PNG"}
                  </Button>
                  <Button
                    kind="secondary"
                    size="sm"
                    renderIcon={Download}
                    disabled={
                      exportingFormat !== null ||
                      (!supplementaryDataUrl && !originalDataUrl)
                    }
                    onClick={() => void handleDownloadImage("jpeg")}
                  >
                    {exportingFormat === "jpeg" ? "Exporting..." : "Download JPEG"}
                  </Button>
                </div>
              </div>

              {saveMessage && (
                <div className="mt-4">
                  <InlineNotification
                    kind="success"
                    title="Saved:"
                    subtitle={saveMessage}
                    lowContrast
                    onCloseButtonClick={() => setSaveMessage(null)}
                  />
                </div>
              )}

                {/* Before & After Side-by-Side Image & Accessible Comparison */}
                <div
                  className="grid grid-cols-1 md:grid-cols-2 gap-4 border border-[#e0e0e0] bg-[#f4f4f4]"
                  style={{ marginTop: "1.25rem", padding: "1.25rem" }}
                >
                  {/* Left: Before (Original Image) + What Was Missing */}
                  <div className="min-w-0 bg-white border border-[#e0e0e0] p-4 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[#525252]">
                        Before (Original Image)
                      </span>
                      <Tag type="red" size="sm">
                        Inaccessible
                      </Tag>
                    </div>
                    {originalDataUrl ? (
                      <button
                        type="button"
                        aria-label={`Zoom in on original uploaded image: ${title || sourceFileName}`}
                        onClick={() => {
                          setZoomScale(1);
                          setZoomedImage({
                            src: originalDataUrl,
                            label: "Before — Original Uploaded Image",
                            alt: isDecorative ? "" : altText || title,
                          });
                        }}
                        className="group relative w-full cursor-zoom-in border border-[#e0e0e0] bg-[#fafafa] overflow-hidden focus:outline-2 focus:outline-[#0f62fe]"
                        title="Click to zoom in"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={originalDataUrl}
                          alt=""
                          className="w-full h-auto max-h-[280px] object-contain mx-auto transition group-hover:opacity-90"
                        />
                        <span
                          aria-hidden="true"
                          className="block bg-[#f4f4f4] border-t border-[#e0e0e0] py-1 text-[11px] font-medium text-[#0f62fe]"
                        >
                          Click image to zoom in
                        </span>
                      </button>
                    ) : (
                      <p className="text-xs text-[#6f6f6f] py-8 text-center">
                        Original preview not stored for large files.
                      </p>
                    )}

                    {/* What Was Missing */}
                    <div className="border-t border-[#e0e0e0] pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#da1e28] mb-2">
                        What Was Missing (WCAG Compliance Analysis)
                      </p>
                      {missingComplianceItems.length > 0 ? (
                        <ul className="list-disc pl-4 space-y-1.5 text-xs text-[#393939]">
                          {missingComplianceItems.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <ul className="list-disc pl-4 space-y-1.5 text-xs text-[#393939]">
                          <li>
                            <strong>WCAG 1.1.1 (No alt text):</strong> Screen readers only announce the raw filename ({sourceFileName}).
                          </li>
                          <li>
                            <strong>WCAG 1.4.5 (Text locked in pixels):</strong> Visible text, dates, names, and numbers could not be selected or read by assistive tech.
                          </li>
                          <li>
                            <strong>WCAG 1.4.3 / 1.4.6 (Visual contrast &amp; layout):</strong> Lacks a high-contrast, low-vision-friendly companion layout.
                          </li>
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* Right: After (Accessible Visual & Text) + What Was Added */}
                  <div className="min-w-0 bg-white border border-[#0f62fe] p-4 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[#0f62fe]">
                        After (Accessible Visual &amp; Text)
                      </span>
                      <Tag type="green" size="sm">
                        WCAG 1.1.1 Ready
                      </Tag>
                    </div>

                    {supplementaryDataUrl ? (
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          aria-label={`Zoom in on accessible visual: ${altText || title || "Supplementary accessible visual"}`}
                          onClick={() => {
                            setZoomScale(1);
                            setZoomedImage({
                              src: supplementaryDataUrl,
                              label: "After — Accessible Visual",
                              alt: altText || "Accessible visual",
                            });
                          }}
                          className="group relative w-full cursor-zoom-in border border-[#e0e0e0] bg-[#fafafa] overflow-hidden focus:outline-2 focus:outline-[#0f62fe]"
                          title="Click to zoom in"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={supplementaryDataUrl}
                            alt={isDecorative ? "" : altText || "Supplementary accessible visual"}
                            className="w-full h-auto max-h-[280px] object-contain mx-auto transition group-hover:opacity-90"
                          />
                          <span
                            aria-hidden="true"
                            className="block bg-[#edf5ff] border-t border-[#d0e2ff] py-1 text-[11px] font-medium text-[#0f62fe]"
                          >
                            Click image to zoom in
                          </span>
                        </button>
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <Button
                            kind="ghost"
                            size="sm"
                            renderIcon={Renew}
                            disabled={generatingVisual || (!altText && !longDescription)}
                            onClick={handleGenerateSupplementaryVisual}
                          >
                            {generatingVisual ? "Regenerating..." : "Regenerate Visual"}
                          </Button>
                          <Button
                            kind="danger--ghost"
                            size="sm"
                            renderIcon={TrashCan}
                            disabled={generatingVisual}
                            onClick={handleRemoveSupplementaryVisual}
                          >
                            Remove Image
                          </Button>
                        </div>
                        {generatingVisual && (
                          <div className="flex flex-col gap-0.5 border border-[#d0e2ff] bg-[#edf5ff] px-3 py-2" aria-live="polite">
                            <InlineLoading
                              description={
                                visualGenStages[
                                  Math.min(visualStageIndex, visualGenStages.length - 1)
                                ]
                              }
                            />
                            <p className="pl-7 text-xs text-[#525252]">
                              Step {Math.min(visualStageIndex + 1, visualGenStages.length)} of{" "}
                              {visualGenStages.length}
                            </p>
                          </div>
                        )}
                        {afterVerification && (
                          <div className="border border-[#e0e0e0] bg-[#f8f9fb] px-3 py-2 text-xs text-[#393939]">
                            <strong>Description:</strong> {afterVerification.summary}
                          </div>
                        )}
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            aria-label="Regenerate After image with compliance fix prompt"
                            placeholder="Fix compliance with prompt (e.g., 'Make badge 3 dark rust, darken yellow rays')"
                            value={imageEditPrompt}
                            onChange={(e) => setImageEditPrompt(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleApplyImageEdit();
                              }
                            }}
                            disabled={generatingVisual}
                            className="flex-1 border border-[#c6c6c6] bg-white px-2.5 py-1.5 text-xs text-[#161616] placeholder-[#6f6f6f] focus:border-[#0f62fe] focus:outline-none"
                          />
                          <Button
                            kind="secondary"
                            size="sm"
                            disabled={generatingVisual || !imageEditPrompt.trim()}
                            onClick={handleApplyImageEdit}
                          >
                            {generatingVisual ? "Regenerating..." : "Regenerate with Prompt"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="border border-dashed border-[#c6c6c6] bg-[#f8f9fb] p-4 flex flex-col items-center justify-center gap-2 text-center min-h-[160px]">
                        {generatingVisual ? (
                          <div className="flex flex-col items-center gap-1" aria-live="polite">
                            <InlineLoading
                              description={
                                visualGenStages[
                                  Math.min(visualStageIndex, visualGenStages.length - 1)
                                ]
                              }
                            />
                            <p className="text-xs text-[#525252]">
                              Step {Math.min(visualStageIndex + 1, visualGenStages.length)} of{" "}
                              {visualGenStages.length}
                            </p>
                          </div>
                        ) : (
                          <>
                            <p className="text-xs text-[#525252]">
                              Generate a high-contrast accessible visual to compare Before &amp; After side-by-side.
                            </p>
                            <Button
                              kind="tertiary"
                              size="sm"
                              renderIcon={Add}
                              disabled={!altText && !longDescription}
                              onClick={handleGenerateSupplementaryVisual}
                            >
                              Generate Accessible Visual
                            </Button>
                          </>
                        )}
                      </div>
                    )}

                    {/* What Was Added */}
                    <div className="border-t border-[#e0e0e0] pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#198038] mb-2">
                        What Was Added (WCAG Compliance Fixes)
                      </p>
                      <ul className="list-disc pl-4 space-y-1.5 text-xs text-[#161616]">
                        <li>
                          <strong>WCAG 1.1.1 Alt Text:</strong>{" "}
                          {isDecorative
                            ? 'Marked as decorative (alt="") so screen readers skip it.'
                            : altText || "Pending"}
                        </li>
                        {longDescription && (
                          <li>
                            <strong>Plain-Language Description:</strong> Added detailed explanation ({longDescription.length} characters) of layout and content.
                          </li>
                        )}
                        {supplementaryDataUrl && (
                          <li>
                            <strong>WCAG 1.4.3 / 1.4.11 High-Contrast Visual:</strong> Generated a high-contrast, readable companion visual (click above to zoom).
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>
                </div>

                {/* Clean, Plain-Language Tabbed Editor Below Before & After */}
                <div
                  className="border border-[#e0e0e0] bg-white"
                  style={{ marginTop: "1.5rem" }}
                >
                  <div
                    className="border-b border-[#e0e0e0] bg-[#f8f9fb] flex flex-wrap items-center justify-between gap-2"
                    style={{ padding: "0.875rem 1.25rem" }}
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-[#161616]">
                        Edit Accessibility Requirements
                      </h3>
                      <p className="text-xs text-[#525252]">
                        Review or edit the descriptions and website code required for screen readers and WCAG 2.2 AA compliance.
                      </p>
                    </div>
                    <Tag type="blue" size="sm">
                      Required for Compliance
                    </Tag>
                  </div>
                  <div
                    role="tablist"
                    aria-label="Image accessibility editor sections"
                    onKeyDown={(e) => {
                      const tabs: Array<"alt" | "html"> = ["alt", "html"];
                      const idx = tabs.indexOf(activeEditorTab);
                      if (e.key === "ArrowRight") {
                        e.preventDefault();
                        const next = tabs[(idx + 1) % tabs.length];
                        setActiveEditorTab(next);
                        document.getElementById(`tab-${next}`)?.focus();
                      } else if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
                        setActiveEditorTab(prev);
                        document.getElementById(`tab-${prev}`)?.focus();
                      } else if (e.key === "Home") {
                        e.preventDefault();
                        setActiveEditorTab("alt");
                        document.getElementById("tab-alt")?.focus();
                      } else if (e.key === "End") {
                        e.preventDefault();
                        setActiveEditorTab("html");
                        document.getElementById("tab-html")?.focus();
                      }
                    }}
                    className="flex flex-wrap border-b border-[#e0e0e0] bg-[#f4f4f4]"
                  >
                    <button
                      id="tab-alt"
                      type="button"
                      role="tab"
                      aria-selected={activeEditorTab === "alt"}
                      aria-controls="panel-alt"
                      tabIndex={activeEditorTab === "alt" ? 0 : -1}
                      onClick={() => setActiveEditorTab("alt")}
                      className={`px-5 py-3 text-xs font-semibold transition border-b-2 focus:outline-2 focus:outline-[#0f62fe] ${
                        activeEditorTab === "alt"
                          ? "border-[#0f62fe] bg-white text-[#161616]"
                          : "border-transparent text-[#525252] hover:text-[#161616]"
                      }`}
                    >
                      Short &amp; Full Descriptions
                    </button>
                    <button
                      id="tab-html"
                      type="button"
                      role="tab"
                      aria-selected={activeEditorTab === "html"}
                      aria-controls="panel-html"
                      tabIndex={activeEditorTab === "html" ? 0 : -1}
                      onClick={() => setActiveEditorTab("html")}
                      className={`px-5 py-3 text-xs font-semibold transition border-b-2 focus:outline-2 focus:outline-[#0f62fe] ${
                        activeEditorTab === "html"
                          ? "border-[#0f62fe] bg-white text-[#161616]"
                          : "border-transparent text-[#525252] hover:text-[#161616]"
                      }`}
                    >
                      Website Code &amp; Standards
                    </button>
                  </div>

                  <div style={{ padding: "1.25rem" }}>
                    {activeEditorTab === "alt" && (
                      <div
                        id="panel-alt"
                        role="tabpanel"
                        aria-labelledby="tab-alt"
                        tabIndex={0}
                        className="grid gap-5 md:grid-cols-2 focus:outline-none"
                      >
                        <div className="flex flex-col gap-4">
                          <TextInput
                            id="img-title"
                            labelText="Image Name"
                            value={title}
                            onChange={(e) => {
                              setTitle(e.target.value);
                              invalidateVerification();
                            }}
                          />
                          <div>
                            <TextInput
                              id="img-alt-text"
                              labelText={`Short Summary for Screen Readers (${altText.length}/125 characters)`}
                              helperText={
                                isDecorative
                                  ? 'Image is marked decorative: alt="" will be exported so screen readers skip it.'
                                  : "Read aloud by screen readers when someone lands on this image."
                              }
                              value={altText}
                              disabled={isDecorative}
                              onChange={(e) => {
                                setAltText(e.target.value);
                                invalidateVerification();
                              }}
                            />
                          </div>
                        </div>
                        <div>
                          <TextArea
                            id="img-long-desc"
                            labelText="Full Description"
                            helperText="Complete plain-language explanation of everything shown in the image."
                            rows={6}
                            value={longDescription}
                            onChange={(e) => {
                              setLongDescription(e.target.value);
                              invalidateVerification();
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {activeEditorTab === "html" && (
                      <div
                        id="panel-html"
                        role="tabpanel"
                        aria-labelledby="tab-html"
                        tabIndex={0}
                        className="flex flex-col gap-5 focus:outline-none"
                      >
                        <div className="flex flex-col gap-1.5">
                          <p className="text-xs font-semibold text-[#161616]">
                            Website Embed Code (HTML)
                          </p>
                          <p className="text-xs text-[#6f6f6f]">
                            Copy and paste this into your website so screen readers get both the image and its description.
                          </p>
                          <CodeSnippet type="multi" feedback="Copied website code!">
                            {liveSnippet}
                          </CodeSnippet>
                        </div>

                        {accessibilityNotes.length > 0 && (
                          <div className="border border-[#e0e0e0] bg-[#f8f9fb] p-3.5 text-xs">
                            <p className="font-semibold text-[#161616] mb-1.5">
                              Review Notes
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-[#525252]">
                              {accessibilityNotes.map((note, i) => (
                                <li key={i}>{note}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {wcagCitation && wcagCitation.verified && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border border-[#e0e0e0] bg-[#f4f4f4] px-3.5 py-2.5 text-xs">
                            <span className="text-[#161616]">
                              <strong>Accessibility Rule Met:</strong> WCAG{" "}
                              {wcagCitation.criterionNumber} — {wcagCitation.title}
                            </span>
                            <a
                              href={`${wcagCitation.officialSourceUrl}${wcagCitation.sectionAnchor}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#0f62fe] hover:underline"
                            >
                              Read Official Guidelines
                              <Launch size={12} />
                            </a>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
            </Tile>
          </div>
        )}
      </div>

      {/* Zoomed Image Lightbox Modal */}
      {zoomedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomedImage.label}
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-5xl flex-col bg-white border border-[#d0d7de] shadow-2xl overflow-hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e0e0e0] bg-[#f4f4f4] px-4 py-3">
              <span className="text-sm font-semibold text-[#161616]">
                {zoomedImage.label}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoomScale((s) => Math.max(0.5, s - 0.25))}
                  className="border border-[#c6c6c6] bg-white px-2.5 py-1 text-xs font-medium text-[#161616] hover:bg-[#e8eef7] focus:outline-2 focus:outline-[#0f62fe]"
                >
                  − Zoom Out
                </button>
                <span aria-live="polite" className="text-xs font-mono text-[#525252]">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoomScale((s) => Math.min(3, s + 0.25))}
                  className="border border-[#c6c6c6] bg-white px-2.5 py-1 text-xs font-medium text-[#161616] hover:bg-[#e8eef7] focus:outline-2 focus:outline-[#0f62fe]"
                >
                  + Zoom In
                </button>
                <button
                  type="button"
                  aria-label="Reset zoom to 100 percent"
                  onClick={() => setZoomScale(1)}
                  className="border border-[#c6c6c6] bg-white px-2.5 py-1 text-xs font-medium text-[#161616] hover:bg-[#e8eef7] focus:outline-2 focus:outline-[#0f62fe]"
                >
                  Reset
                </button>
                <button
                  ref={closeModalBtnRef}
                  type="button"
                  aria-label="Close zoomed image preview"
                  onClick={() => setZoomedImage(null)}
                  className="bg-[#161616] px-3 py-1 text-xs font-semibold text-white hover:bg-[#393939] focus:outline-2 focus:outline-[#0f62fe]"
                >
                  Close (Esc)
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#eef1f5] p-6 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomedImage.src}
                alt={zoomedImage.alt}
                style={{
                  transform: `scale(${zoomScale})`,
                  transformOrigin: "center center",
                  transition: "transform 0.15s ease",
                }}
                className="max-h-[75vh] w-auto object-contain bg-white shadow-md"
              />
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}

export default function ImageAccessibilityPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-[#525252]">
          Loading Image Accessibility...
        </div>
      }
    >
      <ImageAccessibilityContent />
    </Suspense>
  );
}
