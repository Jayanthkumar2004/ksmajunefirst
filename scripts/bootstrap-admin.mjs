/**
 * Secure Super Admin Bootstrap Script (run once in a trusted environment).
 *
 * Usage:
 *   NEXT_PUBLIC_SUPABASE_URL=... \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   BOOTSTRAP_ADMIN_EMAIL=owner@yourdomain.com \
 *   BOOTSTRAP_ADMIN_PASSWORD='StrongRandomPassword123!' \
 *   node scripts/bootstrap-admin.mjs
 *
 * Never hardcode production credentials in source code or commit them to Git.
 */

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const fullName = process.env.BOOTSTRAP_ADMIN_FULL_NAME || "Platform Super Admin";

if (!url || !serviceRoleKey || !email || !password) {
  console.error(
    "Missing required environment variables: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  let userId = created?.user?.id;
  if (createError) {
    if (!createError.message.toLowerCase().includes("already")) {
      throw createError;
    }
    const { data: list, error: listErr } = await supabase.auth.admin.listUsers();
    if (listErr) throw listErr;
    const existing = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (!existing) throw createError;
    userId = existing.id;
    console.log(`Found existing user ${email} (${userId}). Promoting to super_admin...`);
  } else {
    console.log(`Created user ${email} (${userId}).`);
  }

  const { error: roleErr } = await supabase
    .from("user_roles")
    .upsert({ user_id: userId, role: "super_admin" }, { onConflict: "user_id,role" });
  if (roleErr) throw roleErr;

  await supabase.from("audit_logs").insert({
    actor_id: userId,
    action: "BOOTSTRAP_SUPER_ADMIN",
    entity_type: "user_roles",
    entity_id: userId,
    metadata: { email },
  });

  console.log("Super Admin bootstrap completed successfully.");
}

main().catch((err) => {
  console.error("Bootstrap failed:", err);
  process.exit(1);
});
