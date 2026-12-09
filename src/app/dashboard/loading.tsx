import { PageShell } from "@/components/page-shell";

export default function DashboardLoading() {
  return (
    <PageShell
      title="Dashboard"
      description="Loading your accessibility audits, saved documents, and processed images..."
      badge="Loading"
      badgeVariant="blue"
    >
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse border border-[#e0e0e0] bg-white p-5"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse border border-[#e0e0e0] bg-white p-5" />
      </div>
    </PageShell>
  );
}
