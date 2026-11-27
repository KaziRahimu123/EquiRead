import Link from "next/link";
import { getSession } from "@/lib/auth/authorization";

const features = [
  {
    title: "Website Accessibility",
    description: "Audit any public URL for WCAG compliance and get actionable remediation guidance.",
    href: "/accessibility/website",
    icon: "🌐",
  },
  {
    title: "Document Remediation",
    description: "Upload PDFs and documents to automatically generate accessible, tagged versions.",
    href: "/accessibility/document",
    icon: "📄",
  },
  {
    title: "Image Accessibility",
    description: "Generate accurate alt text and long descriptions for images at scale.",
    href: "/accessibility/image",
    icon: "🖼️",
  },
  {
    title: "Universal Accessible Reader",
    description: "Read any content with adjustable typography, dyslexia-friendly fonts, and text-to-speech.",
    href: "/reader",
    icon: "📖",
  },
];

export default async function HomePage() {
  const session = await getSession();

  return (
    <div className="flex flex-1 flex-col">
      {/* Hero */}
      <section className="border-b border-zinc-200 bg-white px-6 py-20 text-center">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-4xl font-bold tracking-tight text-zinc-900">
            Accessible by <span className="text-blue-600">Design</span>
          </h1>
          <p className="mt-4 text-lg text-zinc-500">
            EquiRead makes digital content universally accessible through AI-powered remediation,
            semantic reading, and comprehensive accessibility auditing.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {session ? (
              <Link
                href="/dashboard"
                className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700"
              >
                Go to Dashboard
              </Link>
            ) : (
              <a
                href="/auth/login"
                className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700"
              >
                Get Started — It&apos;s Free
              </a>
            )}
            <Link
              href="/about"
              className="rounded-lg border border-zinc-200 px-6 py-3 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
            >
              Learn More
            </Link>
          </div>
        </div>
      </section>

      {/* Features grid */}
      <section className="mx-auto w-full max-w-7xl px-6 py-16">
        <h2 className="mb-8 text-xl font-semibold text-zinc-800">What EquiRead Does</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <Link
              key={f.href}
              href={f.href}
              className="group flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-6 transition-shadow hover:shadow-md"
            >
              <span className="text-3xl">{f.icon}</span>
              <h3 className="text-sm font-semibold text-zinc-900 group-hover:text-blue-600">
                {f.title}
              </h3>
              <p className="text-xs leading-relaxed text-zinc-500">{f.description}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
