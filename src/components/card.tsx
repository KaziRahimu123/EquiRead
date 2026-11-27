"use client";

import type { ReactNode } from "react";
import { Tile } from "@carbon/react";

interface CardProps {
  title: string;
  description?: string;
  children?: ReactNode;
  className?: string;
}

export function Card({ title, description, children, className = "" }: CardProps) {
  return (
    <Tile className={`border border-[#e0e0e0] bg-[#ffffff] p-6 ${className}`}>
      <h2 className="text-base font-semibold tracking-tight text-[#161616]">{title}</h2>
      {description && (
        <p className="mt-1.5 text-sm leading-relaxed text-[#525252]">{description}</p>
      )}
      {children && <div className="mt-4">{children}</div>}
    </Tile>
  );
}