import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

export const metadata = { title: "Document Remediation — EquiRead" };

export default function DocumentRemediationPage() {
  return (
    <PageShell
      title="Document Remediation"
      description="Upload PDFs, Word documents and presentations to generate accessible, properly tagged versions that comply with PDF/UA and WCAG."
      badge="Remediation"
      badgeVariant="green"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Upload Document">
            <form className="flex flex-col gap-4">
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 p-10 text-center">
                <span className="text-3xl">📄</span>
                <p className="mt-3 text-sm font-medium text-zinc-700">
                  Drag and drop your document here
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Supports PDF, DOCX, PPTX — up to 50 MB
                </p>
                <label className="mt-4 cursor-pointer rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50">
                  Browse Files
                  <input type="file" accept=".pdf,.docx,.pptx" className="sr-only" />
                </label>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                Start Remediation
              </button>
            </form>
          </Card>

          <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-6">
            <p className="text-sm text-zinc-400">
              Uploaded documents will appear here with their remediation status.
            </p>
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          <Card title="Remediation Includes">
            <ul className="mt-1 space-y-2 text-sm text-zinc-500">
              <li>✓ Tagged PDF structure</li>
              <li>✓ Reading order correction</li>
              <li>✓ Alt text for embedded images</li>
              <li>✓ Table accessibility</li>
              <li>✓ Form field labels</li>
              <li>✓ Language metadata</li>
              <li>✓ PDF/UA compliance</li>
            </ul>
          </Card>
          <Card title="Supported Formats">
            <ul className="mt-1 space-y-1 text-sm text-zinc-500">
              <li>PDF (.pdf)</li>
              <li>Word (.docx)</li>
              <li>PowerPoint (.pptx)</li>
            </ul>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
