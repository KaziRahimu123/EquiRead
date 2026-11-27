import type { Metadata } from "next";
import { AuthErrorView } from "@/components/auth-error-view";

export const metadata: Metadata = {
  title: "Sign-in Error — EquiRead",
};

interface AuthErrorPageProps {
  searchParams: Promise<{ reason?: string }>;
}

export default async function AuthErrorPage({ searchParams }: AuthErrorPageProps) {
  const { reason } = await searchParams;
  return <AuthErrorView reason={reason ?? "failed"} />;
}
