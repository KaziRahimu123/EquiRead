import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

export const metadata = { title: "About — EquiRead" };

const values = [
  {
    title: "Accessibility First",
    body: "Every feature is designed with accessibility as a core requirement, not an afterthought.",
  },
  {
    title: "Privacy by Default",
    body: "Your documents and audit data are private. Only you — and administrators you authorise — can see them.",
  },
  {
    title: "Open Standards",
    body: "We follow WCAG 2.2, PDF/UA, and WAI-ARIA to ensure our output works with any assistive technology.",
  },
  {
    title: "AI-Powered Accuracy",
    body: "We use large language models grounded in accessibility standards to generate context-aware remediation.",
  },
];

export default function AboutPage() {
  return (
    <PageShell
      title="About EquiRead"
      description="EquiRead was built to close the digital accessibility gap — making every piece of digital content readable, navigable and understandable for everyone."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-white p-8">
          <h2 className="text-lg font-semibold text-zinc-900">Our Mission</h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-500">
            Approximately 1.3 billion people worldwide live with some form of disability. Despite
            accessibility legislation like the ADA, Section 508 and the European Accessibility Act,
            the majority of digital content still fails basic accessibility standards.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-500">
            EquiRead provides individuals and organisations with the tools to audit, remediate and
            deliver accessible content — without specialist accessibility expertise.
          </p>
        </div>

        <div className="grid gap-4">
          {values.map((v) => (
            <Card key={v.title} title={v.title} description={v.body} />
          ))}
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-8">
        <h2 className="text-lg font-semibold text-zinc-900">Technology Stack</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {["Next.js 15", "TypeScript", "Tailwind CSS", "Supabase", "pgvector", "Auth0", "Vercel"].map(
            (tech) => (
              <span
                key={tech}
                className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-600"
              >
                {tech}
              </span>
            )
          )}
        </div>
      </div>
    </PageShell>
  );
}
