"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Archive, CheckCircle2, FolderOpen, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatCurrency, safeSlug } from "@/lib/utils";
import type { ContentStatus, Course, Program } from "@/types/domain";

export function CoursesManager({
  initialCourses,
  programs,
}: {
  initialCourses: Course[];
  programs: Program[];
}) {
  const [courses, setCourses] = useState(initialCourses);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [durationDays, setDurationDays] = useState("90");
  const [priceInr, setPriceInr] = useState("0");
  const [capacity, setCapacity] = useState("100");
  const [editing, setEditing] = useState<Course | null>(null);
  const [eTitle, setETitle] = useState("");
  const [eDesc, setEDesc] = useState("");
  const [ePrice, setEPrice] = useState("0");
  const [eDuration, setEDuration] = useState("90");
  const [search, setSearch] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Course title is required");
      return;
    }
    setCreating(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("courses")
        .insert({
          program_id: programId || null,
          title: title.trim(),
          slug: `${safeSlug(title)}-${Date.now().toString(36).slice(-4)}`,
          description: description.trim() || null,
          duration_days: Number(durationDays) || 90,
          price_inr: Number(priceInr) || 0,
          enrollment_capacity: capacity ? Number(capacity) : null,
          status: "draft",
        })
        .select("*")
        .single();

      if (error || !data) {
        toast.error(error?.message || "Failed to create course");
        return;
      }

      setCourses((prev) => [data as Course, ...prev]);
      setTitle("");
      setDescription("");
      toast.success("Course created in draft status");
    } finally {
      setCreating(false);
    }
  };

  const updateStatus = async (courseId: string, status: ContentStatus) => {
    const res = await fetch(`/api/admin/courses/${courseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Status update failed");
      return;
    }
    setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, status } : c)));
    toast.success(`Course marked as ${status} (audit logged)`);
  };

  const openEdit = (course: Course) => {
    setEditing(course);
    setETitle(course.title);
    setEDesc(course.description ?? "");
    setEPrice(String(course.price_inr));
    setEDuration(String(course.duration_days));
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const res = await fetch(`/api/admin/courses/${editing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: eTitle,
        description: eDesc,
        priceInr: Number(ePrice) || 0,
        durationDays: Number(eDuration) || 90,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Update failed");
      return;
    }
    setCourses((prev) => prev.map((c) => (c.id === editing.id ? (data as Course) : c)));
    setEditing(null);
    toast.success("Course updated & logged in audit trail");
  };

  const deleteCourse = async (course: Course, permanent: boolean) => {
    const msg = permanent
      ? `Permanently delete "${course.title}"? Blocked automatically if enrollments or exams exist.`
      : `Soft-delete & archive "${course.title}"?`;
    if (!window.confirm(msg)) return;
    const res = await fetch(`/api/admin/courses/${course.id}${permanent ? "?permanent=true" : ""}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Delete failed");
      return;
    }
    if (permanent) {
      setCourses((prev) => prev.filter((c) => c.id !== course.id));
      toast.success("Course permanently deleted");
    } else {
      setCourses((prev) => prev.map((c) => (c.id === course.id ? { ...c, status: "archived" } : c)));
      toast.success("Course soft-deleted & archived");
    }
  };

  const filtered = courses.filter(
    (c) => !search.trim() || c.title.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-royal-600" /> Create Course
          </CardTitle>
          <CardDescription>Attach to a program and configure pricing & capacity.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Program</Label>
              <select
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
              >
                <option value="">Standalone Course</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.tier.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Course Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Python Mastery Track" required />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Outcomes, projects, target audience..." />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Days</Label>
                <Input type="number" min={1} value={durationDays} onChange={(e) => setDurationDays(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Price (₹)</Label>
                <Input type="number" min={0} value={priceInr} onChange={(e) => setPriceInr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Capacity</Label>
                <Input type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
              </div>
            </div>
            <Button type="submit" variant="royal" className="w-full" disabled={creating}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Course
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4 lg:col-span-8">
        <Input
          placeholder="Search courses..."
          className="max-w-xs bg-surface"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {filtered.map((course) => (
          <Card key={course.id} className="border-royal-100/80">
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading text-base font-semibold text-royal-950">{course.title}</h3>
                  <Badge
                    variant={
                      course.status === "published"
                        ? "success"
                        : course.status === "archived"
                          ? "destructive"
                          : "warning"
                    }
                  >
                    {course.status}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">{course.description || "No description provided."}</p>
                <div className="flex flex-wrap gap-4 pt-1 text-xs text-muted-foreground">
                  <span>Duration: {course.duration_days} days</span>
                  <span>Fee: {formatCurrency(course.price_inr)}</span>
                  <span>Capacity: {course.enrollment_capacity ?? "Unlimited"}</span>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/admin/modules?courseId=${course.id}`}>
                    <FolderOpen className="h-3.5 w-3.5 text-primary" /> Manage Content
                  </Link>
                </Button>
                <Button size="icon" variant="ghost" title="Edit course" onClick={() => openEdit(course)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                {course.status !== "published" && (
                  <Button size="sm" variant="outline" onClick={() => void updateStatus(course.id, "published")}>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Publish
                  </Button>
                )}
                {course.status !== "archived" && (
                  <Button size="icon" variant="ghost" title="Archive" onClick={() => void deleteCourse(course, false)}>
                    <Archive className="h-4 w-4 text-amber-600" />
                  </Button>
                )}
                <Button size="icon" variant="ghost" title="Delete (dependency check)" onClick={() => void deleteCourse(course, true)}>
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Edit Course</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setEditing(null)}><X className="h-4 w-4" /></Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveEdit} className="space-y-3">
                <div>
                  <Label className="text-xs">Title</Label>
                  <Input required value={eTitle} onChange={(e) => setETitle(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <Textarea value={eDesc} onChange={(e) => setEDesc(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Duration (days)</Label>
                    <Input type="number" min={1} value={eDuration} onChange={(e) => setEDuration(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Price (₹)</Label>
                    <Input type="number" min={0} value={ePrice} onChange={(e) => setEPrice(e.target.value)} />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                  <Button type="submit" variant="royal">Save Changes</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
