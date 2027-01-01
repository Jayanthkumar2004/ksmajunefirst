"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StartMockButton({
  testId,
  label = "Confirm & Start Test",
  disabled = false,
}: {
  testId: string;
  label?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);

  const handleStart = async () => {
    setStarting(true);
    try {
      const res = await fetch(`/api/mock-tests/${testId}/start`, { method: "POST" });
      const data = (await res.json()) as { attemptId?: string; error?: string };
      if (!res.ok || !data.attemptId) {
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
    <Button variant="forest" size="lg" disabled={disabled || starting} onClick={handleStart}>
      {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
      {label}
    </Button>
  );
}
