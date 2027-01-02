"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Code2,
  Database,
  FileText,
  FolderKanban,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PlaySquare,
  Settings,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
  UserCircle,
  Users,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/ui/user-avatar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { BrandLogo } from "@/components/brand/logo";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { NotificationBell } from "@/components/layout/notification-bell";
import { PresenceTracker } from "@/components/presence/presence-tracker";
import type { Profile, UserRole } from "@/types/domain";

export interface NavItem {
  label: string;
  href: string;
  icon: string;
}

const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  Users,
  GraduationCap,
  FolderKanban,
  BookOpen,
  Briefcase,
  Layers,
  FileText,
  PlaySquare,
  Video,
  ClipboardList,
  Database,
  Code2,
  Award,
  Trophy,
  BarChart3,
  Target,
  Bell,
  Settings,
  ShieldAlert,
  Sparkles,
  ListChecks,
  HelpCircle,
  UserCircle,
  Calendar,
  Activity,
};

interface DashboardShellProps {
  title: string;
  roleLabel: string;
  navItems: NavItem[];
  profile: Profile;
  roles: UserRole[];
  children: React.ReactNode;
}

function buildBreadcrumbs(pathname: string, rootTitle: string): Array<{ label: string; href: string }> {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length <= 1) return [{ label: rootTitle, href: pathname }];
  return parts.map((segment, index) => ({
    label: segment
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    href: "/" + parts.slice(0, index + 1).join("/"),
  }));
}

export function DashboardShell({
  title,
  roleLabel,
  navItems,
  profile,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const prefetchedRef = useRef<Set<string>>(new Set());

  const breadcrumbs = useMemo(() => buildBreadcrumbs(pathname, title), [pathname, title]);

  const canPrefetch = useCallback((): boolean => {
    if (typeof navigator === "undefined") return false;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData) return false;
    if (conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") return false;
    return true;
  }, []);

  const prefetchOnce = useCallback(
    (href: string) => {
      if (!href || href === pathname || prefetchedRef.current.has(href)) return;
      if (!canPrefetch()) return;
      prefetchedRef.current.add(href);
      router.prefetch(href);
    },
    [canPrefetch, pathname, router],
  );

  // Clear instant navigation indicator as soon as route changes
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  // Safety clear so progress bar never gets stuck if navigation is aborted
  useEffect(() => {
    if (!pendingHref) return;
    const t = window.setTimeout(() => setPendingHref(null), 6000);
    return () => window.clearTimeout(t);
  }, [pendingHref]);

  // Idle-warm top 6 primary routes once per shell mount (fixes mobile having no mouse hover!)
  useEffect(() => {
    if (!canPrefetch()) return;
    const priority = navItems
      .map((i) => i.href)
      .filter((h) => h !== pathname)
      .slice(0, 6);
    const timers: number[] = [];
    const startId = window.setTimeout(() => {
      priority.forEach((href, idx) => {
        timers.push(window.setTimeout(() => prefetchOnce(href), idx * 180));
      });
    }, 1800);
    return () => {
      window.clearTimeout(startId);
      timers.forEach((id) => window.clearTimeout(id));
    };
    // Intentionally run once per shell mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When mobile drawer opens, gently stagger-prefetch remaining nav items
  useEffect(() => {
    if (!mobileOpen || !canPrefetch()) return;
    const remaining = navItems
      .map((i) => i.href)
      .filter((h) => h !== pathname && !prefetchedRef.current.has(h));
    const timers = remaining.map((href, idx) =>
      window.setTimeout(() => prefetchOnce(href), idx * 120),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [mobileOpen, navItems, pathname, canPrefetch, prefetchOnce]);

  const handleLogout = async () => {
    try {
      await fetch("/api/presence/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "offline" }),
        keepalive: true,
      }).catch(() => null);
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      toast.success("Signed out");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Could not sign out");
    }
  };

  const renderSidebar = (isMobile = false) => (
    <div className="flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-3.5">
        <Link href="/" className="overflow-hidden">
          <BrandLogo compact={collapsed && !isMobile} />
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="hidden rounded-md p-1 text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground lg:flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        )}
      </div>

      {(!collapsed || isMobile) && (
        <div className="px-4 pt-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {roleLabel}
        </div>
      )}

      <nav className="custom-scrollbar flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2">
        {navItems.map((item) => {
          const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
          const isRoot =
            item.href === "/admin" ||
            item.href === "/student" ||
            item.href === "/instructor" ||
            item.href === "/mentor";
          const isActive = isRoot
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const isPending = pendingHref === item.href && !isActive;

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              onMouseEnter={() => prefetchOnce(item.href)}
              onFocus={() => prefetchOnce(item.href)}
              onClick={() => {
                if (!isActive) setPendingHref(item.href);
                setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={cn(
                "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
                isActive || isPending
                  ? "bg-sidebar-accent text-foreground"
                  : "text-muted-foreground hover:bg-elevated hover:text-foreground",
              )}
            >
              {(isActive || isPending) && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-primary" />
              )}
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  isActive || isPending ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                )}
                strokeWidth={1.75}
              />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-2.5">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-elevated hover:text-destructive"
        >
          <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          {(!collapsed || isMobile) && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  const isWideDirectory =
    pathname === "/admin/students" || pathname.startsWith("/admin/students/");

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <PresenceTracker userId={profile.id} />
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "no-print hidden shrink-0 transition-[width] duration-200 lg:block",
          collapsed ? "w-[60px]" : "w-60",
        )}
      >
        <div className="sticky top-0 h-screen">{renderSidebar(false)}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-64">{renderSidebar(true)}</aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6 lg:bg-surface/95 lg:backdrop-blur">
          {pendingHref && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] animate-pulse bg-primary"
            />
          )}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span key={crumb.href} className="flex min-w-0 items-center gap-1.5">
                    {idx > 0 && <span className="text-muted-foreground/50">/</span>}
                    {isLast ? (
                      <span className="truncate font-medium text-foreground">{crumb.label}</span>
                    ) : (
                      <Link
                        href={crumb.href}
                        className="truncate text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {crumb.label}
                      </Link>
                    )}
                  </span>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeSwitcher />
            <NotificationBell userId={profile.id} />
            <div className="ml-1 flex items-center gap-2 rounded-md border border-border bg-surface py-1 pl-1 pr-2.5">
              <UserAvatar src={profile.avatar_url} name={profile.full_name} size="xs" shape="rounded" />
              <span className="hidden max-w-[130px] truncate text-xs font-medium text-foreground sm:block">
                {profile.full_name}
              </span>
            </div>
          </div>
        </header>

        <main
          className={cn(
            "w-full flex-1",
            isWideDirectory
              ? "max-w-none px-4 py-4 sm:px-5 sm:py-5"
              : "mx-auto max-w-[1360px] p-4 sm:p-6 lg:p-8",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
