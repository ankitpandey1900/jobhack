"use client";
import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { api } from "../../../lib/api-base";
import { CompanyLogo } from "../../../components/CompanyLogo";

const STATUSES = [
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
];

// Each column groups related statuses. Dropping a card sets the first one;
// the exact status stays visible on the card and can be changed there.
const COLUMNS = [
  {
    key: "todo",
    title: "To apply",
    drop: "Shortlisted",
    statuses: ["Discovered", "Saved", "Shortlisted", "Application prepared"],
  },
  { key: "applied", title: "Applied", drop: "Applied", statuses: ["Applied"] },
  {
    key: "interview",
    title: "Interviewing",
    drop: "Interview",
    statuses: ["Assessment", "Interview"],
  },
  { key: "offer", title: "Offer", drop: "Offer", statuses: ["Offer"] },
  {
    key: "closed",
    title: "Closed",
    drop: "Rejected",
    statuses: ["Rejected", "Withdrawn"],
  },
];

export default function ApplicationsPage() {
  const [applicationRows, setApplicationRows] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [reminders, setReminders] = useState<any[]>([]);
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<"board" | "list">("board");
  const [dragId, setDragId] = useState("");
  const [overKey, setOverKey] = useState("");
  const loadApplications = () =>
    fetch(`${api}/api/applications`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setApplicationRows)
      .catch(() => {})
      .finally(() => setLoaded(true));
  useEffect(() => {
    void loadApplications();
    fetch(`${api}/api/reminders?days=7`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setReminders)
      .catch(() => {});
  }, []);
  async function updateStatus(row: any, status: string) {
    if (row.status === status) return;
    // Move the card right away; put it back if the server refuses.
    setApplicationRows((rows) =>
      rows.map((x) => (x.id === row.id ? { ...x, status } : x)),
    );
    const r = await fetch(`${api}/api/applications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: row.job.id, status }),
    }).catch(() => null);
    setNotice(r?.ok ? `Moved to ${status}.` : "The status was not updated.");
    if (!r?.ok) void loadApplications();
  }
  const statusPicker = (a: any) => (
    <Selector
      label={`Status for ${a.job.title}`}
      isLabelHidden
      size="sm"
      value={a.status}
      onChange={(value) => value && void updateStatus(a, value)}
      options={STATUSES}
    />
  );

  return (
    <VStack gap={4}>
      <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
        <VStack gap={1}>
          <Heading level={1}>Applications</Heading>
          <Text color="secondary">
            You apply on the official company site. Move each card forward after
            every step.
          </Text>
        </VStack>
        <SegmentedControl
          label="View"
          value={view}
          onChange={(value) => setView(value as "board" | "list")}
        >
          <SegmentedControlItem value="board" label="Board" />
          <SegmentedControlItem value="list" label="List" />
        </SegmentedControl>
      </HStack>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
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

      {!loaded && (
        <HStack gap={3} role="status" aria-label="Loading applications">
          {[0, 1, 2].map((i) => (
            <Card key={i}>
              <VStack gap={2}>
                <Skeleton width={120} height={16} index={i} />
                <Skeleton width="100%" height={72} index={i} />
                <Skeleton width="100%" height={72} index={i} />
              </VStack>
            </Card>
          ))}
        </HStack>
      )}

      {loaded && !applicationRows.length && (
        <Card>
          <VStack gap={2}>
            <Heading level={4}>Nothing tracked yet</Heading>
            <Text color="secondary">
              Open a job on the Jobs page and choose Add to tracker. It shows up
              here, and you can drag it through each stage.
            </Text>
          </VStack>
        </Card>
      )}

      {applicationRows.length > 0 && view === "board" && (
        <section className="board" aria-label="Application board">
          {COLUMNS.map((col) => {
            const cards = applicationRows.filter((a) =>
              col.statuses.includes(a.status),
            );
            return (
              <section
                key={col.key}
                className={`column${overKey === col.key ? " over" : ""}`}
                aria-label={col.title}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverKey(col.key);
                }}
                onDragLeave={() => setOverKey("")}
                onDrop={(e) => {
                  e.preventDefault();
                  setOverKey("");
                  const row = applicationRows.find((a) => a.id === dragId);
                  setDragId("");
                  if (row && !col.statuses.includes(row.status))
                    void updateStatus(row, col.drop);
                }}
              >
                <HStack hAlign="between" vAlign="center">
                  <Text type="label">{col.title}</Text>
                  <Text type="supporting" color="secondary">
                    {cards.length}
                  </Text>
                </HStack>
                {cards.map((a) => (
                  <article
                    key={a.id}
                    className={`kcard${dragId === a.id ? " dragging" : ""}`}
                    draggable
                    onDragStart={() => setDragId(a.id)}
                    onDragEnd={() => {
                      setDragId("");
                      setOverKey("");
                    }}
                  >
                    <VStack gap={1}>
                      <HStack gap={2} vAlign="center">
                        <CompanyLogo
                          name={a.job.company.name}
                          website={a.job.company.website}
                          size={24}
                        />
                        <Text type="supporting" color="secondary">
                          {a.job.company.name}
                        </Text>
                      </HStack>
                      <a
                        className="kcard-title"
                        href={`/applications/${a.id}`}
                        draggable={false}
                      >
                        {a.job.title}
                      </a>
                      <Text type="supporting" color="secondary">
                        {a.status} ·{" "}
                        {new Date(a.updatedAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                        })}
                      </Text>
                      {a.followUpAt && (
                        <Text type="supporting" color="secondary">
                          Follow up{" "}
                          {new Date(a.followUpAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                          })}
                        </Text>
                      )}
                    </VStack>
                    {statusPicker(a)}
                  </article>
                ))}
                {!cards.length && (
                  <Text type="supporting" color="secondary">
                    Drop a card here
                  </Text>
                )}
              </section>
            );
          })}
        </section>
      )}

      {applicationRows.length > 0 && view === "list" && (
        <section className="company-panel" id="applications">
          {applicationRows.map((a) => (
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
              {statusPicker(a)}
            </HStack>
          ))}
        </section>
      )}
    </VStack>
  );
}
