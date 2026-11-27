"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/accessibility/website", label: "Website Accessibility" },
  { href: "/accessibility/document", label: "Document Remediation" },
  { href: "/accessibility/image", label: "Image Accessibility" },
  { href: "/reader", label: "Universal Reader" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/about", label: "About" },
];

interface NavProps {
  userRole?: "individual" | "administrator" | null;
  userEmail?: string | null;
  isAuthenticated: boolean;
}

export function Nav({ userRole, userEmail, isAuthenticated }: NavProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight text-zinc-900">
          <span className="text-blue-600">Equi</span>Read
          {userRole === "administrator" && (
            <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-violet-700">
              Admin
            </span>
          )}
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                pathname === href
                  ? "bg-zinc-100 text-zinc-900 font-medium"
                  : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>

        {/* Auth */}
        <div className="flex items-center gap-3">
          {isAuthenticated ? (
            <>
              <Link
                href="/settings"
                className="hidden text-sm text-zinc-500 hover:text-zinc-900 md:block"
              >
                {userEmail ?? "Settings"}
              </Link>
              <a
                href="/auth/logout"
                className="rounded-md border border-zinc-200 px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-50"
              >
                Sign out
              </a>
            </>
          ) : (
            <a
              href="/auth/login"
              className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              Sign in
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
