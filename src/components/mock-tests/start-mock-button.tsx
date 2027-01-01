"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Lock, Maximize2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function StartMockButton({
  testId,
  label = "Confirm & Start Test",
  disabled = false,
  passwordProtected = false,
  fullscreenEnabled = false,
  fullscreenMandatory = false,
}: {
  testId: string;
  label?: string;
  disabled?: boolean;
  passwordProtected?: boolean;
  fullscreenEnabled?: boolean;
  fullscreenMandatory?: boolean;
}) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [enterFullscreen, setEnterFullscreen] = useState(fullscreenMandatory || fullscreenEnabled);

  const handleStart = async () => {
    setStarting(true);
    setPasswordError(null);
    try {
      if (passwordProtected) {
        if (!password.trim()) {
          setPasswordError("Please enter the test password to continue.");
          return;
        }
        const unlockRes = await fetch(`/api/mock-tests/${testId}/unlock`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        });
        const unlockData = (await unlockRes.json()) as { error?: string };
        if (!unlockRes.ok) {
          setPasswordError(unlockData.error || "Incorrect test password.");
          toast.error(unlockData.error || "Incorrect test password.");
          return;
        }
      }

      if (fullscreenEnabled && (fullscreenMandatory || enterFullscreen)) {
        try {
          if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          }
        } catch {
          // Gracefully continue if browser blocks fullscreen
        }
      }

      const res = await fetch(`/api/mock-tests/${testId}/start`, { method: "POST" });
      const data = (await res.json()) as { attemptId?: string; error?: string; passwordRequired?: boolean };
      if (!res.ok || !data.attemptId) {
        if (data.passwordRequired) setPasswordError(data.error || "Password required.");
        toast.error(data.error || "Could not start mock test.");
        return;
      }
      router.push(`/mock-tests/${testId}/attempt/${data.attemptId}`);
    } catch {
      toast.error("Network error while starting test.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="w-full space-y-3">
      {passwordProtected && (
        <div className="max-w-sm space-y-1.5">
          <Label htmlFor="mock-test-password" className="inline-flex items-center gap-1.5 text-xs">
            <Lock className="h-3.5 w-3.5 text-warning" /> Test Password Required
          </Label>
          <Input
            id="mock-test-password"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setPasswordError(null);
            }}
            placeholder="Enter test access password"
          />
          {passwordError && <p className="text-xs text-destructive">{passwordError}</p>}
        </div>
      )}

      {fullscreenEnabled && !fullscreenMandatory && (
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={enterFullscreen}
            onChange={(e) => setEnterFullscreen(e.target.checked)}
            className="accent-primary"
          />
          <Maximize2 className="h-3.5 w-3.5" /> Start in browser Fullscreen Mode (optional)
        </label>
      )}

      {fullscreenEnabled && fullscreenMandatory && (
        <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Maximize2 className="h-3.5 w-3.5 text-primary" /> This test starts in Fullscreen Mode (you can press Esc safely anytime without losing answers).
        </p>
      )}

      <div>
        <Button variant="forest" size="lg" disabled={disabled || starting} onClick={handleStart}>
          {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {label}
        </Button>
      </div>
    </div>
  );
}
