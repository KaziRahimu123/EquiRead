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
} from "lucide-react";

interface WordLikeDocumentEditorProps {
  initialHtml: string;
  onChange: (updatedHtml: string) => void;
  verified: boolean;
  onToggleVerified: (nextVerified: boolean) => void;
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
  if (tag === "figure") return 200;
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

function splitHtmlIntoPages(html: string): string[] {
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

  const PAGE_BUDGET = 860;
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
    splitHtmlIntoPages(initialHtml)
  );
  const [activePageIdx, setActivePageIdx] = useState<number>(0);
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
    const nextPages = splitHtmlIntoPages(initialHtml);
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
      const joined = snapshot.join("\n");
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
    const joined = currentPages.join("\n");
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

    // Backspace at very start of Page idx > 0 always pulls content up to Page idx - 1
    if (e.key === "Backspace" && idx > 0 && isCaretAtStartOfElement(el)) {
      e.preventDefault();
      const currentPages = pages.map(
        (existing, i) => pageRefs.current[i]?.innerHTML ?? existing
      );
      const curText = (el.innerText || "").trim();

      if (!curText && el.querySelectorAll("table, img, figure").length === 0) {
        const nextPages = currentPages.filter((_, i) => i !== idx);
        updatePagesPreservingScroll(nextPages);
        emitAllPages(nextPages);
        focusPageAt(idx - 1, true);
        return;
      }

      const firstBlock = el.firstElementChild;
      if (firstBlock) {
        // If firstBlock is a continuation table, pull only its first row up
        if (firstBlock.tagName.toLowerCase() === "table") {
          const firstRow = firstBlock.querySelector("tbody > tr") || firstBlock.querySelector("tr");
          const prevEl = pageRefs.current[idx - 1];
          const prevLastTable = prevEl?.lastElementChild?.tagName.toLowerCase() === "table"
            ? prevEl.lastElementChild
            : null;

          if (firstRow && prevLastTable) {
            const tbody = prevLastTable.querySelector("tbody") || prevLastTable;
            tbody.appendChild(firstRow);
            const remainingRows = firstBlock.querySelectorAll("tbody > tr").length;
            if (remainingRows === 0) firstBlock.remove();

            const nextPages = [...currentPages];
            nextPages[idx - 1] = prevEl!.innerHTML;
            const remCur = el.innerHTML.trim();
            if (!remCur) nextPages.splice(idx, 1);
            else nextPages[idx] = remCur;

            updatePagesPreservingScroll(nextPages);
            emitAllPages(nextPages);
            focusPageAt(idx - 1, true);
            return;
          }
        }

        const pulledHtml = firstBlock.outerHTML;
        firstBlock.remove();
        const remainingCur = el.innerHTML.trim();
        const nextPages = [...currentPages];
        nextPages[idx - 1] = `${nextPages[idx - 1]}\n${pulledHtml}`;
        if (!remainingCur) {
          nextPages.splice(idx, 1);
        } else {
          nextPages[idx] = remainingCur;
        }
        updatePagesPreservingScroll(nextPages);
        emitAllPages(nextPages);
        focusPageAt(idx - 1, true);
      }
      return;
    }

    if (e.key === "ArrowUp" && idx > 0 && isCaretAtStartOfElement(el)) {
      e.preventDefault();
      focusPageAt(idx - 1, true);
      return;
    }

    if (
      e.key === "ArrowDown" &&
      idx + 1 < pages.length &&
      isCaretAtEndOfElement(el)
    ) {
      e.preventDefault();
      focusPageAt(idx + 1, false);
    }
  };

  const getContentBottom = (el: HTMLElement): number => {
    const last = el.lastElementChild;
    if (!last) return 0;
    return last.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
  };

  const CONTENT_BOTTOM_LIMIT = PAGE_BODY_HEIGHT - 44; // 876px (respects 48px bottom padding)

  const handlePageInput = (idx: number) => {
    const el = pageRefs.current[idx];
    if (el && getContentBottom(el) > CONTENT_BOTTOM_LIMIT) {
      const sel = window.getSelection();
      const anchorNode = sel?.anchorNode ?? null;
      const lastChild = el.lastElementChild;

      // If overflowing inside a multi-row table, move only the overflowing bottom row(s)
      if (lastChild && lastChild.tagName.toLowerCase() === "table") {
        const rows = Array.from(lastChild.querySelectorAll("tbody > tr"));
        if (rows.length > 1) {
          const movedRows: string[] = [];
          let caretMoved = false;
          while (getContentBottom(el) > CONTENT_BOTTOM_LIMIT && rows.length > 1) {
            const r = rows.pop()!;
            if (anchorNode && r.contains(anchorNode)) caretMoved = true;
            movedRows.unshift(r.outerHTML);
            r.remove();
          }
          if (movedRows.length > 0) {
            const theadHtml = lastChild.querySelector("thead")?.outerHTML ?? "";
            const contTable = `<table>${theadHtml}<tbody>${movedRows.join("")}</tbody></table>`;
            const currentPages = pages.map(
              (existing, i) => pageRefs.current[i]?.innerHTML ?? existing
            );
            const nextPages = [...currentPages];
            if (idx + 1 < nextPages.length) {
              nextPages[idx + 1] = `${contTable}\n${nextPages[idx + 1]}`;
            } else {
              nextPages.push(contTable);
            }
            updatePagesPreservingScroll(nextPages);
            emitAllPages(nextPages);
            if (caretMoved) focusPageAt(idx + 1, false);
            return;
          }
        }
      }

      if (el.children.length > 1) {
        const movedBlocks: string[] = [];
        let caretMovedToNextPage = false;

        while (getContentBottom(el) > CONTENT_BOTTOM_LIMIT && el.children.length > 1) {
          const last = el.lastElementChild;
          if (!last) break;
          if (anchorNode && last.contains(anchorNode)) {
            caretMovedToNextPage = true;
          }
          movedBlocks.unshift(last.outerHTML);
          last.remove();
        }

        if (movedBlocks.length > 0) {
          const currentPages = pages.map(
            (existing, i) => pageRefs.current[i]?.innerHTML ?? existing
          );
          const nextPages = [...currentPages];
          const movedHtml = movedBlocks.join("\n");
          if (idx + 1 < nextPages.length) {
            nextPages[idx + 1] = `${movedHtml}\n${nextPages[idx + 1]}`;
          } else {
            nextPages.push(movedHtml);
          }
          updatePagesPreservingScroll(nextPages);
          emitAllPages(nextPages);
          if (caretMovedToNextPage) {
            focusPageAt(idx + 1, false);
          }
          return;
        }
      }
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
    for (const el of pageRefs.current) {
      const target = el?.querySelector(`#${CSS.escape(id)}`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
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
              gap: "28px",
              width: "100%",
              maxWidth: "816px",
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
                  overflow: "hidden",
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
                    Page {idx + 1} of {pages.length}
                  </span>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeletePage(idx)}
                      title={`Remove Page ${idx + 1}`}
                      aria-label={`Remove Page ${idx + 1}`}
                      className="eq-tb-btn"
                      style={{ width: "24px", height: "24px", color: "#6f6f6f" }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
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
                  aria-label={`Editable document page ${idx + 1} of ${pages.length}`}
                  className="word-page-canvas eq-page-body"
                  style={{
                    minHeight: "920px",
                    padding: "44px 56px 48px",
                    backgroundColor: "#ffffff",
                    color: "#161616",
                    outline: "none",
                  }}
                />
              </div>
            ))}

            <button
              type="button"
              onClick={handleAddBlankPage}
              className="eq-add-page-btn"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Blank Page
            </button>
          </div>
        </div>
      </div>

      {/* Frozen Status Footer */}
      <div className="eq-editor-footer">
        <div className="eq-footer-meta">
          <span>
            <strong>{pages.length}</strong> {pages.length === 1 ? "page" : "pages"}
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
          <span>Backspace at page top pulls text/rows up • Ctrl/Cmd+Enter splits page</span>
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
