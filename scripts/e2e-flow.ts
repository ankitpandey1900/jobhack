import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// End-to-end check of the friend journey against a running API, using a throwaway verified user:
// profile -> resume upload -> review -> matching -> job feed -> prepared application -> tracker -> delete.
const apiUrl = process.env.JOB_HUNTER_API_URL ?? "http://127.0.0.1:4000";
const db = new PrismaClient();
const email = `e2e-${Date.now()}@example.test`;
const user = await db.user.create({
  data: {
    id: crypto.randomUUID(),
    name: "E2E Tester",
    email,
    emailVerified: true,
    role: "user",
  },
});
const results: string[] = [];
const headers = (extra: Record<string, string> = {}) => ({
  authorization: `Bearer ${process.env.API_BEARER_TOKEN}`,
  "x-authenticated-user-id": user.id,
  ...extra,
});
async function call(
  method: string,
  path: string,
  body?: unknown,
  form?: FormData,
) {
  const r = await fetch(`${apiUrl}${path}`, {
    method,
    headers: headers(form ? {} : { "content-type": "application/json" }),
    body:
      form ??
      (body === undefined
        ? method === "GET"
          ? undefined
          : "{}"
        : JSON.stringify(body)),
  });
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
}
function check(name: string, ok: boolean, detail = "") {
  results.push(
    `${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`,
  );
}

import { exportResumeDocx } from "../src/api/docxExport";

try {
  const health = await fetch(`${apiUrl}/api/health`, { headers: headers() })
    .then((r) => r.json())
    .catch(() => null);
  check("API health", Boolean(health?.ok), JSON.stringify(health));

  const p = await call("PUT", "/api/profile", {
    name: "E2E Tester",
    preferredRoles: ["Backend Engineer", "Software Engineer"],
    preferredLocations: ["Bengaluru", "Hyderabad", "Remote"],
    workModes: ["Remote", "Hybrid"],
    minExperience: 2,
    maxExperience: 6,
    skills: ["TypeScript", "Node.js", "PostgreSQL", "React", "AWS", "Python"],
  });
  check("Save profile", p.ok, String(p.status));
  const prof = await call("GET", "/api/profile");
  check(
    "Read profile back",
    prof.data?.skills?.length === 6,
    `${prof.data?.skills?.length} skills`,
  );

  const form = new FormData();
  form.append(
    "file",
    new Blob(
      [
        new Uint8Array(
          await exportResumeDocx(
            [
              "E2E Tester",
              "Backend Engineer",
              "Skills",
              "TypeScript, Node.js, PostgreSQL, React, AWS, Python",
              "Experience",
              "4 years building APIs and data pipelines in Bengaluru",
            ].join("\n"),
            [],
          ),
        ),
      ],
      {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      },
    ),
    "resume.docx",
  );
  const up = await call("POST", "/api/resumes", undefined, form);
  check(
    "Upload DOCX resume",
    up.status === 201,
    `${up.status} ${up.data?.error ?? ""}`,
  );
  const skillsFound = up.data?.fields?.skills ?? [];
  check(
    "Resume parsed skills",
    skillsFound.length > 0,
    `${skillsFound.length} found`,
  );
  const rev = await call("PUT", `/api/resumes/${up.data?.id}/review`, {
    name: "E2E Tester",
    email,
    phone: "",
    skills: ["TypeScript", "Node.js", "PostgreSQL", "React", "AWS", "Python"],
    workExperience: [],
    education: [],
    certifications: [],
    projects: [],
    achievements: [],
  });
  check("Review resume", rev.ok, String(rev.status));

  const rec = await call("POST", "/api/matches/recalculate");
  check(
    "Recalculate matches",
    rec.ok,
    `${rec.status} ${JSON.stringify(rec.data).slice(0, 120)}`,
  );

  const feed = await call("GET", "/api/jobs?matched=true&minScore=1");
  const jobs: any[] = feed.data?.jobs ?? [];
  check("Matched feed has jobs", jobs.length > 0, `${jobs.length} jobs`);
  const scored = jobs.filter((j) => j.matchScore != null);
  check(
    "Jobs carry match scores",
    scored.length > 0,
    `top ${Math.max(0, ...scored.map((j) => j.matchScore))}%`,
  );
  const strong = await call("GET", "/api/jobs?matched=true");
  check(
    "Feed at the default 70% threshold",
    (strong.data?.jobs?.length ?? 0) > 0,
    `${strong.data?.jobs?.length ?? 0} jobs`,
  );
  const all = await call("GET", "/api/jobs");
  check(
    "Unfiltered feed larger",
    (all.data?.jobs?.length ?? 0) >= jobs.length,
    `${all.data?.jobs?.length} total`,
  );

  const top = [...scored].sort((a, b) => b.matchScore - a.matchScore)[0];
  if (top) {
    check(
      "Top match title",
      true,
      `${top.title} @ ${top.company?.name} ${top.matchScore}%`,
    );
    const save = await call("POST", `/api/jobs/${top.id}/save`);
    check("Save job", save.ok, String(save.status));
    const saved = await call("GET", "/api/jobs/saved");
    check("Saved list", saved.data?.jobIds?.includes(top.id), "");
    const prep = await call("POST", `/api/jobs/${top.id}/prepare`, {
      resumeId: up.data?.id,
    });
    check(
      "Prepare application draft",
      prep.ok,
      `${prep.status} ${prep.data?.error ?? ""}`,
    );
    const st = await call("POST", "/api/applications", {
      jobId: top.id,
      status: "Applied",
    });
    check("Track application", st.ok, String(st.status));
    const apps = await call("GET", "/api/applications");
    check(
      "Tracker lists it",
      Array.isArray(apps.data) && apps.data.length > 0,
      `${apps.data?.length}`,
    );
  }

  const n = await call("GET", "/api/notifications");
  check(
    "Notification settings readable",
    n.ok && "telegramConnected" in (n.data ?? {}),
    JSON.stringify(n.data).slice(0, 100),
  );
  const link = await call("POST", "/api/notifications/telegram/link");
  check(
    "Telegram link (needs bot token)",
    link.ok,
    `${link.status} ${link.data?.error ?? ""}`,
  );
} finally {
  const del = await call("DELETE", "/api/me", { confirm: "DELETE" });
  results.push(
    `${del.ok ? "PASS" : "FAIL"}  Delete test account - ${del.status}`,
  );
  if (!del.ok) await db.user.delete({ where: { id: user.id } }).catch(() => {});
  await db.$disconnect();
  console.log(results.join("\n"));
}
