import { redirect } from "next/navigation";
import { getSession, getCurrentRole } from "@/lib/auth/authorization";
import { DashboardView } from "@/components/dashboard-view";

export const metadata = { title: "Dashboard — EquiRead" };

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/auth/login");

  const role = await getCurrentRole();

  return (
    <DashboardView
      userName={session.user.name ?? session.user.email ?? "User"}
      role={role}
    />
  );
}