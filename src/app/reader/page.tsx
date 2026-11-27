import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

export const metadata = { title: "Universal Accessible Reader — EquiRead" };

export default function UniversalReaderPage() {
  return (
    <PageShell
      title="Universal Accessible Reader"
      description="Read any content with adjustable typography, dyslexia-friendly fonts, enhanced spacing and built-in text-to-speech."
      badge="Reader"
      badgeVariant="green"
    >
      <div className="grid gap-6 lg:grid-cols-4">
        {/* Reading settings panel */}
        <aside className="flex flex-col gap-4">
          <Card title="Reading Settings">
            <div className="flex flex-col gap-4 text-sm">
              <div>
                <label className="mb-1 block font-medium text-zinc-700">Font Size</label>
                <input type="range" min="12" max="32" defaultValue="16" className="w-full" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">Line Height</label>
                <input type="range" min="1.2" max="3" step="0.1" defaultValue="1.6" className="w-full" />
              </div>
              <div>
                <label className="mb-1 block font-medium text-zinc-700">Letter Spacing</label>
                <input type="range" min="0" max="8" step="0.5" defaultValue="0" className="w-full" />
              </div>
              <div>
                <label className="mb-1.5 block font-medium text-zinc-700">Font Family</label>
                <select className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-blue-500">
                  <option value="system">System Default</option>
                  <option value="opendyslexic">OpenDyslexic</option>
                  <option value="atkinson">Atkinson Hyperlegible</option>
                  <option value="mono">Monospace</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="highContrast" className="rounded" />
                <label htmlFor="highContrast" className="text-zinc-700">High Contrast</label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="focusLine" className="rounded" />
                <label htmlFor="focusLine" className="text-zinc-700">Focus Line</label>
              </div>
            </div>
          </Card>

          <Card title="Text-to-Speech">
            <div className="flex flex-col gap-3 text-sm">
              <div>
                <label className="mb-1 block font-medium text-zinc-700">Reading Speed</label>
                <input type="range" min="0.5" max="2" step="0.1" defaultValue="1" className="w-full" />
              </div>
              <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                ▶ Play
              </button>
            </div>
          </Card>
        </aside>

        {/* Reading area */}
        <div className="lg:col-span-3">
          <Card title="Reading Area">
            <div>
              <label htmlFor="content-input" className="mb-1.5 block text-sm font-medium text-zinc-700">
                Paste or type content
              </label>
              <textarea
                id="content-input"
                rows={6}
                placeholder="Paste any text, URL, or document content here to read it in accessible format…"
                className="w-full rounded-lg border border-zinc-200 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <button className="mt-3 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700">
                Load Content
              </button>
            </div>
          </Card>

          <div className="mt-4 min-h-64 rounded-xl border border-zinc-200 bg-white p-8">
            <p className="text-sm leading-relaxed text-zinc-400">
              Your content will render here with your chosen accessibility settings applied.
            </p>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
