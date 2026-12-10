"use client";
import { useEffect, useMemo, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import type { Job } from "../../../types";
import { api } from "../../../lib/api-base";
import { useSession } from "../session";

export default function JobsPage() {
  const session = useSession();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [jobFilters, setJobFilters] = useState({
    company: "",
    location: "",
    experience: "",
    minScore: "",
  });
  const [notice, setNotice] = useState("Loading verified-company postings…");
  const [selectedResume, setSelectedResume] = useState("");
  const load = () =>
    fetch(`${api}/api/jobs?matched=true`)
      .then(async (r) => {
        if (!r.ok) throw new Error("API unavailable");
        const d = await r.json();
        setJobs(d.jobs);
        const ranked = d.jobs.some((j: any) => j.matchScore != null);
        setNotice(
          !d.jobs.length
            ? "No live postings yet."
            : ranked
              ? "Jobs ranked for your profile."
              : "Latest openings from verified companies. Add your profile and resume to see them ranked for you.",
        );
      })
      .catch(() =>
        setNotice("The API is unavailable, so jobs could not be loaded."),
      );
  useEffect(() => {
    void load();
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
  const jobCompanies = useMemo(
    () => [...new Set(jobs.map((job) => job.company.name))].sort(),
    [jobs],
  );
  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    const location = jobFilters.location.trim().toLocaleLowerCase();
    const years = Number(jobFilters.experience);
    const minimumScore = Number(jobFilters.minScore);
    return jobs.filter((job) => {
      const experienceKnown =
        job.minExperience != null || job.maxExperience != null;
      const experienceFits =
        !jobFilters.experience ||
        !experienceKnown ||
        ((job.minExperience == null || job.minExperience <= years) &&
          (job.maxExperience == null || job.maxExperience >= years));
      return (
        (!term ||
          `${job.title} ${job.company.name} ${job.locations.join(" ")}`
            .toLocaleLowerCase()
            .includes(term)) &&
        (!jobFilters.company || job.company.name === jobFilters.company) &&
        (!location ||
          job.locations.some((item) =>
            item.toLocaleLowerCase().includes(location),
          )) &&
        experienceFits &&
        (!jobFilters.minScore || (job.matchScore ?? 0) >= minimumScore)
      );
    });
  }, [jobs, query, jobFilters]);
  async function save(job: Job) {
    const alreadySaved = saved.includes(job.id);
    const r = await fetch(`${api}/api/jobs/${job.id}/save`, {
      method: alreadySaved ? "DELETE" : "POST",
      ...(!alreadySaved
        ? { headers: { "content-type": "application/json" }, body: "{}" }
        : {}),
    }).catch(() => null);
    if (!r?.ok) {
      setNotice("Could not save this role.");
      return;
    }
    setSaved(
      alreadySaved ? saved.filter((x) => x !== job.id) : [...saved, job.id],
    );
  }
  async function updateStatus(job: Job, status = "Shortlisted") {
    const r = await fetch(`${api}/api/applications`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id, status }),
    }).catch(() => null);
    setNotice(
      r?.ok
        ? `Role status updated to ${status}.`
        : "The role status was not updated.",
    );
  }
  async function prepareApplication(job: Job) {
    if (!selectedResume) {
      setNotice("Upload and review a resume in your profile first.");
      return;
    }
    const response = await fetch(`${api}/api/jobs/${job.id}/prepare`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resumeId: selectedResume }),
    });
    const result = await response.json();
    setNotice(
      response.ok
        ? "Application draft prepared. Review it in your tracker."
        : (result.error ?? "Could not prepare the application."),
    );
  }
  return (
    <VStack gap={4}>
      <Heading level={1}>Discover jobs</Heading>
      <section className="feed" id="jobs">
        <HStack hAlign="between" vAlign="center" wrap="wrap">
          <VStack gap={1}>
            <Heading level={3}>Recommended for you</Heading>
            <Text type="supporting" color="secondary">
              Product-company jobs matched to your preferences
            </Text>
          </VStack>
          <HStack gap={2} wrap="wrap">
            <input
              aria-label="Search jobs"
              placeholder="Search title or company"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="Filter jobs by company"
              value={jobFilters.company}
              onChange={(event) =>
                setJobFilters({
                  ...jobFilters,
                  company: event.target.value,
                })
              }
            >
              <option value="">All companies</option>
              {jobCompanies.map((company) => (
                <option key={company}>{company}</option>
              ))}
            </select>
            <input
              aria-label="Filter jobs by location"
              placeholder="Location"
              value={jobFilters.location}
              onChange={(event) =>
                setJobFilters({
                  ...jobFilters,
                  location: event.target.value,
                })
              }
            />
            <input
              aria-label="Filter jobs by experience"
              type="number"
              min="0"
              placeholder="Years"
              value={jobFilters.experience}
              onChange={(event) =>
                setJobFilters({
                  ...jobFilters,
                  experience: event.target.value,
                })
              }
            />
            <input
              aria-label="Filter jobs by minimum match score"
              type="number"
              min="0"
              max="100"
              placeholder="Min match %"
              value={jobFilters.minScore}
              onChange={(event) =>
                setJobFilters({
                  ...jobFilters,
                  minScore: event.target.value,
                })
              }
            />
          </HStack>
        </HStack>
        <p className="notice">{notice}</p>
        <VStack gap={3}>
          {visible.map((job) => (
            <Card key={job.id}>
              <article className="job">
                <HStack hAlign="between" vAlign="start" wrap="wrap">
                  <VStack gap={1}>
                    <HStack gap={2} vAlign="center">
                      <HStack
                        className="company-logo"
                        hAlign="center"
                        vAlign="center"
                      >
                        <Text type="label">{job.company.name.slice(0, 1)}</Text>
                      </HStack>
                      <Text type="label">
                        {job.company.name} · {job.company.category}
                      </Text>
                      <HStack className="verified">
                        <Text type="supporting">Verified product company</Text>
                      </HStack>
                    </HStack>
                    <Heading level={4}>{job.title}</Heading>
                    <Text type="supporting" color="secondary">
                      {job.locations.join(" · ") || "India"} ·{" "}
                      {job.workMode ?? "Not specified"} ·{" "}
                      {job.employmentType ?? "Not specified"} · Experience{" "}
                      {job.minExperience == null && job.maxExperience == null
                        ? "not specified"
                        : `${job.minExperience ?? "0"}–${job.maxExperience ?? "open-ended"} years`}
                    </Text>
                  </VStack>
                  {job.matchScore != null && (
                    <VStack className="score" gap={0}>
                      <Heading level={3}>
                        {job.matchScore == null
                          ? "Not ranked"
                          : `${job.matchScore}%`}
                      </Heading>
                      <Text type="supporting" color="secondary">
                        match
                      </Text>
                    </VStack>
                  )}
                </HStack>
                <HStack gap={2} wrap="wrap">
                  {(job.matchingSkills ?? []).map((s) => (
                    <HStack className="skill" key={s}>
                      <Text type="supporting">{s}</Text>
                    </HStack>
                  ))}
                  {(job.missingSkills ?? []).slice(0, 3).map((s) => (
                    <HStack className="skill missing" key={s}>
                      <Text type="supporting">Missing · {s}</Text>
                    </HStack>
                  ))}
                </HStack>
                <HStack hAlign="between" vAlign="center" wrap="wrap">
                  <Text type="supporting" color="secondary">
                    Discovered{" "}
                    {job.discoveredAt
                      ? new Date(job.discoveredAt).toLocaleDateString()
                      : "date unavailable"}{" "}
                    · {job.source} ·{" "}
                    {job.postedAt
                      ? new Date(job.postedAt).toLocaleDateString()
                      : "Posting date unavailable"}
                  </Text>
                  <HStack gap={2}>
                    <Button
                      label={saved.includes(job.id) ? "Saved" : "Save role"}
                      variant="secondary"
                      onClick={() => void save(job)}
                    />
                    <Button
                      label="Shortlist role"
                      variant="secondary"
                      onClick={() => void updateStatus(job)}
                    />
                    <Button
                      label="Prepare application"
                      variant="secondary"
                      isDisabled={!selectedResume}
                      onClick={() => void prepareApplication(job)}
                    />
                    <a
                      className="apply"
                      href={job.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open official posting ↗
                    </a>
                  </HStack>
                </HStack>
              </article>
            </Card>
          ))}
        </VStack>
        {!visible.length && (
          <Card>
            <VStack gap={2}>
              <Heading level={4}>No jobs to show</Heading>
              <Text color="secondary">
                {jobs.length
                  ? "No jobs match this search."
                  : "No openings yet. Add your profile and resume, then check again after the next hourly sync."}
              </Text>
              {session?.role === "admin" && (
                <Button
                  label="Manage company registry"
                  variant="secondary"
                  onClick={() => location.assign("/admin/companies")}
                />
              )}
            </VStack>
          </Card>
        )}
      </section>
    </VStack>
  );
}
