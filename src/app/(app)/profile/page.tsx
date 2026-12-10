"use client";
import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { api } from "../../../lib/api-base";

export default function ProfilePage() {
  const [notice, setNotice] = useState("");
  const [profile, setProfile] = useState({
    name: "",
    preferredRoles: "",
    preferredLocations: "",
    skills: "",
    workModes: "Remote, Hybrid",
  });
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeFields, setResumeFields] = useState("");
  const [resumes, setResumes] = useState<any[]>([]);
  const [selectedResume, setSelectedResume] = useState("");
  const loadResumes = () =>
    fetch(`${api}/api/resumes`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setResumes)
      .catch(() => {});
  useEffect(() => {
    void loadResumes();
    fetch(`${api}/api/profile`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.profile)
          setProfile({
            name: d.profile.name ?? "",
            preferredRoles: d.profile.preferredRoles.join(", "),
            preferredLocations: d.profile.preferredLocations.join(", "),
            skills: (d.skills ?? []).map((s: any) => s.name).join(", "),
            workModes: d.profile.workModes.join(", "),
          });
      })
      .catch(() => {});
  }, []);
  async function updateProfile(e: React.FormEvent) {
    e.preventDefault();
    const split = (s: string) =>
      s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    const r = await fetch(`${api}/api/profile`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: profile.name,
        preferredRoles: split(profile.preferredRoles),
        preferredLocations: split(profile.preferredLocations),
        skills: split(profile.skills),
        workModes: split(profile.workModes),
      }),
    });
    setNotice(
      r.ok
        ? "Profile saved. Recalculate matches to refresh your feed."
        : "Could not save profile.",
    );
  }
  async function uploadResume(e: React.FormEvent) {
    e.preventDefault();
    if (!resumeFile) return;
    const body = new FormData();
    body.append("file", resumeFile);
    const r = await fetch(`${api}/api/resumes`, { method: "POST", body });
    if (!r.ok) {
      const err = await r.json().catch(() => null);
      setNotice(err?.error ?? "Resume upload failed. Use a PDF or DOCX file.");
      return;
    }
    const data = await r.json();
    setResumeFields(JSON.stringify({ id: data.id, ...data.fields }, null, 2));
    setNotice("Resume parsed. Review and edit the fields before confirming.");
  }
  async function deleteResume(id: string) {
    if (!window.confirm("Delete this resume?")) return;
    const r = await fetch(`${api}/api/resumes/${id}`, { method: "DELETE" });
    if (!r.ok) {
      setNotice("Could not delete the resume.");
      return;
    }
    if (selectedResume === id) setSelectedResume("");
    setNotice("Resume deleted.");
    void loadResumes();
  }
  async function confirmResume() {
    try {
      const fields = JSON.parse(resumeFields);
      const r = await fetch(`${api}/api/resumes/${fields.id}/review`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fields),
      });
      setNotice(
        r.ok ? "Reviewed resume saved." : "Could not save resume review.",
      );
      if (r.ok) void loadResumes();
    } catch {
      setNotice("Resume review must be valid JSON.");
    }
  }
  return (
    <VStack gap={4}>
      <Heading level={1}>Profile</Heading>
      {notice && <p className="notice">{notice}</p>}
      <section className="company-panel" id="profile">
        <Heading level={3}>Your profile and preferences</Heading>
        <Text type="supporting" color="secondary">
          Comma-separated values. These preferences control hard filters and
          match scores.
        </Text>
        <form className="form-grid" onSubmit={updateProfile}>
          <input
            placeholder="Name"
            value={profile.name}
            onChange={(e) => setProfile({ ...profile, name: e.target.value })}
          />
          <input
            placeholder="Target roles (comma separated)"
            value={profile.preferredRoles}
            onChange={(e) =>
              setProfile({ ...profile, preferredRoles: e.target.value })
            }
          />
          <input
            placeholder="Preferred Indian cities"
            value={profile.preferredLocations}
            onChange={(e) =>
              setProfile({ ...profile, preferredLocations: e.target.value })
            }
          />
          <input
            placeholder="Skills"
            value={profile.skills}
            onChange={(e) => setProfile({ ...profile, skills: e.target.value })}
          />
          <input
            placeholder="Work modes: Remote, Hybrid, On-site"
            value={profile.workModes}
            onChange={(e) =>
              setProfile({ ...profile, workModes: e.target.value })
            }
          />
          <Button label="Save preferences" variant="primary" type="submit" />
          <Button
            label="Recalculate matches"
            variant="secondary"
            onClick={async () => {
              const r = await fetch(`${api}/api/matches/recalculate`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: "{}",
              });
              setNotice(
                r.ok
                  ? "Match scores recalculated. Open Discover jobs to see them."
                  : "Save your profile and skills first.",
              );
            }}
          />
        </form>
        <Heading level={4}>Resume versions</Heading>
        <label>
          Resume for application preparation
          <select
            value={selectedResume}
            onChange={(e) => setSelectedResume(e.target.value)}
          >
            <option value="">Select a reviewed resume</option>
            {resumes
              .filter((resume) => resume.reviewedAt)
              .map((resume) => (
                <option key={resume.id} value={resume.id}>
                  {resume.filename}
                </option>
              ))}
          </select>
        </label>
        {resumes.map((resume) => (
          <HStack key={resume.id} gap={2} vAlign="center">
            <Text>{resume.filename}</Text>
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
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
            required
          />
          <Button
            label="Upload and parse resume"
            variant="secondary"
            type="submit"
          />
        </form>
        {resumeFields && (
          <VStack gap={2}>
            <Text type="supporting">
              Review all extracted fields; you can edit this JSON before
              confirming it.
            </Text>
            <textarea
              className="resume-json"
              aria-label="Review extracted resume fields"
              value={resumeFields}
              onChange={(e) => setResumeFields(e.target.value)}
            />
            <Button
              label="Confirm reviewed resume"
              variant="primary"
              onClick={() => void confirmResume()}
            />
          </VStack>
        )}
      </section>
    </VStack>
  );
}
