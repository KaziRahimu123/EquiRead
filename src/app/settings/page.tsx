import { redirect } from "next/navigation";
import { getSession, getCurrentProfile } from "@/lib/auth/authorization";
import { SettingsView } from "@/components/settings-view";

export const metadata = { title: "Settings — EquiRead" };

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/auth/login");

  const profile = await getCurrentProfile();

  return (
    <SettingsView
      fullName={profile?.full_name ?? ""}
      email={profile?.email ?? session.user.email ?? ""}
      role={profile?.role ?? "individual"}
      createdAt={profile?.created_at ?? null}
    />
  );
}
