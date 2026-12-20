import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CommunityManager } from "@/components/forms/community-manager";

export const dynamic = "force-dynamic";

export default async function AdminCommunityPage() {
  const session = await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();
  const { data } = await supabase
    .from("community_posts")
    .select("id, title, body, post_type, is_pinned, status, created_at")
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Community & Moderation</h2>
        <p className="text-sm text-muted-foreground">Post pinned announcements, hide or remove inappropriate content, and monitor discussions.</p>
      </div>
      <CommunityManager
        authorId={session.userId}
        initialPosts={
          (data ?? []) as Array<{
            id: string;
            title: string;
            body: string;
            post_type: string;
            is_pinned: boolean;
            status: string;
            created_at: string;
          }>
        }
      />
    </div>
  );
}
