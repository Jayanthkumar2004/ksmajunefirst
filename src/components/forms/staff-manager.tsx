"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Ban, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/user-avatar";
import { formatDate } from "@/lib/utils";

export interface StaffRow {
  id: string;
  full_name: string;
  email: string;
  avatar_url?: string | null;
  role: string;
  is_active: boolean;
  status: string;
  created_at: string;
}

export function StaffManager({
  initialStaff,
  courses,
  isSuperAdmin,
}: {
  initialStaff: StaffRow[];
  courses: Array<{ id: string; title: string }>;
  isSuperAdmin: boolean;
}) {
  const [staff, setStaff] = useState(initialStaff);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"instructor" | "mentor" | "admin">("instructor");
  const [courseId, setCourseId] = useState("");
  const [busy, setBusy] = useState(false);

  const createStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: name, email, password, role, courseId }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to add staff member");
        return;
      }
      setStaff((prev) => [
        {
          id: data.id,
          full_name: name,
          email,
          role,
          is_active: true,
          status: "active",
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setName("");
      setEmail("");
      setPassword("");
      setCourseId("");
      toast.success(`${role} account created & audit logged`);
    } finally {
      setBusy(false);
    }
  };

  const toggleBan = async (member: StaffRow) => {
    const isBanned = member.status === "banned" || member.status === "suspended";
    const reason = isBanned ? "Restored by admin" : window.prompt(`Reason to suspend ${member.full_name}:`);
    if (!isBanned && !reason) return;
    const res = await fetch(`/api/admin/users/${member.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        isBanned
          ? { action: "unban", reason }
          : { action: "ban", suspensionType: "permanent", reason },
      ),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Action failed");
      return;
    }
    setStaff((prev) =>
      prev.map((m) =>
        m.id === member.id ? { ...m, is_active: isBanned, status: isBanned ? "active" : "banned" } : m,
      ),
    );
    toast.success(isBanned ? "Staff member restored" : "Staff member suspended");
  };

  const softDelete = async (member: StaffRow) => {
    if (!window.confirm(`Remove ${member.full_name}? Account will be deactivated while keeping audit history.`)) return;
    const res = await fetch(`/api/admin/users/${member.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Delete failed");
      return;
    }
    setStaff((prev) => prev.map((m) => (m.id === member.id ? { ...m, is_active: false, status: "deleted" } : m)));
    toast.success("Staff account soft-deleted");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Add Staff Account</CardTitle>
          <CardDescription>Create Instructor, Mentor{isSuperAdmin ? ", or Admin" : ""} via Auth Admin API.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createStaff} className="space-y-3">
            <div>
              <Label className="text-xs">Full Name</Label>
              <Input required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Email</Label>
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Temporary Password</Label>
              <Input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Role</Label>
              <select
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={role}
                onChange={(e) => setRole(e.target.value as "instructor" | "mentor" | "admin")}
              >
                <option value="instructor">Instructor</option>
                <option value="mentor">Mentor</option>
                {isSuperAdmin && <option value="admin">Admin</option>}
              </select>
            </div>
            {role === "instructor" && (
              <div>
                <Label className="text-xs">Assign Course (optional)</Label>
                <select
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                >
                  <option value="">None yet</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>
            )}
            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create Account
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-royal-100/80 lg:col-span-8">
        <CardHeader><CardTitle>Staff Directory ({staff.length})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-3 pr-4">Name</th>
                <th className="py-3 pr-4">Email</th>
                <th className="py-3 pr-4">Role</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Joined</th>
                <th className="py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {staff.map((m) => (
                <tr key={`${m.id}-${m.role}`}>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar src={m.avatar_url} name={m.full_name} size="sm" />
                      <span className="font-medium text-royal-950">{m.full_name}</span>
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">{m.email}</td>
                  <td className="py-3 pr-4"><Badge variant="secondary" className="capitalize">{m.role.replace("_", " ")}</Badge></td>
                  <td className="py-3 pr-4">
                    <Badge variant={m.status === "active" ? "success" : "destructive"} className="capitalize">
                      {m.status}
                    </Badge>
                  </td>
                  <td className="py-3 pr-4 text-xs text-muted-foreground">{formatDate(m.created_at)}</td>
                  <td className="py-3 text-right">
                    <div className="inline-flex gap-1">
                      <Button variant="ghost" size="icon" title="Suspend/Restore" onClick={() => void toggleBan(m)}>
                        {m.status === "banned" || m.status === "suspended" ? (
                          <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Ban className="h-4 w-4 text-amber-600" />
                        )}
                      </Button>
                      <Button variant="ghost" size="icon" title="Soft delete" onClick={() => void softDelete(m)}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
