"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { api } from "../../../lib/api-base";

const json = { "content-type": "application/json" };
const split = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

type Parsed = {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  skills: string[];
  [key: string]: unknown;
};

export default function ProfilePage() {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [profile, setProfile] = useState({
    name: "",
    preferredRoles: "",
    preferredLocations: "",
    skills: "",
    workModes: "Remote, Hybrid",
  });
  const [details, setDetails] = useState({
    phone: "",
    headline: "",
    noticePeriod: "",
    currentCtc: "",
    expectedCtc: "",
  });
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [editing, setEditing] = useState(false);
  const [resumeName, setResumeName] = useState("");
  const [resumeSkills, setResumeSkills] = useState("");
  const [resumes, setResumes] = useState<any[]>([]);
  const loadResumes = () =>
    fetch(`${api}/api/resumes`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setResumes)
      .catch(() => {});
  const loadProfile = () =>
    fetch(`${api}/api/profile`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.profile)
          setDetails({
            phone: d.profile.phone ?? "",
            headline: d.profile.headline ?? "",
            noticePeriod: d.profile.noticePeriod ?? "",
            currentCtc: d.profile.currentCtc ?? "",
            expectedCtc: d.profile.expectedCtc ?? "",
          });
        if (d?.profile)
          setProfile({
            name: d.profile.name ?? "",
            preferredRoles: d.profile.preferredRoles.join(", "),
            preferredLocations: d.profile.preferredLocations.join(", "),
            skills: (d.skills ?? []).map((s: any) => s.name).join(", "),
            workModes: d.profile.workModes.join(", "),
          });
        else if (d?.skills?.length)
          setProfile((p) => ({
            ...p,
            skills: d.skills.map((s: any) => s.name).join(", "),
          }));
      })
      .catch(() => {});
  useEffect(() => {
    void loadResumes();
    void loadProfile();
  }, []);
  const refreshMatches = () =>
    fetch(`${api}/api/matches/recalculate`, {
      method: "POST",
      headers: json,
      body: "{}",
    }).then((r) => r.ok);

  async function uploadResume(e: React.FormEvent) {
    e.preventDefault();
    if (!resumeFile) return;
    setBusy("upload");
    const body = new FormData();
    body.append("file", resumeFile);
    const r = await fetch(`${api}/api/resumes`, { method: "POST", body }).catch(
      () => null,
    );
    setBusy("");
    if (!r?.ok) {
      const err = await r?.json().catch(() => null);
      setNotice(err?.error ?? "Resume upload failed. Use a PDF or DOCX file.");
      return;
    }
    const data = await r.json();
    const fields = { id: data.id, ...data.fields } as Parsed;
    setParsed(fields);
    setResumeName(fields.name ?? "");
    setResumeSkills((fields.skills ?? []).join(", "));
    setEditing(false);
    setNotice("");
    loadResumes();
  }
  async function confirmResume() {
    if (!parsed) return;
    setBusy("confirm");
    const fields = {
      ...parsed,
      name: resumeName.trim() || undefined,
      skills: split(resumeSkills),
    };
    const r = await fetch(`${api}/api/resumes/${parsed.id}/review`, {
      method: "PUT",
      headers: json,
      body: JSON.stringify(fields),
    }).catch(() => null);
    if (!r?.ok) {
      setBusy("");
      setNotice("Could not save your resume. Please try again.");
      return;
    }
    const refreshed = await refreshMatches().catch(() => false);
    await loadProfile();
    await loadResumes();
    setBusy("");
    setParsed(null);
    setNotice(
      refreshed
        ? "Resume saved and your skills are on your profile. Your matches are updating and will be ready in about half a minute."
        : "Resume saved. Your skills are on your profile. Press Save and refresh matches to update your jobs.",
    );
  }
  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch(`${api}/api/profile`, {
      method: "PUT",
      headers: json,
      body: JSON.stringify(details),
    }).catch(() => null);
    setNotice(
      r?.ok ? "Application details saved." : "Could not save these details.",
    );
  }
  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy("profile");
    const r = await fetch(`${api}/api/profile`, {
      method: "PUT",
      headers: json,
      body: JSON.stringify({
        name: profile.name,
        preferredRoles: split(profile.preferredRoles),
        preferredLocations: split(profile.preferredLocations),
        skills: split(profile.skills),
        workModes: split(profile.workModes),
      }),
    }).catch(() => null);
    if (!r?.ok) {
      setBusy("");
      setNotice("Could not save your profile. Check the values and try again.");
      return;
    }
    const refreshed = await refreshMatches().catch(() => false);
    setBusy("");
    setNotice(
      refreshed
        ? "Saved. Your matches are updating and will be ready in about half a minute."
        : "Saved. Matches could not be refreshed just now; try again in a minute.",
    );
  }
  async function deleteResume(id: string) {
    if (!window.confirm("Delete this resume?")) return;
    const r = await fetch(`${api}/api/resumes/${id}`, { method: "DELETE" });
    if (!r.ok) {
      setNotice("Could not delete the resume.");
      return;
    }
    if (parsed?.id === id) setParsed(null);
    setNotice("Resume deleted.");
    void loadResumes();
  }

  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={1}>Profile</Heading>
        <Text color="secondary">
          Two steps: add your resume, then check your preferences. JobHack ranks
          jobs using both.
        </Text>
      </VStack>
      {notice && (
        <p className="notice" role="status">
          {notice}{" "}
          {notice.includes("updating") && (
            <Link href="/jobs">See your jobs</Link>
          )}
        </p>
      )}

      <section className="company-panel" id="resume">
        <Heading level={3}>1. Add your resume</Heading>
        <Text type="supporting" color="secondary">
          PDF or DOCX, up to 8 MB. We read your skills and add them to your
          profile. Only you can see your resume.
        </Text>
        {resumes.map((resume) => (
          <HStack key={resume.id} gap={2} vAlign="center" wrap="wrap">
            <Text>{resume.filename}</Text>
            <Text type="supporting" color="secondary">
              {resume.reviewedAt ? "Confirmed" : "Not confirmed yet"}
            </Text>
            <Button
              label="Delete"
              variant="secondary"
              onClick={() => void deleteResume(resume.id)}
            />
          </HStack>
        ))}
        <form className="form-grid" onSubmit={uploadResume}>
          <input
            type="file"
            aria-label="Resume file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
            required
          />
          <Button
            label="Upload resume"
            variant="secondary"
            type="submit"
            isLoading={busy === "upload"}
          />
        </form>
        {parsed && (
          <VStack gap={3} className="review">
            <Heading level={4}>Check what we found</Heading>
            <Text type="supporting" color="secondary">
              {[parsed.name, parsed.email, parsed.phone]
                .filter(Boolean)
                .join(" · ") || "No contact details found"}
            </Text>
            {split(resumeSkills).length ? (
              <HStack gap={2} wrap="wrap">
                {split(resumeSkills).map((skill) => (
                  <HStack className="skill" key={skill}>
                    <Text type="supporting">{skill}</Text>
                  </HStack>
                ))}
              </HStack>
            ) : (
              <Text color="secondary">
                We could not find skills. Press Edit and add them.
              </Text>
            )}
            {editing && (
              <VStack gap={3}>
                <TextInput
                  label="Name"
                  value={resumeName}
                  onChange={(value) => setResumeName(value)}
                />
                <TextInput
                  label="Skills, separated by commas"
                  value={resumeSkills}
                  onChange={(value) => setResumeSkills(value)}
                />
              </VStack>
            )}
            <HStack gap={2} wrap="wrap">
              <Button
                label="Looks right, use this resume"
                variant="primary"
                onClick={() => void confirmResume()}
                isLoading={busy === "confirm"}
              />
              <Button
                label={editing ? "Done editing" : "Edit"}
                variant="secondary"
                onClick={() => setEditing((on) => !on)}
              />
            </HStack>
          </VStack>
        )}
      </section>

      <section className="company-panel" id="profile">
        <Heading level={3}>2. Your preferences</Heading>
        <Text type="supporting" color="secondary">
          Separate values with commas. These decide which jobs you see and how
          they are ranked.
        </Text>
        <form className="form-grid" onSubmit={saveProfile}>
          <TextInput
            label="Name"
            placeholder="Your full name"
            value={profile.name}
            onChange={(value) => setProfile({ ...profile, name: value })}
          />
          <TextInput
            label="Target roles"
            placeholder="Backend Engineer, Data Analyst"
            value={profile.preferredRoles}
            onChange={(value) =>
              setProfile({ ...profile, preferredRoles: value })
            }
          />
          <TextInput
            label="Preferred cities"
            placeholder="Bengaluru, Hyderabad"
            value={profile.preferredLocations}
            onChange={(value) =>
              setProfile({ ...profile, preferredLocations: value })
            }
          />
          <TextInput
            label="Skills"
            placeholder="Python, React, SQL"
            value={profile.skills}
            onChange={(value) => setProfile({ ...profile, skills: value })}
          />
          <TextInput
            label="Work modes"
            placeholder="Remote, Hybrid, On-site"
            value={profile.workModes}
            onChange={(value) => setProfile({ ...profile, workModes: value })}
          />
          <Button
            label="Save and refresh matches"
            variant="primary"
            type="submit"
            isLoading={busy === "profile"}
          />
        </form>
      </section>

      <section className="company-panel">
        <Heading level={3}>3. Application details</Heading>
        <Text type="supporting" color="secondary">
          Forms ask for these again and again. They appear in the Apply pack on
          each job, ready to copy.
        </Text>
        <form className="form-grid" onSubmit={saveDetails}>
          <TextInput
            label="Phone"
            placeholder="+91 98765 43210"
            value={details.phone}
            onChange={(value) => setDetails({ ...details, phone: value })}
          />
          <TextInput
            label="Headline"
            placeholder="Backend engineer with 3 years in Python"
            value={details.headline}
            onChange={(value) => setDetails({ ...details, headline: value })}
          />
          <TextInput
            label="Notice period"
            placeholder="30 days"
            value={details.noticePeriod}
            onChange={(value) =>
              setDetails({ ...details, noticePeriod: value })
            }
          />
          <TextInput
            label="Current CTC"
            placeholder="8 LPA"
            value={details.currentCtc}
            onChange={(value) => setDetails({ ...details, currentCtc: value })}
          />
          <TextInput
            label="Expected CTC"
            placeholder="12 LPA"
            value={details.expectedCtc}
            onChange={(value) => setDetails({ ...details, expectedCtc: value })}
          />
          <Button label="Save details" variant="primary" type="submit" />
        </form>
      </section>
    </VStack>
  );
}
