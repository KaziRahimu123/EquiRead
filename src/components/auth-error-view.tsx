"use client";

import Link from "next/link";
import { Button, Tile } from "@carbon/react";
import { ArrowLeft, Renew, Time, WarningAlt } from "@carbon/icons-react";
import { EquiReadLogo } from "@/components/equiread-logo";

interface AuthErrorViewProps {
  reason: string;
}

type ErrorConfig = {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  iconClass: string;
  heading: string;
  body: string;
  primaryLabel: string;
  primaryHref: string;
  primaryIcon: React.ComponentType<{ size?: number }>;
};

const errorConfigs: Record<string, ErrorConfig> = {
  expired: {
    icon: Time,
    iconClass: "text-[#f1c21b]",
    heading: "Your sign-in link has expired",
    body: "Sign-in links are only valid for a few minutes. This one has expired — possibly because you used the back button, or took too long to complete the sign-in. Please start again.",
    primaryLabel: "Try signing in again",
    primaryHref: "/auth/login",
    primaryIcon: Renew,
  },
  failed: {
    icon: WarningAlt,
    iconClass: "text-[#da1e28]",
    heading: "Something went wrong during sign-in",
    body: "We were unable to complete the sign-in process. This is usually a temporary issue. Please try again, and if the problem continues, check that your account is active and try a different browser.",
    primaryLabel: "Try signing in again",
    primaryHref: "/auth/login",
    primaryIcon: Renew,
  },
};

export function AuthErrorView({ reason }: AuthErrorViewProps) {
  const config = errorConfigs[reason] ?? errorConfigs.failed;
  const Icon = config.icon;
  const PrimaryIcon = config.primaryIcon;

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg">
        <Tile className="border border-[#e0e0e0] bg-[#ffffff] p-8">
          {/* Logo + Icon */}
          <div className="mb-6 flex items-center gap-4">
            <EquiReadLogo size={40} />
            <Icon
              size={40}
              className={config.iconClass}
              aria-hidden="true"
            />
          </div>

          {/* Heading */}
          <h1 className="text-2xl font-light text-[#161616]">
            {config.heading}
          </h1>

          {/* Body */}
          <p className="mt-3 text-sm leading-relaxed text-[#525252]">
            {config.body}
          </p>

          {/* Actions */}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button
              kind="primary"
              renderIcon={PrimaryIcon}
              onClick={() => {
                window.location.href = config.primaryHref;
              }}
            >
              {config.primaryLabel}
            </Button>

            <Button
              kind="ghost"
              renderIcon={ArrowLeft}
              as={Link}
              href="/"
            >
              Back to home
            </Button>
          </div>

          {/* Help text */}
          <p className="mt-6 text-xs text-[#6f6f6f]">
            If this keeps happening, please{" "}
            <Link href="/about" className="text-[#0f62fe] underline">
              contact support
            </Link>{" "}
            or try using a different browser.
          </p>
        </Tile>
      </div>
    </div>
  );
}
