/**
 * Development-only Demo Users & Enrollments Seeder.
 * Creates:
 *   - 1 Super Admin
 *   - 2 Admins
 *   - 5 Instructors
 *   - 3 Mentors
 *   - 30 Demo Students (enrolled in Foundation Core Track + sample points & streaks)
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY and DEMO_SEED_PASSWORD (never hardcoded).
 * Refuse to run if NODE_ENV === 'production' unless ALLOW_DEMO_SEED=true.
 */

import { createClient } from "@supabase/supabase-js";

if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
  console.error("Refusing to seed demo users in production.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const demoPassword = process.env.DEMO_SEED_PASSWORD;

if (!url || !serviceRoleKey || !demoPassword) {
  console.error(
    "Missing required env vars: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DEMO_SEED_PASSWORD",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const FOUNDATION_COURSE_ID = "33333333-3333-3333-3333-333333333301";
const JUNE_BATCH_ID = "66666666-6666-6666-6666-666666666601";

async function ensureUser(email, fullName, role) {
  const { data: created, error } = await supabase.auth.admin.createUser({
    email,
    password: demoPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  let userId = created?.user?.id;
  if (error) {
    const { data: list } = await supabase.auth.admin.listUsers({ perPage: 200 });
    const existing = list?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (!existing) throw error;
    userId = existing.id;
  }

  await supabase
    .from("user_roles")
    .upsert({ user_id: userId, role }, { onConflict: "user_id,role" });

  return userId;
}

async function main() {
  console.log("Seeding demo staff accounts...");
  await ensureUser("superadmin@demo.ks-ma-june-first.local", "Dr. Kavitha Rao (Demo)", "super_admin");
  await ensureUser("admin1@demo.ks-ma-june-first.local", "Arjun Menon (Demo Admin)", "admin");
  await ensureUser("admin2@demo.ks-ma-june-first.local", "Priya Nair (Demo Admin)", "admin");

  for (let i = 1; i <= 5; i++) {
    const uid = await ensureUser(
      `instructor${i}@demo.ks-ma-june-first.local`,
      `Instructor ${i} (Demo)`,
      "instructor",
    );
    await supabase.from("instructor_assignments").upsert(
      { instructor_id: uid, course_id: FOUNDATION_COURSE_ID, batch_id: JUNE_BATCH_ID, is_primary: i === 1 },
      { onConflict: "instructor_id,course_id,batch_id" },
    );
  }

  const mentorIds = [];
  for (let i = 1; i <= 3; i++) {
    const uid = await ensureUser(
      `mentor${i}@demo.ks-ma-june-first.local`,
      `Mentor ${i} (Demo)`,
      "mentor",
    );
    mentorIds.push(uid);
  }

  console.log("Seeding 30 demo students...");
  const names = [
    "Aarav Sharma", "Diya Patel", "Vikram Reddy", "Ananya Iyer", "Rohan Verma",
    "Sneha Kulkarni", "Karthik Raj", "Meera Krishnan", "Siddharth Joshi", "Neha Gupta",
    "Aditya Rao", "Pooja Singh", "Pranav Nair", "Ishita Das", "Harsh Malhotra",
    "Lakshmi Subramanian", "Nikhil Bansal", "Divya Menon", "Rahul Chatterjee", "Tanvi Deshmukh",
    "Akash Tiwari", "Shruti Kapoor", "Manish Yadav", "Bhavna Jain", "Varun Pillai",
    "Riya Sen", "Deepak Mishra", "Swati Agarwal", "Gaurav Bhatt", "Kavya Ramesh",
  ];

  for (let i = 0; i < names.length; i++) {
    const email = `student${i + 1}@demo.ks-ma-june-first.local`;
    const uid = await ensureUser(email, `${names[i]} (Demo)`, "student");

    await supabase.from("student_enrollments").upsert(
      { student_id: uid, course_id: FOUNDATION_COURSE_ID, batch_id: JUNE_BATCH_ID, status: "active" },
      { onConflict: "student_id,course_id" },
    );

    const mentorId = mentorIds[i % mentorIds.length];
    if (mentorId) {
      await supabase.from("mentor_assignments").upsert(
        { mentor_id: mentorId, student_id: uid, batch_id: JUNE_BATCH_ID },
        { onConflict: "mentor_id,student_id" },
      );
    }

    await supabase.from("point_transactions").upsert(
      {
        student_id: uid,
        event_type: "practice_completion",
        points: 120 + (i * 15) % 250,
        idempotency_key: `demo-seed-pts:${uid}`,
        description: "Demo seed activity points",
      },
      { onConflict: "idempotency_key" },
    );

    await supabase.from("student_streaks").upsert(
      {
        student_id: uid,
        current_streak: (i % 14) + 1,
        longest_streak: (i % 21) + 5,
        last_activity_date: new Date().toISOString().slice(0, 10),
      },
      { onConflict: "student_id" },
    );
  }

  console.log("Demo seed completed (41 demo users created/verified).");
}

main().catch((err) => {
  console.error("Demo seeding failed:", err);
  process.exit(1);
});
