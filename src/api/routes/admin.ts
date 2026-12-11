import { z } from "zod";
import { probeWorkday, type ProbeResult } from "../../domain/workdayProbe";
import { verificationRequired } from "../../lib/verification";
import { safeEqual } from "../security";
import { app, db, requireAdmin, safeErrorMessage } from "../context";
import { recalcMatches } from "../services/matchingService";
import { notifyUserOfNewJobs } from "../services/notifyService";
import { alertSavedSearches } from "../services/savedSearchAlerts";
import { sendFollowUpReminders } from "../services/followUpReminders";

let schedulerRunning = false;
let workdayProbeRunning = false;

// Admin user list and the scheduled sync.
export function registerAdminRoutes() {
  app.get("/api/admin/users", async (_req, reply) => {
    if (!requireAdmin(reply)) return;
    return db.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        emailVerified: true,
        banned: true,
        createdAt: true,
        _count: { select: { resumes: true, applications: true } },
      },
    });
  });
  // Looks for Workday career sites from this server, whose address Workday has not blocked.
  // Results are kept in SystemSetting so the page can read them while the slow probe runs.
  app.post("/api/admin/workday-probe", async (req: any, reply) => {
    if (!requireAdmin(reply)) return;
    if (workdayProbeRunning)
      return reply.code(409).send({ error: "A probe is already running." });
    const { companies } = z
      .object({
        companies: z
          .array(
            z.object({
              name: z.string().min(1).max(100),
              tenants: z
                .array(z.string().regex(/^[a-z0-9-]{2,40}$/))
                .min(1)
                .max(4),
            }),
          )
          .min(1)
          .max(60),
      })
      .parse(req.body);
    workdayProbeRunning = true;
    const save = (value: unknown) =>
      db.systemSetting.upsert({
        where: { key: "workday-probe" },
        create: { key: "workday-probe", value: value as any },
        update: { value: value as any },
      });
    void (async () => {
      try {
        const final = await probeWorkday(companies, {
          onProgress: (r: ProbeResult) =>
            void save({ ...r, done: false }).catch(() => undefined),
        });
        await save({ ...final, done: true });
      } catch (error) {
        await save({
          hits: [],
          misses: [],
          stoppedEarly: true,
          done: true,
          error: safeErrorMessage(error),
        }).catch(() => undefined);
      } finally {
        workdayProbeRunning = false;
      }
    })();
    return reply.code(202).send({ started: companies.length });
  });
  app.get("/api/admin/workday-probe", async (_req, reply) => {
    if (!requireAdmin(reply)) return;
    const row = await db.systemSetting.findUnique({
      where: { key: "workday-probe" },
    });
    return row?.value ?? null;
  });
  app.get("/api/scheduler/runs", async (req, reply) => {
    if (!requireAdmin(reply)) return;
    return db.schedulerExecution.findMany({
      orderBy: { startedAt: "desc" },
      take: 30,
      select: {
        id: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        companiesProcessed: true,
        successfulCompanies: true,
        failedCompanies: true,
        jobsDiscovered: true,
        jobsInserted: true,
        jobsUpdated: true,
        duplicatesIgnored: true,
        invalidJobs: true,
        notificationsSent: true,
        details: true,
        error: true,
      },
    });
  });
  app.post("/api/scheduler/run", async (req, reply) => {
    const token = process.env.JOB_HUNTER_API_TOKEN;
    if (
      !token ||
      !safeEqual(req.headers.authorization ?? "", `Bearer ${token}`)
    )
      return reply.code(401).send({ error: "Unauthorized" });
    if (schedulerRunning)
      return reply
        .code(409)
        .send({ error: "A scheduled sync is already running." });
    schedulerRunning = true;
    let schedulerExecutionId: string | undefined;
    // Runs in the background by default: a full sync takes minutes, longer than a host's request timeout.
    const run = async (): Promise<{ status: number; payload: unknown }> => {
      try {
        await db.schedulerExecution.updateMany({
          where: {
            status: "running",
            startedAt: { lt: new Date(Date.now() - 15 * 60 * 1000) },
          },
          data: {
            status: "failed",
            finishedAt: new Date(),
            error:
              "Marked failed after exceeding the 15 minute scheduler lock timeout.",
          },
        });
        try {
          const execution = await db.schedulerExecution.create({
            data: { status: "running" },
            select: { id: true },
          });
          schedulerExecutionId = execution.id;
        } catch (error) {
          if ((error as { code?: string }).code === "P2002")
            return {
              status: 409,
              payload: { error: "A scheduled sync is already running." },
            };
          throw error;
        }
        const port = Number(process.env.API_PORT ?? 4000);
        const companies = await db.company.findMany({
          where: {
            active: true,
            isProductCompany: true,
            classificationVerified: true,
            verificationStatus: "Verified",
            source: { is: { active: true } },
          },
          select: { id: true, name: true },
        });
        const results: any[] = [];
        const newlyInsertedJobIds: string[] = [];
        const internalHeaders = process.env.API_BEARER_TOKEN
          ? { authorization: `Bearer ${process.env.API_BEARER_TOKEN}` }
          : undefined;
        let nextCompany = 0;
        const syncWorker = async () => {
          while (nextCompany < companies.length) {
            const company = companies[nextCompany++];
            // Retry database or network blips twice; an interrupted board would otherwise wait a whole hour.
            for (let attempt = 0; ; attempt++) {
              try {
                const r = await fetch(
                  `http://127.0.0.1:${port}/api/companies/${company.id}/sync`,
                  {
                    method: "POST",
                    headers: {
                      ...(internalHeaders ?? {}),
                      "content-type": "application/json",
                    },
                    body: "{}",
                  },
                );
                const body = await r.json();
                if (r.status >= 500 && attempt < 2) {
                  await new Promise((resolve) => setTimeout(resolve, 3000));
                  continue;
                }
                if (r.ok && Array.isArray(body.insertedJobIds))
                  newlyInsertedJobIds.push(...body.insertedJobIds);
                results.push({ company: company.name, status: r.status, body });
              } catch (e) {
                if (attempt < 2) {
                  await new Promise((resolve) => setTimeout(resolve, 3000));
                  continue;
                }
                results.push({
                  company: company.name,
                  error: safeErrorMessage(e),
                });
              }
              break;
            }
          }
        };
        // shortcut: eight boards at a time, raise once the database pool allows more.
        await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(syncWorker));
        const users = await db.user.findMany({
          where: {
            ...(verificationRequired ? { emailVerified: true } : {}),
            banned: false,
          },
          select: { id: true },
        });
        for (let i = 0; i < users.length; i += 2)
          await Promise.all(
            users
              .slice(i, i + 2)
              .map((user) =>
                recalcMatches(user.id).catch((error) =>
                  app.log.error(
                    { error: safeErrorMessage(error) },
                    "Match refresh failed",
                  ),
                ),
              ),
          );
        let notifications = { sent: 0 };
        for (const user of users) {
          notifications.sent += await notifyUserOfNewJobs(
            user.id,
            newlyInsertedJobIds,
          );
          notifications.sent += await sendFollowUpReminders(user.id).catch(
            () => 0,
          );
          // One person's failed alert must not stop the others.
          notifications.sent += await alertSavedSearches(
            user.id,
            newlyInsertedJobIds,
          ).catch((error) => {
            app.log.error(
              { error: safeErrorMessage(error) },
              "Saved search alert failed",
            );
            return 0;
          });
        }
        const hasSyncFailure = results.some(
          (result: any) => result.error || result.status !== 200,
        );
        const runMetrics = results.reduce(
          (totals: any, result: any) => {
            const body = result.body;
            if (result.status === 200) totals.successfulCompanies += 1;
            else totals.failedCompanies += 1;
            totals.jobsDiscovered += body?.jobsDiscovered ?? 0;
            totals.jobsInserted += body?.jobsInserted ?? 0;
            totals.jobsUpdated += body?.jobsUpdated ?? 0;
            totals.duplicatesIgnored += body?.duplicatesIgnored ?? 0;
            totals.invalidJobs += body?.invalidJobs ?? 0;
            return totals;
          },
          {
            successfulCompanies: 0,
            failedCompanies: 0,
            jobsDiscovered: 0,
            jobsInserted: 0,
            jobsUpdated: 0,
            duplicatesIgnored: 0,
            invalidJobs: 0,
          },
        );
        const executionStatus = hasSyncFailure
          ? runMetrics.successfulCompanies > 0
            ? "partial"
            : "failed"
          : "succeeded";
        await db.schedulerExecution.update({
          where: { id: schedulerExecutionId! },
          data: {
            status: executionStatus,
            finishedAt: new Date(),
            companiesProcessed: results.length,
            ...runMetrics,
            notificationsSent: notifications.sent,
            details: results as any,
          },
        });
        return {
          status: hasSyncFailure ? 502 : 200,
          payload: {
            executionId: schedulerExecutionId,
            companies: results.length,
            results,
            newlyDiscoveredJobs: newlyInsertedJobIds.length,
            notifications,
          },
        };
      } catch (error) {
        if (schedulerExecutionId) {
          await db.schedulerExecution
            .update({
              where: { id: schedulerExecutionId },
              data: {
                status: "failed",
                finishedAt: new Date(),
                error: safeErrorMessage(error).slice(0, 2000),
              },
            })
            .catch(() => undefined);
        }
        throw error;
      } finally {
        schedulerRunning = false;
      }
    };
    if ((req.query as any)?.wait === "true") {
      const out = await run();
      return reply.code(out.status).send(out.payload);
    }
    void run().catch((error) =>
      app.log.error(
        { error: safeErrorMessage(error) },
        "Scheduled sync failed",
      ),
    );
    return reply.code(202).send({ started: true });
  });
}
