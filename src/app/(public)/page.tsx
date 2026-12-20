import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Code2,
  Database,
  FileCheck2,
  MessageSquare,
} from "lucide-react";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPublicSupabaseEnv, isSupabaseConfigured } from "@/lib/env";
import { formatCurrency } from "@/lib/utils";
import type { Program } from "@/types/domain";

export const revalidate = 60;

const getCachedPublishedPrograms = unstable_cache(
  async (): Promise<Program[]> => {
    const { url, anonKey } = getPublicSupabaseEnv();
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase
      .from("programs")
      .select("*")
      .eq("is_published", true)
      .order("sort_order", { ascending: true });

    if (error) return [];
    return (data ?? []) as Program[];
  },
  ["public-published-programs"],
  { revalidate: 60 },
);

async function fetchPublishedPrograms(): Promise<{ programs: Program[]; configured: boolean }> {
  if (!isSupabaseConfigured()) {
    return { programs: [], configured: false };
  }
  try {
    const programs = await getCachedPublishedPrograms();
    return { programs, configured: true };
  } catch {
    return { programs: [], configured: true };
  }
}

const METHODOLOGY = [
  {
    icon: FileCheck2,
    title: "Structured Weekly Progression",
    description:
      "Every 90-day level follows a disciplined cadence of core lessons, guided practice sprints, and timed diagnostic exams.",
  },
  {
    icon: Code2,
    title: "Isolated Coding & Assessment Engine",
    description:
      "Write Python, Java, C, C++, and JavaScript inside a distraction-free workspace evaluated against hidden server-side test suites.",
  },
  {
    icon: Database,
    title: "Measurable Skill Telemetry",
    description:
      "Topic-level accuracy, attempt history, and weak-area detection replace guesswork with clear, objective learning data.",
  },
  {
    icon: MessageSquare,
    title: "Accountable Mentorship",
    description:
      "Assigned mentors review progress trends, highlight focus areas, and host scheduled doubt-clearing sessions.",
  },
];

const JOURNEY = [
  { num: "01", title: "Baseline", detail: "Enroll in your cohort and establish a clear starting benchmark." },
  { num: "02", title: "Learn", detail: "Work through ordered modules, readings, videos, and reference materials." },
  { num: "03", title: "Practice", detail: "Build consistency via daily sprints, assignments, and coding/SQL labs." },
  { num: "04", title: "Verify", detail: "Demonstrate mastery in server-timed examinations with detailed reports." },
];

const FAQS = [
  {
    q: "Is the Foundation Level completely free?",
    a: "Yes. The 90-day Foundation Level covering Aptitude, Communication, Python, DSA Basics, and AI Fundamentals is free for enrolled learners.",
  },
  {
    q: "How are coding and SQL submissions evaluated?",
    a: "Coding submissions execute in an isolated Judge0-compatible sandbox outside the application server. Hidden test cases remain strictly server-side and are never sent to the browser. SQL challenges never execute against the production database.",
  },
  {
    q: "How does examination integrity work?",
    a: "Exam windows, countdown timers, question randomization, attempt caps, and objective grading are enforced inside PostgreSQL RPCs protected by Row Level Security.",
  },
  {
    q: "Does the platform support Light and Dark themes?",
    a: "Yes. Switch instantly between Light, Dark, and System Default from any top navigation bar or inside Profile Settings. Your preference persists across sessions.",
  },
];

export default async function LandingPage() {
  const { programs, configured } = await fetchPublishedPrograms();

  return (
    <div className="bg-background text-foreground">
      {/* HERO — Editorial, restrained, calm */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-24">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              Structured Engineering & Assessment Platform
            </div>

            <h1 className="font-heading text-3xl font-semibold leading-[1.15] tracking-tight text-foreground sm:text-5xl">
              Learn practical skills.
              <br />
              Build real systems.
              <br />
              <span className="text-primary">Prove your readiness.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
              KS-MA-JUNE-FIRST brings structured 90-day tracks, timed examinations,
              isolated coding and SQL labs, and mentor-led progress tracking into one
              calm, dependable learning environment.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button size="lg" asChild>
                <Link href="#programs">
                  Explore Programs
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/register">Create Free Account</Link>
              </Button>
            </div>
          </div>

          {/* Right column: Calm product interface preview (not loud gradient cards) */}
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-card">
              <div className="flex items-center justify-between border-b border-border bg-elevated/60 px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  curriculum / overview
                </span>
              </div>
              <div className="divide-y divide-border text-sm">
                {[
                  { label: "Foundation Level", meta: "90 Days · Free", status: "Open" },
                  { label: "Intermediate Level", meta: "90 Days · Applied Projects", status: "Cohort" },
                  { label: "Advanced Level", meta: "90 Days · System Design & GenAI", status: "Cohort" },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between px-5 py-4">
                    <div>
                      <div className="font-medium text-foreground">{row.label}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{row.meta}</div>
                    </div>
                    <Badge variant="outline">{row.status}</Badge>
                  </div>
                ))}
                <div className="grid grid-cols-3 divide-x divide-border bg-elevated/30 text-center">
                  <div className="py-3.5">
                    <div className="font-heading text-lg font-semibold text-foreground tabular-nums">12</div>
                    <div className="text-[11px] text-muted-foreground">Question Types</div>
                  </div>
                  <div className="py-3.5">
                    <div className="font-heading text-lg font-semibold text-foreground tabular-nums">5</div>
                    <div className="text-[11px] text-muted-foreground">Languages</div>
                  </div>
                  <div className="py-3.5">
                    <div className="font-heading text-lg font-semibold text-foreground tabular-nums">270</div>
                    <div className="text-[11px] text-muted-foreground">Track Days</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* METHODOLOGY — Split editorial layout (not identical card grid) */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Methodology
            </p>
            <h2 className="mt-2 font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Built for measurable mastery, not passive video watching.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Every module pairs clear instruction with hands-on verification so learners,
              mentors, and administrators share an accurate view of progress.
            </p>
          </div>

          <div className="divide-y divide-border border-y border-border lg:col-span-8">
            {METHODOLOGY.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex gap-4 py-6">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-primary">
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h3 className="font-heading text-base font-semibold text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* PROGRAMS — Dynamically loaded editorial pricing/track layout */}
      <section id="programs" className="border-y border-border bg-surface py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Programs
              </p>
              <h2 className="mt-2 font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Three progressive 90-day tracks
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Published directly from the live curriculum catalog.
            </p>
          </div>

          {!configured ? (
            <div className="mt-8 rounded-lg border border-warning/30 bg-warning/10 p-5 text-sm text-foreground">
              <strong className="font-semibold">Database not connected yet.</strong>{" "}
              <span className="text-muted-foreground">
                Add your Supabase URL and keys to <code className="font-mono text-xs">.env.local</code>,
                run migrations <code className="font-mono text-xs">0001–0009</code>, and execute{" "}
                <code className="font-mono text-xs">supabase/seed.sql</code> to load live programs here.
              </span>
            </div>
          ) : programs.length === 0 ? (
            <div className="mt-8 rounded-lg border border-dashed border-border bg-background p-10 text-center text-sm text-muted-foreground">
              No published programs found in the database yet.
            </div>
          ) : (
            <div className="mt-10 grid divide-y divide-border overflow-hidden rounded-xl border border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              {programs.map((program) => (
                <div key={program.id} className="flex flex-col bg-background p-7">
                  <div className="flex items-center justify-between">
                    <Badge variant={program.tier === "free" ? "success" : "forest"}>
                      {program.tier === "free" ? "Free" : "Premium"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {program.duration_days} Days
                    </span>
                  </div>

                  <h3 className="mt-5 font-heading text-lg font-semibold text-foreground">
                    {program.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {program.tagline || program.description}
                  </p>

                  <div className="mt-6 border-y border-border py-4 font-heading text-2xl font-semibold text-foreground tabular-nums">
                    {formatCurrency(program.price_inr)}
                  </div>

                  <ul className="mt-5 flex-1 space-y-2.5 text-sm text-foreground/90">
                    {(program.highlights ?? []).map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    variant={program.tier === "free" ? "outline" : "default"}
                    className="mt-7 w-full justify-between"
                    asChild
                  >
                    <Link href={`/register?program=${program.slug}`}>
                      <span>Enroll in track</span>
                      <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* LEARNING JOURNEY — Clean horizontal timeline */}
      <section id="journey" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          How It Works
        </p>
        <h2 className="mt-2 font-heading text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          From foundation to production readiness
        </h2>

        <div className="mt-10 grid gap-8 border-t border-border pt-8 sm:grid-cols-2 lg:grid-cols-4">
          {JOURNEY.map((step) => (
            <div key={step.num} className="space-y-2">
              <div className="font-mono text-xs font-medium text-primary">{step.num}</div>
              <h3 className="font-heading text-base font-semibold text-foreground">{step.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{step.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faqs" className="border-t border-border bg-surface py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">FAQ</p>
            <h2 className="mt-2 font-heading text-2xl font-semibold tracking-tight text-foreground">
              Frequently asked questions
            </h2>
          </div>

          <div className="divide-y divide-border border-y border-border">
            {FAQS.map((item) => (
              <details key={item.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-foreground">
                  <span>{item.q}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                </summary>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CLOSING CTA */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-xl border border-border bg-surface p-8 sm:p-12 md:flex-row md:items-center">
          <div className="max-w-xl space-y-2">
            <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
              Ready to begin your cohort?
            </h2>
            <p className="text-sm text-muted-foreground">
              Create your account to access modules, practice tests, coding labs, and live mentorship.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild>
              <Link href="/register">
                Get Started
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
