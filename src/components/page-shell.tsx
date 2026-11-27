"use client";

import type { ReactNode } from "react";
import { Tag } from "@carbon/react";

interface PageShellProps {
  title: string;
  description?: string;
  badge?: string;
  badgeVariant?: "blue" | "violet" | "green";
  children: ReactNode;
}

const tagTypeMap = {
  blue: "blue",
  violet: "purple",
  green: "green",
} as const;

export function PageShell({
  title,
  description,
  badge,
  badgeVariant = "blue",
  children,
}: PageShellProps) {
  return (
    <div className="flex flex-1 flex-col">
      <section className="carbon-page-banner border-b border-[#e0e0e0] bg-[#ffffff]">
        <div className="mx-auto w-full max-w-[1584px]">
          {badge && (
            <div className="mb-3">
              <Tag type={tagTypeMap[badgeVariant]} size="md">
                {badge}
              </Tag>
            </div>
          )}
          <h1 className="text-3xl font-light tracking-tight text-[#161616] md:text-4xl">
            {title}
          </h1>
          {description && (
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#525252]">
              {description}
            </p>
          )}
        </div>
      </section>

      <main className="carbon-page-body mx-auto w-full max-w-[1584px] flex-1">
        {children}
      </main>
    </div>
  );
}