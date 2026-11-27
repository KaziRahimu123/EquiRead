"use client";

import { useState } from "react";
import {
  TextInput,
  RadioButtonGroup,
  RadioButton,
  Button,
  Tile,
  InlineNotification,
} from "@carbon/react";
import { Search, CheckmarkFilled } from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

const checks = [
  "Text is easy to read against its background colors",
  "Everything works with just a keyboard (no mouse needed)",
  "Screen readers can navigate sections smoothly",
  "Every image has a helpful text description",
  "Buttons and form boxes clearly say what they do",
  "You can always see where your cursor or focus is on the page",
  "Headings and titles follow a clear, logical order",
];

export default function WebsiteAccessibilityPage() {
  const [url, setUrl] = useState("");
  const [level, setLevel] = useState("standard");

  return (
    <PageShell
      title="Check a Website"
      description="Paste any web address below to see how easy it is for everyone to read, navigate, and use — plus clear steps to fix any issues."
      badge="Website Check"
      badgeVariant="blue"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Test a Webpage">
            <form
              className="flex flex-col gap-6"
              onSubmit={(e) => e.preventDefault()}
            >
              <TextInput
                id="audit-url"
                type="url"
                labelText="Website Address (URL)"
                placeholder="https://example.com"
                helperText="Paste the link to the page you want us to check."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />

              <RadioButtonGroup
                legendText="How thorough should the check be?"
                name="check-level"
                orientation="vertical"
                valueSelected={level}
                onChange={(val) => setLevel(String(val))}
              >
                <RadioButton
                  id="level-standard"
                  value="standard"
                  labelText="Standard Check (Recommended) — Covers everyday usability and legal requirements (WCAG 2.2 AA)"
                />
                <RadioButton
                  id="level-strict"
                  value="strict"
                  labelText="Strict Check — Highest level of readability, contrast, and extra support (WCAG 2.2 AAA)"
                />
                <RadioButton
                  id="level-basic"
                  value="basic"
                  labelText="Basic Check — Essential checks for older websites (WCAG 2.1 AA)"
                />
              </RadioButtonGroup>

              <div>
                <Button type="submit" kind="primary" size="lg" renderIcon={Search}>
                  Check Website
                </Button>
              </div>
            </form>
          </Card>

          <Tile className="border border-[#e0e0e0] bg-[#ffffff]">
            <h2 className="text-base font-semibold text-[#161616]">
              Your Results
            </h2>
            <div className="mt-3">
              <InlineNotification
                kind="info"
                title="Ready when you are:"
                subtitle="Paste a website link above and click Check Website to see what works well and what needs fixing."
                lowContrast
                hideCloseButton
              />
            </div>
          </Tile>
        </div>

        <aside className="flex flex-col gap-6">
          <Card title="What We Look For">
            <ul className="mt-2 flex flex-col gap-2.5">
              {checks.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-sm text-[#525252]"
                >
                  <CheckmarkFilled
                    size={16}
                    className="mt-0.5 shrink-0 text-[#0f62fe]"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Past Checks">
            <p className="text-sm text-[#525252]">
              Websites you check will show up here so you can revisit them anytime.
            </p>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}