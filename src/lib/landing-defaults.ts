export interface FaqItem {
  q: string;
  a: string;
}

export interface LandingLevelsConfig {
  intermediateComingSoon: boolean;
  advancedComingSoon: boolean;
  badgeText: string;
}

export const DEFAULT_FAQS: FaqItem[] = [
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

export const DEFAULT_LEVELS_CONFIG: LandingLevelsConfig = {
  intermediateComingSoon: true,
  advancedComingSoon: true,
  badgeText: "Coming Soon",
};
