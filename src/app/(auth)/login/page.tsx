"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/brand/logo";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isGoogleOAuthEnabled, isSupabaseConfigured } from "@/lib/env";
import { loginSchema } from "@/lib/validations/schemas";
import type { z } from "zod";
import type { UserRole } from "@/types/domain";

type LoginValues = z.infer<typeof loginSchema>;

function routeForRoles(roles: UserRole[]): string {
  if (roles.includes("super_admin") || roles.includes("admin")) return "/admin";
  if (roles.includes("instructor")) return "/instructor";
  if (roles.includes("mentor")) return "/mentor";
  return "/student";
}

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const configured = isSupabaseConfigured();
  const setupRequired = searchParams.get("setup") === "supabase-required" || !configured;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginValues) => {
    if (!configured) {
      toast.error("Supabase is not configured. Add credentials to .env.local first.");
      return;
    }
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });
      if (error || !data.user) {
        toast.error(error?.message || "Invalid email or password");
        return;
      }

      const { data: roleRows } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user.id);
      const roles = ((roleRows ?? []) as Array<{ role: UserRole }>).map((r) => r.role);
      const next = searchParams.get("next");
      const destination =
        next && next.startsWith("/") ? next : routeForRoles(roles.length > 0 ? roles : ["student"]);

      toast.success("Welcome back!");
      router.push(destination);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!configured) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background p-4">
      <div className="absolute right-4 top-4">
        <ThemeSwitcher />
      </div>
      <Card className="w-full max-w-sm shadow-card">
        <CardHeader className="space-y-3 text-center">
          <Link href="/" className="mx-auto">
            <BrandLogo />
          </Link>
          <CardTitle className="text-xl">Sign in to your account</CardTitle>
          <CardDescription>Access your Admin, Instructor, Mentor, or Student portal</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {setupRequired && (
            <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-foreground">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>
                Supabase is not configured in <code className="font-mono">.env.local</code> yet. Authentication will activate once credentials are added.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} autoComplete="off" className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email Address</Label>
              <Input id="email" type="email" autoComplete="off" placeholder="Enter your email address" {...register("email")} />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link href="/forgot-password" className="text-xs font-medium text-royal-600 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <Input id="password" type="password" autoComplete="new-password" placeholder="Enter your password" {...register("password")} />
              {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
            </div>

            <Button type="submit" variant="royal" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign In
            </Button>
          </form>

          {isGoogleOAuthEnabled() && (
            <Button type="button" variant="outline" className="w-full" onClick={handleGoogleLogin}>
              Continue with Google
            </Button>
          )}
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          New learner?{" "}
          <Link href="/register" className="ml-1 font-semibold text-royal-700 hover:underline">
            Create an account
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-royal-50 text-sm text-muted-foreground">
          Loading sign in...
        </div>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
