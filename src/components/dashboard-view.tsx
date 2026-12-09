"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Tag,
  Button,
  Tile,
  Table,
  TableHead,
  TableRow,
  TableHeader,
  TableBody,
  TableCell,
  TableContainer,
  TableToolbar,
  TableToolbarContent,
} from "@carbon/react";
import {
  Launch,
  Add,
  Document,
  Image as ImageIcon,
  CheckmarkOutline,
} from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";
import type { AuditRow } from "@/lib/audits/queries";

interface DashboardViewProps {
  userName: string;
  role: "individual" | "administrator" | null;
  recentAudits: AuditRow[];
}

interface StoredFindingsBlob {
  overallStatus?: string;
  scanMethod?: string;
  findings?: unknown[];
  documentTitle?: string;
  sourceFileName?: string;
  outputFormat?: string;
  editableHtml?: string;
  title?: string;
  imageType?: string;
  verified?: boolean;
}

function parseFindingsBlob(findings: AuditRow["findings"]): StoredFindingsBlob {
  if (findings && typeof findings === "object" && !Array.isArray(findings)) {
    return findings as StoredFindingsBlob;
  }
  return {};
}

function isHydratedFindings(findings: AuditRow["findings"]): boolean {
  return Boolean(
    findings &&
      typeof findings === "object" &&
      !Array.isArray(findings) &&
      Object.keys(findings).length > 0
  );
}

function findingCount(findings: AuditRow["findings"]): number {
  const blob = parseFindingsBlob(findings);
  return Array.isArray(blob.findings) ? blob.findings.length : 0;
}

function formatExactDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

const LEVEL_LABEL: Record<string, string> = {
  standard: "Standard Check · WCAG 2.2 AA",
  strict: "Strict Check · WCAG 2.2 AAA",
  basic: "Basic Check · WCAG 2.1 AA",
};

const LEVEL_TAG_TYPE: Record<string, "blue" | "purple" | "teal"> = {
  standard: "blue",
  strict: "purple",
  basic: "teal",
};

type SortKey = "targetUrl" | "standard" | "status" | "auditedAt";

export function DashboardView({
  userName,
  role,
  recentAudits,
}: DashboardViewProps) {
  const [hydratedById, setHydratedById] = useState<Record<string, AuditRow>>({});
  const [mounted, setMounted] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("auditedAt");
  const [sortDir, setSortDir] = useState<"ASC" | "DESC">("DESC");

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const missing = recentAudits.filter(
      (a) =>
        a.audit_type !== "document" &&
        a.audit_type !== "image" &&
        !isHydratedFindings(a.findings)
    );
    if (missing.length === 0) return;

    let cancelled = false;
    void (async () => {
      const BATCH = 4;
      for (let i = 0; i < missing.length; i += BATCH) {
        if (cancelled) return;
        const slice = missing.slice(i, i + BATCH);
        const updates = await Promise.all(
          slice.map(async (item) => {
            try {
              const res = await fetch(`/api/audits/recent?id=${encodeURIComponent(item.id)}`);
              if (!res.ok) return null;
              const data = (await res.json()) as { audit?: AuditRow };
              return data.audit ?? null;
            } catch {
              return null;
            }
          })
        );
        if (cancelled) return;
        const nextMap: Record<string, AuditRow> = {};
        for (const u of updates) {
          if (u) nextMap[u.id] = u;
        }
        if (Object.keys(nextMap).length > 0) {
          setHydratedById((prev) => ({ ...prev, ...nextMap }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [recentAudits]);

  const audits = useMemo(
    () => recentAudits.map((r) => hydratedById[r.id] ?? r),
    [recentAudits, hydratedById]
  );

  const isAdmin = role === "administrator";

  const websiteAudits = useMemo(
    () =>
      audits.filter(
        (a) => a.audit_type !== "document" && a.audit_type !== "image"
      ),
    [audits]
  );

  const documentAudits = useMemo(
    () => audits.filter((a) => a.audit_type === "document"),
    [audits]
  );

  const imageAudits = useMemo(
    () => audits.filter((a) => a.audit_type === "image"),
    [audits]
  );

  const totalScans = websiteAudits.length;
  const cleanScans = websiteAudits.filter(
    (a) => isHydratedFindings(a.findings) && findingCount(a.findings) === 0
  ).length;
  const totalIssues = websiteAudits.reduce(
    (sum, a) => sum + findingCount(a.findings),
    0
  );

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "ASC" ? "DESC" : "ASC"));
    } else {
      setSortKey(key);
      setSortDir(key === "auditedAt" ? "DESC" : "ASC");
    }
  }

  const sortedAudits = useMemo(() => {
    const copy = [...websiteAudits];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "targetUrl") {
        cmp = (a.target_url ?? "").localeCompare(b.target_url ?? "");
      } else if (sortKey === "standard") {
        cmp = a.audit_type.localeCompare(b.audit_type);
      } else if (sortKey === "status") {
        cmp = findingCount(a.findings) - findingCount(b.findings);
      } else {
        cmp =
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      return sortDir === "ASC" ? cmp : -cmp;
    });
    return copy;
  }, [websiteAudits, sortKey, sortDir]);

  return (
    <PageShell
      title="Dashboard"
      description={`Welcome back, ${userName}. Review your completed accessibility audits, standards coverage, and remediation status.`}
      badge={isAdmin ? "Administrator" : "Individual"}
      badgeVariant={isAdmin ? "violet" : "blue"}
    >
      <div className="flex flex-col gap-6">
        {/* Top KPI Summary Row */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Tile className="border border-[#e0e0e0] bg-[#ffffff]">
            <p className="text-xs font-medium uppercase tracking-wide text-[#525252]">
              Total Website Audits
            </p>
            <p className="mt-2 text-3xl font-light text-[#161616]">
              {totalScans}
            </p>
            <p className="mt-1 text-xs text-[#525252]">
              Saved across WCAG 2.1 &amp; 2.2 checks
            </p>
          </Tile>

          <Tile className="border border-[#e0e0e0] bg-[#ffffff]">
            <p className="text-xs font-medium uppercase tracking-wide text-[#525252]">
              Clean Baseline Scans
            </p>
            <div className="mt-2 flex items-center gap-2">
              <p className="text-3xl font-light text-[#161616]">
                {cleanScans}
              </p>
              {cleanScans > 0 && (
                <CheckmarkOutline size={20} className="text-[#198038]" />
              )}
            </div>
            <p className="mt-1 text-xs text-[#525252]">
              Pages with 0 automated barriers
            </p>
          </Tile>

          <Tile className="border border-[#e0e0e0] bg-[#ffffff]">
            <p className="text-xs font-medium uppercase tracking-wide text-[#525252]">
              Total Barriers Flagged
            </p>
            <p className="mt-2 text-3xl font-light text-[#161616]">
              {totalIssues}
            </p>
            <p className="mt-1 text-xs text-[#525252]">
              Across all recorded website audits
            </p>
          </Tile>
        </div>

        {/* Full-Width Audit History Table */}
        <TableContainer
          title="Website Accessibility Audit History"
          description="Click any audited URL or Open Report to inspect element-level findings and suggested fixes."
          className="border border-[#e0e0e0] bg-[#ffffff]"
        >
          <TableToolbar>
            <TableToolbarContent>
              <Button
                as={Link}
                href="/accessibility/website"
                kind="primary"
                size="sm"
                renderIcon={Add}
              >
                New Website Scan
              </Button>
            </TableToolbarContent>
          </TableToolbar>

          {sortedAudits.length === 0 ? (
            <div className="p-6 text-sm text-[#525252]">
              No website audits recorded yet.{" "}
              <Link
                href="/accessibility/website"
                className="text-[#0f62fe] underline-offset-2 hover:underline"
              >
                Start your first website scan →
              </Link>
            </div>
          ) : (
            <div className="max-h-[360px] overflow-y-auto border-t border-[#e0e0e0]">
              <Table size="lg" useZebraStyles={false}>
                <TableHead className="sticky top-0 z-10 bg-[#e0e0e0]">
                <TableRow>
                  <TableHeader
                    isSortable
                    isSortHeader={sortKey === "targetUrl"}
                    sortDirection={sortKey === "targetUrl" ? sortDir : "NONE"}
                    onClick={() => handleSort("targetUrl")}
                  >
                    Audited Webpage
                  </TableHeader>
                  <TableHeader
                    isSortable
                    isSortHeader={sortKey === "standard"}
                    sortDirection={sortKey === "standard" ? sortDir : "NONE"}
                    onClick={() => handleSort("standard")}
                  >
                    Check Level &amp; Standard
                  </TableHeader>
                  <TableHeader>Engine</TableHeader>
                  <TableHeader
                    isSortable
                    isSortHeader={sortKey === "status"}
                    sortDirection={sortKey === "status" ? sortDir : "NONE"}
                    onClick={() => handleSort("status")}
                  >
                    Findings
                  </TableHeader>
                  <TableHeader
                    isSortable
                    isSortHeader={sortKey === "auditedAt"}
                    sortDirection={sortKey === "auditedAt" ? sortDir : "NONE"}
                    onClick={() => handleSort("auditedAt")}
                  >
                    Date &amp; Time
                  </TableHeader>
                  <TableHeader>Report</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {sortedAudits.map((rawAudit) => {
                  const count = findingCount(rawAudit.findings);
                  const blob = parseFindingsBlob(rawAudit.findings);

                  return (
                    <TableRow key={rawAudit.id}>
                      {/* Audited Webpage */}
                      <TableCell>
                        <Link
                          href={`/accessibility/website?auditId=${rawAudit.id}`}
                          className="font-medium text-[#0f62fe] hover:underline break-all"
                        >
                          {rawAudit.target_url ?? "Unknown URL"}
                        </Link>
                      </TableCell>

                      {/* Check Level & Standard */}
                      <TableCell>
                        <Tag
                          type={LEVEL_TAG_TYPE[rawAudit.audit_type] ?? "gray"}
                          size="sm"
                        >
                          {LEVEL_LABEL[rawAudit.audit_type] ??
                            rawAudit.audit_type}
                        </Tag>
                      </TableCell>

                      {/* Scan Method / Engine */}
                      <TableCell>
                        <code className="rounded bg-[#f4f4f4] px-1.5 py-0.5 text-xs font-mono text-[#161616]">
                          {blob.scanMethod ?? "cheerio"}
                        </code>
                      </TableCell>

                      {/* Issue Count */}
                      <TableCell>
                        {!isHydratedFindings(rawAudit.findings) ? (
                          <Tag type="cool-gray" size="sm">
                            Loading...
                          </Tag>
                        ) : count === 0 ? (
                          <Tag type="green" size="sm">
                            0 issues (Passed)
                          </Tag>
                        ) : (
                          <Tag type="red" size="sm">
                            {count} barrier{count !== 1 ? "s" : ""}
                          </Tag>
                        )}
                      </TableCell>

                      {/* Exact Date & Time */}
                      <TableCell>
                        {mounted ? (
                          <>
                            <div className="text-xs text-[#161616]">
                              {formatExactDateTime(rawAudit.created_at)}
                            </div>
                            <div className="text-xs text-[#6f6f6f]">
                              {relativeTime(rawAudit.created_at)}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-[#161616]">
                            {rawAudit.created_at.slice(0, 10)}
                          </div>
                        )}
                      </TableCell>

                      {/* Direct Report Action */}
                      <TableCell>
                        <Link
                          href={`/accessibility/website?auditId=${rawAudit.id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0f62fe] hover:underline"
                        >
                          Open Report
                          <Launch size={14} />
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
                </TableBody>
              </Table>
            </div>
          )}
        </TableContainer>

        {/* Secondary Modules Row */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Card
            title="Accessible Documents"
            description="Generated PDF, DOCX, and HTML documents saved for re-editing and download."
          >
            {documentAudits.length === 0 ? (
              <div className="flex items-center justify-between gap-4">
                <p className="flex items-center gap-2 text-sm text-[#525252]">
                  <Document size={16} className="text-[#0f62fe]" />
                  No documents uploaded yet.
                </p>
                <Link
                  href="/accessibility/document"
                  className="text-xs font-medium text-[#0f62fe] hover:underline"
                >
                  Check a document →
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#525252]">
                    {documentAudits.length} saved document
                    {documentAudits.length !== 1 ? "s" : ""}
                  </span>
                  <Link
                    href="/accessibility/document"
                    className="text-xs font-medium text-[#0f62fe] hover:underline"
                  >
                    + New Document
                  </Link>
                </div>
                <div className="max-h-[320px] overflow-y-auto flex flex-col divide-y divide-[#e0e0e0] border border-[#e0e0e0] bg-[#f4f4f4]">
                  {documentAudits.map((doc) => {
                    const blob = parseFindingsBlob(doc.findings);
                    const fmt = String(blob.outputFormat ?? "pdf").toUpperCase();
                    const title =
                      blob.documentTitle ||
                      doc.target_url ||
                      "Accessible Document";
                    const hasSavedEditor = Boolean(blob.editableHtml);

                    return (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-3 bg-[#ffffff] px-3 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/accessibility/document?auditId=${doc.id}`}
                            className="block truncate text-sm font-medium text-[#0f62fe] hover:underline"
                          >
                            {title}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6f6f6f]">
                            <Tag type="teal" size="sm">
                              {fmt}
                            </Tag>
                            <span>
                              {mounted
                                ? `${formatExactDateTime(doc.created_at)} (${relativeTime(doc.created_at)})`
                                : doc.created_at.slice(0, 10)}
                            </span>
                            {!hasSavedEditor && (
                              <span className="text-[#6f6f6f]">
                                (legacy entry)
                              </span>
                            )}
                          </div>
                        </div>
                        <Link
                          href={`/accessibility/document?auditId=${doc.id}`}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#0f62fe] hover:underline"
                        >
                          Open in Editor
                          <Launch size={14} />
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          <Card
            title="Images & Alt Text"
            description="Images analyzed for descriptive alternative text, OCR, and supplementary visuals."
          >
            {imageAudits.length === 0 ? (
              <div className="flex items-center justify-between gap-4">
                <p className="flex items-center gap-2 text-sm text-[#525252]">
                  <ImageIcon size={16} className="text-[#0f62fe]" />
                  No images processed yet.
                </p>
                <Link
                  href="/accessibility/image"
                  className="text-xs font-medium text-[#0f62fe] hover:underline"
                >
                  Generate alt text →
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#525252]">
                    {imageAudits.length} processed image
                    {imageAudits.length !== 1 ? "s" : ""}
                  </span>
                  <Link
                    href="/accessibility/image"
                    className="text-xs font-medium text-[#0f62fe] hover:underline"
                  >
                    + New Image
                  </Link>
                </div>
                <div className="max-h-[320px] overflow-y-auto flex flex-col divide-y divide-[#e0e0e0] border border-[#e0e0e0] bg-[#f4f4f4]">
                  {imageAudits.map((img) => {
                    const blob = parseFindingsBlob(img.findings);
                    const imgTitle =
                      blob.title || img.target_url || "Processed Image";
                    const imgType = String(blob.imageType ?? "image").toUpperCase();
                    const isVerified = Boolean(blob.verified);

                    return (
                      <div
                        key={img.id}
                        className="flex items-center justify-between gap-3 bg-[#ffffff] px-3 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/accessibility/image?auditId=${img.id}`}
                            className="block truncate text-sm font-medium text-[#0f62fe] hover:underline"
                          >
                            {imgTitle}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6f6f6f]">
                            <Tag type="blue" size="sm">
                              {imgType}
                            </Tag>
                            {isVerified && (
                              <Tag type="green" size="sm">
                                Verified
                              </Tag>
                            )}
                            <span>
                              {mounted
                                ? `${formatExactDateTime(img.created_at)} (${relativeTime(img.created_at)})`
                                : img.created_at.slice(0, 10)}
                            </span>
                          </div>
                        </div>
                        <Link
                          href={`/accessibility/image?auditId=${img.id}`}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#0f62fe] hover:underline"
                        >
                          Open
                          <Launch size={14} />
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Admin Section */}
        {isAdmin && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Card
              title="Private Findings"
              description="Confidential accessibility findings visible only to administrators."
              className="border-[#8a3ffc] bg-[#f6f2ff]"
            >
              <div className="mb-2">
                <Tag type="purple" size="sm">
                  Admin Only
                </Tag>
              </div>
              <p className="text-sm text-[#491d8b]">
                Admin-only audit data will appear here.
              </p>
            </Card>

            <Card
              title="Remediation Tools"
              description="Batch remediation and report generation for all users."
              className="border-[#8a3ffc] bg-[#f6f2ff]"
            >
              <div className="mb-2">
                <Tag type="purple" size="sm">
                  Admin Only
                </Tag>
              </div>
              <p className="text-sm text-[#491d8b]">
                Admin remediation tools will appear here.
              </p>
            </Card>

            <Card
              title="User Management"
              description="Manage user roles and access levels."
              className="border-[#8a3ffc] bg-[#f6f2ff]"
            >
              <div className="mb-2">
                <Tag type="purple" size="sm">
                  Admin Only
                </Tag>
              </div>
              <p className="text-sm text-[#491d8b]">
                User management will appear here.
              </p>
            </Card>
          </div>
        )}
      </div>
    </PageShell>
  );
}