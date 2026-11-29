"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  TextInput,
  Button,
  Tile,
  InlineNotification,
  InlineLoading,
  Link,
  CodeSnippet,
  Accordion,
  AccordionItem,
} from "@carbon/react";
import {
  Search,
  CheckmarkFilled,
  Launch,
  Warning,
  InformationFilled,
  ThumbsUp,
  ThumbsDown,
  Edit,
  Location,
} from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

// ── Types ─────────────────────────────────────────────────────────────────────

interface FindingCitation {
  criterionNumber: string;
  wcagVersion: string;
  conformanceLevel: string;
  officialSourceUrl: string;
  sectionAnchor: string;
  verified: boolean;
  verificationNote: string | null;
}

interface Finding {
  ruleId: string;
  title: string;
  statusLabel: string;
  plainEnglish: string;
  offendingHtml: string | null;
  suggestedFix: string | null;
  impact: "minor" | "moderate" | "serious" | "critical";
  citation: FindingCitation;
  selector: string | null;
  locationContext: string | null;
  lineNumber: number | null;
  elementSummary: string | null;
}

interface ScanResult {
  url: string;
  level: string;
  wcagVersion: string;
  conformanceLevel: string;
  overallStatus: string;
  scanMethod: string;
  playwrightErrorMessage?: string | null;
  auditId: string | null;
  findings: Finding[];
}

interface PastCheck {
  id: string;
  target_url: string | null;
  audit_type: string;
  created_at: string;
  findings: {
    overallStatus?: string;
    findings?: Finding[];
  } | null;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const checks = [
  "Text is easy to read against its background colors",
  "Everything works with just a keyboard (no mouse needed)",
  "Screen readers can navigate sections smoothly",
  "Every image has a helpful text description",
  "Buttons and form boxes clearly say what they do",
  "You can always see where your cursor or focus is on the page",
  "Headings and titles follow a clear, logical order",
];

const LEVEL_OPTIONS = [
  {
    id: "level-standard",
    value: "standard",
    title: "Standard Check (Recommended)",
    description: "Covers everyday usability and legal requirements",
    standardText: "WCAG 2.2 Level AA",
    href: "https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/",
  },
  {
    id: "level-strict",
    value: "strict",
    title: "Strict Check",
    description: "Highest level of readability, contrast, and extra support",
    standardText: "WCAG 2.2 Level AAA",
    href: "https://www.w3.org/WAI/standards-guidelines/wcag/",
  },
  {
    id: "level-basic",
    value: "basic",
    title: "Basic Check",
    description: "Essential checks for older websites",
    standardText: "WCAG 2.1 Level AA",
    href: "https://www.w3.org/WAI/standards-guidelines/wcag/new-in-21/",
  },
] as const;

const IMPACT_BADGE_CLASSES: Record<string, string> = {
  critical: "bg-[#ffd7d9] text-[#750e13] border border-[#ff8389]",
  serious: "bg-[#ffd7d9] text-[#750e13] border border-[#ff8389]",
  moderate: "bg-[#ffdbd0] text-[#5e1900] border border-[#ff9c7a]",
  minor: "bg-[#e8daff] text-[#491d8b] border border-[#be95ff]",
};

const LEVEL_LABEL: Record<string, string> = {
  standard: "WCAG 2.2 AA",
  strict: "WCAG 2.2 AAA",
  basic: "WCAG 2.1 AA",
};

function cleanPastedUrl(raw: string): string {
  const trimmed = raw.trim();
  const mdMatch = /^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/i.exec(trimmed);
  return mdMatch ? mdMatch[1].trim() : trimmed;
}

function pastRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function fallbackElementLabel(finding: Finding): string | null {
  if (finding.elementSummary) return finding.elementSummary;
  if (!finding.offendingHtml) return null;
  const tagMatch = finding.offendingHtml.match(/^<([a-z0-9-]+)([^>]*)>/i);
  if (!tagMatch) return null;
  const tag = tagMatch[1].toLowerCase();
  const attrs = tagMatch[2] ?? "";
  const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
  if (srcMatch) {
    const file = srcMatch[1].split("/").pop() || srcMatch[1];
    return `${tag}[src="${file}"]`;
  }
  const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
  if (hrefMatch) {
    return `${tag}[href="${hrefMatch[1].slice(0, 36)}"]`;
  }
  const idMatch = attrs.match(/\bid=["']([^"']+)["']/i);
  if (idMatch) return `${tag}#${idMatch[1]}`;
  return `<${tag}>`;
}

function buildSafeGuidanceHref(citation?: FindingCitation): string {
  const base =
    typeof citation?.officialSourceUrl === "string" &&
    /^https?:\/\//i.test(citation.officialSourceUrl.trim())
      ? citation.officialSourceUrl.trim()
      : "https://www.w3.org/WAI/WCAG22/quickref/";
  const anchor =
    typeof citation?.sectionAnchor === "string"
      ? citation.sectionAnchor.trim()
      : "";
  return `${base}${anchor}`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function WebsiteAccessibilityPage() {
  const [url, setUrl] = useState("");
  const [level, setLevel] = useState<string>("standard");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [disputes, setDisputes] = useState<Record<string, "confirmed" | "disputed">>({});
  const [editedFixes, setEditedFixes] = useState<Record<string, string>>({});
  const [pastChecks, setPastChecks] = useState<PastCheck[]>([]);
  const [pastLoading, setPastLoading] = useState(false);
  const appliedQueryAuditRef = useRef(false);

  const restorePastCheck = useCallback((check: PastCheck) => {
    if (!check.findings) return;
    setUrl(check.target_url ?? "");
    setLevel(check.audit_type ?? "standard");
    setDisputes({});
    setEditedFixes({});
    setError(null);
    setResult({
      url: check.target_url ?? "",
      level: check.audit_type,
      wcagVersion: check.audit_type === "basic" ? "2.1" : "2.2",
      conformanceLevel: check.audit_type === "strict" ? "AAA" : "AA",
      overallStatus: check.findings.overallStatus ?? "",
      scanMethod: "saved",
      playwrightErrorMessage: null,
      auditId: check.id,
      findings: check.findings.findings ?? [],
    });
    document.getElementById("results-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const loadPastChecks = useCallback(async () => {
    setPastLoading(true);
    try {
      const res = await fetch("/api/audits/recent");
      if (!res.ok) return;
      const data = (await res.json()) as { audits: PastCheck[] };
      const audits = data.audits ?? [];
      setPastChecks(audits);

      if (!appliedQueryAuditRef.current && typeof window !== "undefined") {
        const targetId = new URLSearchParams(window.location.search).get("auditId");
        if (targetId) {
          const match = audits.find((a) => a.id === targetId);
          if (match) {
            appliedQueryAuditRef.current = true;
            restorePastCheck(match);
          }
        }
      }
    } catch {
      // non-fatal
    } finally {
      setPastLoading(false);
    }
  }, [restorePastCheck]);

  useEffect(() => {
    void loadPastChecks();
  }, [loadPastChecks]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedUrl = cleanPastedUrl(url);
    if (!cleanedUrl) return;
    setUrl(cleanedUrl);

    setLoading(true);
    setError(null);
    setResult(null);
    setDisputes({});
    setEditedFixes({});

    try {
      const res = await fetch("/api/accessibility/website", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cleanedUrl, level }),
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? `Server error ${res.status}`);
      }

      const data = (await res.json()) as ScanResult;
      setResult(data);
      void loadPastChecks();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageShell
      title="Check a Website"
      description="Paste any web address below to see how easy it is for everyone to read, navigate, and use — plus clear steps to fix any issues."
      badge="Website Check"
      badgeVariant="blue"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Test a Webpage">
            <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
              <TextInput
                id="audit-url"
                type="text"
                labelText="Website Address (URL)"
                placeholder="https://example.com"
                helperText="Paste the link to the page you want us to check."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text");
                  const cleaned = cleanPastedUrl(pasted);
                  if (cleaned && cleaned !== pasted.trim()) {
                    e.preventDefault();
                    setUrl(cleaned);
                  }
                }}
                required
                disabled={loading}
              />

              <fieldset className="flex flex-col gap-3">
                <legend className="text-xs font-normal text-[#525252] mb-1">
                  How thorough should the check be?
                </legend>
                {LEVEL_OPTIONS.map((opt) => {
                  const isSelected = level === opt.value;
                  return (
                    <div key={opt.id} className="flex flex-col">
                      <label
                        htmlFor={opt.id}
                        className="flex items-start gap-2.5 cursor-pointer text-sm text-[#161616]"
                      >
                        <input
                          id={opt.id}
                          type="radio"
                          name="check-level"
                          value={opt.value}
                          checked={isSelected}
                          disabled={loading}
                          onChange={() => setLevel(opt.value)}
                          className="mt-1 h-4 w-4 accent-[#0f62fe] cursor-pointer"
                        />
                        <span>
                          <span className="font-medium">{opt.title}</span> —{" "}
                          {opt.description}
                        </span>
                      </label>
                      <p className="ml-6 mt-0.5 text-xs text-[#525252]">
                        Standard:{" "}
                        <Link
                          href={opt.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          renderIcon={Launch}
                          inline
                        >
                          {opt.standardText}
                        </Link>
                      </p>
                    </div>
                  );
                })}
              </fieldset>

              <div>
                <Button
                  type="submit"
                  kind="primary"
                  size="lg"
                  renderIcon={Search}
                  disabled={loading || !url.trim()}
                >
                  {loading ? "Scanning…" : "Check Website"}
                </Button>
              </div>
            </form>
          </Card>

          {/* Results panel */}
          <Tile id="results-panel" className="min-w-0 border border-[#e0e0e0] bg-[#ffffff]">
            <h2 className="text-base font-semibold text-[#161616]">Your Results</h2>

            {/* Idle state */}
            {!loading && !error && !result && (
              <div className="mt-3">
                <InlineNotification
                  kind="info"
                  title="Ready when you are:"
                  subtitle="Paste a website link above and click Check Website to see what works well and what needs fixing."
                  lowContrast
                  hideCloseButton
                />
              </div>
            )}

            {/* Loading state */}
            {loading && (
              <div className="mt-4 flex items-center gap-3">
                <InlineLoading description="Scanning the page — this may take a few seconds…" />
              </div>
            )}

            {/* Error state */}
            {!loading && error && (
              <div className="mt-3">
                <InlineNotification
                  kind="error"
                  title="Scan failed:"
                  subtitle={error}
                  lowContrast
                  hideCloseButton
                />
              </div>
            )}

            {/* Success state */}
            {!loading && result && (
              <div className="mt-4 flex flex-col gap-5">
                {/* Overall status banner */}
                <InlineNotification
                  kind={result.findings.length === 0 ? "success" : "warning"}
                  title="Overall:"
                  subtitle={result.overallStatus}
                  lowContrast
                  hideCloseButton
                />

                {/* Meta info */}
                <div className="flex flex-wrap gap-2 text-xs text-[#525252]">
                  <span>
                    Scanned:{" "}
                    <span className="font-medium text-[#161616]">
                      {result.url}
                    </span>
                  </span>
                  <span>·</span>
                  <span>
                    Standard:{" "}
                    <span className="font-medium text-[#161616]">
                      WCAG {result.wcagVersion} Level {result.conformanceLevel}
                    </span>
                  </span>
                  <span>·</span>
                  <span>
                    Method:{" "}
                    <span className="font-medium text-[#161616]">{result.scanMethod}</span>
                  </span>
                </div>

                {result.playwrightErrorMessage && (
                  <InlineNotification
                    kind="warning"
                    title="Headless browser fallback reason:"
                    subtitle={result.playwrightErrorMessage}
                    lowContrast
                    hideCloseButton
                  />
                )}

                {/* Per-finding cards */}
                {result.findings.length === 0 ? (
                  <p className="text-sm text-[#525252]">
                    No automated accessibility issues were detected on this page.
                    Manual verification is still recommended for a complete assessment.
                  </p>
                ) : (
                  <Accordion>
                    {result.findings.map((finding, idx) => {
                      const elementBadge = fallbackElementLabel(finding);
                      const citation = finding.citation;
                      const guidanceHref = buildSafeGuidanceHref(citation);
                      const impactClass =
                        IMPACT_BADGE_CLASSES[finding.impact] ??
                        "bg-[#e0e0e0] text-[#161616] border border-[#c6c6c6]";

                      return (
                        <AccordionItem
                          key={`${finding.ruleId}-${idx}`}
                          title={
                            <span className="flex items-center gap-2 flex-wrap">
                              <Warning size={16} className="shrink-0 text-[#da1e28]" />
                              <span className="font-semibold text-[#161616]">
                                {finding.title}
                              </span>
                              {elementBadge && (
                                <code className="rounded bg-[#f4f4f4] px-1.5 py-0.5 text-xs font-mono text-[#161616] border border-[#e0e0e0]">
                                  {elementBadge}
                                </code>
                              )}
                              {finding.locationContext && (
                                <span className="text-xs text-[#525252] italic break-all">
                                  {finding.locationContext}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${impactClass}`}
                              >
                                {finding.statusLabel}
                              </span>
                              {disputes[`${finding.ruleId}-${idx}`] === "confirmed" && (
                                <span className="inline-flex items-center rounded bg-[#defbe6] px-2 py-0.5 text-xs font-medium text-[#0e6027] border border-[#6fdc8c]">
                                  Confirmed
                                </span>
                              )}
                              {disputes[`${finding.ruleId}-${idx}`] === "disputed" && (
                                <span className="inline-flex items-center rounded bg-[#d0e2ff] px-2 py-0.5 text-xs font-medium text-[#002d9c] border border-[#78a9ff]">
                                  Disputed
                                </span>
                              )}
                            </span>
                          }
                        >
                          <div className="flex min-w-0 max-w-full flex-col gap-4 pb-2">
                            {/* Plain-English explanation */}
                            <div>
                              <p className="text-sm font-medium text-[#161616] mb-1">
                                What this means
                              </p>
                              <p className="text-sm text-[#525252]">{finding.plainEnglish}</p>
                            </div>

                            {/* Where to find it */}
                            {(finding.locationContext || finding.lineNumber != null || finding.selector) && (
                              <div className="min-w-0 max-w-full rounded border border-[#e0e0e0] bg-[#f4f4f4] px-3 py-2.5 flex flex-col gap-1.5">
                                <p className="text-xs font-semibold text-[#161616] flex items-center gap-1.5">
                                  <Location size={14} className="shrink-0 text-[#0f62fe]" />
                                  Where to find it
                                </p>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#525252]">
                                  {finding.locationContext && (
                                    <span className="break-all">
                                      <span className="font-medium text-[#161616]">Location: </span>
                                      {finding.locationContext}
                                    </span>
                                  )}
                                  {finding.lineNumber != null && (
                                    <span>
                                      <span className="font-medium text-[#161616]">Line: </span>
                                      {finding.lineNumber}
                                    </span>
                                  )}
                                </div>
                                {finding.selector && (
                                  <div className="flex items-center gap-2 min-w-0 max-w-full overflow-x-auto">
                                    <span className="shrink-0 text-xs font-medium text-[#161616]">
                                      Selector:
                                    </span>
                                    <div className="min-w-0 max-w-full overflow-x-auto">
                                      <CodeSnippet
                                        type="inline"
                                        feedback="Copied"
                                      >
                                        {finding.selector}
                                      </CodeSnippet>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Offending HTML */}
                            {finding.offendingHtml && (
                              <div className="min-w-0 max-w-full">
                                <p className="text-sm font-medium text-[#161616] mb-1">
                                  Affected HTML
                                </p>
                                <CodeSnippet
                                  type="multi"
                                  feedback="Copied"
                                  hideCopyButton={false}
                                >
                                  {finding.offendingHtml}
                                </CodeSnippet>
                              </div>
                            )}

                            {/* Suggested fix — editable */}
                            {finding.suggestedFix && (
                              <div>
                                <p className="text-sm font-medium text-[#161616] mb-1 flex items-center gap-1">
                                  <Edit size={14} />
                                  Suggested Fix{" "}
                                  <span className="text-xs font-normal text-[#525252]">
                                    (edit as needed)
                                  </span>
                                </p>
                                <textarea
                                  className="w-full rounded border border-[#e0e0e0] bg-[#f4f4f4] p-3 font-mono text-xs text-[#161616] focus:outline-none focus:ring-2 focus:ring-[#0f62fe]"
                                  rows={4}
                                  value={
                                    editedFixes[`${finding.ruleId}-${idx}`] ??
                                    finding.suggestedFix
                                  }
                                  onChange={(e) =>
                                    setEditedFixes((prev) => ({
                                      ...prev,
                                      [`${finding.ruleId}-${idx}`]: e.target.value,
                                    }))
                                  }
                                  aria-label={`Editable fix for ${finding.title}`}
                                />
                              </div>
                            )}

                            {/* Citation */}
                            <div className="rounded bg-[#f4f4f4] p-3 text-xs">
                              <div className="font-medium text-[#161616] mb-1 flex items-center gap-2">
                                <InformationFilled size={14} className="text-[#0f62fe]" />
                                <span>W3C Citation</span>
                                {citation?.verified ? (
                                  <span className="inline-flex items-center rounded bg-[#defbe6] px-2 py-0.5 text-xs font-medium text-[#0e6027]">
                                    Verified
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded bg-[#e5e0df] px-2 py-0.5 text-xs font-medium text-[#393939]">
                                    Unverified
                                  </span>
                                )}
                              </div>
                              <p className="text-[#525252]">
                                WCAG {citation?.wcagVersion ?? result.wcagVersion} — Criterion{" "}
                                {citation?.criterionNumber || finding.ruleId} (Level{" "}
                                {citation?.conformanceLevel || result.conformanceLevel})
                              </p>
                              <Link
                                href={guidanceHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                renderIcon={Launch}
                                inline
                              >
                                View official W3C guidance
                              </Link>
                              {citation?.verificationNote && (
                                <p className="mt-1 text-[#6f6f6f] italic">
                                  {citation.verificationNote}
                                </p>
                              )}
                            </div>

                            {/* Confirm / Dispute controls */}
                            <div className="flex gap-2">
                              <Button
                                kind={
                                  disputes[`${finding.ruleId}-${idx}`] === "confirmed"
                                    ? "primary"
                                    : "ghost"
                                }
                                size="sm"
                                renderIcon={ThumbsUp}
                                onClick={() =>
                                  setDisputes((prev) => ({
                                    ...prev,
                                    [`${finding.ruleId}-${idx}`]: "confirmed",
                                  }))
                                }
                                aria-pressed={
                                  disputes[`${finding.ruleId}-${idx}`] === "confirmed"
                                }
                              >
                                Confirm Finding
                              </Button>
                              <Button
                                kind={
                                  disputes[`${finding.ruleId}-${idx}`] === "disputed"
                                    ? "secondary"
                                    : "ghost"
                                }
                                size="sm"
                                renderIcon={ThumbsDown}
                                onClick={() =>
                                  setDisputes((prev) => ({
                                    ...prev,
                                    [`${finding.ruleId}-${idx}`]: "disputed",
                                  }))
                                }
                                aria-pressed={
                                  disputes[`${finding.ruleId}-${idx}`] === "disputed"
                                }
                              >
                                Dispute Finding
                              </Button>
                            </div>
                          </div>
                        </AccordionItem>
                      );
                    })}
                  </Accordion>
                )}
              </div>
            )}
          </Tile>
        </div>

        <aside className="flex flex-col gap-6">
          <Card title="What We Look For">
            <ul className="mt-2 flex flex-col gap-2.5">
              {checks.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-sm text-[#525252]"
                >
                  <CheckmarkFilled
                    size={16}
                    className="mt-0.5 shrink-0 text-[#0f62fe]"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Past Checks">
            {pastLoading ? (
              <p className="text-sm text-[#525252]">Loading…</p>
            ) : pastChecks.length === 0 ? (
              <p className="text-sm text-[#525252]">
                Websites you check will show up here so you can revisit them anytime.
              </p>
            ) : (
              <div
                className="max-h-[340px] overflow-y-auto pr-1"
                role="region"
                aria-label="Scrollable list of past checks"
              >
                <ul className="flex flex-col divide-y divide-[#e0e0e0]">
                  {pastChecks.map((check) => {
                    const count = check.findings?.findings?.length ?? 0;
                    const isActive = result?.auditId === check.id;
                    return (
                      <li key={check.id} className="py-2.5 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => restorePastCheck(check)}
                          className={[
                            "w-full rounded px-2 py-1 text-left transition-colors cursor-pointer",
                            isActive
                              ? "bg-[#d0e2ff]"
                              : "hover:bg-[#f4f4f4]",
                          ].join(" ")}
                          aria-label={`Reload scan for ${check.target_url ?? "unknown URL"}`}
                          aria-pressed={isActive}
                        >
                          <p
                            className="truncate text-xs font-medium text-[#161616]"
                            title={check.target_url ?? ""}
                          >
                            {check.target_url ?? "Unknown URL"}
                          </p>
                          <div className="mt-0.5 flex items-center justify-between gap-1">
                            <span className="text-xs text-[#525252]">
                              {LEVEL_LABEL[check.audit_type] ?? check.audit_type}
                              {" · "}
                              {pastRelativeTime(check.created_at)}
                            </span>
                            {count === 0 ? (
                              <span className="inline-flex items-center rounded bg-[#defbe6] px-1.5 py-0.5 text-xs font-medium text-[#0e6027]">
                                OK
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded bg-[#ffd7d9] px-1.5 py-0.5 text-xs font-medium text-[#750e13]">
                                {count}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </Card>

          <Card title="About Results">
            <p className="text-sm text-[#525252]">
              Results are automated checks only. All findings use neutral language —
              &ldquo;Potential accessibility barrier&rdquo;,{" "}
              &ldquo;Automated check failed&rdquo;, or{" "}
              &ldquo;Manual verification required&rdquo;. Automated tools cannot
              determine legal compliance. Always verify findings with manual testing.
            </p>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}