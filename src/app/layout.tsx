import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";
import { Nav } from "@/components/nav";
import { getSession } from "@/lib/auth/authorization";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EquiRead — Accessible by Design",
  description:
    "EquiRead makes digital content universally accessible through AI-powered remediation, semantic reading, and accessibility auditing.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // `connection()` signals this layout requires a live request (not static prerender)
  await connection();
  const session = await getSession();

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-zinc-50 text-zinc-900">
        <Nav
          isAuthenticated={!!session}
          userEmail={session?.user?.email ?? null}
          userRole={null /* role resolved per-page from DB */}
        />
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="border-t border-zinc-200 bg-white py-6 text-center text-xs text-zinc-400">
          © {new Date().getFullYear()} EquiRead. Accessible by Design.
        </footer>
      </body>
    </html>
  );
}
