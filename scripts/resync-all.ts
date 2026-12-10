import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Re-runs the normal board sync for every live company (also refreshes stored job skills).
const apiUrl = process.env.JOB_HUNTER_API_URL ?? "http://127.0.0.1:4000";
const db = new PrismaClient();
const admin = await db.user.findFirstOrThrow({ where: { role: "admin", emailVerified: true }, select: { id: true } });
const companies = await db.company.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
await db.$disconnect();
let ok = 0;
for (const c of companies) {
  let note = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(`${apiUrl}/api/companies/${c.id}/sync`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.API_BEARER_TOKEN}`, "x-authenticated-user-id": admin.id },
        body: "{}",
      });
      if (r.ok) { ok++; note = "ok"; break; }
      note = `HTTP ${r.status}`;
      if (r.status < 500 && r.status !== 409) break;
    } catch (e) { note = String(e).slice(0, 60); }
    await new Promise((res) => setTimeout(res, 4000 * (attempt + 1)));
  }
  console.log(`${c.name}: ${note}`);
}
console.log(`${ok}/${companies.length} synced`);
