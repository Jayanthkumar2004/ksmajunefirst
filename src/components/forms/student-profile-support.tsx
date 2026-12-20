"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, Loader2, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/user-avatar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB (matches profile-images bucket limit)

export function ProfileFormClient({
  userId,
  email,
  initialFullName,
  initialPhone,
  initialBio,
  initialGoals,
  initialAvatarUrl,
}: {
  userId: string;
  email: string;
  initialFullName: string;
  initialPhone: string;
  initialBio: string;
  initialGoals: string;
  initialAvatarUrl?: string | null;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fullName, setFullName] = useState(initialFullName);
  const [phone, setPhone] = useState(initialPhone);
  const [bio, setBio] = useState(initialBio);
  const [goals, setGoals] = useState(initialGoals);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl ?? null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error("Please choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("Image must be 5 MB or smaller.");
      return;
    }

    setUploadingAvatar(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const filePath = `${userId}/avatar-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("profile-images")
        .upload(filePath, file, {
          contentType: file.type,
          cacheControl: "3600",
          upsert: true,
        });

      if (uploadError) {
        toast.error(uploadError.message || "Failed to upload photo");
        return;
      }

      const { data: pub } = supabase.storage.from("profile-images").getPublicUrl(filePath);
      const nextUrl = pub.publicUrl;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: nextUrl })
        .eq("id", userId);

      if (updateError) {
        toast.error(updateError.message || "Failed to save profile photo");
        return;
      }

      setAvatarUrl(nextUrl);
      toast.success("Profile photo updated!");
      router.refresh();
    } finally {
      setUploadingAvatar(false);
    }
  };

  const removeAvatar = async () => {
    if (!avatarUrl) return;
    setUploadingAvatar(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", userId);
      if (error) {
        toast.error(error.message || "Failed to remove photo");
        return;
      }
      setAvatarUrl(null);
      toast.success("Profile photo removed");
      router.refresh();
    } finally {
      setUploadingAvatar(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          bio: bio.trim() || null,
          learning_goals: goals.trim() || null,
        })
        .eq("id", userId);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Profile updated!");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="max-w-2xl border-royal-100/80">
      <CardHeader>
        <CardTitle>Profile Details</CardTitle>
        <CardDescription>Update your profile photo, personal information, and learning goals.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-elevated/40 p-4">
          <UserAvatar src={avatarUrl} name={fullName || email} size="xl" />
          <div className="space-y-2">
            <div>
              <div className="text-sm font-medium text-foreground">Profile Picture</div>
              <p className="text-xs text-muted-foreground">
                Shown on your header, Leaderboard, and platform directory. JPG, PNG, or WebP up to 5 MB.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void handleAvatarChange(e)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadingAvatar ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
                {avatarUrl ? "Change Photo" : "Upload Photo"}
              </Button>
              {avatarUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploadingAvatar}
                  onClick={() => void removeAvatar()}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </Button>
              )}
            </div>
          </div>
        </div>

        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Email Address</Label>
            <Input value={email} disabled />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Full Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Short Bio</Label>
            <Textarea value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Learning Goals</Label>
            <Textarea value={goals} onChange={(e) => setGoals(e.target.value)} placeholder="e.g. Crack full-stack interviews and ship 2 capstone apps." />
          </div>
          <Button type="submit" variant="royal" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Profile
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function SupportTicketForm({ studentId }: { studentId: string }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("doubt");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setSending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("support_tickets").insert({
        student_id: studentId,
        subject: subject.trim(),
        category,
        message: message.trim(),
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      setSubject("");
      setMessage("");
      toast.success("Doubt / ticket submitted to mentors!");
    } finally {
      setSending(false);
    }
  };

  return (
    <Card className="max-w-2xl border-royal-100/80">
      <CardHeader>
        <CardTitle>Ask a Doubt or Request Help</CardTitle>
        <CardDescription>Mentors and instructors will respond inside your portal.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label>Subject</Label>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Recursion base case doubt" required />
            </div>
            <div>
              <Label>Category</Label>
              <select
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="doubt">Topic Doubt</option>
                <option value="exam">Exam Issue</option>
                <option value="coding">Coding Judge</option>
                <option value="general">General</option>
              </select>
            </div>
          </div>
          <div>
            <Label>Message</Label>
            <Textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} required />
          </div>
          <Button type="submit" variant="royal" disabled={sending}>
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Submit Ticket
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
