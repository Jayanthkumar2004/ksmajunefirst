import Link from "next/link";
import {
  ArrowRight,
  Brain,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Layers,
  Link2,
  Presentation,
  Rocket,
  XCircle,
} from "lucide-react";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import {
  LearningPyramid,
  WithConnectivityGraphic,
  WithoutConnectivityGraphic,
} from "@/components/public/landing-visuals";
import {
  DEFAULT_FAQS,
  DEFAULT_LEVELS_CONFIG,
  type FaqItem,
  type LandingLevelsConfig,
} from "@/lib/landing-defaults";
import { getPublicSupabaseEnv, isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Program } from "@/types/domain";

export const revalidate = 60;

const getCachedLandingData = unstable_cache(
  async (): Promise<{
    programs: Program[];
    faqs: FaqItem[];
    levels: LandingLevelsConfig;
  }> => {
    const { url, anonKey } = getPublicSupabaseEnv();
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const progPromise = supabase
      .from("programs")
      .select("id, slug, title, tier, tagline, description, duration_days, price_inr, highlights, is_published, sort_order, created_at, updated_at")
      .eq("is_published", true)
      .order("sort_order", { ascending: true });

    const settingsPromise = isSupabaseAdminConfigured()
      ? createSupabaseAdminClient()
          .from("platform_settings")
          .select("key, value")
          .in("key", ["landing_faqs", "landing_levels"])
      : Promise.resolve({ data: [] as Array<{ key: string; value: Record<string, unknown> }> });

    const [progRes, settingsRes] = await Promise.all([progPromise, settingsPromise]);
    const rows = (settingsRes.data ?? []) as Array<{ key: string; value: Record<string, unknown> }>;

    const faqsRow = rows.find((r) => r.key === "landing_faqs");
    const rawFaqs = (faqsRow?.value as { items?: FaqItem[] } | undefined)?.items;
    const faqs = Array.isArray(rawFaqs) && rawFaqs.length > 0 ? rawFaqs : DEFAULT_FAQS;

    const levelsRow = rows.find((r) => r.key === "landing_levels");
    const levels: LandingLevelsConfig = {
      intermediateComingSoon:
        typeof levelsRow?.value?.intermediateComingSoon === "boolean"
          ? levelsRow.value.intermediateComingSoon
          : DEFAULT_LEVELS_CONFIG.intermediateComingSoon,
      advancedComingSoon:
        typeof levelsRow?.value?.advancedComingSoon === "boolean"
          ? levelsRow.value.advancedComingSoon
          : DEFAULT_LEVELS_CONFIG.advancedComingSoon,
      badgeText:
        typeof levelsRow?.value?.badgeText === "string" && levelsRow.value.badgeText.trim()
          ? levelsRow.value.badgeText
          : DEFAULT_LEVELS_CONFIG.badgeText,
    };

    return {
      programs: (progRes.data ?? []) as Program[],
      faqs,
      levels,
    };
  },
  ["public-landing-data-v2"],
  { revalidate: 60 },
);

async function fetchLandingData() {
  if (!isSupabaseConfigured()) {
    return { programs: [] as Program[], faqs: DEFAULT_FAQS, levels: DEFAULT_LEVELS_CONFIG };
  }
  try {
    return await getCachedLandingData();
  } catch {
    return { programs: [] as Program[], faqs: DEFAULT_FAQS, levels: DEFAULT_LEVELS_CONFIG };
  }
}

const LEVELS = [
  {
    key: "foundation",
    icon: Layers,
    titleLines: ["FOUNDATION", "LEVEL"],
    days: "30 Days",
    badge: "FREE",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    tagline: "Build strong fundamentals and begin your AI learning journey.",
    items: [
      "Aptitude & Reasoning",
      "Communication Skills",
      "Basic Programming",
      "DSA Fundamentals",
      "AI Fundamentals",
      "NLP & AI Technology Connectivity",
      "Guided Mini AI Project",
    ],
  },
  {
    key: "intermediate",
    icon: Code2,
    titleLines: ["INTERMEDIATE", "LEVEL"],
    days: "60 Days",
    badge: "PREMIUM",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    tagline: "Build, connect, and apply skills in complete real-world projects.",
    items: [
      "Frontend Development",
      "Backend Development",
      "SQL & Database Connectivity",
      "API Integration",
      "AI / LLM / RAG Integration",
      "Git & Collaboration",
      "Full-Stack AI Project",
      "Testing & Deployment",
    ],
  },
  {
    key: "advanced",
    icon: Rocket,
    titleLines: ["ADVANCED", "LEVEL"],
    days: "90 Days",
    badge: "PREMIUM",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    tagline: "Design and build scalable, industry-oriented AI-powered systems.",
    items: [
      "Advanced System Design",
      "Full-Stack Architecture",
      "Advanced AI / ML / GenAI",
      "AI Agents & Automation",
      "Microservices",
      "Cloud & DevOps",
      "Security & Performance",
      "Industry-Level Capstone Project",
      "Career & Portfolio Preparation",
    ],
  },
];

const METHODOLOGY_TOP = [
  {
    icon: Link2,
    title: "Connectivity",
    description: "Understand how concepts, tools, and technologies work together.",
    cardClass:
      "border-orange-200/80 bg-orange-50/80 dark:border-orange-500/30 dark:bg-orange-950/25",
    iconClass: "text-orange-500 dark:text-orange-400",
  },
  {
    icon: Brain,
    title: "Mind Map",
    description: "Organize, connect, and remember concepts visually.",
    cardClass:
      "border-purple-200/80 bg-purple-50/80 dark:border-purple-500/30 dark:bg-purple-950/25",
    iconClass: "text-purple-500 dark:text-purple-400",
  },
  {
    icon: Presentation,
    title: "Visual Representation",
    description: "Learn faster with diagrams, flows, and real-world visuals.",
    cardClass:
      "border-amber-200/80 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-950/25",
    iconClass: "text-amber-500 dark:text-amber-400",
  },
];

const METHODOLOGY_BOTTOM = [
  {
    icon: Code2,
    title: "Real-Life Working Application",
    description: "Apply what you learn through hands-on, real-world use cases.",
    cardClass:
      "border-sky-200/80 bg-sky-50/80 dark:border-sky-500/30 dark:bg-sky-950/25",
    iconClass: "text-sky-600 dark:text-sky-400",
  },
  {
    icon: Layers,
    title: "Practical Knowledge",
    description: "Build skills with guided practice, projects, and implementation.",
    cardClass:
      "border-emerald-200/80 bg-emerald-50/80 dark:border-emerald-500/30 dark:bg-emerald-950/25",
    iconClass: "text-emerald-600 dark:text-emerald-400",
  },
];

const WITHOUT_CONNECTIVITY = [
  "Learn tools separately",
  "Hard to apply in real projects",
  "Confusion in choosing the right flow",
  "Slower problem-solving",
  "Limited real-world understanding",
];

const WITH_CONNECTIVITY = [
  "Learn how technologies connect and work together",
  "Build end-to-end, real-world projects",
  "Clear doubts with practical implementation",
  "Develop strong problem-solving & logical flow",
  "Gain industry-ready, real-world experience.",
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
    a: "Yes. The Foundation Level covering Aptitude & Reasoning, Communication Skills, Basic Programming, DSA Fundamentals, AI Fundamentals, and NLP connectivity is free for enrolled learners.",
  },
  {
    q: "How are coding and SQL submissions evaluated?",
    a: "Coding submissions execute in an isolated sandbox outside the application server. Hidden test cases remain strictly server-side and are never sent to the browser. SQL challenges never execute against the production database.",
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
  const { programs: dbPrograms, faqs, levels } = await fetchLandingData();

  const resolveSlug = (key: string) => {
    const match = dbPrograms.find((p) => p.slug?.toLowerCase().includes(key));
    return match?.slug ?? key;
  };

  const isComingSoon = (key: string) =>
    (key === "intermediate" && levels.intermediateComingSoon) ||
    (key === "advanced" && levels.advancedComingSoon);

  return (
    <div className="bg-background text-foreground">
      {/* 1. HERO SECTION */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="space-y-6 lg:col-span-7">
            <h1 className="font-heading text-3xl font-bold leading-[1.15] tracking-tight text-foreground sm:text-5xl">
              Grow just 1% every day —
              <br />
              your skills will shape your
              <br />
              <span className="text-primary">success, step by step.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
              KS-MA-JUNE-FIRST brings structured level-wise building for your growth
              analysis and helps you build practical skills, understand technology
              connectivity, clear your doubts, identify your weak areas, and transform
              your knowledge into real-world solutions. With dedication, consistency,
              and passion, turn your learning into innovation and your ideas into reality.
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

          <div className="lg:col-span-5">
            <LearningPyramid />
          </div>
        </div>
      </section>

      {/* 2. PROGRAMS — Three progressive learning levels */}
      <section id="programs" className="border-b border-border bg-surface/60 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Programs
            </p>
            <h2 className="mt-2 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Three progressive learning levels
            </h2>
            <div className="mt-3 h-1 w-12 rounded-full bg-primary" />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {LEVELS.map((level) => {
              const Icon = level.icon;
              const comingSoon = isComingSoon(level.key);
              return (
                <div
                  key={level.key}
                  className="flex flex-col rounded-2xl border border-border bg-surface p-6 shadow-sm transition-shadow hover:shadow-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-primary">
                        <Icon className="h-6 w-6" strokeWidth={1.8} />
                      </div>
                      <div className="h-10 w-px bg-border" />
                      <h3 className="font-heading text-base font-extrabold leading-tight tracking-tight text-foreground">
                        {level.titleLines[0]}
                        <br />
                        {level.titleLines[1]}
                      </h3>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                        <Calendar className="h-3.5 w-3.5" />
                        {level.days}
                      </span>
                      <span
                        className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${
                          comingSoon
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : level.badgeClass
                        }`}
                      >
                        {comingSoon ? (levels.badgeText || "Coming Soon").toUpperCase() : level.badge}
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 rounded-xl bg-emerald-500/[0.08] px-4 py-3 text-sm leading-snug text-foreground/85 dark:bg-emerald-500/10">
                    {level.tagline}
                  </div>

                  <ul className="mt-5 flex-1 space-y-2.5 text-sm text-foreground/90">
                    {level.items.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                          strokeWidth={2.5}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  {comingSoon ? (
                    <Button
                      className="mt-7 w-full justify-center gap-2 rounded-lg"
                      size="lg"
                      variant="outline"
                      disabled
                    >
                      <span>{levels.badgeText || "Coming Soon"}</span>
                    </Button>
                  ) : (
                    <Button className="mt-7 w-full justify-center gap-2 rounded-lg" size="lg" asChild>
                      <Link href={`/register?program=${resolveSlug(level.key)}`}>
                        <span>Explore Level</span>
                        <ArrowRight className="h-4 w-4" strokeWidth={1.85} />
                      </Link>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. METHODOLOGY — A Practical & Connected Learning Approach */}
      <section id="features" className="border-b border-border py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-5 lg:col-span-4">
            <span className="inline-flex rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
              Methodology
            </span>
            <h2 className="font-heading text-3xl font-bold leading-[1.15] tracking-tight text-foreground sm:text-4xl">
              A Practical &amp; Connected{" "}
              <span className="text-primary">Learning Approach</span>
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              Learn with connectivity, visualize concepts, apply in real-life projects,
              gain practical knowledge, and clear every confusion — while we focus on
              your weak areas to build the right skills.
            </p>
            <Button size="lg" asChild>
              <Link href="#connectivity">
                Explore Our Approach
                <ArrowRight className="h-4 w-4" strokeWidth={1.85} />
              </Link>
            </Button>
          </div>

          <div className="lg:col-span-8">
            <div className="grid gap-4 sm:grid-cols-3">
              {METHODOLOGY_TOP.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className={`rounded-2xl border p-5 shadow-sm ${card.cardClass}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <Icon className={`mt-0.5 h-7 w-7 shrink-0 ${card.iconClass}`} strokeWidth={2} />
                      <h3 className="font-heading text-base font-bold leading-tight text-foreground">
                        {card.title}
                      </h3>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-foreground/80">
                      {card.description}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="mx-auto mt-4 grid max-w-2xl gap-4 sm:grid-cols-2">
              {METHODOLOGY_BOTTOM.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className={`rounded-2xl border p-5 shadow-sm ${card.cardClass}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <Icon className={`mt-0.5 h-7 w-7 shrink-0 ${card.iconClass}`} strokeWidth={2} />
                      <h3 className="font-heading text-base font-bold leading-tight text-foreground">
                        {card.title}
                      </h3>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-foreground/80">
                      {card.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Connector lines converging into Clear Confusions + Clear Doubts pill */}
            <div className="flex flex-col items-center pt-1">
              <svg
                viewBox="0 0 600 42"
                className="h-9 w-full max-w-[540px] text-primary/60"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M 30 0 V 18 Q 30 28 46 28 H 284 Q 300 28 300 42" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M 570 0 V 18 Q 570 28 554 28 H 316 Q 300 28 300 42" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M 300 0 V 42" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <div className="inline-flex flex-wrap items-center justify-center gap-3 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-md">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-primary">
                  <Check className="h-4 w-4" strokeWidth={3} />
                </span>
                <span>Clear Confusions</span>
                <span className="opacity-80">+</span>
                <span>Clear Doubts</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. SKILLS WITHOUT vs WITH CONNECTIVITY */}
      <section id="connectivity" className="border-b border-border bg-surface/40 py-20">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          {/* Without Connectivity */}
          <div className="flex flex-col rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-3">
                <h3 className="font-heading text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-3xl">
                  Skills
                  <br />
                  <span className="text-muted-foreground">Without</span>
                  <br />
                  <span className="text-muted-foreground">Connectivity</span>
                </h3>
                <div className="h-1 w-14 rounded-full bg-muted-foreground/50" />
                <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
                  Learn individual skills, but struggle to see how they work together.
                </p>
              </div>
              <WithoutConnectivityGraphic />
            </div>

            <ul className="mt-6 space-y-2.5">
              {WITHOUT_CONNECTIVITY.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-3 rounded-xl bg-elevated/70 px-4 py-2.5 text-sm font-medium text-foreground/90"
                >
                  <XCircle className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={2} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* With Connectivity */}
          <div className="flex flex-col rounded-2xl border-2 border-emerald-500/60 bg-surface p-6 shadow-sm sm:p-8">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-3">
                <h3 className="font-heading text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-3xl">
                  Skills
                  <br />
                  <span className="text-emerald-700 dark:text-emerald-400">With</span>
                  <br />
                  <span className="text-emerald-700 dark:text-emerald-400">Connectivity</span>
                </h3>
                <div className="h-1 w-14 rounded-full bg-emerald-500" />
                <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
                  Learn skills in a connected way, work with real projects, and build complete solutions.
                </p>
              </div>
              <WithConnectivityGraphic />
            </div>

            <ul className="mt-6 space-y-2.5">
              {WITH_CONNECTIVITY.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-3 rounded-xl bg-emerald-500/[0.08] px-4 py-2.5 text-sm font-medium text-foreground dark:bg-emerald-500/10"
                >
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={2.2} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 5. FAQ (Managed directly from Admin Portal → Settings) */}
      <section id="faqs" className="border-t border-border bg-surface py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">FAQ</p>
            <h2 className="mt-2 font-heading text-2xl font-semibold tracking-tight text-foreground">
              Frequently asked questions
            </h2>
          </div>

          <div className="divide-y divide-border border-y border-border">
            {faqs.map((item, idx) => (
              <details key={`${idx}-${item.q}`} className="group py-5">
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

      {/* 7. CLOSING CTA */}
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
