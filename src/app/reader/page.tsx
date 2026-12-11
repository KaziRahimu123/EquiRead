"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  InlineLoading,
  InlineNotification,
  Tag,
  Tile,
} from "@carbon/react";
import {
  Camera,
  Copy,
  Document,
  Launch,
  PauseFilled,
  PlayFilledAlt,
  Renew,
  StopFilled,
  Upload,
} from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

type FontFamilyOption = "system" | "opendyslexic" | "atkinson" | "mono";
type ThemeOption = "light" | "cream" | "high-contrast-dark" | "high-contrast-yellow";
type ReadingLevel = "plain" | "easy" | "very_easy";
type ViewMode = "original" | ReadingLevel;

const READING_LEVEL_LABELS: Record<ReadingLevel, string> = {
  plain: "Plain Language",
  easy: "Easy Read",
  very_easy: "Very Easy Read",
};

const VIEW_MODE_DESCRIPTIONS: Record<ViewMode, string> = {
  plain:
    "Clear, direct sentences (12–18 words) in active voice. Explains hard terms while keeping all facts, tables, and links.",
  easy:
    "Short everyday sentences (10–15 words) with clear headings, bullet points, and highlighted deadlines or rules.",
  very_easy:
    "Very short, concrete sentences (6–10 words), one idea per sentence, using basic words and simple explanations.",
  original:
    "Complete extracted text from the webpage, document, or photo without AI rewriting.",
};

const FONT_STACKS: Record<FontFamilyOption, string> = {
  system: 'var(--font-ibm-plex-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  opendyslexic: '"OpenDyslexic", "Comic Sans MS", "Trebuchet MS", sans-serif',
  atkinson: '"Atkinson Hyperlegible", Verdana, Tahoma, sans-serif',
  mono: 'var(--font-ibm-plex-mono), ui-monospace, SFMono-Regular, Menlo, monospace',
};

const THEME_STYLES: Record<
  ThemeOption,
  { bg: string; fg: string; border: string; focusBg: string; muted: string; link: string; calloutBg: string }
> = {
  light: {
    bg: "#ffffff",
    fg: "#161616",
    border: "#e0e0e0",
    focusBg: "#edf5ff",
    muted: "#525252",
    link: "#0043ce",
    calloutBg: "#fff8e1",
  },
  cream: {
    bg: "#faf6eb",
    fg: "#1f1c16",
    border: "#dfd6be",
    focusBg: "#f2ead3",
    muted: "#574f3f",
    link: "#0043ce",
    calloutBg: "#f5ebd1",
  },
  "high-contrast-dark": {
    bg: "#0a0a0a",
    fg: "#ffffff",
    border: "#525252",
    focusBg: "#1c2a44",
    muted: "#d4d4d4",
    link: "#78a9ff",
    calloutBg: "#262000",
  },
  "high-contrast-yellow": {
    bg: "#000000",
    fg: "#ffe600",
    border: "#ffe600",
    focusBg: "#1f1c00",
    muted: "#ffd000",
    link: "#78a9ff",
    calloutBg: "#1a1700",
  },
};

type ParsedBlock =
  | { kind: "h3"; text: string }
  | { kind: "h4"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "table"; rows: string[][] }
  | { kind: "callout"; text: string }
  | { kind: "p"; text: string };

function parseStructuredMarkdown(raw: string): ParsedBlock[] {
  const lines = raw.split(/\r?\n/);
  const blocks: ParsedBlock[] = [];
  let ulItems: string[] = [];
  let olItems: string[] = [];
  let tableRows: string[][] = [];

  const flushListsAndTables = () => {
    if (ulItems.length > 0) {
      blocks.push({ kind: "ul", items: ulItems });
      ulItems = [];
    }
    if (olItems.length > 0) {
      blocks.push({ kind: "ol", items: olItems });
      olItems = [];
    }
    if (tableRows.length > 0) {
      blocks.push({ kind: "table", rows: tableRows });
      tableRows = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushListsAndTables();
      continue;
    }
    if (line.startsWith("|") && line.endsWith("|")) {
      if (ulItems.length > 0 || olItems.length > 0) flushListsAndTables();
      // Skip markdown separator row like | --- | --- |
      if (/^\|[\s\-:|]+\|$/.test(line)) continue;
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      tableRows.push(cells);
      continue;
    }
    if (tableRows.length > 0) flushListsAndTables();

    if (line.startsWith("### ")) {
      flushListsAndTables();
      blocks.push({ kind: "h4", text: line.slice(4).trim() });
    } else if (line.startsWith("## ") || line.startsWith("# ")) {
      flushListsAndTables();
      blocks.push({ kind: "h3", text: line.replace(/^#{1,2}\s+/, "").trim() });
    } else if (/^[-*•]\s+/.test(line)) {
      if (olItems.length > 0) flushListsAndTables();
      ulItems.push(line.replace(/^[-*•]\s+/, "").trim());
    } else if (/^\d+\.\s+/.test(line)) {
      if (ulItems.length > 0) flushListsAndTables();
      olItems.push(line.replace(/^\d+\.\s+/, "").trim());
    } else if (
      /^(?:\*\*)?(?:Important|Deadline|Requirement|Instruction|Key Date|Note):/i.test(line)
    ) {
      flushListsAndTables();
      blocks.push({ kind: "callout", text: line });
    } else {
      flushListsAndTables();
      blocks.push({ kind: "p", text: line.replace(/^>\s*/, "") });
    }
  }
  flushListsAndTables();
  return blocks;
}

function renderInlineMarkdown(
  text: string,
  linkColor: string
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  // Match markdown links [label](url) or bold **text**
  const tokenRe = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*)/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let keyIdx = 0;

  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > lastIdx) {
      parts.push(text.slice(lastIdx, m.index));
    }
    const token = m[0];
    if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (linkMatch) {
        parts.push(
          <a
            key={keyIdx++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: linkColor }}
            className="underline font-medium hover:opacity-80"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={keyIdx++} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    }
    lastIdx = m.index + token.length;
  }
  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

export default function UniversalReaderPage() {
  // Typography & visual accessibility settings
  const [fontSize, setFontSize] = useState<number>(18);
  const [lineHeight, setLineHeight] = useState<number>(1.7);
  const [letterSpacing, setLetterSpacing] = useState<number>(0.5);
  const [wordSpacing, setWordSpacing] = useState<number>(0);
  const [fontFamily, setFontFamily] = useState<FontFamilyOption>("system");
  const [theme, setTheme] = useState<ThemeOption>("light");
  const [focusLine, setFocusLine] = useState<boolean>(false);
  const [activeBlockIndex, setActiveBlockIndex] = useState<number>(0);

  // Reading level & view mode
  const [selectedLevel, setSelectedLevel] = useState<ReadingLevel>("easy");
  const [viewMode, setViewMode] = useState<ViewMode>("easy");
  const [pendingMode, setPendingMode] = useState<ViewMode>("easy");
  const [simplifiedCache, setSimplifiedCache] = useState<
    Partial<Record<ReadingLevel, string>>
  >({});

  // Input source tabs: text/url vs document vs photo/camera
  const [inputMode, setInputMode] = useState<"text" | "document" | "photo">("text");
  const [rawInput, setRawInput] = useState<string>("");
  const [contentTitle, setContentTitle] = useState<string>("Reading Content");
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [websitePreviewUrl, setWebsitePreviewUrl] = useState<string | null>(null);
  const [websiteSnapshotHtml, setWebsiteSnapshotHtml] = useState<string | null>(null);
  const [showWebsitePreview, setShowWebsitePreview] = useState<boolean>(true);
  const [websiteZoom, setWebsiteZoom] = useState<number>(0.75);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(true);
  const [clickToRead, setClickToRead] = useState<boolean>(true);
  const [lastSpokenSnippet, setLastSpokenSnippet] = useState<string | null>(null);
  const [clickedLinkUrl, setClickedLinkUrl] = useState<string | null>(null);
  const [pageHistory, setPageHistory] = useState<string[]>([]);
  const [uploadedDocName, setUploadedDocName] = useState<string | null>(null);
  const [originalText, setOriginalText] = useState<string>("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(false);
  const [loadingStep, setLoadingStep] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  // Camera, preview & upload refs
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const readingPaneRef = useRef<HTMLDivElement | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const phoneCameraInputRef = useRef<HTMLInputElement | null>(null);

  // Text-to-Speech state
  const [speechRate, setSpeechRate] = useState<number>(1);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>("");
  const [ttsStatus, setTtsStatus] = useState<"idle" | "playing" | "paused">("idle");
  const [speakingBlockIndex, setSpeakingBlockIndex] = useState<number | null>(null);
  const ttsStopRequestedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) {
        setVoices(list);
        setSelectedVoiceUri((prev) => {
          if (prev) return prev;
          const eng = list.find((v) => v.lang.startsWith("en"));
          return eng?.voiceURI ?? list[0].voiceURI;
        });
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startLiveCamera = async (mode: "environment" | "user" = facingMode) => {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Live camera is not supported in this browser. Use 'Take Picture (Phone)' or 'Upload Picture' instead."
      );
      return;
    }
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => { });
        }
      });
    } catch {
      setError("Could not access camera. Please allow camera permission or upload an image file.");
    }
  };

  const activeText = useMemo(() => {
    if (viewMode === "original") return originalText;
    return simplifiedCache[viewMode] || originalText;
  }, [viewMode, simplifiedCache, originalText]);

  const parsedBlocks = useMemo(() => {
    if (!activeText.trim()) return [];
    return parseStructuredMarkdown(activeText);
  }, [activeText]);

  const { navGroups, skippedNavIndices } = useMemo(() => {
    const groups = new Map<number, string[]>();
    const skipped = new Set<number>();

    for (let i = 0; i < parsedBlocks.length; i++) {
      const b = parsedBlocks[i];
      if (b.kind === "h3" && /^Navigation Menu/i.test(b.text)) {
        const items: string[] = [];
        let j = i + 1;
        while (j < parsedBlocks.length && parsedBlocks[j].kind !== "h3") {
          const nb = parsedBlocks[j];
          if (nb.kind === "ul" || nb.kind === "ol") {
            items.push(...nb.items);
          } else if (nb.kind === "p" || nb.kind === "h4" || nb.kind === "callout") {
            items.push(nb.text);
          }
          skipped.add(j);
          j++;
        }
        if (items.length > 0) {
          groups.set(i, items);
        }
      }
    }
    return { navGroups: groups, skippedNavIndices: skipped };
  }, [parsedBlocks]);

  // Synchronize active/speaking block with left Easy-Read scroll & right webpage highlight/scroll
  useEffect(() => {
    const targetIdx = speakingBlockIndex !== null ? speakingBlockIndex : activeBlockIndex;
    if (parsedBlocks.length === 0 || targetIdx < 0 || targetIdx >= parsedBlocks.length) {
      return;
    }

    // 1. Auto-scroll left Easy-Read pane when reading aloud or navigating
    if (speakingBlockIndex !== null || focusLine) {
      const blockEl = readingPaneRef.current?.querySelector(
        `[data-reader-block="${targetIdx}"]`
      );
      if (blockEl instanceof HTMLElement) {
        blockEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    // 2. Highlight & auto-scroll matching section inside the right-side webpage iframe
    const doc = previewIframeRef.current?.contentDocument;
    if (!doc?.body) return;

    doc.querySelectorAll('[data-equiread-highlight="true"]').forEach((el) => {
      el.removeAttribute("data-equiread-highlight");
    });

    const block = parsedBlocks[targetIdx];
    const rawBlockText =
      block.kind === "ul" || block.kind === "ol"
        ? block.items[0] || ""
        : block.kind === "table"
          ? block.rows[0]?.join(" ") || ""
          : block.text;

    const cleanText = rawBlockText
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/^(important|deadline|requirement|key date):\s*/i, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

    if (!cleanText || cleanText.length < 2) return;

    const queryWords = cleanText
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);

    const candidates = doc.body.querySelectorAll(
      "h1, h2, h3, h4, p, li, blockquote, td, th, dt, dd, figcaption, a, div, span"
    );

    let bestEl: Element | null = null;
    let bestScore = 0;

    candidates.forEach((el) => {
      const elText = (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (!elText || elText.length > 900) return;

      let score = 0;
      if (elText === cleanText) {
        score = 100;
      } else if (elText.includes(cleanText) || cleanText.includes(elText)) {
        const lenRatio =
          Math.min(elText.length, cleanText.length) /
          Math.max(elText.length, cleanText.length);
        score = 50 + lenRatio * 40;
      } else if (queryWords.length > 0) {
        let hits = 0;
        for (const w of queryWords) {
          if (elText.includes(w)) hits++;
        }
        const ratio = hits / queryWords.length;
        if (ratio >= 0.45) {
          score = ratio * 45;
        }
      }

      // Prefer specific/leaf elements over large wrapper divs
      if (score > 0 && el.children.length === 0) {
        score += 5;
      }
      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
      }
    });

    if (bestEl) {
      const matched = bestEl as HTMLElement;
      matched.setAttribute("data-equiread-highlight", "true");
      matched.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [speakingBlockIndex, activeBlockIndex, focusLine, parsedBlocks, websiteSnapshotHtml, showWebsitePreview]);

  const attachIframeInteractions = () => {
    const doc = previewIframeRef.current?.contentDocument;
    if (!doc?.body) return;
    if (doc.body.getAttribute("data-equiread-bound") === "true") return;
    doc.body.setAttribute("data-equiread-bound", "true");

    doc.addEventListener(
      "click",
      (ev) => {
        const target = ev.target;
        if (!(target instanceof doc.defaultView!.Element) && !(target instanceof Element)) {
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();

        const el = target as Element;
        const readableEl =
          el.closest(
            "a, button, h1, h2, h3, h4, p, li, blockquote, td, th, dt, dd, figcaption"
          ) || el;

        doc.querySelectorAll('[data-equiread-highlight="true"]').forEach((prev) => {
          prev.removeAttribute("data-equiread-highlight");
        });
        readableEl.setAttribute("data-equiread-highlight", "true");

        const anchor = el.closest("a[href]") as HTMLAnchorElement | null;
        const spoken = (readableEl.textContent || "").replace(/\s+/g, " ").trim();
        if (spoken) {
          speakSingleSnippet(spoken);
        }
        if (anchor && anchor.href && /^https?:\/\//i.test(anchor.href)) {
          setClickedLinkUrl(anchor.href);
          void loadUrlInReader(anchor.href, true);
          return;
        }
        setClickedLinkUrl(null);

        if (spoken) {

          // Sync left Easy-Read pane to the closest matching block
          const lower = spoken.toLowerCase();
          const words = lower.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
          let bestIdx = -1;
          let bestScore = 0;
          parsedBlocks.forEach((b, bIdx) => {
            const bText = (
              b.kind === "ul" || b.kind === "ol"
                ? b.items.join(" ")
                : b.kind === "table"
                  ? b.rows.flat().join(" ")
                  : b.text
            )
              .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
              .toLowerCase();
            let score = 0;
            if (bText.includes(lower) || lower.includes(bText.slice(0, 40))) {
              score = 80;
            } else if (words.length > 0) {
              let hits = 0;
              for (const w of words) {
                if (bText.includes(w)) hits++;
              }
              score = (hits / words.length) * 50;
            }
            if (score > bestScore) {
              bestScore = score;
              bestIdx = bIdx;
            }
          });
          if (bestIdx >= 0 && bestScore >= 20) {
            setActiveBlockIndex(bestIdx);
            const blockEl = readingPaneRef.current?.querySelector(
              `[data-reader-block="${bestIdx}"]`
            );
            if (blockEl instanceof HTMLElement) {
              blockEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          }
        }
      },
      true
    );
  };

  const spokenSegments = useMemo(() => {
    return parsedBlocks.map((b) => {
      if (b.kind === "table") {
        return b.rows
          .map((r) => r.join(", "))
          .join(". ");
      }
      if (b.kind === "ul" || b.kind === "ol") {
        return b.items
          .map((it) => it.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*/g, ""))
          .join(". ");
      }
      return b.text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*/g, "");
    });
  }, [parsedBlocks]);

  const stopSpeech = () => {
    ttsStopRequestedRef.current = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setTtsStatus("idle");
    setSpeakingBlockIndex(null);
    setLastSpokenSnippet(null);
  };

  const speakSingleSnippet = (text: string) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError("Text-to-Speech is not supported in this browser.");
      return;
    }
    ttsStopRequestedRef.current = true;
    window.speechSynthesis.cancel();
    setSpeakingBlockIndex(null);
    setTtsStatus("playing");
    setLastSpokenSnippet(clean);

    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = speechRate;
    const matchedVoice = voices.find((v) => v.voiceURI === selectedVoiceUri);
    if (matchedVoice) utter.voice = matchedVoice;
    utter.onend = () => {
      setTtsStatus("idle");
    };
    utter.onerror = () => {
      setTtsStatus("idle");
    };
    window.speechSynthesis.speak(utter);
  };

  const loadUrlInReader = async (targetUrl: string, pushHistory = true) => {
    const cleanUrl = targetUrl.trim();
    if (!cleanUrl) return;
    if (pushHistory && sourceUrl && sourceUrl !== cleanUrl) {
      setPageHistory((prev) => [...prev.slice(-9), sourceUrl]);
    }
    setRawInput(cleanUrl);
    setLoading(true);
    setError(null);
    setClickedLinkUrl(null);
    try {
      const targetView: ViewMode = pendingMode === "original" ? "original" : selectedLevel;
      const shouldSimplify = targetView !== "original";
      const res = await fetch("/api/reader", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: shouldSimplify ? "simplify" : "load",
          text: cleanUrl,
          simplify: shouldSimplify,
          readingLevel: selectedLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load page.");
      setContentTitle(data.title || "Reading Content");
      setSourceUrl(data.sourceUrl || cleanUrl);
      setWebsitePreviewUrl(data.websitePreviewUrl || null);
      setWebsiteSnapshotHtml(data.websiteSnapshotHtml || null);
      setShowWebsitePreview(true);
      if (data.websiteSnapshotHtml) {
        setSettingsOpen(false);
      } else {
        setSettingsOpen(true);
      }
      setPhotoPreviewUrl(null);
      setUploadedDocName(null);
    setSettingsOpen(true);
      setOriginalText(data.originalText || "");
      if (shouldSimplify) {
        setSimplifiedCache({
          [selectedLevel]: data.simplifiedText || data.originalText || "",
        });
      } else {
        setSimplifiedCache({});
      }
      setViewMode(targetView);
      setPendingMode(targetView);
      setActiveBlockIndex(0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load embedded page.");
    } finally {
      setLoading(false);
    }
  };

  const handleBlockActivate = (idx: number) => {
    setActiveBlockIndex(idx);
    if (clickToRead && spokenSegments[idx]) {
      speakSingleSnippet(spokenSegments[idx]);
    }
  };

  const speakFromIndex = (startIdx: number) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError("Text-to-Speech is not supported in this browser.");
      return;
    }
    if (spokenSegments.length === 0) return;

    window.speechSynthesis.cancel();
    ttsStopRequestedRef.current = false;
    setTtsStatus("playing");

    const speakNext = (idx: number) => {
      if (ttsStopRequestedRef.current || idx >= spokenSegments.length) {
        setTtsStatus("idle");
        setSpeakingBlockIndex(null);
        return;
      }
      setSpeakingBlockIndex(idx);
      setActiveBlockIndex(idx);

      const utter = new SpeechSynthesisUtterance(spokenSegments[idx]);
      utter.rate = speechRate;
      const matchedVoice = voices.find((v) => v.voiceURI === selectedVoiceUri);
      if (matchedVoice) utter.voice = matchedVoice;

      utter.onend = () => {
        if (!ttsStopRequestedRef.current) {
          speakNext(idx + 1);
        }
      };
      utter.onerror = () => {
        setTtsStatus("idle");
        setSpeakingBlockIndex(null);
      };
      window.speechSynthesis.speak(utter);
    };

    speakNext(startIdx);
  };

  const handleTogglePlayPause = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError("Text-to-Speech is not supported in this browser.");
      return;
    }
    if (spokenSegments.length === 0) return;

    if (ttsStatus === "playing") {
      window.speechSynthesis.pause();
      setTtsStatus("paused");
    } else if (ttsStatus === "paused") {
      window.speechSynthesis.resume();
      setTtsStatus("playing");
    } else {
      speakFromIndex(activeBlockIndex < spokenSegments.length ? activeBlockIndex : 0);
    }
  };

  const handleLoadTextOrUrl = async () => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setError("Please paste text or enter a https:// URL to load.");
      return;
    }
    stopSpeech();
    setLoading(true);
    setError(null);
    setPhotoPreviewUrl(null);
    setSimplifiedCache({});
    try {
      const targetView: ViewMode = pendingMode === "original" ? "original" : selectedLevel;
      const shouldSimplify = targetView !== "original";
      const res = await fetch("/api/reader", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: shouldSimplify ? "simplify" : "load",
          text: trimmed,
          simplify: shouldSimplify,
          readingLevel: selectedLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load content.");
      setContentTitle(data.title || "Reading Content");
      setSourceUrl(data.sourceUrl || null);
      setWebsitePreviewUrl(data.websitePreviewUrl || null);
      setWebsiteSnapshotHtml(data.websiteSnapshotHtml || null);
      setShowWebsitePreview(true);
      if (data.websiteSnapshotHtml) {
        setSettingsOpen(false);
      } else {
        setSettingsOpen(true);
      }
      setPhotoPreviewUrl(null);
      setUploadedDocName(null);
    setSettingsOpen(true);
      setOriginalText(data.originalText || trimmed);
      if (shouldSimplify) {
        setSimplifiedCache({
          [selectedLevel]: data.simplifiedText || data.originalText || trimmed,
        });
      } else {
        setSimplifiedCache({});
      }
      setViewMode(targetView);
      setPendingMode(targetView);
      setActiveBlockIndex(0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load content.");
    } finally {
      setLoading(false);
    }
  };

  const processDocumentFile = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      setError("Document exceeds the 25 MB size limit.");
      return;
    }
    stopSpeech();
    setLoading(true);
    setError(null);
    setSourceUrl(null);
    setWebsitePreviewUrl(null);
    setWebsiteSnapshotHtml(null);
    setPhotoPreviewUrl(null);
    setUploadedDocName(file.name);
    setSettingsOpen(true);
    setSimplifiedCache({});

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("simplify", "true");
      fd.append("readingLevel", selectedLevel);

      const res = await fetch("/api/reader", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to read document.");
      setContentTitle(data.title || file.name);
      setOriginalText(data.originalText || "");
      setSimplifiedCache({
        [selectedLevel]: data.simplifiedText || data.originalText || "",
      });
      setViewMode(selectedLevel);
      setActiveBlockIndex(0);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to extract text from document."
      );
    } finally {
      setLoading(false);
    }
  };

  const processPhotoFile = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setError("Image exceeds the 5 MB size limit.");
      return;
    }
    stopSpeech();
    setLoading(true);
    setError(null);
    setSourceUrl(null);
    setWebsitePreviewUrl(null);
    setWebsiteSnapshotHtml(null);
    setUploadedDocName(null);
    setSettingsOpen(true);
    setSimplifiedCache({});

    const reader = new FileReader();
    reader.onload = () => setPhotoPreviewUrl(String(reader.result || ""));
    reader.readAsDataURL(file);

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("simplify", "true");
      fd.append("readingLevel", selectedLevel);

      const res = await fetch("/api/reader", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to read text from photo.");
      setContentTitle(data.title || "Photo Text");
      setOriginalText(data.originalText || "");
      setSimplifiedCache({
        [selectedLevel]: data.simplifiedText || data.originalText || "",
      });
      setViewMode(selectedLevel);
      setActiveBlockIndex(0);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to extract text from photo."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCaptureFromCamera = async () => {
    const video = videoRef.current;
    if (!video) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
    );
    stopCameraStream();
    if (!blob) {
      setError("Failed to capture photo from camera.");
      return;
    }
    const capturedFile = new File([blob], `camera-capture-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    await processPhotoFile(capturedFile);
  };

  const handleSelectMode = (nextMode: ViewMode) => {
    stopSpeech();
    setPendingMode(nextMode);
    if (nextMode !== "original") {
      setSelectedLevel(nextMode);
    }
    if (nextMode === "original" || !originalText || Boolean(simplifiedCache[nextMode])) {
      setViewMode(nextMode);
      setActiveBlockIndex(0);
    }
  };

  const handleGenerateSelectedMode = async () => {
    if (!originalText) {
      if (inputMode === "text" && rawInput.trim()) {
        await handleLoadTextOrUrl();
      }
      return;
    }
    if (pendingMode === "original") {
      setViewMode("original");
      setActiveBlockIndex(0);
      return;
    }
    if (simplifiedCache[pendingMode]) {
      setViewMode(pendingMode);
      setActiveBlockIndex(0);
      return;
    }

    stopSpeech();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reader", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "simplify",
          title: contentTitle,
          text: originalText,
          simplify: true,
          readingLevel: pendingMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate reading mode.");
      setSimplifiedCache((prev) => ({
        ...prev,
        [pendingMode]: data.simplifiedText || originalText,
      }));
      setViewMode(pendingMode);
      setActiveBlockIndex(0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to generate reading mode.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!loading) return;
    const t1 = setTimeout(() => setLoadingStep(1), 2200);
    const t2 = setTimeout(() => setLoadingStep(2), 5200);
    const t3 = setTimeout(() => setLoadingStep(3), 9500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      setLoadingStep(0);
    };
  }, [loading]);

  const loadingMessage = useMemo(() => {
    const modeLabel =
      pendingMode === "original"
        ? "Original Content"
        : READING_LEVEL_LABELS[pendingMode];

    if (inputMode === "document") {
      const steps = [
        "Reading uploaded document...",
        "Extracting headings, lists & tables...",
        pendingMode === "original"
          ? "Preparing Original Content view..."
          : `Simplifying document into ${modeLabel}...`,
        "Finalizing accessible reading view...",
      ];
      return steps[Math.min(loadingStep, steps.length - 1)];
    }
    if (inputMode === "photo") {
      const steps = [
        "Scanning photo for visible text (OCR)...",
        "Organizing paragraphs & headings in reading order...",
        pendingMode === "original"
          ? "Preparing Original Content view..."
          : `Simplifying photo text into ${modeLabel}...`,
        "Finalizing accessible reading view...",
      ];
      return steps[Math.min(loadingStep, steps.length - 1)];
    }
    const steps = [
      "Fetching webpage & loading dynamic sections...",
      "Extracting headings, tables, links & layout...",
      pendingMode === "original"
        ? "Preparing Original Content view..."
        : `Simplifying materials into ${modeLabel}...`,
      "Finalizing accessible reader & live website sync...",
    ];
    return steps[Math.min(loadingStep, steps.length - 1)];
  }, [inputMode, pendingMode, loadingStep]);

  const handleResetSettings = () => {
    setFontSize(18);
    setLineHeight(1.7);
    setLetterSpacing(0.5);
    setWordSpacing(0);
    setFontFamily("system");
    setTheme("light");
    setFocusLine(false);
    setSpeechRate(1);
  };

  const handleCopyText = async () => {
    if (!activeText) return;
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const currentTheme = THEME_STYLES[theme];

  return (
    <PageShell
      title="Universal Accessible Reader"
      description="Read webpages, documents, or photographed pages with adjustable typography, Plain Language / Easy Read / Very Easy Read modes, focus-line highlighting, and built-in text-to-speech."
      badge="Easy-Read Mode"
      badgeVariant="green"
    >
      <div
        className={
          settingsOpen
            ? "grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]"
            : "block"
        }
      >
        {/* Reading settings & TTS sidebar */}
        {settingsOpen && (
          <aside className="flex flex-col gap-3">
          <Card title="Reading Settings">
            <div className="flex flex-col gap-4 text-xs">
              <div>
                <label
                  htmlFor="reader-default-level"
                  className="mb-1.5 block font-medium text-[#161616]"
                >
                  Reading Level
                </label>
                <select
                  id="reader-default-level"
                  value={pendingMode}
                  onChange={(e) => handleSelectMode(e.target.value as ViewMode)}
                  className="w-full border border-[#8d8d8d] bg-white px-3 py-2 text-xs text-[#161616] focus:border-[#0f62fe] focus:outline-none"
                >
                  <option value="plain">Plain Language</option>
                  <option value="easy">Easy Read</option>
                  <option value="very_easy">Very Easy Read</option>
                  <option value="original">Original Content</option>
                </select>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#525252]">
                  {VIEW_MODE_DESCRIPTIONS[pendingMode]}
                </p>
                {originalText &&
                  pendingMode !== "original" &&
                  !simplifiedCache[pendingMode] && (
                    <div className="mt-2">
                      <Button
                        kind="primary"
                        size="sm"
                        disabled={loading}
                        onClick={() => void handleGenerateSelectedMode()}
                      >
                        {loading
                          ? "Generating..."
                          : `Generate ${READING_LEVEL_LABELS[pendingMode]}`}
                      </Button>
                    </div>
                  )}
                <details className="mt-2 border border-[#e0e0e0] bg-[#f4f4f4] px-2.5 py-2 text-[11px] text-[#161616]">
                  <summary className="cursor-pointer font-semibold text-[#0f62fe]">
                    What do these modes &amp; tools mean?
                  </summary>
                  <dl className="mt-2 space-y-1.5 leading-relaxed text-[#525252]">
                    <div>
                      <dt className="font-semibold text-[#161616]">Plain Language</dt>
                      <dd>{VIEW_MODE_DESCRIPTIONS.plain}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#161616]">Easy Read</dt>
                      <dd>{VIEW_MODE_DESCRIPTIONS.easy}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#161616]">Very Easy Read</dt>
                      <dd>{VIEW_MODE_DESCRIPTIONS.very_easy}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#161616]">Original Content</dt>
                      <dd>{VIEW_MODE_DESCRIPTIONS.original}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#161616]">Focus Line</dt>
                      <dd>
                        Highlights the paragraph or section you click or tab to and dims surrounding text to reduce distraction.
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#161616]">Fonts &amp; Color Themes</dt>
                      <dd>
                        Includes Dyslexia-Friendly and Atkinson Hyperlegible fonts, adjustable spacing, Warm Cream (low glare), and High Contrast themes.
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#161616]">Text-to-Speech</dt>
                      <dd>
                        Reads the current mode aloud section by section with adjustable speed and voice, highlighting each block as it speaks.
                      </dd>
                    </div>
                  </dl>
                </details>
              </div>

              <div>
                <div className="mb-1 flex justify-between font-medium text-[#161616]">
                  <label htmlFor="reader-font-size">Font Size</label>
                  <span className="font-mono text-[#525252]">{fontSize}px</span>
                </div>
                <input
                  id="reader-font-size"
                  type="range"
                  min={14}
                  max={36}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full accent-[#0f62fe]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-medium text-[#161616]">
                  <label htmlFor="reader-line-height">Line Height</label>
                  <span className="font-mono text-[#525252]">{lineHeight.toFixed(1)}</span>
                </div>
                <input
                  id="reader-line-height"
                  type="range"
                  min={1.2}
                  max={3}
                  step={0.1}
                  value={lineHeight}
                  onChange={(e) => setLineHeight(Number(e.target.value))}
                  className="w-full accent-[#0f62fe]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-medium text-[#161616]">
                  <label htmlFor="reader-letter-spacing">Letter Spacing</label>
                  <span className="font-mono text-[#525252]">{letterSpacing}px</span>
                </div>
                <input
                  id="reader-letter-spacing"
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={letterSpacing}
                  onChange={(e) => setLetterSpacing(Number(e.target.value))}
                  className="w-full accent-[#0f62fe]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-medium text-[#161616]">
                  <label htmlFor="reader-word-spacing">Word Spacing</label>
                  <span className="font-mono text-[#525252]">{wordSpacing}px</span>
                </div>
                <input
                  id="reader-word-spacing"
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={wordSpacing}
                  onChange={(e) => setWordSpacing(Number(e.target.value))}
                  className="w-full accent-[#0f62fe]"
                />
              </div>

              <div>
                <label
                  htmlFor="reader-font-family"
                  className="mb-1.5 block font-medium text-[#161616]"
                >
                  Font Family
                </label>
                <select
                  id="reader-font-family"
                  value={fontFamily}
                  onChange={(e) => setFontFamily(e.target.value as FontFamilyOption)}
                  className="w-full border border-[#8d8d8d] bg-white px-3 py-2 text-xs text-[#161616] focus:border-[#0f62fe] focus:outline-none"
                >
                  <option value="system">System Default (IBM Plex Sans)</option>
                  <option value="opendyslexic">Dyslexia-Friendly</option>
                  <option value="atkinson">Atkinson Hyperlegible</option>
                  <option value="mono">Monospace</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="reader-theme"
                  className="mb-1.5 block font-medium text-[#161616]"
                >
                  Color Theme
                </label>
                <select
                  id="reader-theme"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as ThemeOption)}
                  className="w-full border border-[#8d8d8d] bg-white px-3 py-2 text-xs text-[#161616] focus:border-[#0f62fe] focus:outline-none"
                >
                  <option value="light">Standard Light</option>
                  <option value="cream">Warm Cream (Low Glare)</option>
                  <option value="high-contrast-dark">High Contrast (White on Black)</option>
                  <option value="high-contrast-yellow">High Contrast (Yellow on Black)</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5 pt-1">
                <Checkbox
                  id="reader-high-contrast"
                  labelText="High Contrast"
                  checked={theme === "high-contrast-dark" || theme === "high-contrast-yellow"}
                  onChange={(_e, { checked }) =>
                    setTheme(checked ? "high-contrast-dark" : "light")
                  }
                />
                <Checkbox
                  id="reader-focus-line"
                  labelText="Focus Line (Highlight active section)"
                  checked={focusLine}
                  onChange={(_e, { checked }) => setFocusLine(checked)}
                />
                <Checkbox
                  id="reader-click-to-read"
                  labelText="Click any element to read aloud"
                  checked={clickToRead}
                  onChange={(_e, { checked }) => setClickToRead(checked)}
                />
              </div>

              <Button
                kind="ghost"
                size="sm"
                renderIcon={Renew}
                onClick={handleResetSettings}
              >
                Reset Settings
              </Button>
            </div>
          </Card>

          <Card title="Text-to-Speech">
            <div className="flex flex-col gap-3 text-xs">
              <div>
                <div className="mb-1 flex justify-between font-medium text-[#161616]">
                  <label htmlFor="reader-tts-speed">Reading Speed</label>
                  <span className="font-mono text-[#525252]">{speechRate.toFixed(1)}x</span>
                </div>
                <input
                  id="reader-tts-speed"
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="w-full accent-[#0f62fe]"
                />
              </div>

              {voices.length > 0 && (
                <div>
                  <label
                    htmlFor="reader-tts-voice"
                    className="mb-1 block font-medium text-[#161616]"
                  >
                    Voice
                  </label>
                  <select
                    id="reader-tts-voice"
                    value={selectedVoiceUri}
                    onChange={(e) => setSelectedVoiceUri(e.target.value)}
                    className="w-full border border-[#8d8d8d] bg-white px-2.5 py-1.5 text-xs text-[#161616] focus:border-[#0f62fe] focus:outline-none"
                  >
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  kind="primary"
                  size="sm"
                  renderIcon={ttsStatus === "playing" ? PauseFilled : PlayFilledAlt}
                  disabled={spokenSegments.length === 0}
                  onClick={handleTogglePlayPause}
                >
                  {ttsStatus === "playing"
                    ? "Pause"
                    : ttsStatus === "paused"
                      ? "Resume"
                      : "Play"}
                </Button>
                {ttsStatus !== "idle" && (
                  <Button
                    kind="secondary"
                    size="sm"
                    renderIcon={StopFilled}
                    onClick={stopSpeech}
                  >
                    Stop
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </aside>
        )}

        {/* Main reading area */}
        <div className="flex min-w-0 flex-col gap-4">
          <Tile className="border border-[#e0e0e0] bg-white p-0">
            <div
              role="tablist"
              aria-label="Content input source"
              className="flex flex-wrap border-b border-[#e0e0e0] bg-[#f4f4f4]"
            >
              <button
                id="reader-tab-text"
                type="button"
                role="tab"
                aria-selected={inputMode === "text"}
                aria-controls="reader-panel-text"
                onClick={() => setInputMode("text")}
                className={`inline-flex items-center gap-2 border-b-2 px-5 py-3 text-xs font-semibold transition ${inputMode === "text"
                  ? "border-[#0f62fe] bg-white text-[#161616]"
                  : "border-transparent text-[#525252] hover:text-[#161616]"
                  }`}
              >
                <Document size={16} aria-hidden="true" />
                Paste Text or URL
              </button>
              <button
                id="reader-tab-document"
                type="button"
                role="tab"
                aria-selected={inputMode === "document"}
                aria-controls="reader-panel-document"
                onClick={() => setInputMode("document")}
                className={`inline-flex items-center gap-2 border-b-2 px-5 py-3 text-xs font-semibold transition ${inputMode === "document"
                  ? "border-[#0f62fe] bg-white text-[#161616]"
                  : "border-transparent text-[#525252] hover:text-[#161616]"
                  }`}
              >
                <Upload size={16} aria-hidden="true" />
                Upload Document
              </button>
              <button
                id="reader-tab-photo"
                type="button"
                role="tab"
                aria-selected={inputMode === "photo"}
                aria-controls="reader-panel-photo"
                onClick={() => setInputMode("photo")}
                className={`inline-flex items-center gap-2 border-b-2 px-5 py-3 text-xs font-semibold transition ${inputMode === "photo"
                  ? "border-[#0f62fe] bg-white text-[#161616]"
                  : "border-transparent text-[#525252] hover:text-[#161616]"
                  }`}
              >
                <Camera size={16} aria-hidden="true" />
                Take Photo / Upload Picture
              </button>
            </div>

            <div className="p-3.5">
              {inputMode === "text" && (
                <div
                  id="reader-panel-text"
                  role="tabpanel"
                  aria-labelledby="reader-tab-text"
                  className="flex flex-col gap-2.5"
                >
                  <label
                    htmlFor="content-input"
                    className="block text-xs font-medium text-[#161616]"
                  >
                    Paste text or enter a web page URL
                  </label>
                  <textarea
                    id="content-input"
                    rows={2}
                    value={rawInput}
                    onChange={(e) => setRawInput(e.target.value)}
                    placeholder="Paste any text, article, or https:// URL here to read in Plain Language, Easy Read, or Very Easy Read..."
                    className="w-full border border-[#8d8d8d] bg-white px-3.5 py-2.5 text-sm text-[#161616] placeholder-[#6f6f6f] focus:border-[#0f62fe] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      kind="primary"
                      size="md"
                      disabled={loading || !rawInput.trim()}
                      onClick={() => void handleLoadTextOrUrl()}
                    >
                      {loading ? "Generating..." : "Generate"}
                    </Button>
                    {(rawInput || originalText) && (
                      <Button
                        kind="ghost"
                        size="md"
                        disabled={loading}
                        onClick={() => {
                          stopSpeech();
                          setRawInput("");
                          setSourceUrl(null);
                          setWebsitePreviewUrl(null);
                          setWebsiteSnapshotHtml(null);
                          setUploadedDocName(null);
    setSettingsOpen(true);
                          setOriginalText("");
                          setSimplifiedCache({});
                          setPhotoPreviewUrl(null);
                          setError(null);
                        }}
                      >
                        Clear
                      </Button>
                    )}
                    {loading && (
                      <InlineLoading description={loadingMessage} />
                    )}
                  </div>
                </div>
              )}

              {inputMode === "document" && (
                <div
                  id="reader-panel-document"
                  role="tabpanel"
                  aria-labelledby="reader-tab-document"
                  className="flex flex-col gap-3"
                >
                  <p className="text-sm font-medium text-[#161616]">
                    Upload a document (PDF, DOCX, TXT, MD, or HTML — up to 25 MB) to read in Easy-Read mode
                  </p>
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.html,.htm,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/html"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void processDocumentFile(f);
                      e.target.value = "";
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      kind="primary"
                      size="md"
                      renderIcon={Upload}
                      disabled={loading}
                      onClick={() => docInputRef.current?.click()}
                    >
                      Choose Document (PDF, DOCX, TXT, HTML)
                    </Button>
                    {uploadedDocName && (
                      <span className="text-xs font-medium text-[#525252]">
                        Loaded: {uploadedDocName}
                      </span>
                    )}
                    {loading && (
                      <InlineLoading description={loadingMessage} />
                    )}
                  </div>
                </div>
              )}

              {inputMode === "photo" && (
                <div
                  id="reader-panel-photo"
                  role="tabpanel"
                  aria-labelledby="reader-tab-photo"
                  className="flex flex-col gap-4"
                >
                  <p className="text-sm text-[#525252]">
                    Take a picture of a printed page, sign, flyer, or book with your phone or webcam, or upload an image file (up to 5 MB) to extract and read its text aloud.
                  </p>

                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void processPhotoFile(f);
                      e.target.value = "";
                    }}
                  />
                  <input
                    ref={phoneCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void processPhotoFile(f);
                      e.target.value = "";
                    }}
                  />

                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      kind="primary"
                      size="md"
                      renderIcon={Camera}
                      disabled={loading}
                      onClick={() => phoneCameraInputRef.current?.click()}
                    >
                      Take Picture (Phone)
                    </Button>
                    <Button
                      kind="secondary"
                      size="md"
                      renderIcon={Camera}
                      disabled={loading}
                      onClick={() => void startLiveCamera(facingMode)}
                    >
                      Use Live Camera
                    </Button>
                    <Button
                      kind="tertiary"
                      size="md"
                      renderIcon={Upload}
                      disabled={loading}
                      onClick={() => uploadInputRef.current?.click()}
                    >
                      Upload Picture
                    </Button>
                    {loading && (
                      <InlineLoading description={loadingMessage} />
                    )}
                  </div>

                  {cameraOpen && (
                    <div className="border border-[#0f62fe] bg-[#0a0a0a] p-3 flex flex-col gap-3">
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        className="max-h-[360px] w-full bg-black object-contain"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            kind="primary"
                            size="sm"
                            renderIcon={Camera}
                            onClick={() => void handleCaptureFromCamera()}
                          >
                            Capture &amp; Read
                          </Button>
                          <Button
                            kind="secondary"
                            size="sm"
                            onClick={() => {
                              const next =
                                facingMode === "environment" ? "user" : "environment";
                              setFacingMode(next);
                              void startLiveCamera(next);
                            }}
                          >
                            Switch Camera
                          </Button>
                        </div>
                        <Button
                          kind="ghost"
                          size="sm"
                          style={{ color: "#ffffff" }}
                          onClick={stopCameraStream}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {photoPreviewUrl && (
                    <div className="flex items-center gap-3 border border-[#e0e0e0] bg-[#f8f9fb] p-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoPreviewUrl}
                        alt="Captured or uploaded page preview"
                        className="h-16 w-16 border border-[#d0d7de] bg-white object-contain"
                      />
                      <div className="text-xs text-[#393939]">
                        <p className="font-semibold text-[#161616]">Photo loaded</p>
                        <p>Extracted text is shown in the reading view below.</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Tile>

          {error && (
            <InlineNotification
              kind="error"
              title="Reader Error:"
              subtitle={error}
              lowContrast
              onCloseButtonClick={() => setError(null)}
            />
          )}

          {/* Rendered Accessible Reading View */}
          <section
            aria-label="Accessible Reading View"
            style={{
              backgroundColor: currentTheme.bg,
              color: currentTheme.fg,
              borderColor: currentTheme.border,
              fontFamily: FONT_STACKS[fontFamily],
            }}
            className="min-h-64 border p-6 md:p-8 transition-colors"
          >
            {parsedBlocks.length === 0 ? (
              <p
                style={{ color: currentTheme.muted }}
                className="text-sm leading-relaxed"
              >
                Your content will render here with your chosen typography, reading level, Focus Line, and Text-to-Speech settings applied.
              </p>
            ) : (
              <div>
                <div
                  style={{
                    borderBottom: `1px solid ${currentTheme.border}`,
                    marginBottom: "20px",
                    paddingBottom: "16px",
                  }}
                  className="flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold">{contentTitle}</h2>
                      <Tag
                        type={viewMode === "original" ? "cool-gray" : "green"}
                        size="sm"
                      >
                        {viewMode === "original"
                          ? "Original Content"
                          : READING_LEVEL_LABELS[viewMode]}
                      </Tag>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSettingsOpen((prev) => !prev)}
                        style={{
                          borderColor: currentTheme.border,
                          color: currentTheme.link,
                        }}
                        className="border px-2.5 py-1 text-xs font-medium hover:opacity-80"
                      >
                        {settingsOpen ? "Hide Settings (Wide View)" : "Show Settings"}
                      </button>
                      <Button
                        kind="ghost"
                        size="sm"
                        renderIcon={Copy}
                        onClick={() => void handleCopyText()}
                      >
                        {copied ? "Copied!" : "Copy Text"}
                      </Button>
                    </div>
                  </div>

                  {sourceUrl && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <a
                        href={sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: currentTheme.link }}
                        className="inline-flex items-center gap-1 underline font-medium hover:opacity-80"
                      >
                        View Original Source ({sourceUrl})
                        <Launch size={13} aria-hidden="true" />
                      </a>
                      <div className="flex flex-wrap items-center gap-2">
                        {pageHistory.length > 0 && (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => {
                              const prevUrl = pageHistory[pageHistory.length - 1];
                              setPageHistory((prev) => prev.slice(0, -1));
                              if (prevUrl) void loadUrlInReader(prevUrl, false);
                            }}
                            style={{
                              borderColor: currentTheme.border,
                              color: currentTheme.link,
                            }}
                            className="border px-2.5 py-1 text-xs font-medium hover:opacity-80 disabled:opacity-50"
                          >
                            ← Back
                          </button>
                        )}
                        {(websiteSnapshotHtml || websitePreviewUrl) && (
                          <button
                            type="button"
                            onClick={() => setShowWebsitePreview((prev) => !prev)}
                            style={{
                              borderColor: currentTheme.border,
                              color: currentTheme.link,
                            }}
                            className="border px-2.5 py-1 text-xs font-medium hover:opacity-80"
                          >
                            {showWebsitePreview ? "Hide Website View" : "Show Side-by-Side Website"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {(lastSpokenSnippet || clickedLinkUrl) && (
                    <div
                      style={{
                        border: `1px solid ${currentTheme.border}`,
                        backgroundColor: currentTheme.focusBg,
                        padding: "10px 14px",
                        marginTop: "4px",
                      }}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1 truncate">
                        <span className="font-semibold">Reading aloud: </span>
                        <span>{lastSpokenSnippet || clickedLinkUrl}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {clickedLinkUrl && (
                          <>
                            <Button
                              kind="primary"
                              size="sm"
                              disabled={loading}
                              onClick={() => {
                                setRawInput(clickedLinkUrl);
                                void (async () => {
                                  setLoading(true);
                                  setError(null);
                                  try {
                                    const targetView: ViewMode =
                                      pendingMode === "original" ? "original" : selectedLevel;
                                    const shouldSimplify = targetView !== "original";
                                    const res = await fetch("/api/reader", {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({
                                        action: shouldSimplify ? "simplify" : "load",
                                        text: clickedLinkUrl,
                                        simplify: shouldSimplify,
                                        readingLevel: selectedLevel,
                                      }),
                                    });
                                    const data = await res.json();
                                    if (!res.ok) throw new Error(data.error || "Failed to load link.");
                                    setContentTitle(data.title || "Reading Content");
                                    setSourceUrl(data.sourceUrl || null);
                                    setWebsitePreviewUrl(data.websitePreviewUrl || null);
                                    setWebsiteSnapshotHtml(data.websiteSnapshotHtml || null);
                                    setShowWebsitePreview(true);
                                    setClickedLinkUrl(null);
                                    setOriginalText(data.originalText || "");
                                    if (shouldSimplify) {
                                      setSimplifiedCache({
                                        [selectedLevel]:
                                          data.simplifiedText || data.originalText || "",
                                      });
                                    } else {
                                      setSimplifiedCache({});
                                    }
                                    setViewMode(targetView);
                                    setPendingMode(targetView);
                                    setActiveBlockIndex(0);
                                  } catch (err: unknown) {
                                    setError(
                                      err instanceof Error ? err.message : "Failed to load link."
                                    );
                                  } finally {
                                    setLoading(false);
                                  }
                                })();
                              }}
                            >
                              Load Link in EquiRead
                            </Button>
                            <a
                              href={clickedLinkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: currentTheme.link }}
                              className="inline-flex items-center gap-1 underline font-medium"
                            >
                              Open Tab
                              <Launch size={12} aria-hidden="true" />
                            </a>
                          </>
                        )}
                        {ttsStatus !== "idle" && (
                          <Button kind="danger--tertiary" size="sm" onClick={stopSpeech}>
                            Stop
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {!websiteSnapshotHtml && websitePreviewUrl && showWebsitePreview && (
                    <div
                      style={{ borderColor: currentTheme.border }}
                      className="overflow-hidden border bg-[#f4f4f4]"
                    >
                      <div
                        style={{ borderColor: currentTheme.border }}
                        className="border-b px-3 py-1.5 text-xs font-medium text-[#525252]"
                      >
                        Live Website Preview (what EquiRead is reading)
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={websitePreviewUrl}
                        alt={`Visual preview of ${contentTitle}`}
                        className="max-h-[260px] w-full object-cover object-top"
                      />
                    </div>
                  )}
                </div>

                <div
                  className={
                    websiteSnapshotHtml && showWebsitePreview
                      ? "grid gap-4 lg:grid-cols-12"
                      : "block"
                  }
                >
                  <div
                    style={{ border: `1px solid ${currentTheme.border}` }}
                    className={`flex flex-col overflow-hidden ${
                      websiteSnapshotHtml && showWebsitePreview ? "lg:col-span-4" : ""
                    }`}
                  >
                    {websiteSnapshotHtml && showWebsitePreview && (
                      <div
                        style={{
                          borderBottom: `1px solid ${currentTheme.border}`,
                          padding: "8px 12px",
                        }}
                        className="bg-[#f4f4f4] text-xs font-medium text-[#161616]"
                      >
                        Easy-Read Text (click any section to read aloud)
                      </div>
                    )}
                    <div
                      ref={readingPaneRef}
                      style={{
                        fontSize: `${fontSize}px`,
                        lineHeight,
                        letterSpacing: `${letterSpacing}px`,
                        wordSpacing: `${wordSpacing}px`,
                      }}
                      className="flex max-h-[82vh] flex-col gap-3.5 overflow-y-auto p-4"
                    >
                      {parsedBlocks.map((block, idx) => {
                        if (skippedNavIndices.has(idx)) {
                          return null;
                        }
                        const navItems = navGroups.get(idx);
                        if (navItems && block.kind === "h3") {
                          return (
                            <details
                              key={idx}
                              style={{ borderColor: currentTheme.border }}
                              className="border bg-[#f8f9fb] px-3 py-2 text-xs text-[#161616]"
                            >
                              <summary className="cursor-pointer font-semibold">
                                {block.text} ({navItems.length} items)
                              </summary>
                              <ul className="mt-2 list-disc space-y-1 pl-5">
                                {navItems.map((item, i) => (
                                  <li key={i}>
                                    {renderInlineMarkdown(item, currentTheme.link)}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          );
                        }
                    const isActive =
                      speakingBlockIndex === idx || (focusLine && activeBlockIndex === idx);
                    const isDimmed =
                      (focusLine || speakingBlockIndex !== null) && !isActive;

                    const commonStyle: React.CSSProperties = {
                      backgroundColor: isActive
                        ? currentTheme.focusBg
                        : block.kind === "callout"
                          ? currentTheme.calloutBg
                          : "transparent",
                      opacity: isDimmed ? 0.45 : 1,
                      borderLeft: isActive
                        ? "4px solid #0f62fe"
                        : block.kind === "callout"
                          ? "4px solid #f1c21b"
                          : "4px solid transparent",
                    };

                    if (block.kind === "h3") {
                      return (
                        <h3
                          key={idx}
                          data-reader-block={idx}
                          tabIndex={0}
                          onClick={() => handleBlockActivate(idx)}
                          onFocus={() => setActiveBlockIndex(idx)}
                          style={{ ...commonStyle, fontSize: `${Math.round(fontSize * 1.25)}px` }}
                          className="mt-3 cursor-pointer px-3 py-1 font-semibold focus:outline-2 focus:outline-[#0f62fe]"
                        >
                          {renderInlineMarkdown(block.text, currentTheme.link)}
                        </h3>
                      );
                    }
                    if (block.kind === "h4") {
                      return (
                        <h4
                          key={idx}
                          data-reader-block={idx}
                          tabIndex={0}
                          onClick={() => handleBlockActivate(idx)}
                          onFocus={() => setActiveBlockIndex(idx)}
                          style={{ ...commonStyle, fontSize: `${Math.round(fontSize * 1.1)}px` }}
                          className="mt-2 cursor-pointer px-3 py-1 font-semibold focus:outline-2 focus:outline-[#0f62fe]"
                        >
                          {renderInlineMarkdown(block.text, currentTheme.link)}
                        </h4>
                      );
                    }
                    if (block.kind === "ul") {
                      return (
                        <ul
                          key={idx}
                          data-reader-block={idx}
                          tabIndex={0}
                          onClick={() => handleBlockActivate(idx)}
                          onFocus={() => setActiveBlockIndex(idx)}
                          style={commonStyle}
                          className="cursor-pointer list-disc space-y-1.5 pl-8 pr-3 py-1.5 focus:outline-2 focus:outline-[#0f62fe]"
                        >
                          {block.items.map((item, i) => (
                            <li key={i}>
                              {renderInlineMarkdown(item, currentTheme.link)}
                            </li>
                          ))}
                        </ul>
                      );
                    }
                    if (block.kind === "table") {
                      if (block.rows.length === 0) return null;
                      return (
                        <div
                          key={idx}
                          data-reader-block={idx}
                          tabIndex={0}
                          onClick={() => handleBlockActivate(idx)}
                          onFocus={() => setActiveBlockIndex(idx)}
                          style={{ ...commonStyle, borderColor: currentTheme.border }}
                          className="overflow-x-auto border px-3 py-2 focus:outline-2 focus:outline-[#0f62fe]"
                        >
                          <table className="w-full border-collapse text-left">
                            <thead>
                              <tr>
                                {block.rows[0].map((cell, cIdx) => (
                                  <th
                                    key={cIdx}
                                    scope="col"
                                    style={{ borderColor: currentTheme.border }}
                                    className="border-b-2 px-3 py-2 font-semibold"
                                  >
                                    {renderInlineMarkdown(cell, currentTheme.link)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {block.rows.slice(1).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      style={{ borderColor: currentTheme.border }}
                                      className="border-b px-3 py-2"
                                    >
                                      {renderInlineMarkdown(cell, currentTheme.link)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                            </table>
                          </div>
                        );
                      }
                      if (block.kind === "ol") {
                        return (
                          <ol
                            key={idx}
                            data-reader-block={idx}
                            tabIndex={0}
                            onClick={() => handleBlockActivate(idx)}
                            onFocus={() => setActiveBlockIndex(idx)}
                            style={commonStyle}
                            className="cursor-pointer list-decimal space-y-1.5 pl-8 pr-3 py-1.5 focus:outline-2 focus:outline-[#0f62fe]"
                          >
                            {block.items.map((item, i) => (
                              <li key={i}>
                                {renderInlineMarkdown(item, currentTheme.link)}
                              </li>
                            ))}
                          </ol>
                        );
                      }

                      return (
                        <p
                          key={idx}
                          data-reader-block={idx}
                          tabIndex={0}
                          onClick={() => handleBlockActivate(idx)}
                          onFocus={() => setActiveBlockIndex(idx)}
                          style={commonStyle}
                          className="cursor-pointer px-3 py-1.5 transition focus:outline-2 focus:outline-[#0f62fe]"
                        >
                          {renderInlineMarkdown(block.text, currentTheme.link)}
                        </p>
                      );
                  })}
                    </div>
                  </div>

                  {websiteSnapshotHtml && showWebsitePreview && (
                    <div
                      style={{ border: `1px solid ${currentTheme.border}` }}
                      className="flex flex-col overflow-auto bg-white lg:col-span-8"
                    >
                      <div
                        style={{
                          borderBottom: `1px solid ${currentTheme.border}`,
                          padding: "8px 12px",
                        }}
                        className="flex flex-wrap items-center justify-between gap-2 bg-[#f4f4f4] text-xs font-medium text-[#161616]"
                      >
                        <span>
                          Full Website View (scroll or click any element to hear it read aloud)
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] text-[#525252]">Zoom:</span>
                          {[0.65, 0.75, 0.9, 1].map((z) => (
                            <button
                              key={z}
                              type="button"
                              onClick={() => setWebsiteZoom(z)}
                              className={`border px-1.5 py-0.5 text-[11px] ${
                                websiteZoom === z
                                  ? "border-[#0f62fe] bg-[#0f62fe] text-white"
                                  : "border-[#c6c6c6] bg-white text-[#161616]"
                              }`}
                            >
                              {Math.round(z * 100)}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="h-[82vh] w-full overflow-auto">
                        <iframe
                          ref={previewIframeRef}
                          title={`Full webpage view of ${contentTitle}`}
                          srcDoc={websiteSnapshotHtml}
                          sandbox="allow-same-origin"
                          onLoad={attachIframeInteractions}
                          style={{ zoom: websiteZoom } as React.CSSProperties}
                          className="h-full min-w-[1100px] w-full border-0 bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </PageShell>
  );
}
