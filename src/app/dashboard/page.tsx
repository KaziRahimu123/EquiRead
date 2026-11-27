import { redirect } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";
import { getSession, getCurrentRole } from "@/lib/auth/authorization";

export const metadata = { title: "Dashboard — EquiRead" };

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/auth/login");

  const role = await getCurrentRole();

  return (
    <PageShell
      title="Dashboard"
      description={`Welcome back, ${session.user.name ?? session.user.email}. Here's your accessibility overview.`}
      badge={role === "administrator" ? "Administrator" : "Individual"}
      badgeVariant={role === "administrator" ? "violet" : "blue"}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Recent Audits"
          description="Your latest website accessibility scans."
        >
          <p className="text-sm text-zinc-400">No audits yet. Start a website scan.</p>
        </Card>

        <Card
          title="Documents"
          description="Uploaded documents and their remediation status."
        >
          <p className="text-sm text-zinc-400">No documents uploaded yet.</p>
        </Card>

        <Card
          title="Images"
          description="Images processed for alt text generation."
        >
          <p className="text-sm text-zinc-400">No images processed yet.</p>
        </Card>

        {role === "administrator" && (
          <>
            <Card
              title="Private Findings"
              description="Confidential accessibility findings visible only to administrators."
              className="border-violet-200 bg-violet-50/50"
            >
              <p className="text-sm text-violet-500">Admin-only audit data will appear here.</p>
            </Card>

            <Card
              title="Remediation Tools"
              description="Batch remediation and report generation for all users."
              className="border-violet-200 bg-violet-50/50"
            >
              <p className="text-sm text-violet-500">Admin remediation tools will appear here.</p>
            </Card>

            <Card
              title="User Management"
              description="Manage user roles and access levels."
              className="border-violet-200 bg-violet-50/50"
            >
              <p className="text-sm text-violet-500">User management will appear here.</p>
            </Card>
          </>
        )}
      </div>
    </PageShell>
  );
}
