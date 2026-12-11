import "dotenv/config";
import { app, db } from "./context";
import { configureApp } from "./setup";
import { registerProfileRoutes } from "./routes/profile";
import { registerCompanyRoutes } from "./routes/companies";
import { registerCompanySyncRoutes } from "./routes/companySync";
import { registerJobRoutes } from "./routes/jobs";
import { registerApplicationRoutes } from "./routes/applications";
import { registerStatsRoutes } from "./routes/stats";
import { registerResumeRoutes } from "./routes/resumes";
import { registerNotificationRoutes } from "./routes/notifications";
import { registerSavedSearchRoutes } from "./routes/savedSearches";
import { registerAdminRoutes } from "./routes/admin";
import { startSelfSchedule } from "./selfSchedule";

export { app };

await configureApp();
registerProfileRoutes();
registerCompanyRoutes();
registerCompanySyncRoutes();
registerJobRoutes();
registerApplicationRoutes();
registerStatsRoutes();
registerResumeRoutes();
registerNotificationRoutes();
registerSavedSearchRoutes();
registerAdminRoutes();

if (process.env.NODE_ENV !== "test" && process.env.START_API !== "false") {
  const port = Number(process.env.API_PORT ?? 4000);
  const host = process.env.API_HOST ?? "127.0.0.1";
  if (host !== "127.0.0.1" && !process.env.API_BEARER_TOKEN)
    throw new Error(
      "Set API_BEARER_TOKEN before binding the API outside loopback.",
    );
  await app.listen({ port, host });
  startSelfSchedule(
    () =>
      db.schedulerExecution.findFirst({
        orderBy: { startedAt: "desc" },
        select: { status: true, startedAt: true },
      }),
    port,
  );
}
