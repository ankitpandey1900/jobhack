"use client";
import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { api } from "../../../lib/api-base";

export default function ApplicationsPage() {
  const [applicationRows, setApplicationRows] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [notice, setNotice] = useState("");
  const loadApplications = () =>
    fetch(`${api}/api/applications`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setApplicationRows)
      .catch(() => {});
  useEffect(() => {
    void loadApplications();
    fetch(`${api}/api/reminders?days=7`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setReminders)
      .catch(() => {});
  }, []);
  async function updateStatus(job: { id: string }, status: string) {
    const r = await fetch(`${api}/api/applications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id, status }),
    }).catch(() => null);
    setNotice(
      r?.ok ? `Status updated to ${status}.` : "The status was not updated.",
    );
    if (r?.ok) void loadApplications();
  }
  return (
    <VStack gap={4}>
      <Heading level={1}>Applications</Heading>
      {notice && <p className="notice">{notice}</p>}
      <section className="company-panel" id="applications">
        <Heading level={3}>Application tracker</Heading>
        <Text type="supporting" color="secondary">
          You apply on the official company site. Update the stage here after
          each step.
        </Text>
        {reminders.length > 0 && (
          <Card padding={3}>
            <VStack gap={2}>
              <Heading level={4}>Follow-ups due in 7 days</Heading>
              {reminders.map((reminder) => (
                <a key={reminder.id} href={`/applications/${reminder.id}`}>
                  {new Date(reminder.followUpAt).toLocaleDateString()} ·{" "}
                  {reminder.job.title} · {reminder.job.company.name}
                </a>
              ))}
            </VStack>
          </Card>
        )}
        {applicationRows.length ? (
          applicationRows.map((a) => (
            <HStack key={a.id} hAlign="between" wrap="wrap">
              <VStack gap={1}>
                <a href={`/applications/${a.id}`}>
                  <Text type="label">
                    {a.job.title} · {a.job.company.name}
                  </Text>
                </a>
                <Text type="supporting" color="secondary">
                  Updated {new Date(a.updatedAt).toLocaleDateString()}
                </Text>
              </VStack>
              <Selector
                label={`Status for ${a.job.title}`}
                isLabelHidden
                size="sm"
                value={a.status}
                onChange={(value) => value && void updateStatus(a.job, value)}
                options={[
                  "Discovered",
                  "Saved",
                  "Shortlisted",
                  "Application prepared",
                  "Applied",
                  "Assessment",
                  "Interview",
                  "Offer",
                  "Rejected",
                  "Withdrawn",
                ]}
              />
            </HStack>
          ))
        ) : (
          <Text color="secondary">
            No tracked applications yet. Shortlist a role from the feed.
          </Text>
        )}
      </section>
    </VStack>
  );
}
