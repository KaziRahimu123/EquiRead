"use client";

import { Tile, Tag } from "@carbon/react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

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

const techStack = [
  "Next.js 16",
  "IBM Carbon Design System",
  "TypeScript",
  "Tailwind CSS",
  "Supabase",
  "pgvector",
  "Auth0",
  "Vercel",
];

export default function AboutPage() {
  return (
    <PageShell
      title="About EquiRead"
      description="EquiRead was built to close the digital accessibility gap — making every piece of digital content readable, navigable and understandable for everyone."
      badge="Platform"
      badgeVariant="blue"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-8">
          <h2 className="text-xl font-normal text-[#161616]">Our Mission</h2>
          <p className="mt-4 text-sm leading-relaxed text-[#525252]">
            Approximately 1.3 billion people worldwide live with some form of disability. Despite
            accessibility legislation like the ADA, Section 508 and the European Accessibility Act,
            the majority of digital content still fails basic accessibility standards.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-[#525252]">
            EquiRead provides individuals and organisations with the tools to audit, remediate and
            deliver accessible content — without specialist accessibility expertise.
          </p>
        </Tile>

        <div className="grid gap-4">
          {values.map((v) => (
            <Card key={v.title} title={v.title} description={v.body} />
          ))}
        </div>
      </div>

      <Tile className="mt-6 border border-[#e0e0e0] bg-[#ffffff] p-8">
        <h2 className="text-lg font-normal text-[#161616]">Technology Stack</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {techStack.map((tech) => (
            <Tag key={tech} type="cool-gray" size="md">
              {tech}
            </Tag>
          ))}
        </div>
      </Tile>
    </PageShell>
  );
}