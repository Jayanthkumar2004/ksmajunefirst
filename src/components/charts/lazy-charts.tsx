"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

export const EnrollmentLineChart = dynamic(
  () => import("@/components/charts/performance-charts").then((m) => m.EnrollmentLineChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[346px] w-full rounded-xl" />,
  },
);

export const ScoreBarChart = dynamic(
  () => import("@/components/charts/performance-charts").then((m) => m.ScoreBarChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[346px] w-full rounded-xl" />,
  },
);

export const AnswerBreakdownPie = dynamic(
  () => import("@/components/charts/performance-charts").then((m) => m.AnswerBreakdownPie),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[220px] w-full rounded-xl" />,
  },
);
