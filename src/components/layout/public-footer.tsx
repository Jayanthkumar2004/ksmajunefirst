import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4 md:gap-0 md:divide-x md:divide-border lg:px-8">
        <div className="space-y-3 md:pr-8">
          <BrandLogo />
          <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
            Structured learning, timed assessments, isolated coding &amp; SQL labs, and dedicated mentorship.
          </p>
        </div>

        <div className="md:px-8">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-foreground">
            Programs
          </h4>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li><Link href="/#programs" className="hover:text-foreground">Foundation Level (Free)</Link></li>
            <li><Link href="/#programs" className="hover:text-foreground">Intermediate Level</Link></li>
            <li><Link href="/#programs" className="hover:text-foreground">Advanced Level</Link></li>
          </ul>
        </div>

        <div className="md:px-8">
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

        <div className="md:pl-8">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-foreground">
            Contact
          </h4>
          <ul className="space-y-2.5 text-xs text-muted-foreground">
            <li>
              <a
                href="mailto:ksmajunefirst@gmail.com"
                className="flex items-center gap-2 text-foreground/90 hover:text-primary"
              >
                <Mail className="h-4 w-4 shrink-0 text-primary" />
                <span>ksmajunefirst@gmail.com</span>
              </a>
            </li>
            <li>
              <a
                href="tel:+9179879709363"
                className="flex items-center gap-2 text-foreground/90 hover:text-primary"
              >
                <Phone className="h-4 w-4 shrink-0 text-primary" />
                <span>Contact : +91 79879709363</span>
              </a>
            </li>
            <li>
              <a
                href="tel:+918247882448"
                className="flex items-center gap-2 text-foreground/90 hover:text-primary"
              >
                <Phone className="h-4 w-4 shrink-0 text-primary" />
                <span>Contact : +91 824 788 2448</span>
              </a>
            </li>
            <li className="pt-0.5">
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
