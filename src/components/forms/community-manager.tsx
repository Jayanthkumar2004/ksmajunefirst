"use client";

import { useState } from "react";
import { toast } from "sonner";
import { EyeOff, Loader2, Pin, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";

interface PostRow {
  id: string;
  title: string;
  body: string;
  post_type: string;
  is_pinned: boolean;
  status: string;
  created_at: string;
}

export function CommunityManager({
  initialPosts,
  authorId,
}: {
  initialPosts: PostRow[];
  authorId: string;
}) {
  const [posts, setPosts] = useState(initialPosts);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [busy, setBusy] = useState(false);

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("community_posts")
        .insert({
          author_id: authorId,
          title: title.trim(),
          body: body.trim(),
          post_type: "announcement",
          is_pinned: isPinned,
          status: "published",
        })
        .select("id, title, body, post_type, is_pinned, status, created_at")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to publish announcement");
        return;
      }
      setPosts((prev) => [data as PostRow, ...prev]);
      setTitle("");
      setBody("");
      setIsPinned(false);
      toast.success("Announcement posted");
    } finally {
      setBusy(false);
    }
  };

  const togglePin = async (post: PostRow) => {
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase
      .from("community_posts")
      .update({ is_pinned: !post.is_pinned })
      .eq("id", post.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, is_pinned: !p.is_pinned } : p)));
    toast.success(post.is_pinned ? "Unpinned" : "Pinned to top");
  };

  const moderate = async (id: string, status: "hidden" | "deleted") => {
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.from("community_posts").update({ status }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    toast.success(`Post marked ${status}`);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Post Announcement</CardTitle>
          <CardDescription>Publish updates or pin important guidance for learners.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createAnnouncement} className="space-y-3">
            <Input required placeholder="Announcement title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Textarea required rows={4} placeholder="Write announcement..." value={body} onChange={(e) => setBody(e.target.value)} />
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} />
              Pin to top of community feed
            </label>
            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Publish
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3 lg:col-span-8">
        {posts.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">No community posts yet.</Card>
        ) : (
          posts.map((p) => (
            <Card key={p.id} className="border-royal-100/80">
              <CardContent className="space-y-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading font-semibold text-royal-950">{p.title}</span>
                    {p.is_pinned && <Badge variant="info">Pinned</Badge>}
                    <Badge variant={p.status === "published" ? "success" : "destructive"}>{p.status}</Badge>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" title="Toggle pin" onClick={() => void togglePin(p)}><Pin className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" title="Hide post" onClick={() => void moderate(p.id, "hidden")}><EyeOff className="h-4 w-4 text-amber-600" /></Button>
                    <Button size="icon" variant="ghost" title="Delete post" onClick={() => void moderate(p.id, "deleted")}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                  </div>
                </div>
                <p className="text-sm text-foreground/80">{p.body}</p>
                <div className="text-[11px] text-muted-foreground">{p.post_type} · {formatDateTime(p.created_at)}</div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
