"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { authClient } from "../../lib/auth-client";
import { api } from "../../lib/api-base";
import { SessionContext, type Session } from "./session";
import {
  ApplicationsIcon,
  CompaniesIcon,
  OverviewIcon,
  ProfileIcon,
  SearchIcon,
  SettingsIcon,
  UsersIcon,
} from "../navIcons";

const nav = [
  { href: "/", label: "Overview", icon: OverviewIcon },
  { href: "/jobs", label: "Discover jobs", icon: SearchIcon },
  { href: "/applications", label: "Applications", icon: ApplicationsIcon },
  { href: "/profile", label: "Profile", icon: ProfileIcon },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];
const adminNav = [
  { href: "/admin/companies", label: "Companies", icon: CompaniesIcon },
  { href: "/admin/users", label: "Users", icon: UsersIcon },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<Session>(null);
  const [apiUp, setApiUp] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/session/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSession(d?.user ?? null))
      .catch(() => {});
  }, []);
  useEffect(() => {
    const check = () =>
      fetch(`${api}/api/health`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setApiUp(Boolean(d?.ok && d.database)))
        .catch(() => setApiUp(false));
    void check();
    const timer = setInterval(check, 30_000);
    return () => clearInterval(timer);
  }, []);
  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);
  const link = ({ href, label, icon: Icon }: (typeof nav)[number]) => (
    <Link
      key={href}
      href={href}
      className={active(href) ? "active" : undefined}
    >
      <Icon /> {label}
    </Link>
  );
  return (
    <SessionContext.Provider value={session}>
      <main className="shell">
        <aside className="sidebar">
          <HStack gap={2} vAlign="center">
            <HStack className="brand-mark" hAlign="center" vAlign="center">
              <Text type="label">JH</Text>
            </HStack>
            <Heading level={4}>JobHack</Heading>
          </HStack>
          <Text type="supporting" color="secondary">
            India · Product companies
          </Text>
          <nav className="nav" aria-label="Main">
            {nav.map(link)}
            {session?.role === "admin" && (
              <>
                <Text type="supporting" color="secondary" className="nav-label">
                  Admin
                </Text>
                {adminNav.map(link)}
              </>
            )}
          </nav>
          <Card>
            <VStack gap={2}>
              <Text type="label">Your search profile</Text>
              <Text type="supporting" color="secondary">
                Add your roles, skills and preferred cities to get ranked
                matches.
              </Text>
              <Link href="/profile" className="apply">
                Configure profile
              </Link>
            </VStack>
          </Card>
        </aside>
        <section className="content">
          <header className="topbar">
            <Text type="supporting" color="secondary">
              {session?.email ?? ""}
            </Text>
            <HStack gap={2} vAlign="center">
              <HStack
                className={`live-dot${apiUp === false ? " down" : apiUp === null ? " pending" : ""}`}
                aria-hidden="true"
              />
              <Text type="supporting">
                {apiUp === null
                  ? "Checking API"
                  : apiUp
                    ? "API connected"
                    : "API offline"}
              </Text>
              <Button
                label="Sign out"
                variant="secondary"
                onClick={async () => {
                  await authClient.signOut();
                  location.assign("/login");
                }}
              />
            </HStack>
          </header>
          {children}
        </section>
      </main>
    </SessionContext.Provider>
  );
}
