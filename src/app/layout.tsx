import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";
import { Nav } from "@/components/nav";
import { getSession } from "@/lib/auth/authorization";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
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
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[#f4f4f4] text-[#161616]">
        <Nav
          isAuthenticated={!!session}
          userEmail={session?.user?.email ?? null}
          userRole={null /* role resolved per-page from DB */}
        />
        <div id="main-content" className="flex flex-1 flex-col pt-12">
          {children}
        </div>
        <footer className="carbon-footer border-t border-[#e0e0e0] bg-[#ffffff] text-xs text-[#525252]">
          <div className="mx-auto flex max-w-[1584px] flex-col items-center justify-between gap-2 sm:flex-row">
            <span>
              © {new Date().getFullYear()} EquiRead — Built with IBM Carbon Design System
            </span>
            <span>WCAG 2.2 AA · PDF/UA · WAI-ARIA Compliant</span>
          </div>
        </footer>
      </body>
    </html>
  );
}