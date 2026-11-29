"use client";

import { useRouter } from "next/navigation";
import { Button, ClickableTile, Tile, Tag } from "@carbon/react";
import {
  ArrowRight,
  Globe,
  Document,
  Image as ImageIcon,
  Book,
  Education,
  Enterprise,
  UserMultiple,
  CheckmarkFilled,
  Flash,
} from "@carbon/icons-react";

const tools = [
  {
    title: "Check a Website",
    description:
      "Paste any website link to find hard-to-read colors, missing labels, or keyboard barriers — and get simple steps to fix them.",
    href: "/accessibility/website",
    icon: Globe,
    tag: "Websites",
  },
  {
    title: "Make Documents Accessible",
    description:
      "Upload PDFs, Word files, or slide decks to generate clean, well-structured copies that screen readers read smoothly.",
    href: "/accessibility/document",
    icon: Document,
    tag: "Documents",
  },
  {
    title: "Image Descriptions & Visuals",
    description:
      "Create helpful image descriptions automatically or generate clear, easy-to-read graphics in seconds.",
    href: "/accessibility/image",
    icon: ImageIcon,
    tag: "Images",
  },
  {
    title: "Easy-Read Mode",
    description:
      "Paste any article or document to read with larger text, dyslexia-friendly fonts, extra line spacing, and read-aloud audio.",
    href: "/reader",
    icon: Book,
    tag: "Reader",
  },
];

const steps = [
  {
    num: "1",
    title: "Share your content",
    body: "Paste a website link, drop a PDF or Word file, upload an image, or paste text you want to read.",
  },
  {
    num: "2",
    title: "AI checks & improves it",
    body: "EquiRead spots readability barriers, adds missing descriptions, and organizes headings automatically.",
  },
  {
    num: "3",
    title: "Get ready-to-use results",
    body: "Download accessible PDFs or Word files, copy ready-made image descriptions, or listen out loud.",
  },
  {
    num: "4",
    title: "Share with everyone",
    body: "Publish websites, class handouts, and reports that anyone can read, hear, and navigate effortlessly.",
  },
];

const audiences = [
  {
    title: "Educators & Students",
    body: "Turn lecture slides, syllabi, and study readings into clear, screen-reader-friendly handouts and audio.",
    icon: Education,
  },
  {
    title: "Website Owners",
    body: "Spot contrast, button, and navigation issues on your site before visitors get stuck.",
    icon: Globe,
  },
  {
    title: "Content Creators",
    body: "Generate accurate descriptions for every image, chart, and post so no follower is left out.",
    icon: UserMultiple,
  },
  {
    title: "Teams & Organizations",
    body: "Create accessible reports and public documents quickly without needing specialist training.",
    icon: Enterprise,
  },
];

const checklist = [
  "Check any public website link in seconds",
  "Turn PDFs, Word docs, and slides into accessible files",
  "Generate clear descriptions for photos, charts, and diagrams",
  "Create easy-to-read, high-contrast visuals from text",
  "Read any text with OpenDyslexic font and custom spacing",
  "Listen to documents and articles with built-in read-aloud audio",
  "Save all your past checks, documents, and images in one dashboard",
  "Private by default — your uploaded files stay yours",
];

export function HomeView({ isAuthenticated }: { isAuthenticated: boolean }) {
  const router = useRouter();

  return (
    <div className="flex flex-1 flex-col">
      {/* 1. Centered Hero Section (EduTubers style) */}
      <section
        className="carbon-page-banner border-b border-[#e0e0e0] bg-[#ffffff] text-center"
        style={{ paddingTop: "5.5rem", paddingBottom: "5.5rem" }}
      >
        <div className="mx-auto max-w-[1584px]">
          <div className="mx-auto" style={{ maxWidth: "52rem" }}>
            <div style={{ marginBottom: "1.75rem" }}>
              <span
                className="inline-flex items-center gap-2 rounded-full bg-[#edf5ff] text-xs font-medium text-[#0043ce]"
                style={{ padding: "0.375rem 1rem" }}
              >
                <Flash size={14} />
                Make websites, documents &amp; images effortless to read
              </span>
            </div>

            <h1
              className="font-semibold tracking-tight text-[#161616]"
              style={{
                fontSize: "3.5rem",
                lineHeight: 1.15,
                marginBottom: "1.5rem",
              }}
            >
              Your content.
              <br />
              <span className="text-[#0f62fe]">Accessible to everyone.</span>
            </h1>

            <p
              className="mx-auto text-lg text-[#525252]"
              style={{
                maxWidth: "42rem",
                lineHeight: 1.65,
                marginBottom: "2.5rem",
              }}
            >
              Paste a website link, upload a PDF or slide deck, or drop an
              image — EquiRead fixes readability barriers, writes clear image
              descriptions, and turns text into easy-to-read audio in seconds.
            </p>

            <div
              className="flex flex-wrap items-center justify-center"
              style={{ gap: "1rem", marginBottom: "1.5rem" }}
            >
              {isAuthenticated ? (
                <Button
                  kind="primary"
                  size="lg"
                  renderIcon={ArrowRight}
                  onClick={() => router.push("/dashboard")}
                >
                  Open Your Dashboard
                </Button>
              ) : (
                <Button
                  kind="primary"
                  size="lg"
                  renderIcon={Flash}
                  onClick={() => {
                    window.location.href = "/auth/login";
                  }}
                >
                  Start for Free
                </Button>
              )}
              <Button
                kind="tertiary"
                size="lg"
                renderIcon={ArrowRight}
                onClick={() => {
                  if (isAuthenticated) {
                    router.push("/reader");
                  } else {
                    window.location.href = `/auth/login?returnTo=${encodeURIComponent("/reader")}`;
                  }
                }}
              >
                Try Easy-Read Mode
              </Button>
            </div>

            <p className="text-xs text-[#6f6f6f]">
              Works for students, teachers, website owners, content creators,
              and teams.
            </p>
          </div>
        </div>
      </section>

      {/* 2. 4 Tools Section */}
      <section
        className="carbon-page-body mx-auto w-full max-w-[1584px]"
        style={{ paddingTop: "5rem", paddingBottom: "4rem" }}
      >
        <div
          className="text-center"
          style={{ maxWidth: "44rem", margin: "0 auto 3rem auto" }}
        >
          <h2
            className="font-semibold text-[#161616]"
            style={{ fontSize: "2rem", marginBottom: "0.75rem" }}
          >
            4 simple tools — for any type of content
          </h2>
          <p className="text-base text-[#525252]">
            Everything you need to check, fix, describe, and read digital
            content in one place.
          </p>
        </div>

        <div
          className="grid sm:grid-cols-2 lg:grid-cols-4"
          style={{ gap: "1.75rem" }}
        >
          {tools.map((t) => {
            const Icon = t.icon;
            return (
              <ClickableTile
                key={t.href}
                href={t.href}
                onClick={(e) => {
                  e.preventDefault();
                  if (isAuthenticated) {
                    router.push(t.href);
                  } else {
                    window.location.href = `/auth/login?returnTo=${encodeURIComponent(t.href)}`;
                  }
                }}
                className="flex h-full flex-col justify-between bg-[#ffffff] transition-colors hover:bg-[#eef4ff]"
                style={{ padding: "2rem", minHeight: "17rem" }}
              >
                <div>
                  <div
                    className="flex items-center justify-between"
                    style={{ marginBottom: "1.5rem" }}
                  >
                    <div
                      className="flex items-center justify-center bg-[#edf5ff]"
                      style={{ width: "2.75rem", height: "2.75rem" }}
                    >
                      <Icon size={22} className="text-[#0f62fe]" />
                    </div>
                    <Tag type="cool-gray" size="sm">
                      {t.tag}
                    </Tag>
                  </div>
                  <h3
                    className="text-base font-semibold text-[#161616]"
                    style={{ marginBottom: "0.75rem" }}
                  >
                    {t.title}
                  </h3>
                  <p
                    className="text-sm text-[#525252]"
                    style={{ lineHeight: 1.6 }}
                  >
                    {t.description}
                  </p>
                </div>

                <div
                  className="flex items-center justify-end text-[#0f62fe]"
                  style={{ marginTop: "1.75rem" }}
                >
                  <ArrowRight size={20} />
                </div>
              </ClickableTile>
            );
          })}
        </div>
      </section>

      {/* 3. How It Works (Numbered 1-2-3-4 Flow) */}
      <section
        className="carbon-page-banner border-y border-[#e0e0e0] bg-[#ffffff]"
        style={{ paddingTop: "5rem", paddingBottom: "5rem" }}
      >
        <div className="mx-auto max-w-[1584px]">
          <div
            className="text-center"
            style={{ marginBottom: "3.5rem" }}
          >
            <h2
              className="font-semibold text-[#161616]"
              style={{ fontSize: "2rem", marginBottom: "0.75rem" }}
            >
              How it works
            </h2>
            <p className="text-base text-[#525252]">
              No technical background needed — just upload, click, and share.
            </p>
          </div>

          <div
            className="grid sm:grid-cols-2 lg:grid-cols-4"
            style={{ gap: "2rem" }}
          >
            {steps.map((step) => (
              <div
                key={step.num}
                className="flex flex-col items-center text-center"
                style={{ padding: "1rem" }}
              >
                <div
                  className="flex items-center justify-center rounded-full bg-[#0f62fe] font-semibold text-[#ffffff]"
                  style={{
                    width: "3rem",
                    height: "3rem",
                    fontSize: "1.125rem",
                    marginBottom: "1.25rem",
                  }}
                >
                  {step.num}
                </div>
                <h3
                  className="text-base font-semibold text-[#161616]"
                  style={{ marginBottom: "0.625rem" }}
                >
                  {step.title}
                </h3>
                <p
                  className="text-sm text-[#525252]"
                  style={{ lineHeight: 1.6, maxWidth: "18rem" }}
                >
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Built For Section */}
      <section
        className="carbon-page-body mx-auto w-full max-w-[1584px]"
        style={{ paddingTop: "5rem", paddingBottom: "4rem" }}
      >
        <div
          className="text-center"
          style={{ maxWidth: "44rem", margin: "0 auto 3rem auto" }}
        >
          <h2
            className="font-semibold text-[#161616]"
            style={{ fontSize: "2rem", marginBottom: "0.75rem" }}
          >
            Built for everyone who shares information
          </h2>
          <p className="text-base text-[#525252]">
            Whether you teach a class, run a website, or publish documents —
            EquiRead helps your work reach every person.
          </p>
        </div>

        <div
          className="grid sm:grid-cols-2 lg:grid-cols-4"
          style={{ gap: "1.75rem" }}
        >
          {audiences.map((a) => {
            const Icon = a.icon;
            return (
              <Tile
                key={a.title}
                className="flex flex-col items-center text-center"
                style={{ padding: "2rem" }}
              >
                <div
                  className="flex items-center justify-center bg-[#edf5ff]"
                  style={{
                    width: "2.75rem",
                    height: "2.75rem",
                    marginBottom: "1.25rem",
                  }}
                >
                  <Icon size={22} className="text-[#0f62fe]" />
                </div>
                <h3
                  className="text-base font-semibold text-[#161616]"
                  style={{ marginBottom: "0.625rem" }}
                >
                  {a.title}
                </h3>
                <p
                  className="text-sm text-[#525252]"
                  style={{ lineHeight: 1.6 }}
                >
                  {a.body}
                </p>
              </Tile>
            );
          })}
        </div>
      </section>

      {/* 5. Everything You Need Checklist */}
      <section
        className="carbon-page-banner border-t border-[#e0e0e0] bg-[#ffffff]"
        style={{ paddingTop: "5rem", paddingBottom: "5rem" }}
      >
        <div className="mx-auto max-w-[1584px]">
          <div
            className="text-center"
            style={{ marginBottom: "3rem" }}
          >
            <h2
              className="font-semibold text-[#161616]"
              style={{ fontSize: "2rem" }}
            >
              Everything you need
            </h2>
          </div>

          <div
            className="mx-auto grid sm:grid-cols-2"
            style={{ maxWidth: "56rem", gap: "1.25rem 3rem" }}
          >
            {checklist.map((item) => (
              <div
                key={item}
                className="flex items-start gap-3 text-sm text-[#161616]"
                style={{ lineHeight: 1.5 }}
              >
                <CheckmarkFilled
                  size={20}
                  className="mt-0.5 shrink-0 text-[#0f62fe]"
                />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Full-Width IBM Blue Bottom CTA Banner */}
      <section
        className="carbon-page-banner bg-[#0f62fe] text-center text-[#ffffff]"
        style={{ paddingTop: "5rem", paddingBottom: "5rem" }}
      >
        <div className="mx-auto max-w-[1584px]">
          <div className="mx-auto" style={{ maxWidth: "44rem" }}>
            <h2
              className="font-semibold text-[#ffffff]"
              style={{
                fontSize: "2.25rem",
                lineHeight: 1.2,
                marginBottom: "1rem",
              }}
            >
              Make your content accessible to everyone
            </h2>
            <p
              className="text-base text-[#d0e2ff]"
              style={{ lineHeight: 1.6, marginBottom: "2.25rem" }}
            >
              Check a website, fix a PDF, or create helpful image descriptions
              in under 60 seconds.
            </p>
            <div className="flex justify-center">
              {isAuthenticated ? (
                <Button
                  kind="secondary"
                  size="lg"
                  renderIcon={ArrowRight}
                  style={{
                    backgroundColor: "#ffffff",
                    color: "#0f62fe",
                  }}
                  onClick={() => router.push("/dashboard")}
                >
                  Go to Dashboard
                </Button>
              ) : (
                <Button
                  kind="secondary"
                  size="lg"
                  renderIcon={Flash}
                  style={{
                    backgroundColor: "#ffffff",
                    color: "#0f62fe",
                  }}
                  onClick={() => {
                    window.location.href = "/auth/login";
                  }}
                >
                  Get Started Free
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}