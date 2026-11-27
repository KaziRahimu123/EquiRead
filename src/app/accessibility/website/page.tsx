import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

export const metadata = { title: "Website Accessibility — EquiRead" };

export default function WebsiteAccessibilityPage() {
  return (
    <PageShell
      title="Website Accessibility"
      description="Audit any public URL for WCAG 2.2 compliance and get prioritised, actionable remediation guidance."
      badge="Audit"
      badgeVariant="blue"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Start an Audit">
            <form className="flex flex-col gap-4">
              <div>
                <label htmlFor="url" className="mb-1.5 block text-sm font-medium text-zinc-700">
                  Website URL
                </label>
                <input
                  id="url"
                  type="url"
                  placeholder="https://example.com"
                  className="w-full rounded-lg border border-zinc-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label htmlFor="standard" className="mb-1.5 block text-sm font-medium text-zinc-700">
                  WCAG Standard
                </label>
                <select
                  id="standard"
                  className="w-full rounded-lg border border-zinc-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="wcag22aa">WCAG 2.2 Level AA (recommended)</option>
                  <option value="wcag22aaa">WCAG 2.2 Level AAA</option>
                  <option value="wcag21aa">WCAG 2.1 Level AA</option>
                </select>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                Run Audit
              </button>
            </form>
          </Card>

          <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-6">
            <p className="text-sm text-zinc-400">
              Audit results will appear here. Run an audit above to get started.
            </p>
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          <Card title="What We Check">
            <ul className="mt-1 space-y-2 text-sm text-zinc-500">
              <li>✓ Colour contrast ratios</li>
              <li>✓ Keyboard navigability</li>
              <li>✓ ARIA landmark usage</li>
              <li>✓ Image alt text</li>
              <li>✓ Form labels</li>
              <li>✓ Focus indicators</li>
              <li>✓ Heading hierarchy</li>
            </ul>
          </Card>
          <Card title="Recent Scans">
            <p className="text-sm text-zinc-400">Your recent scans will appear here.</p>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
