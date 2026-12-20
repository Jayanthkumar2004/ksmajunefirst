"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand/logo";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";

export function PublicHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [programsOpen, setProgramsOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/">
          <BrandLogo />
        </Link>

        <nav className="hidden items-center gap-6 text-[13px] font-medium text-muted-foreground md:flex">
          <Link href="/" className="transition-colors hover:text-foreground">
            Home
          </Link>

          <div
            className="relative"
            onMouseEnter={() => setProgramsOpen(true)}
            onMouseLeave={() => setProgramsOpen(false)}
          >
            <button
              type="button"
              onClick={() => setProgramsOpen((v) => !v)}
              className="flex items-center gap-1 transition-colors hover:text-foreground"
              aria-expanded={programsOpen}
            >
              Programs
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            {programsOpen && (
              <div className="absolute left-0 top-full w-60 rounded-lg border border-border bg-popover p-1.5 shadow-elevated">
                <Link
                  href="/#programs"
                  className="block rounded-md px-3 py-2 transition-colors hover:bg-elevated"
                  onClick={() => setProgramsOpen(false)}
                >
                  <div className="text-xs font-semibold text-foreground">Foundation Level</div>
                  <div className="text-[11px] text-muted-foreground">Free · 90 Days</div>
                </Link>
                <Link
                  href="/#programs"
                  className="block rounded-md px-3 py-2 transition-colors hover:bg-elevated"
                  onClick={() => setProgramsOpen(false)}
                >
                  <div className="text-xs font-semibold text-foreground">Intermediate Level</div>
                  <div className="text-[11px] text-muted-foreground">Premium · 90 Days</div>
                </Link>
                <Link
                  href="/#programs"
                  className="block rounded-md px-3 py-2 transition-colors hover:bg-elevated"
                  onClick={() => setProgramsOpen(false)}
                >
                  <div className="text-xs font-semibold text-foreground">Advanced Level</div>
                  <div className="text-[11px] text-muted-foreground">Premium · 90 Days</div>
                </Link>
              </div>
            )}
          </div>

          <Link href="/#features" className="transition-colors hover:text-foreground">
            Methodology
          </Link>
          <Link href="/#journey" className="transition-colors hover:text-foreground">
            Journey
          </Link>
          <Link href="/#faqs" className="transition-colors hover:text-foreground">
            FAQ
          </Link>
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <ThemeSwitcher />
          <Button variant="ghost" size="sm" asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/register">Get Started</Link>
          </Button>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeSwitcher />
          <button
            type="button"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-border bg-surface px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm font-medium text-foreground">
            <Link href="/" onClick={() => setMobileOpen(false)}>Home</Link>
            <Link href="/#programs" onClick={() => setMobileOpen(false)}>Programs</Link>
            <Link href="/#features" onClick={() => setMobileOpen(false)}>Methodology</Link>
            <Link href="/#journey" onClick={() => setMobileOpen(false)}>Journey</Link>
            <Link href="/#faqs" onClick={() => setMobileOpen(false)}>FAQ</Link>
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border pt-3">
              <Button variant="outline" size="sm" asChild>
                <Link href="/login">Sign in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/register">Get Started</Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
