"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  FileUploaderDropContainer,
  FileUploaderItem,
  RadioButtonGroup,
  RadioButton,
  TextInput,
  Button,
  Tile,
  Tag,
  InlineNotification,
  InlineLoading,
} from "@carbon/react";
import {
  DocumentAdd,
  CheckmarkFilled,
  DocumentPdf,
  Download,
  Edit,
  Code,
  View,
  Renew,
  Launch,
  Security,
  ChevronDown,
  ChevronUp,
} from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";
import WordLikeDocumentEditor from "@/components/WordLikeDocumentEditor";

interface PolicyCheck {
  criterionNumber: string;
  title: string;
  conformanceLevel: string;
  status: "passed" | "potential_issue" | "manual_verification_required";
  summary: string;
  officialSourceUrl: string | null;
  sectionAnchor: string | null;
  citationVerified: boolean;
  plainLanguage: string;
}

interface ComplianceReport {
  checkedAt: string;
  standard: string;
  passedCount: number;
  issueCount: number;
  checks: PolicyCheck[];
  policySources: Array<{ name: string; baseUrl: string; jurisdiction: string }>;
}

interface SavedDocumentSummary {
  auditId: string;
  documentTitle: string;
  outputFormat: string;
  hasSavedContent: boolean;
  createdAt: string;
}

const defaultImprovements = [
  "Clear headings (H1–H3) so screen readers can jump between sections",
  "Natural reading order from top to bottom",
  "Helpful descriptions added to every image and chart",
  "Tables formatted with <th scope='col'> so rows and columns make sense out loud",
  "Proper document title and language set automatically",
  "Compliant with EquiRead Knowledge Base (WCAG 2.2 AA & PDF/UA)",
];

function DocumentRemediationContent() {
  const searchParams = useSearchParams();
  const initialAuditId = searchParams.get("auditId");
  const [auditId, setAuditId] = useState<string | null>(initialAuditId);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState<string>("");
  const [outputFormat, setOutputFormat] = useState<"pdf" | "docx" | "html">(
    "pdf"
  );
  const [editableHtml, setEditableHtml] = useState<string>("");
  const [improvements, setImprovements] = useState<string[]>([]);
  const [complianceReport, setComplianceReport] =
    useState<ComplianceReport | null>(null);
  const [complianceOpen, setComplianceOpen] = useState<boolean>(false);
  const [checkingCompliance, setCheckingCompliance] = useState<boolean>(false);
  const [verified, setVerified] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"edit" | "html" | "preview">("edit");
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingSaved, setLoadingSaved] = useState<boolean>(false);
  const [savedDocuments, setSavedDocuments] = useState<SavedDocumentSummary[]>(
    []
  );
  const [exportingFormat, setExportingFormat] = useState<
    "pdf" | "docx" | "html" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const webPreviewRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlEditSourceRef = useRef<"web" | "code" | "external">("external");

  const applyLoadedDocument = (data: {
    auditId?: string;
    documentTitle?: string;
    outputFormat?: string;
    editableHtml?: string;
    improvementsApplied?: string[];
    complianceReport?: ComplianceReport | null;
    userRole?: string;
  }) => {
    setAuditId(data.auditId || null);
    setDocTitle(data.documentTitle || "Accessible Document");
    if (
      data.outputFormat &&
      ["pdf", "docx", "html"].includes(data.outputFormat)
    ) {
      setOutputFormat(data.outputFormat as "pdf" | "docx" | "html");
    }
    setEditableHtml(data.editableHtml || "");
    setImprovements(
      Array.isArray(data.improvementsApplied) ? data.improvementsApplied : []
    );
    setComplianceReport(data.complianceReport || null);
    if (data.userRole === "administrator") {
      setComplianceOpen(true);
    }
    setViewMode("edit");
  };

  const refreshSavedList = () => {
    fetch("/api/accessibility/document")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.documents)) {
          setSavedDocuments(d.documents);
        }
      })
      .catch(() => {});
  };

  const loadSavedDocument = (id: string) => {
    setLoadingSaved(true);
    setError(null);
    fetch(`/api/accessibility/document?auditId=${encodeURIComponent(id)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load saved document.");
        return data;
      })
      .then((data) => {
        applyLoadedDocument(data);
        window.history.replaceState(
          null,
          "",
          `/accessibility/document?auditId=${encodeURIComponent(id)}`
        );
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Failed to load saved document."
        );
      })
      .finally(() => setLoadingSaved(false));
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingSaved(true);

    if (initialAuditId) {
      Promise.all([
        fetch(
          `/api/accessibility/document?auditId=${encodeURIComponent(initialAuditId)}`
        ).then(async (res) => {
          const data = await res.json();
          if (!res.ok)
            throw new Error(data.error || "Failed to load saved document.");
          return data;
        }),
        fetch("/api/accessibility/document").then((r) =>
          r.ok ? r.json() : null
        ),
      ])
        .then(([docData, listData]) => {
          if (cancelled) return;
          applyLoadedDocument(docData);
          if (listData && Array.isArray(listData.documents)) {
            setSavedDocuments(listData.documents);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setError(
              err instanceof Error
                ? err.message
                : "Failed to load saved document."
            );
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingSaved(false);
        });
    } else {
      fetch("/api/accessibility/document")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          if (Array.isArray(data.documents)) {
            setSavedDocuments(data.documents);
          }
          if (data.latest && data.latest.editableHtml) {
            applyLoadedDocument(data.latest);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingSaved(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [initialAuditId]);

  useEffect(() => {
    if (
      viewMode === "html" &&
      webPreviewRef.current &&
      lastHtmlEditSourceRef.current !== "web" &&
      webPreviewRef.current.innerHTML !== editableHtml
    ) {
      webPreviewRef.current.innerHTML = editableHtml;
    }
    lastHtmlEditSourceRef.current = "external";
  }, [editableHtml, viewMode]);

  const handleAddFiles = (
    _: React.SyntheticEvent<HTMLElement>,
    { addedFiles }: { addedFiles: File[] }
  ) => {
    if (addedFiles && addedFiles.length > 0) {
      const file = addedFiles[0];
      setSelectedFile(file);
      setError(null);
      setDocTitle(file.name.replace(/\.[^/.]+$/, ""));
    }
  };

  const handleNewBlankDoc = () => {
    setAuditId(null);
    setSelectedFile(null);
    setDocTitle("Untitled Accessible Document");
    setEditableHtml(
      "<h1>Untitled Accessible Document</h1>\n<p>Start typing your accessible document here, or use the toolbar above to add headings, tables, lists, and images.</p>"
    );
    setImprovements([]);
    setComplianceReport(null);
    setVerified(false);
    setError(null);
    setViewMode("edit");
    window.history.replaceState(null, "", "/accessibility/document");
  };

  const handleResetEditor = () => {
    setAuditId(null);
    setSelectedFile(null);
    setDocTitle("");
    setEditableHtml("");
    setImprovements([]);
    setComplianceReport(null);
    setVerified(false);
    setError(null);
    window.history.replaceState(null, "", "/accessibility/document");
  };

  const handleRemediate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedFile) return;

    setLoading(true);
    setError(null);
    setVerified(false);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("outputFormat", outputFormat);
      if (docTitle.trim()) {
        formData.append("title", docTitle.trim());
      }

      const res = await fetch("/api/accessibility/document", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to remediate document.");
      }

      setAuditId(data.auditId || null);
      setDocTitle(
        data.documentTitle || selectedFile.name.replace(/\.[^/.]+$/, "")
      );
      setEditableHtml(data.editableHtml || "");
      setImprovements(
        Array.isArray(data.improvementsApplied) ? data.improvementsApplied : []
      );
      setComplianceReport(data.complianceReport || null);
      if (data.userRole === "administrator") {
        setComplianceOpen(true);
      }
      if (data.auditId) {
        window.history.replaceState(
          null,
          "",
          `/accessibility/document?auditId=${encodeURIComponent(data.auditId)}`
        );
      }
      refreshSavedList();
      setViewMode("edit");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to remediate document."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleEditorChange = (nextHtml: string) => {
    setEditableHtml(nextHtml);
    if (verified) {
      setVerified(false);
    }
  };

  const handleCheckCompliance = async () => {
    if (!editableHtml) return;
    setCheckingCompliance(true);
    setError(null);
    try {
      const res = await fetch("/api/accessibility/document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check",
          title: docTitle || "Accessible Document",
          editedHtml: editableHtml,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to check compliance.");
      }
      setComplianceReport(data.complianceReport || null);
      setComplianceOpen(true);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to check compliance."
      );
    } finally {
      setCheckingCompliance(false);
    }
  };

  const triggerBase64Download = (
    base64: string,
    mimeType: string,
    fileName: string
  ) => {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportEdited = async (fmt: "pdf" | "docx" | "html") => {
    if (!editableHtml) return;
    setExportingFormat(fmt);
    setError(null);

    try {
      const res = await fetch("/api/accessibility/document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export",
          auditId,
          outputFormat: fmt,
          title: docTitle || "Accessible Document",
          editedHtml: editableHtml,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to export ${fmt.toUpperCase()}.`);
      }

      if (data.complianceReport) {
        setComplianceReport(data.complianceReport);
      }

      triggerBase64Download(
        data.fileBase64,
        data.mimeType,
        data.downloadFileName || `accessible-document.${fmt}`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to export document."
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const insertHtmlElement = (snippet: string) => {
    const el = webPreviewRef.current;
    if (!el) return;
    el.focus();
    const ok = document.execCommand("insertHTML", false, snippet);
    if (!ok) {
      el.innerHTML = `${el.innerHTML}\n${snippet}`;
    }
    lastHtmlEditSourceRef.current = "web";
    handleEditorChange(el.innerHTML);
  };

  const handleInsertWebLink = () => {
    const url = window.prompt("Enter link URL (https://...):", "https://");
    if (!url || !url.trim()) return;
    const label = window.prompt("Enter link text:", "Accessible link") || url;
    const safeUrl = url.trim().replace(/"/g, "&quot;");
    const safeLabel = label.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    insertHtmlElement(`<a href="${safeUrl}">${safeLabel}</a>`);
  };

  const handleInsertWebImage = () => {
    const src = window.prompt("Enter image URL or data URL:", "https://");
    if (!src || !src.trim()) return;
    const alt =
      window.prompt(
        "Enter accessible alt text (WCAG 1.1.1):",
        "Descriptive figure caption"
      ) || "Embedded figure";
    const safeSrc = src.trim().replace(/"/g, "&quot;");
    const safeAlt = alt.replace(/"/g, "&quot;");
    insertHtmlElement(
      `<figure><img src="${safeSrc}" alt="${safeAlt}" /><figcaption>${safeAlt}</figcaption></figure>`
    );
  };

  const handleFormatRawHtml = () => {
    const cleaned = editableHtml
      .replace(/>\s+</g, ">\n<")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    lastHtmlEditSourceRef.current = "code";
    handleEditorChange(cleaned);
  };

  return (
    <PageShell
      title="Make a Document Accessible"
      description="Upload a PDF, Word file, or HTML document. Edit content visually or in Raw HTML, verify against EquiRead's Knowledge Base accessibility policies, and download as PDF/UA, DOCX, or HTML."
      badge="Documents"
      badgeVariant="green"
    >
      <div className="flex flex-col gap-4">
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-4 lg:col-span-2">
            <Card title="Create an Accessible File">
              <form className="flex flex-col gap-6" onSubmit={handleRemediate}>
                <div>
                  <p
                    className="text-sm font-medium text-[#161616]"
                    style={{ marginBottom: "0.5rem" }}
                  >
                    1. Choose your file (PDF, Word, or HTML — up to 25 MB)
                  </p>
                  <div
                    style={{
                      border: "2px dashed #0f62fe",
                      backgroundColor: "#f4f4f4",
                      padding: "1rem",
                    }}
                  >
                    <FileUploaderDropContainer
                      accept={[".pdf", ".docx", ".html", ".htm"]}
                      labelText="Drop your file here, or click to choose from your computer"
                      multiple={false}
                      onAddFiles={handleAddFiles}
                    />
                  </div>

                  {selectedFile && (
                    <div style={{ marginTop: "1rem" }}>
                      <FileUploaderItem
                        name={selectedFile.name}
                        status="edit"
                        size="lg"
                        onDelete={() => setSelectedFile(null)}
                      />
                    </div>
                  )}
                </div>

                <TextInput
                  id="remediated-doc-title"
                  labelText="2. Document Name"
                  placeholder="e.g. Fall Semester Course Syllabus"
                  helperText="Screen readers read this name out loud when someone opens your file."
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                />

                <RadioButtonGroup
                  legendText="3. How would you like to download it?"
                  name="output-format"
                  orientation="vertical"
                  valueSelected={outputFormat}
                  onChange={(val) =>
                    setOutputFormat(String(val) as "pdf" | "docx" | "html")
                  }
                >
                  <RadioButton
                    id="fmt-pdf"
                    value="pdf"
                    labelText="Accessible PDF (.pdf) — Best for sharing, printing, and reading with screen readers"
                  />
                  <RadioButton
                    id="fmt-html"
                    value="html"
                    labelText="Web Page (.html) — Easy to read on phones and adjustable in any browser"
                  />
                  <RadioButton
                    id="fmt-docx"
                    value="docx"
                    labelText="Word Document (.docx) — Best if you still want to edit the text yourself"
                  />
                </RadioButtonGroup>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="submit"
                    kind="primary"
                    size="lg"
                    renderIcon={DocumentAdd}
                    disabled={!selectedFile || loading}
                  >
                    {loading
                      ? "Processing Document..."
                      : "Remediate & Open Editor"}
                  </Button>
                  <Button
                    type="button"
                    kind="tertiary"
                    size="lg"
                    renderIcon={Edit}
                    onClick={handleNewBlankDoc}
                  >
                    New Blank Doc
                  </Button>
                  {editableHtml && (
                    <Button
                      type="button"
                      kind="ghost"
                      size="lg"
                      renderIcon={Renew}
                      onClick={handleResetEditor}
                    >
                      Clear / Start Over
                    </Button>
                  )}
                  {loading && (
                    <InlineLoading description="Structuring and validating against Knowledge Base..." />
                  )}
                </div>
              </form>
            </Card>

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
                <InlineLoading description="Loading your saved accessible document..." />
              </Tile>
            )}

            {!editableHtml && !loadingSaved && (
              <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#161616]">
                    In-App Document Editor &amp; Export
                  </h2>
                  <Tag type="cool-gray" size="sm">
                    Waiting for File
                  </Tag>
                </div>
                <div style={{ marginTop: "1rem" }}>
                  <InlineNotification
                    kind="info"
                    title="Nothing created yet:"
                    subtitle="Choose a file above and click Remediate & Open Editor to edit, verify compliance, and download."
                    lowContrast
                    hideCloseButton
                  />
                </div>
              </Tile>
            )}
          </div>

          <aside className="flex flex-col gap-4">
            <Card title="How We Improve Your File">
              <ul className="mt-1 flex flex-col gap-2">
                {(improvements.length > 0
                  ? improvements
                  : defaultImprovements
                ).map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-xs leading-relaxed text-[#525252]"
                  >
                    <CheckmarkFilled
                      size={15}
                      className="mt-0.5 shrink-0 text-[#198038]"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card title="Saved Accessible Documents">
              {savedDocuments.length === 0 ? (
                <p className="text-xs text-[#525252]">
                  Generated documents are automatically saved here so you can
                  reopen and edit them anytime.
                </p>
              ) : (
                <div className="max-h-[160px] overflow-y-auto flex flex-col divide-y divide-[#e0e0e0] border border-[#e0e0e0]">
                  {savedDocuments.map((doc) => {
                    const isActive = doc.auditId === auditId;
                    return (
                      <button
                        key={doc.auditId}
                        type="button"
                        onClick={() => loadSavedDocument(doc.auditId)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                          isActive
                            ? "bg-[#edf5ff] font-semibold text-[#0f62fe]"
                            : "bg-[#ffffff] text-[#161616] hover:bg-[#f4f4f4]"
                        }`}
                      >
                        <span className="truncate">{doc.documentTitle}</span>
                        <span className="shrink-0 rounded bg-[#d9fbfb] px-2 py-0.5 text-[11px] font-semibold text-[#005d5d]">
                          {doc.outputFormat.toUpperCase()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </aside>
        </div>

        {editableHtml && (
          <div className="flex flex-col gap-4">
            <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-[260px] flex-1">
                  <TextInput
                    id="editor-doc-title"
                    labelText="Document Title (used for exports & WCAG 2.4.2)"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                  />
                </div>

                <div
                  role="tablist"
                  aria-label="Document editor modes"
                  className="flex flex-wrap items-center gap-2"
                >
                  <Button
                    kind={viewMode === "edit" ? "primary" : "tertiary"}
                    size="md"
                    renderIcon={Edit}
                    onClick={() => setViewMode("edit")}
                  >
                    Word View
                  </Button>
                  <Button
                    kind={viewMode === "html" ? "primary" : "tertiary"}
                    size="md"
                    renderIcon={Code}
                    onClick={() => setViewMode("html")}
                  >
                    Raw HTML
                  </Button>
                  <Button
                    kind={viewMode === "preview" ? "primary" : "tertiary"}
                    size="md"
                    renderIcon={View}
                    onClick={() => setViewMode("preview")}
                  >
                    Preview
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    kind="primary"
                    size="md"
                    renderIcon={Download}
                    disabled={exportingFormat !== null}
                    onClick={() => handleExportEdited("pdf")}
                  >
                    {exportingFormat === "pdf"
                      ? "Exporting..."
                      : "Download PDF"}
                  </Button>
                  <Button
                    kind="secondary"
                    size="md"
                    renderIcon={Download}
                    disabled={exportingFormat !== null}
                    onClick={() => handleExportEdited("docx")}
                  >
                    {exportingFormat === "docx"
                      ? "Exporting..."
                      : "Download DOCX"}
                  </Button>
                  <Button
                    kind="tertiary"
                    size="md"
                    renderIcon={Download}
                    disabled={exportingFormat !== null}
                    onClick={() => handleExportEdited("html")}
                  >
                    {exportingFormat === "html"
                      ? "Exporting..."
                      : "Download HTML"}
                  </Button>
                </div>
              </div>
            </Tile>

            {viewMode === "edit" && (
              <WordLikeDocumentEditor
                initialHtml={editableHtml}
                onChange={handleEditorChange}
                verified={verified}
                onToggleVerified={setVerified}
              />
            )}

            {viewMode === "html" && (
              <div className="eq-split-html">
                <div className="eq-web-pane">
                  <div className="eq-pane-header">
                    <span>Live Website View (Edit text or insert elements)</span>
                    <Tag type="blue" size="sm">
                      Interactive DOM
                    </Tag>
                  </div>
                  <div className="eq-web-toolbar" role="toolbar" aria-label="Insert HTML elements">
                    <button
                      type="button"
                      onClick={() => insertHtmlElement("<h2>New Section Heading</h2>")}
                      className="eq-tb-pill"
                    >
                      + H2
                    </button>
                    <button
                      type="button"
                      onClick={() => insertHtmlElement("<h3>New Subsection</h3>")}
                      className="eq-tb-pill"
                    >
                      + H3
                    </button>
                    <button
                      type="button"
                      onClick={() => insertHtmlElement("<p>New paragraph text.</p>")}
                      className="eq-tb-pill"
                    >
                      + Paragraph
                    </button>
                    <button
                      type="button"
                      onClick={handleInsertWebLink}
                      className="eq-tb-pill"
                    >
                      + Link
                    </button>
                    <button
                      type="button"
                      onClick={handleInsertWebImage}
                      className="eq-tb-pill"
                    >
                      + Image
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertHtmlElement(
                          '<table><thead><tr><th scope="col">Column 1</th><th scope="col">Column 2</th></tr></thead><tbody><tr><td>Value 1</td><td>Value 2</td></tr></tbody></table>'
                        )
                      }
                      className="eq-tb-pill"
                    >
                      + Table
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertHtmlElement("<ul><li>List item 1</li><li>List item 2</li></ul>")
                      }
                      className="eq-tb-pill"
                    >
                      + Bullets
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertHtmlElement("<ol><li>Step 1</li><li>Step 2</li></ol>")
                      }
                      className="eq-tb-pill"
                    >
                      + Numbered
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertHtmlElement("<blockquote>Quoted callout text</blockquote>")
                      }
                      className="eq-tb-pill"
                    >
                      + Quote
                    </button>
                    <button
                      type="button"
                      onClick={() => insertHtmlElement("<hr />")}
                      className="eq-tb-pill"
                    >
                      + Divider
                    </button>
                  </div>
                  <div
                    ref={webPreviewRef}
                    contentEditable
                    suppressContentEditableWarning
                    role="textbox"
                    aria-multiline="true"
                    aria-label="Live editable website view"
                    onInput={(e) => {
                      lastHtmlEditSourceRef.current = "web";
                      handleEditorChange(e.currentTarget.innerHTML);
                    }}
                    className="word-page-canvas eq-web-canvas"
                  />
                </div>

                <div className="eq-code-pane">
                  <div className="eq-pane-header">
                    <span>Raw HTML Source (Syncs automatically)</span>
                    <button
                      type="button"
                      onClick={handleFormatRawHtml}
                      className="eq-tb-pill"
                      style={{ height: "24px", fontSize: "11px" }}
                    >
                      Format HTML
                    </button>
                  </div>
                  <textarea
                    aria-label="Raw HTML source editor"
                    value={editableHtml}
                    onChange={(e) => {
                      lastHtmlEditSourceRef.current = "code";
                      handleEditorChange(e.target.value);
                    }}
                    spellCheck={false}
                    className="eq-code-textarea"
                  />
                </div>
              </div>
            )}

            {viewMode === "preview" && (
              <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-8 md:p-12">
                <div
                  className="word-page-canvas mx-auto max-w-4xl"
                  dangerouslySetInnerHTML={{ __html: editableHtml }}
                />
              </Tile>
            )}

            {complianceReport && (
              <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setComplianceOpen((v) => !v)}
                      aria-expanded={complianceOpen}
                      className="flex items-center gap-3 text-left"
                    >
                      <Security size={20} className="shrink-0 text-[#0f62fe]" />
                      <div>
                        <h2 className="text-base font-semibold text-[#161616]">
                          Knowledge Base Policy &amp; Compliance Checks
                        </h2>
                        <p className="text-xs text-[#525252]">
                          {complianceReport.standard}
                        </p>
                      </div>
                      {complianceOpen ? (
                        <ChevronUp size={16} />
                      ) : (
                        <ChevronDown size={16} />
                      )}
                    </button>
                    <Tag type="green" size="sm">
                      {complianceReport.passedCount} Passed
                    </Tag>
                    {complianceReport.issueCount > 0 && (
                      <Tag type="warm-gray" size="sm">
                        {complianceReport.issueCount} Potential Issue(s)
                      </Tag>
                    )}
                  </div>

                  <Button
                    kind="ghost"
                    size="sm"
                    renderIcon={Renew}
                    disabled={checkingCompliance}
                    onClick={handleCheckCompliance}
                  >
                    {checkingCompliance ? "Checking..." : "Re-check Edits"}
                  </Button>
                </div>

                {complianceOpen && (
                  <div className="mt-4 flex flex-col gap-3 border-t border-[#e0e0e0] pt-4">
                    {complianceReport.checks.map((chk) => (
                      <div
                        key={chk.criterionNumber}
                        className="border border-[#e0e0e0] bg-[#f4f4f4] p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#161616]">
                            WCAG {chk.criterionNumber} — {chk.title} (Level{" "}
                            {chk.conformanceLevel})
                          </span>
                          <Tag
                            type={
                              chk.status === "passed"
                                ? "green"
                                : chk.status === "potential_issue"
                                  ? "red"
                                  : "cool-gray"
                            }
                            size="sm"
                          >
                            {chk.status === "passed"
                              ? "Passed Check"
                              : chk.status === "potential_issue"
                                ? "Potential Accessibility Issue"
                                : "Manual Verification Required"}
                          </Tag>
                        </div>
                        <p className="mt-1.5 text-[#161616]">{chk.summary}</p>
                        <p className="mt-1 text-[#525252]">
                          {chk.plainLanguage}
                        </p>
                        {chk.citationVerified && chk.officialSourceUrl && (
                          <a
                            href={`${chk.officialSourceUrl}${chk.sectionAnchor || ""}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex items-center gap-1 font-medium text-[#0f62fe] hover:underline"
                          >
                            Official W3C Reference
                            <Launch size={12} />
                          </a>
                        )}
                      </div>
                    ))}

                    {complianceReport.policySources.length > 0 && (
                      <p className="text-xs text-[#525252]">
                        <strong className="text-[#161616]">
                          Verified Knowledge Base Sources:{" "}
                        </strong>
                        {complianceReport.policySources
                          .map((s) => s.name)
                          .join(" • ")}
                      </p>
                    )}
                  </div>
                )}
              </Tile>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}

export default function DocumentRemediationPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#525252]">Loading document editor...</div>}>
      <DocumentRemediationContent />
    </Suspense>
  );
}
