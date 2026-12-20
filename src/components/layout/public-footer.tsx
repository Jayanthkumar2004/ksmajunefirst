import Link from "next/link";
import { BrandLogo } from "@/components/brand/logo";

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-8">
        <div className="space-y-3">
          <BrandLogo />
          <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
            Structured learning, timed assessments, isolated coding & SQL labs, and dedicated mentorship.
          </p>
        </div>

        <div>
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-foreground">
            Programs
          </h4>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li><Link href="/#programs" className="hover:text-foreground">Foundation Level (Free)</Link></li>
            <li><Link href="/#programs" className="hover:text-foreground">Intermediate Level</Link></li>
            <li><Link href="/#programs" className="hover:text-foreground">Advanced Level</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-foreground">
            Platform
          </h4>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li><Link href="/#features" className="hover:text-foreground">Methodology</Link></li>
            <li><Link href="/#journey" className="hover:text-foreground">Learning Journey</Link></li>
            <li><Link href="/#faqs" className="hover:text-foreground">FAQ</Link></li>
            <li><Link href="/login" className="hover:text-foreground">Portal Login</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-foreground">
            Contact
          </h4>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li>support@ks-ma-june-first.example</li>
            <li>Mon–Sat · 9:00 AM – 7:00 PM IST</li>
            <li>
              <Link href="/register" className="font-medium text-primary hover:underline">
                Create learner account →
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-border py-5 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} KS-MA-JUNE-FIRST Learning Platform. All rights reserved.
      </div>
    </footer>
  );
}
