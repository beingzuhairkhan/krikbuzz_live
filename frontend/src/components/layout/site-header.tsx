"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Activity,
  ChevronDown,
  CircleUserRound,
  House,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Trophy,
} from "lucide-react";
import { Suspense } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { useAuthStore } from "@/stores/auth.store";
import { ThemeToggle } from "./theme-toggle";

const primaryLinks = [
  { label: "Matches", href: "/matches" },
  { label: "Live Centre", href: "/match/demo" },
  { label: "Leaderboard", href: "/match/demo/leaderboard" },
];

export function SiteHeader() {
  return (
    <Suspense fallback={<header className="site-header"><div className="header-inner"><BrandMark /></div></header>}>
      <SiteHeaderContent />
    </Suspense>
  );
}

function SiteHeaderContent() {
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const matchId = pathname.match(/^\/match\/([^/]+)/)?.[1] ?? "demo";
  const mobileLinks = [
    { label: "Live", href: `/match/${matchId}`, icon: Activity },
    { label: "Matches", href: "/matches", icon: House },
    { label: "Predict", href: `/match/${matchId}/predictions`, icon: Trophy },
    { label: "Chat", href: `/match/${matchId}/chat`, icon: MessageCircle },
    { label: "More", href: "/profile", icon: MoreHorizontal },
  ];

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <BrandMark />
          <nav aria-label="Main navigation" className="desktop-nav">
            {primaryLinks.map((link) => (
              <Link
                aria-current={pathname === link.href ? "page" : undefined}
                className={`nav-link ${pathname === link.href ? "active" : ""}`}
                href={link.href}
                key={link.href}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            <ThemeToggle />
            {user ? (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger aria-label="Open account menu" className="account-trigger">
                  <span className="avatar avatar-small">{user.name.slice(0, 1).toUpperCase()}</span>
                  <span className="account-name">{user.name}</span>
                  <ChevronDown aria-hidden="true" size={14} />
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="end" className="menu-content" sideOffset={10}>
                    <DropdownMenu.Label className="menu-label">{user.email}</DropdownMenu.Label>
                    <DropdownMenu.Separator className="menu-separator" />
                    {user.role === "admin" && (
                      <DropdownMenu.Item asChild>
                        <Link className="menu-item" href="/admin">Admin console</Link>
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Item asChild>
                      <Link className="menu-item" href="/profile">
                        <CircleUserRound size={16} /> Profile
                      </Link>
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                      className="menu-item"
                      onSelect={() => logout()}
                    >
                      <LogOut size={16} /> Sign out
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            ) : (
              <>
                <Link className="header-login" href="/login">Log in</Link>
                <Link className="button button-lime button-small" href="/signup">Join the club</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <nav aria-label="Mobile navigation" className="mobile-nav">
        {mobileLinks.map(({ label, href, icon: Icon }) => {
          const active =
            pathname === href ||
            (label === "Live" && pathname === `/match/${matchId}`) ||
            (label === "Predict" && pathname.startsWith(`/match/${matchId}/predictions`)) ||
            (label === "Chat" && pathname.startsWith(`/match/${matchId}/chat`));
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={`mobile-nav-link ${active ? "active" : ""}`}
              href={href}
              key={label}
            >
              <Icon aria-hidden="true" size={19} strokeWidth={active ? 2.5 : 1.8} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
