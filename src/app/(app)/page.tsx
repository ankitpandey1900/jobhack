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
import type { Job } from "../../types";
import { api } from "../../lib/api-base";

const get = (path: string) =>
  fetch(`${api}${path}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

// Smooth area chart: a monotone cubic curve through the daily counts.
function Curve({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = 100 / (data.length - 1);
  const pts = data.map(
    (d, i) => [i * step, 30 - (d.value / max) * 26] as const,
  );
  // Monotone tangents keep the curve from dipping below zero between points.
  const slope = pts.map((p, i) =>
    i === 0 || i === pts.length - 1
      ? 0
      : (pts[i + 1][1] - pts[i - 1][1]) / (pts[i + 1][0] - pts[i - 1][0]),
  );
  let line = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const dx = (x1 - x0) / 3;
    line += ` C${x0 + dx},${Math.min(30, y0 + slope[i] * dx)} ${x1 - dx},${Math.min(30, y1 - slope[i + 1] * dx)} ${x1},${y1}`;
  }
  return (
    <VStack gap={1}>
      <svg
        viewBox="0 0 100 32"
        preserveAspectRatio="none"
        role="img"
        aria-label="New jobs per day"
        className="curve"
      >
        <path d={`${line} L100,30 L0,30 Z`} className="curve-area" />
        <path d={line} className="curve-line" />
        <line x1="0" y1="30" x2="100" y2="30" className="curve-base" />
        {data.map((d, i) => (
          <rect
            key={i}
            x={i * step - step / 2}
            y="0"
            width={step}
            height="32"
            fill="transparent"
          >
            <title>{`${d.label}: ${d.value} new`}</title>
          </rect>
        ))}
      </svg>
      <HStack hAlign="between">
        <Text type="supporting" color="secondary">
          14 days ago
        </Text>
        <Text type="supporting" color="secondary">
          Today
        </Text>
      </HStack>
    </VStack>
  );
}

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
        <Text color="secondary" role="status">
          Loading your setup…
        </Text>
      )}
      {ready && !setupDone && (
        <section className="company-panel">
          <VStack gap={1}>
            <Heading level={3}>Get started</Heading>
            <Text color="secondary">
              JobHack finds product-company jobs in India, ranks them against
              your resume and tells you on Telegram when a strong match appears.
              Set it up in three steps.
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
                    <Heading level={4}>New jobs, last 14 days</Heading>
                    <Text type="supporting" color="secondary">
                      {stats.openJobs.toLocaleString("en-IN")} open roles at{" "}
                      {stats.companies} companies
                    </Text>
                  </VStack>
                  <Curve
                    data={stats.newPerDay.map((d: any) => ({
                      label: d.day.slice(8),
                      value: d.count,
                    }))}
                  />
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
