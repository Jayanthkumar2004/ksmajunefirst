import type { NavItem } from "@/components/layout/dashboard-shell";

export const ADMIN_NAV: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: "LayoutDashboard" },
  { label: "Students", href: "/admin/students", icon: "Users" },
  { label: "Instructors & Mentors", href: "/admin/staff", icon: "GraduationCap" },
  { label: "Programs & Courses", href: "/admin/courses", icon: "BookOpen" },
  { label: "Modules & Content", href: "/admin/modules", icon: "Layers" },
  { label: "Practice Tests", href: "/admin/practice-tests", icon: "ListChecks" },
  { label: "Exams & Tests", href: "/admin/exams", icon: "FileText" },
  { label: "Mock Test Center", href: "/admin/mock-tests", icon: "GraduationCap" },
  { label: "Question Bank", href: "/admin/question-bank", icon: "Database" },
  { label: "Coding Challenges", href: "/admin/coding", icon: "Code2" },
  { label: "SQL Challenges", href: "/admin/sql", icon: "Database" },
  { label: "Assignments", href: "/admin/assignments", icon: "ClipboardList" },
  { label: "Opportunities", href: "/admin/opportunities", icon: "Briefcase" },
  { label: "Results & Grading", href: "/admin/results", icon: "Award" },
  { label: "Leaderboards", href: "/admin/leaderboard", icon: "Trophy" },
  { label: "Reports & Analytics", href: "/admin/reports", icon: "BarChart3" },
  { label: "Weak Area Analysis", href: "/admin/weak-areas", icon: "Target" },
  { label: "Live Meetings", href: "/admin/meetings", icon: "Video" },
  { label: "Community", href: "/admin/community", icon: "HelpCircle" },
  { label: "Notifications", href: "/admin/notifications", icon: "Bell" },
  { label: "Settings", href: "/admin/settings", icon: "Settings" },
  { label: "Audit Logs", href: "/admin/audit-logs", icon: "ShieldAlert" },
];

export const STUDENT_NAV: NavItem[] = [
  { label: "Dashboard", href: "/student", icon: "LayoutDashboard" },
  { label: "My Courses", href: "/student/courses", icon: "BookOpen" },
  { label: "Practice Center", href: "/student/practice", icon: "ListChecks" },
  { label: "Online Exams", href: "/student/exams", icon: "FileText" },
  { label: "Mock Test Center", href: "/mock-tests", icon: "GraduationCap" },
  { label: "Coding Practice", href: "/student/coding", icon: "Code2" },
  { label: "Assignments", href: "/student/assignments", icon: "ClipboardList" },
  { label: "Opportunities", href: "/student/opportunities", icon: "Briefcase" },
  { label: "My Results", href: "/student/results", icon: "Award" },
  { label: "Leaderboard", href: "/student/leaderboard", icon: "Trophy" },
  { label: "Live Meetings", href: "/student/meetings", icon: "Video" },
  { label: "Help & Doubts", href: "/student/support", icon: "HelpCircle" },
  { label: "Profile & Settings", href: "/student/profile", icon: "UserCircle" },
];

export const INSTRUCTOR_NAV: NavItem[] = [
  { label: "Dashboard", href: "/instructor", icon: "LayoutDashboard" },
  { label: "Courses & Modules", href: "/admin/modules", icon: "Layers" },
  { label: "Question Bank", href: "/admin/question-bank", icon: "Database" },
  { label: "Exams & Tests", href: "/admin/exams", icon: "FileText" },
  { label: "Coding Challenges", href: "/admin/coding", icon: "Code2" },
  { label: "Assignments", href: "/admin/assignments", icon: "ClipboardList" },
  { label: "Results & Grading", href: "/admin/results", icon: "Award" },
  { label: "Live Meetings", href: "/admin/meetings", icon: "Video" },
];

export const MENTOR_NAV: NavItem[] = [
  { label: "Dashboard", href: "/mentor", icon: "LayoutDashboard" },
  { label: "Assigned Students", href: "/admin/students", icon: "Users" },
  { label: "Weak Area Analysis", href: "/admin/weak-areas", icon: "Target" },
  { label: "Live Meetings", href: "/admin/meetings", icon: "Video" },
  { label: "Leaderboard", href: "/student/leaderboard", icon: "Trophy" },
];
