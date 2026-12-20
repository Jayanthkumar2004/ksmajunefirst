"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function ProfileFormClient({
  userId,
  email,
  initialFullName,
  initialPhone,
  initialBio,
  initialGoals,
}: {
  userId: string;
  email: string;
  initialFullName: string;
  initialPhone: string;
  initialBio: string;
  initialGoals: string;
}) {
  const [fullName, setFullName] = useState(initialFullName);
  const [phone, setPhone] = useState(initialPhone);
  const [bio, setBio] = useState(initialBio);
  const [goals, setGoals] = useState(initialGoals);
  const [saving, setSaving] = useState(false);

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
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="max-w-2xl border-royal-100/80">
      <CardHeader>
        <CardTitle>Profile Details</CardTitle>
        <CardDescription>Update your personal information and learning goals.</CardDescription>
      </CardHeader>
      <CardContent>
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
