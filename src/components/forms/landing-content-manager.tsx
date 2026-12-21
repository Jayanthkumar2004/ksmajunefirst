"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { FaqItem, LandingLevelsConfig } from "@/lib/landing-defaults";

export function LandingContentManager({
  initialFaqs,
  initialLevels,
}: {
  initialFaqs: FaqItem[];
  initialLevels: LandingLevelsConfig;
}) {
  const [faqs, setFaqs] = useState<FaqItem[]>(initialFaqs);
  const [newQ, setNewQ] = useState("");
  const [newA, setNewA] = useState("");
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editQ, setEditQ] = useState("");
  const [editA, setEditA] = useState("");
  const [savingFaqs, setSavingFaqs] = useState(false);

  const [levels, setLevels] = useState<LandingLevelsConfig>(initialLevels);
  const [savingLevels, setSavingLevels] = useState(false);

  const persistSetting = async (key: string, value: Record<string, unknown>, description: string) => {
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value, description }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to save setting");
    }
  };

  const saveFaqsToServer = async (next: FaqItem[]) => {
    setSavingFaqs(true);
    try {
      await persistSetting(
        "landing_faqs",
        { items: next },
        "Frequently asked questions displayed on the public landing page.",
      );
      setFaqs(next);
      toast.success("Landing FAQs saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save FAQs");
    } finally {
      setSavingFaqs(false);
    }
  };

  const addFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQ.trim() || !newA.trim()) return;
    const next = [...faqs, { q: newQ.trim(), a: newA.trim() }];
    await saveFaqsToServer(next);
    setNewQ("");
    setNewA("");
  };

  const saveEditFaq = async () => {
    if (editIdx === null || !editQ.trim() || !editA.trim()) return;
    const next = faqs.map((item, idx) =>
      idx === editIdx ? { q: editQ.trim(), a: editA.trim() } : item,
    );
    await saveFaqsToServer(next);
    setEditIdx(null);
  };

  const deleteFaq = async (idx: number) => {
    if (!window.confirm("Delete this FAQ from the landing page?")) return;
    const next = faqs.filter((_, i) => i !== idx);
    await saveFaqsToServer(next);
  };

  const saveLevels = async () => {
    setSavingLevels(true);
    try {
      await persistSetting(
        "landing_levels",
        {
          intermediateComingSoon: levels.intermediateComingSoon,
          advancedComingSoon: levels.advancedComingSoon,
          badgeText: levels.badgeText.trim() || "Coming Soon",
        },
        "Controls whether Intermediate & Advanced levels display as Coming Soon on the landing page.",
      );
      toast.success("Program level visibility updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update program levels");
    } finally {
      setSavingLevels(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Program Levels Coming Soon Control */}
      <Card>
        <CardHeader>
          <CardTitle>Landing Program Levels Availability</CardTitle>
          <CardDescription>
            Control whether Intermediate and Advanced levels show as Coming Soon or open for enrollment on the public home page.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-elevated/40 p-3.5 text-sm">
              <div>
                <div className="font-semibold text-foreground">Intermediate Level</div>
                <div className="text-xs text-muted-foreground">60 Days · Premium</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={levels.intermediateComingSoon ? "warning" : "success"}>
                  {levels.intermediateComingSoon ? levels.badgeText || "Coming Soon" : "Open"}
                </Badge>
                <input
                  type="checkbox"
                  checked={levels.intermediateComingSoon}
                  onChange={(e) =>
                    setLevels((prev) => ({ ...prev, intermediateComingSoon: e.target.checked }))
                  }
                />
              </div>
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-elevated/40 p-3.5 text-sm">
              <div>
                <div className="font-semibold text-foreground">Advanced Level</div>
                <div className="text-xs text-muted-foreground">90 Days · Premium</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={levels.advancedComingSoon ? "warning" : "success"}>
                  {levels.advancedComingSoon ? levels.badgeText || "Coming Soon" : "Open"}
                </Badge>
                <input
                  type="checkbox"
                  checked={levels.advancedComingSoon}
                  onChange={(e) =>
                    setLevels((prev) => ({ ...prev, advancedComingSoon: e.target.checked }))
                  }
                />
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-full max-w-xs space-y-1">
              <Label className="text-xs">Coming Soon Label</Label>
              <Input
                value={levels.badgeText}
                onChange={(e) => setLevels((prev) => ({ ...prev, badgeText: e.target.value }))}
                placeholder="Coming Soon"
              />
            </div>
            <Button type="button" variant="royal" disabled={savingLevels} onClick={() => void saveLevels()}>
              {savingLevels ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Level Status
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Landing FAQs CRUD */}
      <Card>
        <CardHeader>
          <CardTitle>Public Landing Page FAQs</CardTitle>
          <CardDescription>
            Add, edit, or delete Frequently Asked Questions shown on the home page before sign-in.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={addFaq} className="space-y-3 rounded-lg border border-border bg-elevated/30 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Add New FAQ
            </div>
            <Input
              required
              placeholder="Question"
              value={newQ}
              onChange={(e) => setNewQ(e.target.value)}
            />
            <Textarea
              required
              rows={2}
              placeholder="Answer"
              value={newA}
              onChange={(e) => setNewA(e.target.value)}
            />
            <Button type="submit" size="sm" variant="royal" disabled={savingFaqs}>
              {savingFaqs ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Add FAQ
            </Button>
          </form>

          <div className="divide-y divide-border rounded-lg border border-border">
            {faqs.length === 0 ? (
              <p className="p-5 text-center text-xs text-muted-foreground">No FAQs added yet.</p>
            ) : (
              faqs.map((item, idx) => (
                <div key={`${idx}-${item.q}`} className="p-4">
                  {editIdx === idx ? (
                    <div className="space-y-2.5">
                      <Input value={editQ} onChange={(e) => setEditQ(e.target.value)} />
                      <Textarea rows={3} value={editA} onChange={(e) => setEditA(e.target.value)} />
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="royal"
                          disabled={savingFaqs}
                          onClick={() => void saveEditFaq()}
                        >
                          <Save className="h-3.5 w-3.5" /> Save
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditIdx(null)}
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-foreground">{item.q}</div>
                        <p className="text-xs leading-relaxed text-muted-foreground">{item.a}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Edit FAQ"
                          onClick={() => {
                            setEditIdx(idx);
                            setEditQ(item.q);
                            setEditA(item.a);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Delete FAQ"
                          disabled={savingFaqs}
                          onClick={() => void deleteFaq(idx)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
