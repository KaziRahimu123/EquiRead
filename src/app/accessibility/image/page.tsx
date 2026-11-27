import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

export const metadata = { title: "Image Accessibility — EquiRead" };

export default function ImageAccessibilityPage() {
  return (
    <PageShell
      title="Image Accessibility"
      description="Generate accurate, context-aware alt text and long descriptions for images using AI — at scale or one at a time."
      badge="Alt Text"
      badgeVariant="blue"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Upload Image">
            <form className="flex flex-col gap-4">
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 p-10 text-center">
                <span className="text-3xl">🖼️</span>
                <p className="mt-3 text-sm font-medium text-zinc-700">
                  Drag and drop an image here
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Supports PNG, JPEG, WebP, GIF — up to 10 MB
                </p>
                <label className="mt-4 cursor-pointer rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50">
                  Browse Images
                  <input type="file" accept="image/*" className="sr-only" />
                </label>
              </div>

              <div>
                <label htmlFor="context" className="mb-1.5 block text-sm font-medium text-zinc-700">
                  Context (optional)
                </label>
                <textarea
                  id="context"
                  rows={3}
                  placeholder="Describe the page or section where this image appears to improve alt text accuracy…"
                  className="w-full rounded-lg border border-zinc-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                Generate Alt Text
              </button>
            </form>
          </Card>

          <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-6">
            <p className="text-sm text-zinc-400">
              Generated alt text will appear here.
            </p>
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          <Card title="Output Includes">
            <ul className="mt-1 space-y-2 text-sm text-zinc-500">
              <li>✓ Concise alt text (&lt;125 chars)</li>
              <li>✓ Long description for complex images</li>
              <li>✓ Decorative image detection</li>
              <li>✓ Chart / graph data extraction</li>
              <li>✓ Copy-ready HTML snippet</li>
            </ul>
          </Card>
          <Card title="Recent Images">
            <p className="text-sm text-zinc-400">Your recent images will appear here.</p>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
