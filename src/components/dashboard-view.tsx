"use client";

import { Tag } from "@carbon/react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

interface DashboardViewProps {
  userName: string;
  role: "individual" | "administrator" | null;
}

export function DashboardView({ userName, role }: DashboardViewProps) {
  const isAdmin = role === "administrator";

  return (
    <PageShell
      title="Dashboard"
      description={`Welcome back, ${userName}. Here's your accessibility overview.`}
      badge={isAdmin ? "Administrator" : "Individual"}
      badgeVariant={isAdmin ? "violet" : "blue"}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Recent Audits"
          description="Your latest website accessibility scans."
        >
          <p className="text-sm text-[#525252]">
            No audits yet. Start a website scan.
          </p>
        </Card>

        <Card
          title="Documents"
          description="Uploaded documents and their remediation status."
        >
          <p className="text-sm text-[#525252]">
            No documents uploaded yet.
          </p>
        </Card>

        <Card
          title="Images"
          description="Images processed for alt text generation."
        >
          <p className="text-sm text-[#525252]">
            No images processed yet.
          </p>
        </Card>

        {isAdmin && (
          <>
            <Card
              title="Private Findings"
              description="Confidential accessibility findings visible only to administrators."
              className="border-[#8a3ffc] bg-[#f6f2ff]"
            >
              <div className="mb-2">
                <Tag type="purple" size="sm">
                  Admin Only
                </Tag>
              </div>
              <p className="text-sm text-[#491d8b]">
                Admin-only audit data will appear here.
              </p>
            </Card>

            <Card
              title="Remediation Tools"
              description="Batch remediation and report generation for all users."
              className="border-[#8a3ffc] bg-[#f6f2ff]"
            >
              <div className="mb-2">
                <Tag type="purple" size="sm">
                  Admin Only
                </Tag>
              </div>
              <p className="text-sm text-[#491d8b]">
                Admin remediation tools will appear here.
              </p>
            </Card>

            <Card
              title="User Management"
              description="Manage user roles and access levels."
              className="border-[#8a3ffc] bg-[#f6f2ff]"
            >
              <div className="mb-2">
                <Tag type="purple" size="sm">
                  Admin Only
                </Tag>
              </div>
              <p className="text-sm text-[#491d8b]">
                User management will appear here.
              </p>
            </Card>
          </>
        )}
      </div>
    </PageShell>
  );
}