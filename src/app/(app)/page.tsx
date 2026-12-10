"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import type { Job } from "../../types";
import { api } from "../../lib/api-base";

const get = (path: string) =>
  fetch(`${api}${path}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

export default function OverviewPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [saved, setSaved] = useState(0);
  const [applications, setApplications] = useState(0);
  const [reminders, setReminders] = useState<any[]>([]);
  const [hasProfile, setHasProfile] = useState(true);
  const [hasResume, setHasResume] = useState(true);
  const [telegram, setTelegram] = useState(true);
  useEffect(() => {
    void get("/api/jobs?matched=true").then((d) => setJobs(d?.jobs ?? []));
    void get("/api/jobs/saved").then((d) => setSaved(d?.jobIds?.length ?? 0));
    void get("/api/applications").then((d) => setApplications(d?.length ?? 0));
    void get("/api/reminders?days=7").then((d) => setReminders(d ?? []));
    void get("/api/profile").then((d) => setHasProfile(Boolean(d?.profile)));
    void get("/api/resumes").then((d) =>
      setHasResume(Boolean(d?.some((r: any) => r.reviewedAt))),
    );
    void get("/api/notifications").then((d) =>
      setTelegram(Boolean(d?.telegramConnected)),
    );
  }, []);
  const strong = jobs.filter((j) => (j.matchScore ?? 0) >= 80);
  const top = [...jobs]
    .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0))
    .slice(0, 5);
  const steps = [
    {
      done: hasProfile,
      label: "Add your roles, skills and cities",
      href: "/profile",
    },
    {
      done: hasResume,
      label: "Upload and review your resume",
      href: "/profile",
    },
    { done: telegram, label: "Connect Telegram for alerts", href: "/settings" },
  ];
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
      <Grid columns={{ minWidth: 180, max: 4, repeat: "fit" }} gap={3}>
        {[
          [
            "Live opportunities",
            String(jobs.length),
            "From verified company boards",
          ],
          ["Strong matches", String(strong.length), "80% match or above"],
          ["Saved roles", String(saved), "In your shortlist"],
          ["Applications", String(applications), "Tracked in this workspace"],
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
      {steps.some((s) => !s.done) && (
        <Card>
          <VStack gap={2}>
            <Heading level={4}>Finish setting up</Heading>
            {steps
              .filter((s) => !s.done)
              .map((s) => (
                <Link key={s.label} href={s.href}>
                  {s.label}
                </Link>
              ))}
          </VStack>
        </Card>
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
                  {new Date(r.followUpAt).toLocaleDateString()} · {r.job.title}{" "}
                  · {r.job.company.name}
                </Link>
              ))
            ) : (
              <Text color="secondary">Nothing due</Text>
            )}
          </VStack>
        </Card>
      </Grid>
    </VStack>
  );
}
