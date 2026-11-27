import type { ReactNode } from "react";

interface PageShellProps {
  title: string;
  description?: string;
  badge?: string;
  badgeVariant?: "blue" | "violet" | "green";
  children: ReactNode;
}

const badgeClasses = {
  blue: "bg-blue-50 text-blue-700",
  violet: "bg-violet-50 text-violet-700",
  green: "bg-green-50 text-green-700",
};

export function PageShell({
  title,
  description,
  badge,
  badgeVariant = "blue",
  children,
}: PageShellProps) {
  return (
    <main className="mx-auto w-full max-w-7xl px-6 py-10">
      <div className="mb-8">
        {badge && (
          <span
            className={`mb-3 inline-block rounded-full px-3 py-1 text-xs font-medium ${badgeClasses[badgeVariant]}`}
          >
            {badge}
          </span>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{title}</h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-500">{description}</p>
        )}
      </div>
      {children}
    </main>
  );
}
