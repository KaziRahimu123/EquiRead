import { redirect } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";
import { getSession, getCurrentProfile } from "@/lib/auth/authorization";

export const metadata = { title: "Settings — EquiRead" };

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/auth/login");

  const profile = await getCurrentProfile();

  return (
    <PageShell
      title="Settings"
      description="Manage your account preferences and accessibility defaults."
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 flex flex-col gap-4">
          <Card title="Profile">
            <div className="flex flex-col gap-4 text-sm">
              <div>
                <label className="mb-1.5 block font-medium text-zinc-700">Full Name</label>
                <input
                  type="text"
                  defaultValue={profile?.full_name ?? ""}
                  className="w-full rounded-lg border border-zinc-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label className="mb-1.5 block font-medium text-zinc-700">Email</label>
                <input
                  type="email"
                  defaultValue={profile?.email ?? session.user.email ?? ""}
                  disabled
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm text-zinc-400 outline-none"
                />
                <p className="mt-1 text-xs text-zinc-400">Email is managed by your Auth0 account.</p>
              </div>
              <button className="self-start rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700">
                Save Changes
              </button>
            </div>
          </Card>

          <Card title="Accessibility Defaults">
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex items-center gap-2">
                <input type="checkbox" id="defaultHighContrast" className="rounded" />
                <label htmlFor="defaultHighContrast" className="text-zinc-700">
                  High contrast mode by default
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="defaultDyslexia" className="rounded" />
                <label htmlFor="defaultDyslexia" className="text-zinc-700">
                  OpenDyslexic font by default
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="defaultTTS" className="rounded" />
                <label htmlFor="defaultTTS" className="text-zinc-700">
                  Auto-start text-to-speech in Reader
                </label>
              </div>
            </div>
          </Card>
        </div>

        <aside className="flex flex-col gap-4">
          <Card title="Account">
            <div className="flex flex-col gap-2 text-sm">
              <p className="text-zinc-500">
                Role:{" "}
                <span className="font-medium capitalize text-zinc-800">
                  {profile?.role ?? "individual"}
                </span>
              </p>
              <p className="text-zinc-500">
                Member since:{" "}
                <span className="font-medium text-zinc-800">
                  {profile?.created_at
                    ? new Date(profile.created_at).toLocaleDateString()
                    : "—"}
                </span>
              </p>
            </div>
          </Card>

          <Card title="Danger Zone">
            <a
              href="/auth/logout"
              className="block rounded-lg border border-red-200 px-4 py-2.5 text-center text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
            >
              Sign Out
            </a>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
