"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Subscript,
  Superscript,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
  Undo2,
  Redo2,
  Table as TableIcon,
  Plus,
  Trash2,
  AArrowUp,
  AArrowDown,
  RemoveFormatting,
  CheckCircle2,
  FileText,
  Link2,
  ImagePlus,
  Quote,
  Minus,
  Search,
  X,
  SeparatorHorizontal,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface WordLikeDocumentEditorProps {
  initialHtml: string;
  onChange: (updatedHtml: string) => void;
  verified: boolean;
  onToggleVerified: (nextVerified: boolean) => void;
  pageMargin?: "narrow" | "normal" | "wide";
  pageOrientation?: "portrait" | "landscape";
}

interface OutlineItem {
  id: string;
  level: number;
  text: string;
}

interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeThrough: boolean;
  subscript: boolean;
  superscript: boolean;
  justifyLeft: boolean;
  justifyCenter: boolean;
  justifyRight: boolean;
  justifyFull: boolean;
  insertUnorderedList: boolean;
  insertOrderedList: boolean;
}

const FONT_FAMILIES = [
  {
    label: "IBM Plex Sans / Inter",
    value: "'IBM Plex Sans', Inter, -apple-system, BlinkMacSystemFont, sans-serif",
  },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
  { label: "Times New Roman", value: "'Times New Roman', Times, serif" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

const FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32];
const LINE_SPACINGS = [
  { label: "1.0 (Single)", value: "1.0" },
  { label: "1.15", value: "1.15" },
  { label: "1.5", value: "1.5" },
  { label: "2.0 (Double)", value: "2.0" },
];

const PAGE_BODY_HEIGHT = 920;

function estimateElementHeight(el: Element): number {
  const tag = el.tagName.toLowerCase();
  const textLen = (el.textContent || "").trim().length;
  if (tag === "table") {
    const rows = el.querySelectorAll("tr").length;
    return Math.max(64, rows * 34 + 28);
  }
  if (tag === "figure") return 440;
  if (tag === "h1") return 54;
  if (tag === "h2" || tag === "h3") return 40;
  if (tag === "ul" || tag === "ol") {
    const items = el.querySelectorAll("li").length;
    return Math.max(36, items * 24 + 14);
  }
  return Math.max(26, Math.ceil(textLen / 84) * 22 + 14);
}

/**
 * Splits a large table into row chunks so it flows naturally across pages
 * with its <thead> repeated on continuation pages (like MS Word / Google Docs).
 */
function splitTableForBudget(
  tableEl: HTMLTableElement,
  remainingBudget: number,
  fullPageBudget: number
): string[] {
  const thead = tableEl.querySelector("thead");
  const theadHtml = thead ? thead.outerHTML : "";
  const headerWeight = thead ? 42 : 0;
  const bodyRows = Array.from(tableEl.querySelectorAll("tbody > tr"));
  const allRows =
    bodyRows.length > 0
      ? bodyRows
      : Array.from(tableEl.querySelectorAll("tr")).slice(thead ? 1 : 0);

  if (allRows.length === 0) return [tableEl.outerHTML];

  const chunks: string[] = [];
  let currentRows: string[] = [];
  let budget = remainingBudget;
  let weight = headerWeight;

  for (const row of allRows) {
    const rowH = Math.max(32, Math.ceil((row.textContent || "").length / 60) * 20 + 16);
    if (currentRows.length > 0 && weight + rowH > budget) {
      chunks.push(`<table>${theadHtml}<tbody>${currentRows.join("")}</tbody></table>`);
      currentRows = [];
      budget = fullPageBudget;
      weight = headerWeight;
    }
    currentRows.push(row.outerHTML);
    weight += rowH;
  }

  if (currentRows.length > 0) {
    chunks.push(`<table>${theadHtml}<tbody>${currentRows.join("")}</tbody></table>`);
  }

  return chunks;
}

/**
 * Splits a tall <ul> or <ol> list item-by-item across pages so the list fills
 * the remaining space on the current page instead of jumping as a whole block.
 */
function splitListForBudget(
  listEl: HTMLElement,
  remainingBudget: number,
  fullPageBudget: number
): string[] {
  const tag = listEl.tagName.toLowerCase() === "ol" ? "ol" : "ul";
  const items = Array.from(listEl.children).filter(
    (c) => c.tagName.toLowerCase() === "li"
  );
  if (items.length <= 1) return [listEl.outerHTML];

  const chunks: string[] = [];
  let currentItems: string[] = [];
  let budget = remainingBudget;
  let weight = 14;
  let startIndex = 1;
  let chunkStart = 1;

  for (const li of items) {
    const liH = Math.max(24, Math.ceil((li.textContent || "").length / 78) * 20 + 6);
    if (currentItems.length > 0 && weight + liH > budget) {
      const startAttr = tag === "ol" && chunkStart > 1 ? ` start="${chunkStart}"` : "";
      chunks.push(`<${tag}${startAttr}>${currentItems.join("")}</${tag}>`);
      currentItems = [];
      budget = fullPageBudget;
      weight = 14;
      chunkStart = startIndex;
    }
    currentItems.push(li.outerHTML);
    weight += liH;
    startIndex++;
  }

  if (currentItems.length > 0) {
    const startAttr = tag === "ol" && chunkStart > 1 ? ` start="${chunkStart}"` : "";
    chunks.push(`<${tag}${startAttr}>${currentItems.join("")}</${tag}>`);
  }

  return chunks;
}

/**
 * Splits a long paragraph at sentence/word boundaries when it exceeds remaining page space.
 */
function splitParagraphForBudget(
  pEl: HTMLElement,
  remainingBudget: number,
  fullPageBudget: number
): string[] {
  const text = (pEl.textContent || "").trim();
  if (text.length < 220 || pEl.querySelector("img, figure, table, a, strong, em, b, i")) {
    return [pEl.outerHTML];
  }
  const words = text.split(/\s+/);
  if (words.length < 20) return [pEl.outerHTML];

  const chunks: string[] = [];
  let currentWords: string[] = [];
  let budget = remainingBudget;

  const estimateWordsHeight = (wCount: number, charLen: number) =>
    Math.max(26, Math.ceil(charLen / 84) * 22 + 14);

  let currentChars = 0;
  for (const word of words) {
    const nextChars = currentChars + word.length + 1;
    if (
      currentWords.length > 6 &&
      estimateWordsHeight(currentWords.length, nextChars) > budget
    ) {
      chunks.push(`<p>${currentWords.join(" ")}</p>`);
      currentWords = [];
      currentChars = 0;
      budget = fullPageBudget;
    }
    currentWords.push(word);
    currentChars += word.length + 1;
  }

  if (currentWords.length > 0) {
    chunks.push(`<p>${currentWords.join(" ")}</p>`);
  }

  return chunks;
}

function splitHtmlIntoPages(html: string): string[] {
  if (typeof window === "undefined" || !html.trim()) {
    return [html || "<p><br/></p>"];
  }

  const explicitSegments = html
    .split(/<!--\s*PAGE_BREAK\s*-->/i)
    .map((s) => s.trim())
    .filter(Boolean);

  if (explicitSegments.length > 1) {
    const allPages: string[] = [];
    for (const seg of explicitSegments) {
      allPages.push(...splitSegmentIntoPages(seg, 1500));
    }
    return allPages.length > 0 ? allPages : [html];
  }

  return splitSegmentIntoPages(html, 860);
}

function splitSegmentIntoPages(html: string, pageBudget = 860): string[] {
  if (typeof window === "undefined" || !html.trim()) {
    return [html || "<p><br/></p>"];
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  if (!root) return [html];

  const blocks: Element[] = [];
  Array.from(root.children).forEach((child) => {
    if (child.tagName.toLowerCase() === "section" && child.children.length > 0) {
      blocks.push(...Array.from(child.children));
    } else {
      blocks.push(child);
    }
  });

  if (blocks.length === 0) return [html];

  const PAGE_BUDGET = pageBudget;
  const pages: string[] = [];
  let currentBucket: string[] = [];
  let currentWeight = 0;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const tag = block.tagName.toLowerCase();
    const h = estimateElementHeight(block);

    // Split tall tables row-by-row across pages instead of jumping the whole table
    if (tag === "table" && currentWeight + h > PAGE_BUDGET) {
      const remaining = PAGE_BUDGET - currentWeight;
      if (remaining < 140 && currentBucket.length > 0) {
        pages.push(currentBucket.join("\n"));
        currentBucket = [];
        currentWeight = 0;
      }
      const tableChunks = splitTableForBudget(
        block as HTMLTableElement,
        PAGE_BUDGET - currentWeight,
        PAGE_BUDGET
      );
      tableChunks.forEach((chunkHtml, cIdx) => {
        if (cIdx > 0 && currentBucket.length > 0) {
          pages.push(currentBucket.join("\n"));
          currentBucket = [];
          currentWeight = 0;
        }
        currentBucket.push(chunkHtml);
        currentWeight += Math.min(PAGE_BUDGET, chunkHtml.length / 8);
      });
      continue;
    }

    // Split tall lists item-by-item across pages instead of jumping the whole list
    if ((tag === "ul" || tag === "ol") && currentWeight + h > PAGE_BUDGET) {
      const remaining = PAGE_BUDGET - currentWeight;
      if (remaining < 64 && currentBucket.length > 0) {
        pages.push(currentBucket.join("\n"));
        currentBucket = [];
        currentWeight = 0;
      }
      const listChunks = splitListForBudget(
        block as HTMLElement,
        PAGE_BUDGET - currentWeight,
        PAGE_BUDGET
      );
      listChunks.forEach((chunkHtml, cIdx) => {
        if (cIdx > 0 && currentBucket.length > 0) {
          pages.push(currentBucket.join("\n"));
          currentBucket = [];
          currentWeight = 0;
        }
        currentBucket.push(chunkHtml);
        const liCount = (chunkHtml.match(/<li\b/gi) || []).length;
        currentWeight += Math.max(36, liCount * 24 + 14);
      });
      continue;
    }

    // Split long paragraphs at word boundaries instead of jumping the whole paragraph
    if (tag === "p" && currentWeight + h > PAGE_BUDGET && (block.textContent || "").length >= 220) {
      const remaining = PAGE_BUDGET - currentWeight;
      if (remaining < 60 && currentBucket.length > 0) {
        pages.push(currentBucket.join("\n"));
        currentBucket = [];
        currentWeight = 0;
      }
      const pChunks = splitParagraphForBudget(
        block as HTMLElement,
        PAGE_BUDGET - currentWeight,
        PAGE_BUDGET
      );
      pChunks.forEach((chunkHtml, cIdx) => {
        if (cIdx > 0 && currentBucket.length > 0) {
          pages.push(currentBucket.join("\n"));
          currentBucket = [];
          currentWeight = 0;
        }
        currentBucket.push(chunkHtml);
        currentWeight += Math.max(26, Math.ceil(chunkHtml.length / 84) * 22 + 14);
      });
      continue;
    }

    const isHeading = tag === "h2" || tag === "h3";
    const nextH = i + 1 < blocks.length ? estimateElementHeight(blocks[i + 1]) : 0;
    const wouldOrphanHeading =
      isHeading && currentBucket.length > 0 && currentWeight + h + Math.min(nextH, 160) > PAGE_BUDGET;

    if (
      (currentBucket.length > 0 && currentWeight + h > PAGE_BUDGET) ||
      wouldOrphanHeading
    ) {
      pages.push(currentBucket.join("\n"));
      currentBucket = [];
      currentWeight = 0;
    }
    currentBucket.push(block.outerHTML);
    currentWeight += h;
  }

  if (currentBucket.length > 0) {
    pages.push(currentBucket.join("\n"));
  }

  return pages.length > 0 ? pages : [html];
}

export default function WordLikeDocumentEditor({
  initialHtml,
  onChange,
  verified,
  onToggleVerified,
  pageMargin = "normal",
  pageOrientation = "portrait",
}: WordLikeDocumentEditorProps) {
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const deskRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const lastEmittedHtmlRef = useRef<string>("");
  const savedScrollTopRef = useRef<number | null>(null);
  const historyRef = useRef<string[][]>([]);
  const historyIdxRef = useRef<number>(-1);
  const isApplyingHistoryRef = useRef<boolean>(false);

  const [pages, setPages] = useState<string[]>(() =>
    typeof window !== "undefined"
      ? splitHtmlIntoPages(initialHtml?.trim() ? initialHtml : "<p><br/></p>")
      : [initialHtml?.trim() ? initialHtml : "<p><br/></p>"]
  );
  const [activePageIdx, setActivePageIdx] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(90);
  const [estimatedPages, setEstimatedPages] = useState<number>(1);
  const [fontFamily, setFontFamily] = useState(FONT_FAMILIES[0].value);
  const [fontSizePt, setFontSizePt] = useState<number>(12);
  const [lineSpacing, setLineSpacing] = useState<string>("1.5");
  const [blockStyle, setBlockStyle] = useState<string>("p");
  const [textColor, setTextColor] = useState<string>("#161616");
  const [highlightColor, setHighlightColor] = useState<string>("#fef08a");
  const [wordCount, setWordCount] = useState<number>(0);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [showFindReplace, setShowFindReplace] = useState<boolean>(false);
  const [findText, setFindText] = useState<string>("");
  const [replaceText, setReplaceText] = useState<string>("");
  const [activeFormats, setActiveFormats] = useState<ActiveFormats>({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    subscript: false,
    superscript: false,
    justifyLeft: true,
    justifyCenter: false,
    justifyRight: false,
    justifyFull: false,
    insertUnorderedList: false,
    insertOrderedList: false,
  });

  const getActiveEditor = (): HTMLDivElement | null => {
    return pageRefs.current[activePageIdx] ?? pageRefs.current[0] ?? null;
  };

  const updateStatsFromDom = () => {
    let totalWords = 0;
    const items: OutlineItem[] = [];
    let headingCounter = 0;

    pageRefs.current.forEach((el) => {
      if (!el) return;
      const text = el.innerText || "";
      totalWords += text.trim().split(/\s+/).filter(Boolean).length;

      el.querySelectorAll("h1, h2, h3").forEach((h) => {
        const headingText = (h.textContent || "").trim();
        if (!headingText) return;
        headingCounter++;
        if (!h.id) {
          h.id = `editor-heading-${headingCounter}`;
        }
        items.push({
          id: h.id,
          level: Number(h.tagName.slice(1)),
          text: headingText,
        });
      });
    });

    setWordCount(totalWords);
    setOutline(items);
  };

  const syncToolbarWithSelection = () => {
    const editor = getActiveEditor();
    if (!editor) return;
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode || !editor.contains(sel.anchorNode)) {
      return;
    }

    setActiveFormats({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      strikeThrough: document.queryCommandState("strikeThrough"),
      subscript: document.queryCommandState("subscript"),
      superscript: document.queryCommandState("superscript"),
      justifyLeft: document.queryCommandState("justifyLeft"),
      justifyCenter: document.queryCommandState("justifyCenter"),
      justifyRight: document.queryCommandState("justifyRight"),
      justifyFull: document.queryCommandState("justifyFull"),
      insertUnorderedList: document.queryCommandState("insertUnorderedList"),
      insertOrderedList: document.queryCommandState("insertOrderedList"),
    });

    let node: Node | null = sel.anchorNode;
    if (node.nodeType === Node.TEXT_NODE) {
      node = node.parentNode;
    }
    if (node instanceof HTMLElement) {
      const computed = window.getComputedStyle(node);
      const px = parseFloat(computed.fontSize);
      if (!Number.isNaN(px) && px > 0) {
        const pt = Math.round(px * 0.75);
        if (FONT_SIZES.includes(pt)) {
          setFontSizePt(pt);
        }
      }
    }

    let blockNode: Node | null = node;
    while (blockNode && blockNode !== editor) {
      if (blockNode instanceof HTMLElement) {
        const tag = blockNode.tagName.toLowerCase();
        if (["p", "h1", "h2", "h3", "blockquote"].includes(tag)) {
          setBlockStyle(tag);
          const lh = blockNode.style.lineHeight;
          if (lh && LINE_SPACINGS.some((s) => s.value === lh)) {
            setLineSpacing(lh);
          }
          break;
        }
      }
      blockNode = blockNode.parentNode;
    }
  };

  useEffect(() => {
    if (historyRef.current.length === 0) {
      historyRef.current = [pages];
      historyIdxRef.current = 0;
    }
    const handler = () => syncToolbarWithSelection();
    document.addEventListener("selectionchange", handler);
    return () => document.removeEventListener("selectionchange", handler);
  });

  useEffect(() => {
    if (initialHtml === lastEmittedHtmlRef.current) return;
    const nextPages = splitHtmlIntoPages(
      initialHtml?.trim() ? initialHtml : "<p><br/></p>"
    );
    historyRef.current = [nextPages];
    historyIdxRef.current = 0;
    setPages(nextPages);
    setActivePageIdx(0);
    requestAnimationFrame(() => {
      nextPages.forEach((pHtml, idx) => {
        const el = pageRefs.current[idx];
        if (el && el.innerHTML !== pHtml) {
          el.innerHTML = pHtml;
        }
      });
      updateStatsFromDom();
    });
  }, [initialHtml]);

  useLayoutEffect(() => {
    pageRefs.current = pageRefs.current.slice(0, pages.length);
    pages.forEach((pHtml, idx) => {
      const el = pageRefs.current[idx];
      if (el && el.innerHTML !== pHtml && document.activeElement !== el) {
        el.innerHTML = pHtml;
      }
    });
    if (savedScrollTopRef.current !== null && deskRef.current) {
      deskRef.current.scrollTop = savedScrollTopRef.current;
      savedScrollTopRef.current = null;
    }
    updateStatsFromDom();
  }, [pages]);

  const updatePagesPreservingScroll = (nextPages: string[]) => {
    if (deskRef.current) {
      savedScrollTopRef.current = deskRef.current.scrollTop;
    }
    setPages(nextPages);
  };

  const pushHistory = (snapshot: string[]) => {
    if (isApplyingHistoryRef.current) return;
    const current = historyRef.current[historyIdxRef.current];
    if (current && current.join("\n") === snapshot.join("\n")) return;
    const truncated = historyRef.current.slice(0, historyIdxRef.current + 1);
    truncated.push(snapshot);
    if (truncated.length > 80) truncated.shift();
    historyRef.current = truncated;
    historyIdxRef.current = truncated.length - 1;
  };

  const applyUndoRedo = (direction: -1 | 1) => {
    const nextIdx = historyIdxRef.current + direction;
    if (nextIdx < 0 || nextIdx >= historyRef.current.length) return;
    historyIdxRef.current = nextIdx;
    const snapshot = [...historyRef.current[nextIdx]];
    isApplyingHistoryRef.current = true;
    if (deskRef.current) {
      savedScrollTopRef.current = deskRef.current.scrollTop;
    }
    setPages(snapshot);
    requestAnimationFrame(() => {
      snapshot.forEach((pHtml, i) => {
        const el = pageRefs.current[i];
        if (el) el.innerHTML = pHtml;
      });
      const joined = snapshot.join("\n<!-- PAGE_BREAK -->\n");
      lastEmittedHtmlRef.current = joined;
      updateStatsFromDom();
      onChange(joined);
      isApplyingHistoryRef.current = false;
    });
  };

  const emitAllPages = (nextPages?: string[]) => {
    const currentPages =
      nextPages ??
      pages.map((existing, idx) => pageRefs.current[idx]?.innerHTML ?? existing);
    pushHistory(currentPages);
    const joined = currentPages.join("\n<!-- PAGE_BREAK -->\n");
    lastEmittedHtmlRef.current = joined;
    updateStatsFromDom();
    syncToolbarWithSelection();
    onChange(joined);
  };

  const focusPageAt = (targetIdx: number, atEnd: boolean) => {
    requestAnimationFrame(() => {
      const target = pageRefs.current[targetIdx];
      if (!target) return;
      target.focus({ preventScroll: true });
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(!atEnd);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      setActivePageIdx(targetIdx);
    });
  };

  const isCaretAtStartOfElement = (el: HTMLElement): boolean => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const preRange = document.createRange();
    preRange.selectNodeContents(el);
    preRange.setEnd(range.startContainer, range.startOffset);
    return preRange.toString().replace(/[\u200B\s]/g, "").length === 0;
  };

  const isCaretAtEndOfElement = (el: HTMLElement): boolean => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const postRange = document.createRange();
    postRange.selectNodeContents(el);
    postRange.setStart(range.endContainer, range.endOffset);
    return postRange.toString().trim().length === 0;
  };

  const insertPageBreakAtCursor = (idx: number) => {
    const el = pageRefs.current[idx];
    if (!el) return;
    const currentPages = pages.map(
      (existing, i) => pageRefs.current[i]?.innerHTML ?? existing
    );

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      const afterRange = document.createRange();
      afterRange.setStart(range.endContainer, range.endOffset);
      afterRange.setEnd(el, el.childNodes.length);
      const frag = afterRange.extractContents();
      const temp = document.createElement("div");
      temp.appendChild(frag);
      const movedHtml = temp.innerHTML.trim() || "<p><br/></p>";
      const keptHtml = el.innerHTML.trim() || "<p><br/></p>";

      const nextPages = [...currentPages];
      nextPages.splice(idx, 1, keptHtml, movedHtml);
      updatePagesPreservingScroll(nextPages);
      emitAllPages(nextPages);
      focusPageAt(idx + 1, false);
      return;
    }

    const nextPages = [...currentPages];
    nextPages.splice(idx + 1, 0, "<p><br/></p>");
    updatePagesPreservingScroll(nextPages);
    emitAllPages(nextPages);
    focusPageAt(idx + 1, false);
  };

  const handlePageKeyDown = (
    idx: number,
    e: React.KeyboardEvent<HTMLDivElement>
  ) => {
    const el = pageRefs.current[idx];
    if (!el) return;

    const mod = e.metaKey || e.ctrlKey;

    // Undo / Redo across the whole document
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      applyUndoRedo(e.shiftKey ? 1 : -1);
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      applyUndoRedo(1);
      return;
    }

    if (e.key === "Enter" && mod) {
      e.preventDefault();
      insertPageBreakAtCursor(idx);
      return;
    }

    // Safely delete only the targeted figure/image when Backspace or Delete is pressed on it
    if (e.key === "Backspace" || e.key === "Delete") {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const startEl =
          range.startContainer instanceof HTMLElement
            ? range.startContainer
            : range.startContainer.parentElement;
        const fig = startEl?.closest("figure") as HTMLElement | null;
        const inFigCaption = Boolean(startEl?.closest("figcaption"));
        const directImg =
          startEl?.tagName.toLowerCase() === "img"
            ? startEl
            : (range.startContainer instanceof HTMLElement &&
                range.startContainer.childNodes[range.startOffset] instanceof HTMLImageElement
                ? (range.startContainer.childNodes[range.startOffset] as HTMLElement)
                : null);

        if (fig && el.contains(fig) && !inFigCaption) {
          e.preventDefault();
          fig.remove();
          emitAllPages();
          return;
        }
        if (directImg && el.contains(directImg)) {
          e.preventDefault();
          const parentFig = directImg.closest("figure");
          if (parentFig && el.contains(parentFig)) {
            parentFig.remove();
          } else {
            directImg.remove();
          }
          emitAllPages();
          return;
        }
      }
    }
  };

  const handlePageInput = (idx: number) => {
    const el = pageRefs.current[idx];
    if (el) {
      setEstimatedPages(Math.max(1, Math.ceil(el.scrollHeight / PAGE_BODY_HEIGHT)));
    }
    emitAllPages();
  };

  const exec = (command: string, value?: string) => {
    const editor = getActiveEditor();
    editor?.focus();
    document.execCommand(command, false, value);
    emitAllPages();
  };

  const applyFontSize = (nextPt: number) => {
    const clamped = Math.max(8, Math.min(48, nextPt));
    setFontSizePt(clamped);
    const editor = getActiveEditor();
    editor?.focus();

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (range.collapsed) return;

    let ancestor: Node | null = range.commonAncestorContainer;
    if (ancestor.nodeType === Node.TEXT_NODE) {
      ancestor = ancestor.parentNode;
    }
    if (
      ancestor instanceof HTMLSpanElement &&
      ancestor.style.fontSize &&
      ancestor.textContent === range.toString()
    ) {
      ancestor.style.fontSize = `${clamped}pt`;
      emitAllPages();
      return;
    }

    const span = document.createElement("span");
    span.style.fontSize = `${clamped}pt`;
    try {
      const extracted = range.extractContents();
      extracted.querySelectorAll("span[style*='font-size']").forEach((inner) => {
        const parent = inner.parentNode;
        while (inner.firstChild && parent) {
          parent.insertBefore(inner.firstChild, inner);
        }
        inner.remove();
      });
      span.appendChild(extracted);
      range.insertNode(span);
    } catch {
      document.execCommand("fontSize", false, "4");
      editor?.querySelectorAll('font[size="4"]').forEach((el) => {
        const replacement = document.createElement("span");
        replacement.style.fontSize = `${clamped}pt`;
        replacement.innerHTML = el.innerHTML;
        el.replaceWith(replacement);
      });
    }
    emitAllPages();
  };

  const applyLineSpacing = (spacing: string) => {
    setLineSpacing(spacing);
    const editor = getActiveEditor();
    if (!editor) return;
    editor.focus();

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      const blocks = editor.querySelectorAll("p, li, blockquote, h1, h2, h3");
      let applied = false;
      blocks.forEach((blk) => {
        if (
          blk instanceof HTMLElement &&
          (range.intersectsNode(blk) || blk.contains(sel.anchorNode))
        ) {
          blk.style.lineHeight = spacing;
          applied = true;
        }
      });
      if (applied) {
        emitAllPages();
        return;
      }
    }

    pageRefs.current.forEach((el) => {
      if (el) el.style.lineHeight = spacing;
    });
    emitAllPages();
  };

  const applyHeadingOrParagraph = (tag: string) => {
    setBlockStyle(tag);
    // If cursor is currently trapped inside a bullet/numbered list, exit the list first
    // so headings or paragraphs don't stay stuck as list items.
    if (document.queryCommandState("insertUnorderedList")) {
      document.execCommand("insertUnorderedList", false);
    } else if (document.queryCommandState("insertOrderedList")) {
      document.execCommand("insertOrderedList", false);
    }
    exec("formatBlock", `<${tag}>`);
  };

  const handleFontFamilyChange = (family: string) => {
    setFontFamily(family);
    exec("fontName", family);
  };

  const insertLink = () => {
    const url = window.prompt("Enter hyperlink URL (https://...):", "https://");
    if (!url || !url.trim()) return;
    exec("createLink", url.trim());
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const alt =
      window.prompt(
        "Enter accessible alternative text (WCAG 1.1.1) describing this image:",
        file.name.replace(/\.[^/.]+$/, "")
      ) || "Embedded figure";
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl) return;
      const safeAlt = alt.replace(/"/g, "&quot;");
      exec(
        "insertHTML",
        `<figure><img src="${dataUrl}" alt="${safeAlt}" /><figcaption>${safeAlt}</figcaption></figure><p><br/></p>`
      );
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleReplaceAll = () => {
    if (!findText) return;
    let changed = false;
    pageRefs.current.forEach((el) => {
      if (!el) return;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (node.nodeValue && node.nodeValue.includes(findText)) {
          node.nodeValue = node.nodeValue.split(findText).join(replaceText);
          changed = true;
        }
      }
    });
    if (changed) emitAllPages();
  };

  const getActiveCell = (): HTMLTableCellElement | null => {
    const sel = window.getSelection();
    const editor = getActiveEditor();
    if (!sel || !sel.anchorNode || !editor) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== editor) {
      if (node instanceof HTMLTableCellElement) return node;
      node = node.parentNode;
    }
    return null;
  };

  const insertNewTable = () => {
    const html = `
      <table>
        <thead>
          <tr>
            <th scope="col">Column 1</th>
            <th scope="col">Column 2</th>
            <th scope="col">Column 3</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td></td>
            <td></td>
            <td></td>
          </tr>
        </tbody>
      </table><p><br/></p>
    `;
    exec("insertHTML", html);
  };

  const addTableRow = () => {
    const cell = getActiveCell();
    const row = cell?.parentElement as HTMLTableRowElement | null;
    const table = row?.closest("table");
    if (!row || !table) return;

    const colCount = row.cells.length;
    const newRow = document.createElement("tr");
    for (let i = 0; i < colCount; i++) {
      const td = document.createElement("td");
      td.textContent = "";
      newRow.appendChild(td);
    }
    row.after(newRow);
    emitAllPages();
  };

  const deleteTableRow = () => {
    const cell = getActiveCell();
    const row = cell?.parentElement as HTMLTableRowElement | null;
    const table = row?.closest("table");
    if (!row || !table) return;

    if (table.rows.length <= 1) {
      table.remove();
    } else {
      row.remove();
    }
    emitAllPages();
  };

  const addTableColumn = () => {
    const cell = getActiveCell();
    const table = cell?.closest("table");
    if (!cell || !table) return;

    const colIdx = cell.cellIndex;
    Array.from(table.rows).forEach((tr, rIdx) => {
      const isHeader = rIdx === 0 && tr.parentElement?.tagName === "THEAD";
      const newCell = document.createElement(isHeader ? "th" : "td");
      if (isHeader) {
        newCell.setAttribute("scope", "col");
        newCell.textContent = "New Column";
      }
      const refCell = tr.cells[colIdx + 1] || null;
      tr.insertBefore(newCell, refCell);
    });
    emitAllPages();
  };

  const deleteTableColumn = () => {
    const cell = getActiveCell();
    const table = cell?.closest("table");
    if (!cell || !table) return;

    const colIdx = cell.cellIndex;
    Array.from(table.rows).forEach((tr) => {
      if (tr.cells.length > 1 && tr.cells[colIdx]) {
        tr.deleteCell(colIdx);
      }
    });
    emitAllPages();
  };

  const handleAddBlankPage = () => {
    const currentPages = pages.map(
      (existing, idx) => pageRefs.current[idx]?.innerHTML ?? existing
    );
    const nextPages = [...currentPages, "<p><br/></p>"];
    updatePagesPreservingScroll(nextPages);
    emitAllPages(nextPages);
    focusPageAt(nextPages.length - 1, false);
  };

  const handleDeletePage = (idxToDelete: number) => {
    if (pages.length <= 1) return;
    const currentPages = pages.map(
      (existing, idx) => pageRefs.current[idx]?.innerHTML ?? existing
    );
    const nextPages = currentPages.filter((_, i) => i !== idxToDelete);
    updatePagesPreservingScroll(nextPages);
    emitAllPages(nextPages);
    focusPageAt(Math.max(0, idxToDelete - 1), true);
  };

  const scrollToHeading = (id: string) => {
    for (let i = 0; i < pageRefs.current.length; i++) {
      const el = pageRefs.current[i];
      const target = el?.querySelector(`#${CSS.escape(id)}`);
      if (target) {
        setActivePageIdx(i);
        requestAnimationFrame(() => {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        break;
      }
    }
  };

  return (
    <div className="eq-editor-shell">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleImageUpload}
        className="hidden"
      />

      {/* Frozen Ribbon Toolbar */}
      <div className="eq-editor-toolbar" role="toolbar" aria-label="Document formatting toolbar">
        <div className="eq-tb-group">
          <button
            type="button"
            onClick={() => applyUndoRedo(-1)}
            title="Undo (Ctrl/Cmd+Z)"
            className="eq-tb-btn"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyUndoRedo(1)}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            className="eq-tb-btn"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="eq-tb-group">
          <select
            aria-label="Text style"
            value={blockStyle}
            onChange={(e) => applyHeadingOrParagraph(e.target.value)}
            className="eq-tb-select"
          >
            <option value="p">Normal Text</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
            <option value="blockquote">Blockquote</option>
          </select>

          <select
            aria-label="Font family"
            value={fontFamily}
            onChange={(e) => handleFontFamilyChange(e.target.value)}
            className="eq-tb-select"
            style={{ maxWidth: "150px" }}
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Font size"
            value={fontSizePt}
            onChange={(e) => applyFontSize(Number(e.target.value))}
            className="eq-tb-select"
          >
            {FONT_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz} pt
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => applyFontSize(fontSizePt + 2)}
            title="Increase Font Size"
            className="eq-tb-btn"
          >
            <AArrowUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyFontSize(fontSizePt - 2)}
            title="Decrease Font Size"
            className="eq-tb-btn"
          >
            <AArrowDown className="w-4 h-4" />
          </button>

          <select
            aria-label="Line spacing"
            title="Line Spacing"
            value={lineSpacing}
            onChange={(e) => applyLineSpacing(e.target.value)}
            className="eq-tb-select"
          >
            {LINE_SPACINGS.map((ls) => (
              <option key={ls.value} value={ls.value}>
                {ls.label}
              </option>
            ))}
          </select>
        </div>

        <div className="eq-tb-group">
          <button
            type="button"
            onClick={() => exec("bold")}
            title="Bold (Ctrl/Cmd+B)"
            aria-pressed={activeFormats.bold}
            className={`eq-tb-btn ${activeFormats.bold ? "eq-tb-active" : ""}`}
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("italic")}
            title="Italic (Ctrl/Cmd+I)"
            aria-pressed={activeFormats.italic}
            className={`eq-tb-btn ${activeFormats.italic ? "eq-tb-active" : ""}`}
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("underline")}
            title="Underline (Ctrl/Cmd+U)"
            aria-pressed={activeFormats.underline}
            className={`eq-tb-btn ${activeFormats.underline ? "eq-tb-active" : ""}`}
          >
            <Underline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("strikeThrough")}
            title="Strikethrough"
            aria-pressed={activeFormats.strikeThrough}
            className={`eq-tb-btn ${activeFormats.strikeThrough ? "eq-tb-active" : ""}`}
          >
            <Strikethrough className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("subscript")}
            title="Subscript"
            aria-pressed={activeFormats.subscript}
            className={`eq-tb-btn ${activeFormats.subscript ? "eq-tb-active" : ""}`}
          >
            <Subscript className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("superscript")}
            title="Superscript"
            aria-pressed={activeFormats.superscript}
            className={`eq-tb-btn ${activeFormats.superscript ? "eq-tb-active" : ""}`}
          >
            <Superscript className="w-4 h-4" />
          </button>
        </div>

        <div className="eq-tb-group">
          <label className="eq-tb-color" title="Font Color">
            <span style={{ color: textColor, fontWeight: 700, textDecoration: "underline" }}>A</span>
            <input
              type="color"
              value={textColor}
              onChange={(e) => {
                setTextColor(e.target.value);
                exec("foreColor", e.target.value);
              }}
            />
          </label>
          <label className="eq-tb-color" title="Highlight Color">
            <span
              style={{
                backgroundColor: highlightColor,
                padding: "0 4px",
                borderRadius: "2px",
                fontSize: "11px",
                fontWeight: 600,
              }}
            >
              ab
            </span>
            <input
              type="color"
              value={highlightColor}
              onChange={(e) => {
                setHighlightColor(e.target.value);
                exec("hiliteColor", e.target.value);
              }}
            />
          </label>
        </div>

        <div className="eq-tb-group">
          <button
            type="button"
            onClick={() => exec("justifyLeft")}
            title="Align Left"
            aria-pressed={activeFormats.justifyLeft}
            className={`eq-tb-btn ${activeFormats.justifyLeft ? "eq-tb-active" : ""}`}
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("justifyCenter")}
            title="Align Center"
            aria-pressed={activeFormats.justifyCenter}
            className={`eq-tb-btn ${activeFormats.justifyCenter ? "eq-tb-active" : ""}`}
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("justifyRight")}
            title="Align Right"
            aria-pressed={activeFormats.justifyRight}
            className={`eq-tb-btn ${activeFormats.justifyRight ? "eq-tb-active" : ""}`}
          >
            <AlignRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("justifyFull")}
            title="Justify"
            aria-pressed={activeFormats.justifyFull}
            className={`eq-tb-btn ${activeFormats.justifyFull ? "eq-tb-active" : ""}`}
          >
            <AlignJustify className="w-4 h-4" />
          </button>
        </div>

        <div className="eq-tb-group">
          <button
            type="button"
            onClick={() => exec("insertUnorderedList")}
            title="Bulleted List"
            aria-pressed={activeFormats.insertUnorderedList}
            className={`eq-tb-btn ${activeFormats.insertUnorderedList ? "eq-tb-active" : ""}`}
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("insertOrderedList")}
            title="Numbered List"
            aria-pressed={activeFormats.insertOrderedList}
            className={`eq-tb-btn ${activeFormats.insertOrderedList ? "eq-tb-active" : ""}`}
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => exec("indent")} title="Increase Indent" className="eq-tb-btn">
            <IndentIncrease className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => exec("outdent")} title="Decrease Indent" className="eq-tb-btn">
            <IndentDecrease className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => exec("removeFormat")} title="Clear Formatting" className="eq-tb-btn">
            <RemoveFormatting className="w-4 h-4" />
          </button>
        </div>

        <div className="eq-tb-group">
          <button type="button" onClick={insertLink} title="Insert Hyperlink" className="eq-tb-btn">
            <Link2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            title="Insert Image with Alt Text"
            className="eq-tb-btn"
          >
            <ImagePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyHeadingOrParagraph("blockquote")}
            title="Insert Blockquote"
            className="eq-tb-btn"
          >
            <Quote className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("insertHorizontalRule")}
            title="Insert Divider Line"
            className="eq-tb-btn"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => insertPageBreakAtCursor(activePageIdx)}
            title="Insert Page Break (Ctrl/Cmd + Enter)"
            className="eq-tb-btn"
          >
            <SeparatorHorizontal className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowFindReplace((v) => !v)}
            title="Find and Replace"
            className={`eq-tb-btn ${showFindReplace ? "eq-tb-active" : ""}`}
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        <div className="eq-tb-group" style={{ borderRight: "none" }}>
          <button type="button" onClick={insertNewTable} title="Insert Table" className="eq-tb-pill">
            <TableIcon className="w-3.5 h-3.5" />
            Table
          </button>
          <button type="button" onClick={addTableRow} title="Add Row Below Active Cell" className="eq-tb-pill">
            <Plus className="w-3 h-3" /> Row
          </button>
          <button type="button" onClick={addTableColumn} title="Add Column Right of Active Cell" className="eq-tb-pill">
            <Plus className="w-3 h-3" /> Col
          </button>
          <button type="button" onClick={deleteTableRow} title="Delete Active Row" className="eq-tb-pill eq-tb-danger">
            <Trash2 className="w-3 h-3" /> Row
          </button>
          <button type="button" onClick={deleteTableColumn} title="Delete Active Column" className="eq-tb-pill eq-tb-danger">
            <Trash2 className="w-3 h-3" /> Col
          </button>
        </div>

        <div className="eq-tb-group" style={{ borderRight: "none" }}>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(50, z - 10))}
            title="Zoom Out"
            aria-label="Zoom Out"
            className="eq-tb-btn"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(100)}
            title="Reset Zoom to 100%"
            className="eq-tb-pill"
            style={{ minWidth: "46px", justifyContent: "center" }}
          >
            {zoom}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(150, z + 10))}
            title="Zoom In"
            aria-label="Zoom In"
            className="eq-tb-btn"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showFindReplace && (
        <div className="eq-find-bar">
          <input
            type="text"
            placeholder="Find text..."
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            className="eq-tb-select"
            style={{ minWidth: "160px" }}
          />
          <input
            type="text"
            placeholder="Replace with..."
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            className="eq-tb-select"
            style={{ minWidth: "160px" }}
          />
          <button type="button" onClick={handleReplaceAll} className="eq-tb-pill">
            Replace All
          </button>
          <button
            type="button"
            onClick={() => setShowFindReplace(false)}
            title="Close Find & Replace"
            className="eq-tb-btn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Frozen Workspace Frame: Outline Sidebar + Separate Real Page Cards */}
      <div className="eq-editor-workspace">
        <aside className="eq-editor-outline" aria-label="Document structure outline">
          <div className="eq-outline-header">
            <FileText className="w-3.5 h-3.5" />
            <span>Document Outline</span>
          </div>
          {outline.length === 0 ? (
            <p className="eq-outline-empty">
              Add Heading 1, 2, or 3 to build a navigable outline.
            </p>
          ) : (
            <nav className="eq-outline-nav">
              {outline.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToHeading(item.id)}
                  className={`eq-outline-item eq-outline-lvl-${item.level}`}
                  title={item.text}
                >
                  {item.text}
                </button>
              ))}
            </nav>
          )}
        </aside>

        <div
          ref={deskRef}
          className="eq-editor-desk"
          style={{
            padding: "28px 24px",
            backgroundColor: "#eef1f5",
            overflowY: "auto",
            flex: 1,
            minHeight: 0,
          }}
        >
          <div
            className="eq-paged-wrapper"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "18px",
              width: "100%",
              maxWidth: pageOrientation === "landscape" ? "1123px" : "794px",
              zoom: zoom / 100,
            }}
          >
            {pages.map((_, idx) => (
              <div
                key={idx}
                className="eq-page-card"
                style={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #d0d7de",
                  boxShadow: "0 4px 16px rgba(0, 0, 0, 0.08)",
                  borderRadius: "3px",
                }}
              >
                <div
                  className="eq-page-card-header"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 24px",
                    backgroundColor: "#fafbfc",
                    borderBottom: "1px solid #eceef2",
                    fontSize: "11px",
                    fontWeight: 600,
                    color: "#6f6f6f",
                  }}
                >
                  <span>
                    A4 {pageOrientation === "landscape" ? "Landscape" : "Portrait"} — Page {idx + 1} of {pages.length}
                  </span>
                  <span className="text-[11px] font-normal text-[#8d8d8d]">
                    Margin: {pageMargin}
                  </span>
                </div>
                <div
                  ref={(el) => {
                    pageRefs.current[idx] = el;
                  }}
                  contentEditable
                  suppressContentEditableWarning
                  onFocus={() => setActivePageIdx(idx)}
                  onKeyDown={(e) => handlePageKeyDown(idx, e)}
                  onInput={() => handlePageInput(idx)}
                  role="textbox"
                  aria-multiline="true"
                  aria-label="Editable document"
                  className="word-page-canvas eq-page-body"
                  style={{
                    minHeight: `${pageOrientation === "landscape" ? 794 : 1123}px`,
                    padding:
                      pageMargin === "narrow"
                        ? "32px 36px 40px"
                        : pageMargin === "wide"
                          ? "64px 72px 72px"
                          : "48px 56px 56px",
                    backgroundColor: "#ffffff",
                    color: "#161616",
                    outline: "none",
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Frozen Status Footer */}
      <div className="eq-editor-footer">
        <div className="eq-footer-meta">
          <span>
            <strong>~{estimatedPages}</strong>{" "}
            {estimatedPages === 1 ? "page" : "pages"}
          </span>
          <span>•</span>
          <span>
            <strong>{wordCount}</strong> words
          </span>
          <span>•</span>
          <span>
            <strong>{outline.length}</strong> headings
          </span>
          <span>•</span>
          <span>Full native editing • Ctrl/Cmd+Enter inserts page break</span>
        </div>

        <button
          type="button"
          onClick={() => onToggleVerified(!verified)}
          className={`eq-verify-btn ${verified ? "eq-verified" : "eq-unverified"}`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {verified ? "Human Verified" : "Mark as Human Verified"}
        </button>
      </div>
    </div>
  );
}
