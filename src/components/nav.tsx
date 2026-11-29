"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Header,
  HeaderContainer,
  HeaderName,
  HeaderNavigation,
  HeaderMenuItem,
  HeaderMenuButton,
  HeaderGlobalBar,
  HeaderGlobalAction,
  SideNav,
  SideNavItems,
  SideNavLink,
  SkipToContent,
  Tag,
  Button,
} from "@carbon/react";
import {
  Login,
  Logout,
  Settings,
  Home,
  Globe,
  Document,
  Image as ImageIcon,
  Book,
  Dashboard,
  Information,
} from "@carbon/icons-react";
import { EquiReadLogo } from "@/components/equiread-logo";

const navLinks = [
  { href: "/", label: "Home", icon: Home },
  { href: "/accessibility/website", label: "Check Website", icon: Globe },
  { href: "/accessibility/document", label: "Accessible Docs", icon: Document },
  { href: "/accessibility/image", label: "Images & Alt Text", icon: ImageIcon },
  { href: "/reader", label: "Easy-Read Mode", icon: Book },
  { href: "/dashboard", label: "Dashboard", icon: Dashboard },
  { href: "/about", label: "About", icon: Information },
];

interface NavProps {
  userRole?: "individual" | "administrator" | null;
  userEmail?: string | null;
  isAuthenticated: boolean;
}

export function Nav({ userRole, userEmail, isAuthenticated }: NavProps) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <HeaderContainer
      render={({ isSideNavExpanded, onClickSideNavExpand }) => (
        <Header aria-label="EquiRead Platform">
          <SkipToContent />
          {isAuthenticated && (
            <HeaderMenuButton
              aria-label={isSideNavExpanded ? "Close menu" : "Open menu"}
              onClick={onClickSideNavExpand}
              isActive={isSideNavExpanded}
              aria-expanded={isSideNavExpanded}
            />
          )}
          <HeaderName as={Link} href="/" prefix="">
            <span className="inline-flex items-center gap-2.5">
              <EquiReadLogo size={24} />
              <span>EquiRead</span>
            </span>
            {userRole === "administrator" && (
              <Tag type="purple" size="sm" className="ml-2">
                Admin
              </Tag>
            )}
          </HeaderName>

          {isAuthenticated && (
            <HeaderNavigation aria-label="EquiRead Navigation">
              {navLinks.map(({ href, label }) => (
                <HeaderMenuItem
                  key={href}
                  as={Link}
                  href={href}
                  isCurrentPage={pathname === href}
                >
                  {label}
                </HeaderMenuItem>
              ))}
            </HeaderNavigation>
          )}

          <HeaderGlobalBar>
            {isAuthenticated ? (
              <>
                <HeaderGlobalAction
                  aria-label={userEmail ? `Settings (${userEmail})` : "Settings"}
                  tooltipAlignment="end"
                  isActive={pathname === "/settings"}
                  onClick={() => router.push("/settings")}
                >
                  <Settings size={20} />
                </HeaderGlobalAction>
                <div
                  className="flex items-center"
                  style={{ paddingRight: "1rem", paddingLeft: "0.25rem" }}
                >
                  <Button
                    kind="ghost"
                    size="sm"
                    renderIcon={Logout}
                    style={{ color: "#ffffff" }}
                    onClick={() => {
                      window.location.href = "/auth/logout";
                    }}
                  >
                    Sign out
                  </Button>
                </div>
              </>
            ) : (
              <div
                className="flex items-center"
                style={{ paddingRight: "1rem" }}
              >
                <Button
                  kind="primary"
                  size="sm"
                  renderIcon={Login}
                  onClick={() => {
                    window.location.href = "/auth/login";
                  }}
                >
                  Sign in
                </Button>
              </div>
            )}
          </HeaderGlobalBar>

          {isAuthenticated && (
            <SideNav
              aria-label="Side navigation"
              expanded={isSideNavExpanded}
              isPersistent={false}
              onOverlayClick={onClickSideNavExpand}
            >
              <SideNavItems>
                {navLinks.map(({ href, label, icon: Icon }) => (
                  <SideNavLink
                    key={href}
                    as={Link}
                    href={href}
                    renderIcon={Icon}
                    isActive={pathname === href}
                    onClick={onClickSideNavExpand}
                  >
                    {label}
                  </SideNavLink>
                ))}
              </SideNavItems>
            </SideNav>
          )}
        </Header>
      )}
    />
  );
}