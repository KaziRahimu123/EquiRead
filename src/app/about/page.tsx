"use client";

import { Tag, Link } from "@carbon/react";
import { Launch } from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

const stack = [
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
        <Card title="Our Mission">
          <p className="text-sm leading-relaxed text-[#525252]">
            Approximately 1.3 billion people worldwide live with some form of
            disability. Despite accessibility legislation like the{" "}
            <Link
              href="https://www.ada.gov/topics/intro-to-ada/"
              target="_blank"
              rel="noopener noreferrer"
              inline
            >
              ADA
            </Link>
            ,{" "}
            <Link
              href="https://www.section508.gov/"
              target="_blank"
              rel="noopener noreferrer"
              inline
            >
              Section 508
            </Link>{" "}
            and the{" "}
            <Link
              href="https://employment-social-affairs.ec.europa.eu/policies-and-activities/social-protection-social-inclusion/persons-disabilities/union-equality-strategy-rights-persons-disabilities-2021-2030/european-accessibility-act_en"
              target="_blank"
              rel="noopener noreferrer"
              inline
            >
              European Accessibility Act
            </Link>
            , the majority of digital content still fails basic accessibility
            standards.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#525252]">
            EquiRead provides individuals and organisations with the tools to
            check, improve and deliver accessible content — without specialist
            accessibility expertise.
          </p>
        </Card>

        <div className="flex flex-col gap-6">
          <Card title="Accessibility First">
            <p className="text-sm leading-relaxed text-[#525252]">
              Every feature is designed with accessibility as a core
              requirement, not an afterthought.
            </p>
          </Card>

          <Card title="Privacy by Default">
            <p className="text-sm leading-relaxed text-[#525252]">
              Your documents and check results are private. Only you — and
              administrators you authorise — can see them.
            </p>
          </Card>

          <Card title="Open Standards">
            <p className="text-sm leading-relaxed text-[#525252]">
              We follow{" "}
              <Link
                href="https://www.w3.org/TR/WCAG22/"
                target="_blank"
                rel="noopener noreferrer"
                renderIcon={Launch}
                inline
              >
                WCAG 2.2
              </Link>
              ,{" "}
              <Link
                href="https://pdfa.org/resource/iso-14289-pdfua/"
                target="_blank"
                rel="noopener noreferrer"
                renderIcon={Launch}
                inline
              >
                PDF/UA (ISO 14289)
              </Link>
              , and{" "}
              <Link
                href="https://www.w3.org/TR/wai-aria/"
                target="_blank"
                rel="noopener noreferrer"
                renderIcon={Launch}
                inline
              >
                WAI-ARIA
              </Link>{" "}
              so our output works reliably with any screen reader or assistive
              technology.
            </p>
          </Card>

          <Card title="AI-Powered Accuracy">
            <p className="text-sm leading-relaxed text-[#525252]">
              We use large language models grounded in accessibility standards
              to generate context-aware improvements and descriptions.
            </p>
          </Card>
        </div>
      </div>

      <div className="mt-6">
        <Card title="Technology Stack">
          <div className="flex flex-wrap gap-2">
            {stack.map((tech) => (
              <Tag key={tech} type="cool-gray" size="md">
                {tech}
              </Tag>
            ))}
          </div>
        </Card>
      </div>
    </PageShell>
  );
}