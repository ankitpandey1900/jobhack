"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Selector } from "@astryxdesign/core/Selector";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import type { Job } from "../../../types";
import { api } from "../../../lib/api-base";
import { useSession } from "../session";
import { CompanyLogo } from "../../../components/CompanyLogo";
import { visitCutoff } from "../../../lib/visitCutoff";
import { outsideSearchLinks } from "../../../domain/outsideSearch";

const cities = [
  "Bangalore",
  "Hyderabad",
  "Pune",
  "Mumbai",
  "Delhi",
  "Gurgaon",
  "Noida",
  "Chennai",
  "Remote",
];

function posted(job: Job) {
  const when = job.postedAt ?? job.discoveredAt;
  if (!when) return "Date not listed";
  const days = Math.floor((Date.now() - +new Date(when)) / 86_400_000);
  if (days <= 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  if (days < 30) return `Posted ${days} days ago`;
  return `Posted ${new Date(when).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

function experience(job: Job) {
  if (job.minExperience == null && job.maxExperience == null) return null;
  return job.maxExperience == null
    ? `${job.minExperience}+ yrs`
    : `${job.minExperience ?? 0}–${job.maxExperience} yrs`;
}

const parts: {
  key: string;
  label: string;
  say: (v: number, job: Job) => string;
}[] = [
  {
    key: "skills",
    label: "Skills",
    say: (v, job) => {
      const have = job.matchingSkills?.length ?? 0;
      const need = have + (job.missingSkills?.length ?? 0);
      return need
        ? `You have ${have} of ${need} skills this job names`
        : v
          ? "The job names no specific skills, so this is a neutral score"
          : "Add skills to your profile to score this";
    },
  },
  {
    key: "title",
    label: "Role",
    say: (v) =>
      v
        ? "Title matches one of your target roles"
        : "Title is not one of your target roles",
  },
  {
    key: "experience",
    label: "Experience",
    say: (v) =>
      v === 100
        ? "Fits your experience range"
        : v
          ? "The job does not state a range"
          : "Outside your experience range",
  },
  {
    key: "location",
    label: "Location",
    say: (v) =>
      v === 100
        ? "In one of your preferred cities"
        : v
          ? "No city preference set, or the job lists none"
          : "Not in your preferred cities",
  },
  {
    key: "workMode",
    label: "Work mode",
    say: (v) =>
      v === 100
        ? "Matches how you want to work"
        : v
          ? "The job does not say remote, hybrid or on-site"
          : "Different work mode than you want",
  },
];

function MatchBreakdown({
  job,
  defaultOpen = false,
}: {
  job: Job;
  defaultOpen?: boolean;
}) {
  const b = job.breakdown;
  const w = job.weights;
  if (!b || !w) return null;
  const total = Object.values(w).reduce((a, c) => a + c, 0) || 1;
  return (
    <VStack gap={2} className="job-detail">
      <Collapsible
        defaultIsOpen={defaultOpen}
        trigger={<Text type="label">Why {job.matchScore}% match</Text>}
      >
        <VStack gap={3}>
          {parts.map(({ key, label, say }) => {
            const value = Math.round(b[key] ?? 0);
            const points = Math.round(((b[key] ?? 0) * (w[key] ?? 0)) / total);
            const max = Math.round(((w[key] ?? 0) / total) * 100);
            return (
              <VStack key={key} gap={1}>
                <HStack hAlign="between">
                  <Text type="supporting">{label}</Text>
                  <Text type="supporting" color="secondary">
                    {points} of {max} points
                  </Text>
                </HStack>
                <ProgressBar
                  label={label}
                  isLabelHidden
                  variant={value >= 100 ? "accent" : "neutral"}
                  value={value}
                />
                <Text type="supporting" color="secondary">
                  {say(value, job)}
                </Text>
              </VStack>
            );
          })}
        </VStack>
      </Collapsible>
    </VStack>
  );
}

type PendingApply = { id: string; title: string; company: string };
// One key per person, so a shared browser never asks one person about another's click.
const pendingKey = (userId: string) => `jobhack.pendingApply.${userId}`;
function rememberApply(userId: string, job: Job) {
  const pending: PendingApply = {
    id: job.id,
    title: job.title,
    company: job.company.name,
  };
  localStorage.setItem(pendingKey(userId), JSON.stringify(pending));
}
function readPendingApply(userId: string): PendingApply | null {
  try {
    return JSON.parse(localStorage.getItem(pendingKey(userId)) ?? "null");
  } catch {
    return null;
  }
}
function clearPendingApply(userId: string) {
  localStorage.removeItem(pendingKey(userId));
}

type Me = {
  name: string;
  email: string;
  phone: string;
  headline: string;
  noticePeriod: string;
  currentCtc: string;
  expectedCtc: string;
};

// Details people re-type on every application form, each with a copy button.
function ApplyPack({
  job,
  me,
  defaultOpen = false,
}: {
  job: Job;
  me: Me;
  defaultOpen?: boolean;
}) {
  const [copied, setCopied] = useState("");
  const skills = (job.matchingSkills ?? []).slice(0, 4).join(", ");
  const note = [
    `Hello ${job.company.name} team,`,
    `I am applying for the ${job.title} role.${me.headline ? ` I am ${me.headline}.` : ""}${skills ? ` My experience with ${skills} fits what you are looking for.` : ""}`,
    "I have attached my resume and would be glad to talk.",
    `Thank you,\n${me.name}`,
  ].join("\n\n");
  const rows = [
    ["Name", me.name],
    ["Email", me.email],
    ["Phone", me.phone],
    ["Headline", me.headline],
    ["Notice period", me.noticePeriod],
    ["Current CTC", me.currentCtc],
    ["Expected CTC", me.expectedCtc],
    ["Short cover note", note],
  ].filter(([, v]) => v);
  async function copy(label: string, value: string) {
    await navigator.clipboard?.writeText(value).catch(() => {});
    setCopied(label);
  }
  return (
    <Collapsible
      defaultIsOpen={defaultOpen}
      trigger={<Text type="label">Apply pack</Text>}
    >
      <VStack gap={2}>
        {rows.map(([label, value]) => (
          <HStack key={label} hAlign="between" vAlign="center" gap={3}>
            <VStack gap={0} hAlign="start">
              <Text type="supporting" color="secondary">
                {label}
              </Text>
              <Text>
                {label === "Short cover note" ? "Ready to paste" : value}
              </Text>
            </VStack>
            <Button
              label={copied === label ? "Copied" : "Copy"}
              variant="ghost"
              onClick={() => void copy(label, value)}
            />
          </HStack>
        ))}
        <Text type="supporting" color="secondary">
          Fill the rest on the company form, then use Add to tracker or answer
          the apply prompt when you return.
        </Text>
      </VStack>
    </Collapsible>
  );
}

function JobDetail({
  job,
  text,
  saved,
  canTailor,
  onSave,
  onTrack,
  onTailor,
  onApply,
  me,
}: {
  job: Job;
  text?: string;
  saved: boolean;
  canTailor: boolean;
  onSave: () => void;
  onTrack: () => void;
  onTailor: () => void;
  onApply: () => void;
  me: Me;
}) {
  const exp = experience(job);
  return (
    <Card padding={5}>
      <VStack gap={4}>
        <HStack hAlign="between" vAlign="start" gap={3}>
          <VStack gap={1}>
            <HStack gap={2} vAlign="center">
              <CompanyLogo
                name={job.company.name}
                website={job.company.website}
                size={24}
              />
              <Text type="supporting" color="secondary">
                {job.company.name}
              </Text>
            </HStack>
            <Heading level={2}>{job.title}</Heading>
            <Text type="supporting" color="secondary">
              {[
                job.locations.slice(0, 4).join(" · ") || "Location not listed",
                job.workMode,
                exp,
                posted(job),
              ]
                .filter(Boolean)
                .join("  ·  ")}
            </Text>
          </VStack>
          {job.matchScore != null && (
            <VStack className="score" gap={0}>
              <Heading level={2}>{job.matchScore}%</Heading>
              <Text type="supporting" color="secondary">
                match
              </Text>
            </VStack>
          )}
        </HStack>
        <HStack gap={2} wrap="wrap" vAlign="center">
          <a
            className="apply"
            href={job.url}
            target="_blank"
            rel="noreferrer"
            onClick={onApply}
          >
            Apply on company site
          </a>
          <Button
            label={saved ? "Saved" : "Save"}
            variant="secondary"
            onClick={onSave}
          />
          <Button label="Add to tracker" variant="ghost" onClick={onTrack} />
          <Button
            label="Tailor resume"
            variant="ghost"
            isDisabled={!canTailor}
            onClick={onTailor}
          />
        </HStack>
        {(job.matchingSkills?.length ?? 0) > 0 && (
          <HStack gap={2} wrap="wrap">
            {job.matchingSkills!.map((s) => (
              <HStack className="skill" key={s}>
                <Text type="supporting">{s}</Text>
              </HStack>
            ))}
            {(job.missingSkills ?? []).map((s) => (
              <HStack className="skill missing" key={s}>
                <Text type="supporting">Missing · {s}</Text>
              </HStack>
            ))}
          </HStack>
        )}
        <ApplyPack job={job} me={me} />
        <MatchBreakdown job={job} defaultOpen />
        <VStack gap={2}>
          <Heading level={4}>About this role</Heading>
          {text === undefined ? (
            <VStack gap={2} aria-hidden="true">
              <Skeleton width="100%" height={14} />
              <Skeleton width="90%" height={14} />
              <Skeleton width="95%" height={14} />
            </VStack>
          ) : text ? (
            <Text className="job-description">{text}</Text>
          ) : (
            <Text color="secondary">
              The company did not publish a description. Open the posting for
              details.
            </Text>
          )}
        </VStack>
      </VStack>
    </Card>
  );
}

type Filters = {
  q: string;
  location: string;
  india: boolean;
  workMode: string;
  minScore: string;
  sort: string;
  kind: string;
  maxExp: string;
};

type FilterProps = {
  f: Filters;
  setF: (f: Filters) => void;
  tab: "matched" | "all";
};

// The filters most people use. Shared by the desktop toolbar and the phone filter sheet.
function MainFilters({ f, setF, tab }: FilterProps) {
  return (
    <>
      <Selector
        label="Company type"
        isLabelHidden
        value={f.kind || "any"}
        onChange={(value) =>
          setF({ ...f, kind: !value || value === "any" ? "" : value })
        }
        options={[
          { value: "any", label: "All companies" },
          { value: "product", label: "Product companies" },
          { value: "services", label: "IT services" },
        ]}
      />
      <Selector
        label="Experience"
        isLabelHidden
        value={f.maxExp || "any"}
        onChange={(value) =>
          setF({ ...f, maxExp: !value || value === "any" ? "" : value })
        }
        options={[
          { value: "any", label: "Any experience" },
          { value: "1", label: "Fresher (0–1 yr)" },
          { value: "3", label: "Up to 3 years" },
          { value: "5", label: "Up to 5 years" },
        ]}
      />
      <Selector
        label="Sort"
        isLabelHidden
        value={tab === "all" ? "newest" : f.sort}
        onChange={(value) => setF({ ...f, sort: value ?? "match" })}
        options={
          tab === "matched"
            ? [
                { value: "match", label: "Best match first" },
                { value: "newest", label: "Newest first" },
              ]
            : [{ value: "newest", label: "Newest first" }]
        }
      />
    </>
  );
}

// Less common filters, tucked behind "More filters" on desktop.
function MoreFilters({ f, setF, tab }: FilterProps) {
  return (
    <>
      <TextInput
        label="City"
        isLabelHidden
        placeholder="City, for example Pune"
        value={f.location}
        onChange={(value) => setF({ ...f, location: value })}
      />
      <Selector
        label="Work mode"
        isLabelHidden
        value={f.workMode || "any"}
        onChange={(value) =>
          setF({ ...f, workMode: !value || value === "any" ? "" : value })
        }
        options={[
          { value: "any", label: "Any work mode" },
          { value: "Remote", label: "Remote" },
          { value: "Hybrid", label: "Hybrid" },
          { value: "On-site", label: "On-site" },
        ]}
      />
      {tab === "matched" && (
        <Selector
          label="Minimum match"
          isLabelHidden
          value={f.minScore || "70"}
          onChange={(value) => setF({ ...f, minScore: value ?? "" })}
          options={[
            { value: "50", label: "50%+ match" },
            { value: "70", label: "70%+ match" },
            { value: "85", label: "85%+ match" },
          ]}
        />
      )}
      <CheckboxInput
        label="India only"
        value={f.india}
        onChange={(checked) => setF({ ...f, india: checked })}
      />
    </>
  );
}

// The saved form of the filters a search alert can use, and a readable name for it.
function searchToSave(f: Filters) {
  const filters = {
    ...(f.q.trim() ? { q: f.q.trim() } : {}),
    ...(f.location.trim() ? { location: f.location.trim() } : {}),
    ...(f.workMode ? { workMode: f.workMode } : {}),
    ...(f.india ? { india: true } : {}),
    ...(f.kind ? { kind: f.kind } : {}),
    ...(f.maxExp ? { maxExp: Number(f.maxExp) } : {}),
  };
  const name = [
    filters.q,
    filters.location,
    filters.kind === "services"
      ? "IT services"
      : filters.kind === "product"
        ? "Product companies"
        : "",
    filters.maxExp === 1
      ? "Fresher"
      : filters.maxExp
        ? `Up to ${filters.maxExp} yrs`
        : "",
    filters.workMode,
    filters.india ? "India" : "",
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 80);
  return { name, filters, canSave: Object.keys(filters).length > 0 };
}

// Wide screens get the list and the open job side by side.
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 72rem)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

// Descriptions come from company boards as HTML; show them as plain paragraphs.
function plainText(raw: string) {
  // Boards often store the markup escaped, so decode first, then strip tags.
  return raw
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/div)\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default function JobsPage() {
  const session = useSession();
  const userId = session?.id ?? "";
  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [capped, setCapped] = useState(false);
  const [ranked, setRanked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [asking, setAsking] = useState<PendingApply | null>(null);
  const [selectedResume, setSelectedResume] = useState("");
  const [tab, setTab] = useState<"matched" | "all">("matched");
  const [f, setF] = useState<Filters>({
    q: "",
    location: "",
    india: false,
    workMode: "",
    minScore: "",
    sort: "match",
    kind: "",
    maxExp: "",
  });
  const [applied, setApplied] = useState(f);
  const [sheet, setSheet] = useState(false);
  const [more, setMore] = useState(false);
  const [telegramOn, setTelegramOn] = useState(false);
  const [packJob, setPackJob] = useState<Job | null>(null);
  const [profileInfo, setProfileInfo] = useState({
    name: "",
    phone: "",
    headline: "",
    noticePeriod: "",
    currentCtc: "",
    expectedCtc: "",
  });
  const [since, setSince] = useState<number | null>(null);
  const wide = useWide();
  const outside = outsideSearchLinks(f.q, f.location);
  const [selectedId, setSelectedId] = useState("");
  const [description, setDescription] = useState<Record<string, string>>({});

  // Wait a moment after typing so each keystroke does not hit the server.
  useEffect(() => {
    const timer = setTimeout(() => setApplied(f), 350);
    return () => clearTimeout(timer);
  }, [f]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (tab === "matched") params.set("matched", "true");
    if (applied.q.trim()) params.set("q", applied.q.trim());
    if (applied.location.trim())
      params.set("location", applied.location.trim());
    if (applied.india) params.set("india", "true");
    if (applied.workMode) params.set("workMode", applied.workMode);
    if (applied.minScore) params.set("minScore", applied.minScore);
    if (applied.kind) params.set("kind", applied.kind);
    if (applied.maxExp) params.set("maxExp", applied.maxExp);
    params.set(
      "sort",
      tab === "all" && applied.sort === "match" ? "newest" : applied.sort,
    );
    fetch(`${api}/api/jobs?${params}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("unavailable");
        const d = await r.json();
        if (!current) return;
        setJobs(d.jobs);
        setTotal(d.total ?? d.jobs.length);
        setCapped(Boolean(d.capped));
        setRanked(Boolean(d.ranked));
        setFailed(false);
      })
      .catch(() => current && setFailed(true))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [tab, applied]);

  useEffect(() => {
    fetch(`${api}/api/jobs/saved`)
      .then((r) => (r.ok ? r.json() : { jobIds: [] }))
      .then((d) => setSaved(d.jobIds))
      .catch(() => {});
    fetch(`${api}/api/resumes`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: any[]) => {
        const reviewed = rows.find((x) => x.reviewedAt);
        if (reviewed) setSelectedResume(reviewed.id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (wide && jobs.length && !jobs.some((j) => j.id === selectedId))
      setSelectedId(jobs[0].id);
  }, [wide, jobs, selectedId]);

  useEffect(() => {
    if (!wide || !selectedId || description[selectedId] !== undefined) return;
    fetch(`${api}/api/jobs/${selectedId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) =>
        setDescription((prev) => ({
          ...prev,
          [selectedId]: plainText(d?.description ?? ""),
        })),
      )
      .catch(() => {});
  }, [wide, selectedId, description]);

  const selected = jobs.find((j) => j.id === selectedId);
  const filtering = Boolean(
    f.q ||
    f.location ||
    f.india ||
    f.workMode ||
    f.minScore ||
    f.kind ||
    f.maxExp,
  );
  const moreCount = [f.location, f.india, f.workMode, f.minScore].filter(
    Boolean,
  ).length;
  const activeCount = moreCount + [f.kind, f.maxExp].filter(Boolean).length;
  const clear = () =>
    setF({
      q: "",
      location: "",
      india: false,
      workMode: "",
      minScore: "",
      sort: "match",
      kind: "",
      maxExp: "",
    });

  useEffect(() => {
    if (userId) setSince(visitCutoff(userId));
  }, [userId]);
  const isNew = (job: Job) =>
    since !== null && !!job.discoveredAt && +new Date(job.discoveredAt) > since;

  // Applying happens on the company's site, so ask when the person comes back to this tab.
  useEffect(() => {
    if (!userId) return;
    const ask = () => {
      if (document.visibilityState === "visible")
        setAsking(readPendingApply(userId));
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, [userId]);
  async function answerApplied(yes: boolean) {
    const job = asking;
    setAsking(null);
    clearPendingApply(userId);
    if (!yes || !job) return;
    const r = await fetch(`${api}/api/applications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id, status: "Applied" }),
    }).catch(() => null);
    setNotice(
      r?.ok
        ? "Marked as applied. Find it in Applications."
        : "Could not mark this job as applied.",
    );
  }
  useEffect(() => {
    fetch(`${api}/api/notifications`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setTelegramOn(Boolean(d?.telegramConnected && d?.enabled)))
      .catch(() => {});
  }, []);
  useEffect(() => {
    fetch(`${api}/api/profile`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) =>
        setProfileInfo({
          name: d?.profile?.name ?? "",
          phone: d?.profile?.phone ?? "",
          headline: d?.profile?.headline ?? "",
          noticePeriod: d?.profile?.noticePeriod ?? "",
          currentCtc: d?.profile?.currentCtc ?? "",
          expectedCtc: d?.profile?.expectedCtc ?? "",
        }),
      )
      .catch(() => {});
  }, []);
  async function saveSearch() {
    const { name, filters } = searchToSave(f);
    const r = await fetch(`${api}/api/saved-searches`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, filters }),
    }).catch(() => null);
    if (!r?.ok)
      return setNotice(
        r?.status === 409
          ? ((await r.json()).error ?? "Could not save this search.")
          : "Could not save this search.",
      );
    setNotice(
      telegramOn
        ? `Saved "${name}". We will message you on Telegram when new jobs match.`
        : `Saved "${name}". Connect Telegram in Settings to get alerts.`,
    );
  }
  async function save(job: Job) {
    const already = saved.includes(job.id);
    const r = await fetch(`${api}/api/jobs/${job.id}/save`, {
      method: already ? "DELETE" : "POST",
      ...(!already
        ? { headers: { "content-type": "application/json" }, body: "{}" }
        : {}),
    }).catch(() => null);
    if (!r?.ok) return setNotice("Could not save this job.");
    setSaved(already ? saved.filter((x) => x !== job.id) : [...saved, job.id]);
  }
  async function track(job: Job) {
    const r = await fetch(`${api}/api/applications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id, status: "Shortlisted" }),
    }).catch(() => null);
    setNotice(
      r?.ok
        ? "Added to your tracker."
        : "Could not add this job to your tracker.",
    );
  }
  async function prepare(job: Job) {
    if (!selectedResume)
      return setNotice("Add and confirm a resume in Profile first.");
    const r = await fetch(`${api}/api/jobs/${job.id}/prepare`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resumeId: selectedResume }),
    });
    const result = await r.json();
    setNotice(
      r.ok
        ? "Draft ready. Review it in your tracker."
        : (result.error ?? "Could not prepare the draft."),
    );
  }

  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={1}>Jobs</Heading>
        <Text color="secondary">
          Openings from company career pages, refreshed every hour.
        </Text>
      </VStack>

      {asking && (
        <Card>
          <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
            <Text>
              Did you apply to {asking.title} at {asking.company}?
            </Text>
            <HStack gap={2}>
              <Button
                label="Yes, I applied"
                onClick={() => void answerApplied(true)}
              />
              <Button
                label="No"
                variant="secondary"
                onClick={() => void answerApplied(false)}
              />
              <Button
                label="Later"
                variant="secondary"
                onClick={() => setAsking(null)}
              />
            </HStack>
          </HStack>
        </Card>
      )}

      <SegmentedControl
        label="Job list"
        value={tab}
        onChange={(value) => setTab(value as "matched" | "all")}
      >
        <SegmentedControlItem value="matched" label="Best matches" />
        <SegmentedControlItem value="all" label="All jobs" />
      </SegmentedControl>

      <section className="toolbar filters-desktop" aria-label="Filter jobs">
        <TextInput
          label="Search"
          isLabelHidden
          placeholder="Search title or company"
          startIcon="search"
          hasClear
          value={f.q}
          onChange={(value) => setF({ ...f, q: value })}
        />
        <MainFilters f={f} setF={setF} tab={tab} />
        <Button
          label={moreCount ? `More filters · ${moreCount}` : "More filters"}
          variant="ghost"
          onClick={() => setMore(!more)}
        />
      </section>
      {more && (
        <section className="toolbar filters-desktop" aria-label="More filters">
          <MoreFilters f={f} setF={setF} tab={tab} />
        </section>
      )}
      <HStack gap={2} className="filters-mobile" vAlign="center">
        <VStack className="filters-search">
          <TextInput
            label="Search"
            isLabelHidden
            placeholder="Search title or company"
            startIcon="search"
            hasClear
            value={f.q}
            onChange={(value) => setF({ ...f, q: value })}
          />
        </VStack>
        <Button
          label={activeCount ? `Filters · ${activeCount}` : "Filters"}
          variant="secondary"
          onClick={() => setSheet(true)}
        />
      </HStack>
      <BottomSheet
        label="Apply pack"
        isOpen={packJob !== null}
        onOpenChange={(open) => !open && setPackJob(null)}
        height="hug"
        padding={4}
      >
        {packJob && (
          <ApplyPack
            job={packJob}
            me={{ ...profileInfo, email: session?.email ?? "" }}
            defaultOpen
          />
        )}
      </BottomSheet>
      <BottomSheet
        label="Filter jobs"
        isOpen={sheet}
        onOpenChange={setSheet}
        height="hug"
        padding={4}
      >
        <VStack gap={3}>
          <Heading level={4}>Filters</Heading>
          <MainFilters f={f} setF={setF} tab={tab} />
          <MoreFilters f={f} setF={setF} tab={tab} />
          <HStack gap={2}>
            <Button
              label={
                loading
                  ? "Loading…"
                  : `Show ${total.toLocaleString("en-IN")}${capped ? "+" : ""} jobs`
              }
              variant="primary"
              onClick={() => setSheet(false)}
            />
            {filtering && (
              <Button label="Clear" variant="ghost" onClick={clear} />
            )}
          </HStack>
        </VStack>
      </BottomSheet>

      <HStack hAlign="between" vAlign="center" wrap="wrap" gap={2}>
        <Text type="supporting" color="secondary" role="status">
          {loading
            ? "Loading jobs…"
            : failed
              ? "Jobs could not be loaded. Try again in a moment."
              : `${total.toLocaleString("en-IN")}${capped ? "+" : ""} ${total === 1 && !capped ? "job" : "jobs"}${total > jobs.length ? `, showing the top ${jobs.length}` : ""}`}
        </Text>
        <HStack gap={2}>
          {searchToSave(f).canSave && (
            <Button
              label="Save this search"
              variant="secondary"
              onClick={() => void saveSearch()}
            />
          )}
          <Button
            label="Search on LinkedIn"
            variant="ghost"
            href={outside.linkedin}
            target="_blank"
          />
          <Button
            label="Search on Naukri"
            variant="ghost"
            href={outside.naukri}
            target="_blank"
          />
          {filtering && (
            <Button label="Clear filters" variant="ghost" onClick={clear} />
          )}
        </HStack>
      </HStack>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {!loading && !failed && tab === "matched" && !ranked && (
        <Card>
          <VStack gap={2}>
            <Heading level={4}>No job matches your profile closely yet</Heading>
            <Text color="secondary">
              These are the latest openings instead. To get ranked matches, add
              broader roles or more cities in your profile, or confirm your
              resume.
            </Text>
            <HStack gap={2} wrap="wrap">
              <Link href="/profile" className="apply">
                Edit profile
              </Link>
              <Button
                label="Browse all jobs"
                variant="secondary"
                onClick={() => setTab("all")}
              />
            </HStack>
          </VStack>
        </Card>
      )}

      {loading && (
        <VStack gap={3} aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i}>
              <VStack gap={2}>
                <Skeleton width="30%" height={14} index={i} />
                <Skeleton width="75%" height={22} index={i} />
                <Skeleton width="55%" height={14} index={i} />
                <Skeleton width={120} height={40} index={i} />
              </VStack>
            </Card>
          ))}
        </VStack>
      )}

      <section className={wide ? "split" : undefined}>
        <VStack gap={3}>
          {(loading ? [] : jobs).map((job) => {
            const exp = experience(job);
            return (
              <Card
                key={job.id}
                className={
                  wide && job.id === selectedId ? "card-selected" : undefined
                }
              >
                <article className={wide ? "job compact" : "job"}>
                  <HStack hAlign="between" vAlign="start" gap={3}>
                    <VStack gap={1} className="job-main">
                      <HStack gap={2} vAlign="center">
                        <CompanyLogo
                          name={job.company.name}
                          website={job.company.website}
                          size={24}
                        />
                        <Text type="supporting" color="secondary">
                          {job.company.name}
                        </Text>
                        {isNew(job) && (
                          <Text type="supporting" className="new-tag">
                            New
                          </Text>
                        )}
                      </HStack>
                      <Heading level={4} className="job-title">
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => {
                            if (!wide) return;
                            e.preventDefault();
                            setSelectedId(job.id);
                          }}
                        >
                          {job.title}
                        </a>
                      </Heading>
                      <Text type="supporting" color="secondary">
                        {[
                          job.locations.slice(0, 3).join(" · ") ||
                            "Location not listed",
                          job.workMode,
                          exp,
                          posted(job),
                        ]
                          .filter(Boolean)
                          .join("  ·  ")}
                      </Text>
                    </VStack>
                    {job.matchScore != null && (
                      <VStack className="score" gap={0}>
                        <Heading level={3}>{job.matchScore}%</Heading>
                        <Text type="supporting" color="secondary">
                          match
                        </Text>
                      </VStack>
                    )}
                  </HStack>
                  {(job.matchingSkills?.length ?? 0) > 0 && (
                    <HStack gap={2} wrap="wrap">
                      {job.matchingSkills!.slice(0, 6).map((s) => (
                        <HStack className="skill" key={s}>
                          <Text type="supporting">{s}</Text>
                        </HStack>
                      ))}
                      {(job.missingSkills ?? []).slice(0, 2).map((s) => (
                        <HStack className="skill missing" key={s}>
                          <Text type="supporting">Missing · {s}</Text>
                        </HStack>
                      ))}
                    </HStack>
                  )}
                  <MatchBreakdown job={job} />
                  <HStack
                    gap={2}
                    wrap="wrap"
                    vAlign="center"
                    className="job-actions"
                  >
                    <a
                      className="apply"
                      href={job.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => rememberApply(userId, job)}
                    >
                      Apply
                    </a>
                    <Button
                      label={saved.includes(job.id) ? "Saved" : "Save"}
                      variant="secondary"
                      onClick={() => void save(job)}
                    />
                    <MoreMenu
                      label="More actions"
                      alignment="end"
                      items={[
                        {
                          label: "Add to tracker",
                          onClick: () => void track(job),
                        },
                        {
                          label: "Tailor resume",
                          isDisabled: !selectedResume,
                          onClick: () => void prepare(job),
                        },
                        ...(wide
                          ? []
                          : [
                              {
                                label: "Apply pack",
                                onClick: () => setPackJob(job),
                              },
                            ]),
                      ]}
                    />
                  </HStack>
                </article>
              </Card>
            );
          })}
        </VStack>
        {wide && selected && (
          <aside className="detail" aria-label="Selected job">
            <JobDetail
              job={selected}
              text={description[selected.id]}
              saved={saved.includes(selected.id)}
              canTailor={Boolean(selectedResume)}
              onSave={() => void save(selected)}
              onTrack={() => void track(selected)}
              onTailor={() => void prepare(selected)}
              onApply={() => rememberApply(userId, selected)}
              me={{ ...profileInfo, email: session?.email ?? "" }}
            />
          </aside>
        )}
      </section>

      {!loading && !failed && !jobs.length && (
        <Card>
          <VStack gap={2}>
            <Heading level={4}>No jobs found</Heading>
            <Text color="secondary">
              {filtering
                ? "Nothing fits these filters. Try a different city or remove a filter."
                : "No openings yet. They appear after the next hourly sync."}
            </Text>
            {filtering && (
              <Button
                label="Clear filters"
                variant="secondary"
                onClick={clear}
              />
            )}
            {session?.role === "admin" && (
              <Link href="/admin/companies" className="apply">
                Manage companies
              </Link>
            )}
          </VStack>
        </Card>
      )}
    </VStack>
  );
}
