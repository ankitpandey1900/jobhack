"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import type { Job } from "../../types";
import { api } from "../../lib/api-base";

const get = (path: string) =>
  fetch(`${api}${path}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

export default function OverviewPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [matchedTotal, setMatchedTotal] = useState(0);
  const [saved, setSaved] = useState(0);
  const [applications, setApplications] = useState(0);
  const [reminders, setReminders] = useState<any[]>([]);
  const [hasProfile, setHasProfile] = useState(true);
  const [hasResume, setHasResume] = useState(true);
  const [telegram, setTelegram] = useState(true);
  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState<any>(null);
  useEffect(() => {
    void get("/api/jobs?matched=true").then((d) => {
      // Only ranked results count; the unranked fallback is just the latest openings.
      setJobs(d?.ranked ? d.jobs : []);
      setMatchedTotal(d?.ranked ? (d.total ?? d.jobs.length) : 0);
    });
    void get("/api/stats").then(setStats);
    void get("/api/jobs/saved").then((d) => setSaved(d?.jobIds?.length ?? 0));
    void get("/api/applications").then((d) => setApplications(d?.length ?? 0));
    void get("/api/reminders?days=7").then((d) => setReminders(d ?? []));
    void Promise.all([
      get("/api/profile").then((d) =>
        setHasProfile(Boolean(d?.profile?.preferredRoles?.length)),
      ),
      get("/api/resumes").then((d) =>
        setHasResume(Boolean(d?.some((r: any) => r.reviewedAt))),
      ),
      get("/api/notifications").then((d) =>
        setTelegram(Boolean(d?.telegramConnected)),
      ),
    ]).then(() => setReady(true));
  }, []);
  const strong = jobs.filter((j) => (j.matchScore ?? 0) >= 80);
  const top = [...jobs]
    .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0))
    .slice(0, 5);
  const steps = [
    {
      done: hasResume,
      label: "Add your resume",
      hint: "Upload a PDF or DOCX. We read your skills for you.",
      action: "Add resume",
      href: "/profile#resume",
    },
    {
      done: hasProfile,
      label: "Choose your roles and cities",
      hint: "Tell us what you are looking for and where.",
      action: "Set preferences",
      href: "/profile#profile",
    },
    {
      done: telegram,
      label: "Connect Telegram (optional)",
      hint: "Get a message when a strong match appears.",
      action: "Connect",
      href: "/settings",
    },
  ];
  const setupDone = hasResume && hasProfile;
  return (
    <VStack gap={5}>
      <VStack gap={1}>
        <Text type="supporting" color="secondary">
          {new Intl.DateTimeFormat("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          }).format(new Date())}
        </Text>
        <Heading level={1}>Overview</Heading>
      </VStack>
      {!ready && (
        <Card>
          <VStack gap={3} role="status" aria-label="Loading your setup">
            <Skeleton width="30%" height={22} />
            <Skeleton width="80%" height={14} index={1} />
            <Skeleton width="100%" height={44} index={2} />
            <Skeleton width="100%" height={44} index={3} />
          </VStack>
        </Card>
      )}
      {ready && !setupDone && (
        <section className="company-panel">
          <VStack gap={1}>
            <Heading level={3}>Get started</Heading>
            <Text color="secondary">
              JobHack finds tech jobs in India, ranks them against your resume
              and tells you on Telegram when a strong match appears. Set it up
              in three steps.
            </Text>
          </VStack>
          {steps.map((step, index) => (
            <HStack
              key={step.label}
              className={`step${step.done ? " done" : ""}`}
              gap={3}
              vAlign="center"
            >
              <HStack className="step-num" hAlign="center" vAlign="center">
                <Text type="label">{index + 1}</Text>
              </HStack>
              <VStack gap={0} className="step-text">
                <Text type="label">{step.label}</Text>
                <Text type="supporting" color="secondary">
                  {step.hint}
                </Text>
              </VStack>
              {step.done ? (
                <Text type="supporting" color="secondary">
                  Done
                </Text>
              ) : (
                <Link href={step.href} className="apply">
                  {step.action}
                </Link>
              )}
            </HStack>
          ))}
        </section>
      )}
      {ready && setupDone && (
        <>
          <Grid columns={{ minWidth: 180, max: 4, repeat: "fit" }} gap={3}>
            {[
              ["Matched jobs", String(matchedTotal), "Ranked for your profile"],
              ["Strong matches", String(strong.length), "80% match or above"],
              ["Saved roles", String(saved), "In your shortlist"],
              [
                "Applications",
                String(applications),
                "Tracked in this workspace",
              ],
            ].map(([label, value, detail]) => (
              <Card key={label}>
                <VStack gap={2}>
                  <Text type="supporting" color="secondary">
                    {label}
                  </Text>
                  <Heading level={2}>{value}</Heading>
                  <Text type="supporting" color="secondary">
                    {detail}
                  </Text>
                </VStack>
              </Card>
            ))}
          </Grid>
          {stats && (
            <Grid columns={{ minWidth: 320, max: 2, repeat: "fit" }} gap={3}>
              <Card>
                <VStack gap={3}>
                  <VStack gap={0}>
                    <Heading level={4}>New openings</Heading>
                    <Text type="supporting" color="secondary">
                      {stats.openJobs.toLocaleString("en-IN")} open roles at{" "}
                      {stats.companies} companies
                    </Text>
                  </VStack>
                  <HStack gap={6}>
                    <VStack gap={0}>
                      <Heading level={2}>
                        {(stats.newPerDay.at(-1)?.count ?? 0).toLocaleString(
                          "en-IN",
                        )}
                      </Heading>
                      <Text type="supporting" color="secondary">
                        Added today
                      </Text>
                    </VStack>
                    <VStack gap={0}>
                      <Heading level={2}>
                        {stats.newPerDay
                          .slice(-7)
                          .reduce((n: number, d: any) => n + d.count, 0)
                          .toLocaleString("en-IN")}
                      </Heading>
                      <Text type="supporting" color="secondary">
                        Added in the last 7 days
                      </Text>
                    </VStack>
                  </HStack>
                </VStack>
              </Card>
              <Card>
                <VStack gap={3}>
                  <Heading level={4}>Your matches by strength</Heading>
                  {stats.scoreBands.map((b: any) => (
                    <VStack key={b.label} gap={1}>
                      <HStack hAlign="between">
                        <Text type="supporting">{b.label}</Text>
                        <Text type="supporting" color="secondary">
                          {b.count}
                        </Text>
                      </HStack>
                      <ProgressBar
                        isLabelHidden
                        label={b.label}
                        value={b.count}
                        max={Math.max(
                          1,
                          ...stats.scoreBands.map((x: any) => x.count),
                        )}
                      />
                    </VStack>
                  ))}
                </VStack>
              </Card>
              <Card>
                <VStack gap={3}>
                  <Heading level={4}>Companies hiring for you</Heading>
                  {stats.topCompanies.length ? (
                    stats.topCompanies.map((c: any) => (
                      <VStack key={c.name} gap={1}>
                        <HStack hAlign="between">
                          <Text type="supporting">{c.name}</Text>
                          <Text type="supporting" color="secondary">
                            {c.count}
                          </Text>
                        </HStack>
                        <ProgressBar
                          isLabelHidden
                          variant="neutral"
                          label={c.name}
                          value={c.count}
                          max={stats.topCompanies[0].count}
                        />
                      </VStack>
                    ))
                  ) : (
                    <Text color="secondary">No matches yet</Text>
                  )}
                </VStack>
              </Card>
              <Card>
                <VStack gap={3}>
                  <Heading level={4}>Application pipeline</Heading>
                  {stats.pipeline.length ? (
                    stats.pipeline.map((p: any) => (
                      <VStack key={p.status} gap={1}>
                        <HStack hAlign="between">
                          <Text type="supporting">{p.status}</Text>
                          <Text type="supporting" color="secondary">
                            {p.count}
                          </Text>
                        </HStack>
                        <ProgressBar
                          isLabelHidden
                          variant="neutral"
                          label={p.status}
                          value={p.count}
                          max={Math.max(
                            ...stats.pipeline.map((x: any) => x.count),
                          )}
                        />
                      </VStack>
                    ))
                  ) : (
                    <Text color="secondary">
                      Track a job from the Jobs page to see your pipeline
                    </Text>
                  )}
                </VStack>
              </Card>
            </Grid>
          )}
          <Grid columns={{ minWidth: 320, max: 2, repeat: "fit" }} gap={3}>
            <Card>
              <VStack gap={2}>
                <HStack hAlign="between" vAlign="center">
                  <Heading level={4}>Top matches</Heading>
                  <Link href="/jobs">View all</Link>
                </HStack>
                {top.length ? (
                  top.map((job) => (
                    <HStack key={job.id} hAlign="between" vAlign="center">
                      <VStack gap={0}>
                        <Text type="label">{job.title}</Text>
                        <Text type="supporting" color="secondary">
                          {job.company.name}
                        </Text>
                      </VStack>
                      <Text type="label">
                        {job.matchScore == null ? "—" : `${job.matchScore}%`}
                      </Text>
                    </HStack>
                  ))
                ) : (
                  <Text color="secondary">
                    No postings yet. They appear after the next sync.
                  </Text>
                )}
              </VStack>
            </Card>
            <Card>
              <VStack gap={2}>
                <HStack hAlign="between" vAlign="center">
                  <Heading level={4}>Follow-ups due in 7 days</Heading>
                  <Link href="/applications">Tracker</Link>
                </HStack>
                {reminders.length ? (
                  reminders.map((r) => (
                    <Link key={r.id} href={`/applications/${r.id}`}>
                      {new Date(r.followUpAt).toLocaleDateString()} ·{" "}
                      {r.job.title} · {r.job.company.name}
                    </Link>
                  ))
                ) : (
                  <Text color="secondary">Nothing due</Text>
                )}
              </VStack>
            </Card>
          </Grid>
        </>
      )}
    </VStack>
  );
}
