import { redirect } from "next/navigation";
import { getSession, getCurrentRole } from "@/lib/auth/authorization";
import { getRecentAudits } from "@/lib/audits/queries";
import { DashboardView } from "@/components/dashboard-view";
import type { AuditRow } from "@/lib/audits/queries";

export const metadata = { title: "Dashboard — EquiRead" };
export const maxDuration = 30;

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/auth/login");

  const [role, recentAudits] = await Promise.all([
    getCurrentRole(),
    getRecentAudits(session.user.sub as string),
  ]);

  return (
    <DashboardView
      userName={session.user.name ?? session.user.email ?? "User"}
      role={role}
      recentAudits={recentAudits}
    />
  );
}

export type { AuditRow };