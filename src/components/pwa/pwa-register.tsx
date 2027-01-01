"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "ksma-pwa-install-dismissed-v2";

export function PwaRegister() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {
          // Ignore registration failures on unsupported contexts.
        });
    }

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      dismissed = false;
    }

    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua) && !("MSStream" in window);
    if (isIos && !dismissed) {
      setShowIosHint(true);
      setVisible(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      if (dismissed) return;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowIosHint(false);
      setVisible(true);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setShowIosHint(false);
      setVisible(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setVisible(false);
        setDeferredPrompt(null);
      }
    } catch {
      setVisible(false);
    }
  };

  const dismiss = () => {
    setVisible(false);
    setDeferredPrompt(null);
    setShowIosHint(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore storage quota errors
    }
  };

  if (!visible || (!deferredPrompt && !showIosHint)) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 shadow-lg sm:left-auto">
      <div className="flex min-w-0 items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icons/icon-192.png"
          alt="KS-MA"
          width={36}
          height={36}
          decoding="async"
          loading="lazy"
          className="h-9 w-9 shrink-0 rounded-lg bg-black object-contain"
        />
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-foreground">Install KS-MA App</div>
          <div className="truncate text-[11px] text-muted-foreground">
            {showIosHint ? (
              <span className="inline-flex items-center gap-1">
                Tap <Share className="inline h-3 w-3" /> Share &rarr; Add to Home Screen
              </span>
            ) : (
              "Add to home screen for app-like access"
            )}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {deferredPrompt && (
          <Button
            type="button"
            size="sm"
            variant="royal"
            className="h-8 px-2.5 text-xs"
            onClick={() => void install()}
          >
            <Download className="h-3.5 w-3.5" /> Install
          </Button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install prompt"
          className="rounded-md p-1 text-muted-foreground hover:bg-elevated hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
