"use client";

import { useState } from "react";
import { TextInput, Checkbox, Button, Tag } from "@carbon/react";
import { Checkmark, Logout } from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

interface SettingsViewProps {
  fullName: string;
  email: string;
  role: "individual" | "administrator" | string;
  createdAt: string | null;
}

export function SettingsView({
  fullName: initialFullName,
  email,
  role,
  createdAt,
}: SettingsViewProps) {
  const [fullName, setFullName] = useState(initialFullName);
  const [highContrast, setHighContrast] = useState(false);
  const [dyslexiaFont, setDyslexiaFont] = useState(false);
  const [autoTTS, setAutoTTS] = useState(false);

  return (
    <PageShell
      title="Settings"
      description="Manage your account preferences and accessibility defaults."
      badge="Account"
      badgeVariant="blue"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card title="Profile">
            <div className="flex flex-col gap-5">
              <TextInput
                id="settings-full-name"
                labelText="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
              />

              <TextInput
                id="settings-email"
                labelText="Email"
                value={email}
                disabled
                helperText="Email is managed by your Auth0 account."
              />

              <div>
                <Button kind="primary" size="md" renderIcon={Checkmark}>
                  Save Changes
                </Button>
              </div>
            </div>
          </Card>

          <Card title="Accessibility Defaults">
            <fieldset className="flex flex-col gap-3">
              <legend className="sr-only">Accessibility Defaults</legend>
              <Checkbox
                id="defaultHighContrast"
                labelText="High contrast mode by default"
                checked={highContrast}
                onChange={(_, { checked }) => setHighContrast(checked)}
              />
              <Checkbox
                id="defaultDyslexia"
                labelText="OpenDyslexic font by default"
                checked={dyslexiaFont}
                onChange={(_, { checked }) => setDyslexiaFont(checked)}
              />
              <Checkbox
                id="defaultTTS"
                labelText="Auto-start text-to-speech in Reader"
                checked={autoTTS}
                onChange={(_, { checked }) => setAutoTTS(checked)}
              />
            </fieldset>
          </Card>
        </div>

        <aside className="flex flex-col gap-4">
          <Card title="Account">
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[#525252]">Role</span>
                <Tag
                  type={role === "administrator" ? "purple" : "blue"}
                  size="sm"
                >
                  {role === "administrator" ? "Administrator" : "Individual"}
                </Tag>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#525252]">Member since</span>
                <span className="font-medium text-[#161616]">
                  {createdAt ? new Date(createdAt).toLocaleDateString() : "—"}
                </span>
              </div>
            </div>
          </Card>

          <Card title="Session">
            <Button
              kind="danger--tertiary"
              size="md"
              renderIcon={Logout}
              className="w-full"
              onClick={() => {
                window.location.href = "/auth/logout";
              }}
            >
              Sign Out
            </Button>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}