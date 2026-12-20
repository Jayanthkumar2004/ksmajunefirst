"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface SettingRow {
  key: string;
  value: Record<string, unknown>;
  description: string | null;
}

export function SettingsManager({
  initialSettings,
  isSuperAdmin,
}: {
  initialSettings: SettingRow[];
  isSuperAdmin: boolean;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialSettings.map((s) => [s.key, JSON.stringify(s.value, null, 2)])),
  );
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const save = async (row: SettingRow) => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(drafts[row.key] ?? "{}");
    } catch {
      toast.error(`Invalid JSON for ${row.key}`);
      return;
    }
    setSavingKey(row.key);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: row.key, value: parsed, description: row.description ?? undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Save failed");
        return;
      }
      toast.success(`Saved "${row.key}" & recorded in audit log`);
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {initialSettings.map((row) => (
        <Card key={row.key} className="border-royal-100/80">
          <CardHeader>
            <CardTitle className="capitalize">{row.key.replace(/_/g, " ")}</CardTitle>
            <CardDescription>{row.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              className="font-mono text-xs"
              rows={6}
              disabled={!isSuperAdmin}
              value={drafts[row.key] ?? "{}"}
              onChange={(e) => setDrafts((prev) => ({ ...prev, [row.key]: e.target.value }))}
            />
            {isSuperAdmin && (
              <Button size="sm" variant="royal" disabled={savingKey === row.key} onClick={() => void save(row)}>
                {savingKey === row.key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Setting
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
