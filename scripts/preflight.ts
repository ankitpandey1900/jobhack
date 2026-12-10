import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Run against the production environment (`npm run preflight`) before inviting anyone.
// Prints which checks pass; never prints a secret value.
const env = process.env;
const rows: string[] = [];
let failed = 0;
const add = (level: "PASS" | "WARN" | "FAIL", name: string, note = "") => {
  if (level === "FAIL") failed++;
  rows.push(`${level}  ${name}${note ? ` - ${note}` : ""}`);
};
const set = (k: string) => Boolean(env[k]?.trim());
const strong = (k: string) => (env[k]?.length ?? 0) >= 32;
const https = (k: string) => /^https:\/\//.test(env[k] ?? "");
const notLocal = (k: string) => !/localhost|127\.0\.0\.1/.test(env[k] ?? "");

for (const k of [
  "DATABASE_URL",
  "DIRECT_URL",
  "BETTER_AUTH_SECRET",
  "API_BEARER_TOKEN",
  "INITIAL_ADMIN_EMAIL",
])
  add(set(k) ? "PASS" : "FAIL", `${k} is set`);
for (const k of [
  "BETTER_AUTH_SECRET",
  "API_BEARER_TOKEN",
  "JOB_HUNTER_API_TOKEN",
])
  if (set(k))
    add(strong(k) ? "PASS" : "FAIL", `${k} is at least 32 characters`);
add(
  set("JOB_HUNTER_API_TOKEN") ? "PASS" : "FAIL",
  "JOB_HUNTER_API_TOKEN is set",
  "the hourly sync cannot authenticate without it",
);
add(
  https("APP_BASE_URL") && notLocal("APP_BASE_URL") ? "PASS" : "FAIL",
  "APP_BASE_URL is a public https address",
);
add(
  https("WEB_ORIGIN") && notLocal("WEB_ORIGIN") ? "PASS" : "FAIL",
  "WEB_ORIGIN is a public https address",
  "must equal the web app origin",
);
add(
  notLocal("API_INTERNAL_URL") && set("API_INTERNAL_URL") ? "PASS" : "FAIL",
  "API_INTERNAL_URL points at the hosted API",
);
const verifying = env.REQUIRE_EMAIL_VERIFICATION !== "false";
if (verifying) {
  add(
    /onboarding@resend\.dev/.test(env.AUTH_EMAIL_FROM ?? "") ? "FAIL" : "PASS",
    "Email sender can reach your users",
    "resend.dev only delivers to the account owner; set REQUIRE_EMAIL_VERIFICATION=false if you have no verified domain",
  );
} else {
  add(
    "PASS",
    "Email verification is off",
    "people sign in right after registering; password reset by email will not work",
  );
}
add(
  set("TELEGRAM_BOT_TOKEN") ? "PASS" : "WARN",
  "Telegram bot token is set",
  "alerts are off without it",
);
add(
  set("GROQ_API_KEY") ? "PASS" : "WARN",
  "Groq key is set",
  "AI resume suggestions are off without it",
);
add(
  env.RESUME_STORAGE_DIR?.startsWith("/data") ||
    env.RESUME_STORAGE_DIR?.startsWith("/mnt")
    ? "PASS"
    : "WARN",
  "Resumes go to a mounted volume",
  `RESUME_STORAGE_DIR=${env.RESUME_STORAGE_DIR ?? "(default)"}; a container disk is erased on every deploy`,
);
add(env.NODE_ENV === "production" ? "PASS" : "WARN", "NODE_ENV is production");

const db = new PrismaClient();
try {
  const [users, companies, jobs, admin] = await Promise.all([
    db.user.count(),
    db.company.count({ where: { active: true } }),
    db.job.count({ where: { isOpen: true } }),
    env.INITIAL_ADMIN_EMAIL
      ? db.user.findFirst({
          where: { email: env.INITIAL_ADMIN_EMAIL, role: "admin" },
        })
      : null,
  ]);
  add(
    "PASS",
    "Database reachable",
    `${users} users, ${companies} live companies, ${jobs} open jobs`,
  );
  add(
    companies >= 10 ? "PASS" : "FAIL",
    "At least 10 live companies",
    `${companies}`,
  );
  add(
    admin ? "PASS" : "WARN",
    "Admin account exists",
    "sign up with INITIAL_ADMIN_EMAIL first",
  );
} catch {
  add("FAIL", "Database reachable");
} finally {
  await db.$disconnect();
}
console.log(rows.join("\n"));
console.log(
  failed
    ? `\n${failed} blocking problem(s). Fix them before inviting users.`
    : "\nNo blocking problems.",
);
process.exit(failed ? 1 : 0);
