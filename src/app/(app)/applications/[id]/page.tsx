"use client";

import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";

const api = "/api/backend";
const statuses = [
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
const inputDate = (value?: string | null) =>
  value ? new Date(value).toISOString().slice(0, 10) : "";

export default function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [application, setApplication] = useState<any>(null);
  const [resumes, setResumes] = useState<any[]>([]);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState("Discovered");
  const [appliedAt, setAppliedAt] = useState("");
  const [interviewAt, setInterviewAt] = useState("");
  const [followUpAt, setFollowUpAt] = useState("");
  const [draftText, setDraftText] = useState("");
  const [resumeId, setResumeId] = useState("");
  const [groqConsent, setGroqConsent] = useState(false);
  const [groqBusy, setGroqBusy] = useState(false);
  const [groqSuggestions, setGroqSuggestions] = useState<
    Array<{ sourceText: string; suggestion: string }>
  >([]);
  const [notice, setNotice] = useState("Loading application…");

  async function load() {
    const response = await fetch(`${api}/api/applications/${id}`);
    if (!response.ok) {
      setNotice("Application could not be loaded.");
      return;
    }
    const data = await response.json();
    setApplication(data);
    setNotes(data.notes ?? "");
    setStatus(data.status);
    setAppliedAt(inputDate(data.appliedAt));
    setInterviewAt(inputDate(data.interviewAt));
    setFollowUpAt(inputDate(data.followUpAt));
    setDraftText(data.tailoredDraft?.contentText ?? "");
    setResumeId(data.tailoredDraft?.sourceResumeId ?? data.resumeId ?? "");
    setNotice("");
  }
  useEffect(() => {
    void load();
    fetch(`${api}/api/resumes`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setResumes)
      .catch(() => {});
  }, [id]);

  async function saveApplication(event: FormEvent) {
    event.preventDefault();
    const response = await fetch(`${api}/api/applications/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        status,
        notes,
        appliedAt: appliedAt || null,
        interviewAt: interviewAt || null,
        followUpAt: followUpAt || null,
      }),
    });
    setNotice(
      response.ok
        ? "Application details saved."
        : "Could not save application details.",
    );
    if (response.ok) void load();
  }

  async function saveDraft() {
    const response = await fetch(`${api}/api/applications/${id}/draft`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contentText: draftText,
        sourceResumeId: resumeId,
        relevantSkills: application.tailoredDraft?.relevantSkills ?? [],
        missingSkills: application.tailoredDraft?.missingSkills ?? [],
        relevantLineNumbers:
          application.tailoredDraft?.relevantLineNumbers ?? [],
      }),
    });
    setNotice(
      response.ok
        ? "Resume draft saved."
        : "Review and select a resume before saving this draft.",
    );
    if (response.ok) void load();
  }

  async function regenerateDraft() {
    if (!resumeId) {
      setNotice("Choose a reviewed resume first.");
      return;
    }
    const response = await fetch(
      `${api}/api/jobs/${application.jobId}/prepare`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ resumeId }),
      },
    );
    const data = await response.json();
    if (!response.ok) {
      setNotice(data.error ?? "Could not prepare a draft.");
      return;
    }
    setNotice("Draft prepared from the selected reviewed resume.");
    void load();
  }

  async function requestGroqSuggestions() {
    if (!resumeId || !groqConsent) return;
    setGroqBusy(true);
    setNotice("");
    try {
      const response = await fetch(
        `${api}/api/applications/${id}/groq-suggestions`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            shareResumeWithGroq: true,
            resumeId,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        setNotice(data.error ?? "Groq could not generate suggestions.");
        return;
      }
      setGroqSuggestions(data.suggestions ?? []);
      setNotice(
        data.suggestions?.length
          ? "Review each suggestion against your original resume before using it."
          : "Groq found no safe, evidence-backed rewrites for this resume.",
      );
    } catch {
      setNotice("Could not reach Groq. Try again shortly.");
    } finally {
      setGroqBusy(false);
    }
  }

  function applyGroqSuggestion(item: {
    sourceText: string;
    suggestion: string;
  }) {
    if (!draftText.includes(item.sourceText)) {
      setNotice(
        "Prepare a draft from this resume first, then apply the suggestion.",
      );
      return;
    }
    setDraftText(draftText.replace(item.sourceText, item.suggestion));
    setNotice(
      "Suggestion inserted into the editable draft. Review and save it.",
    );
  }

  async function uploadAttachment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File)) return;
    const body = new FormData();
    body.append("file", file);
    const response = await fetch(`${api}/api/applications/${id}/documents`, {
      method: "POST",
      body,
    });
    setNotice(
      response.ok
        ? "Attachment uploaded privately."
        : "Attachment upload failed.",
    );
    if (response.ok) {
      form.reset();
      void load();
    }
  }

  if (!application)
    return (
      <section>
        <Text>{notice}</Text>
      </section>
    );
  return (
    <section>
      <VStack gap={4}>
        <a href="/applications">← Back to applications</a>
        <VStack gap={1}>
          <Text type="supporting" color="secondary">
            {application.job.company.name}
          </Text>
          <Heading level={1}>{application.job.title}</Heading>
          <a href={application.job.url} target="_blank" rel="noreferrer">
            Official application page ↗
          </a>
        </VStack>
        {notice && <Text role="status">{notice}</Text>}
        <Card padding={5}>
          <form onSubmit={saveApplication}>
            <VStack gap={3}>
              <Heading level={3}>Application details</Heading>
              <label>
                Status
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {statuses.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label>
                Notes
                <textarea
                  className="resume-json"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
              <HStack gap={3} wrap="wrap">
                <label>
                  Applied date
                  <input
                    type="date"
                    value={appliedAt}
                    onChange={(e) => setAppliedAt(e.target.value)}
                  />
                </label>
                <label>
                  Interview date
                  <input
                    type="date"
                    value={interviewAt}
                    onChange={(e) => setInterviewAt(e.target.value)}
                  />
                </label>
                <label>
                  Follow-up reminder
                  <input
                    type="date"
                    value={followUpAt}
                    onChange={(e) => setFollowUpAt(e.target.value)}
                  />
                </label>
              </HStack>
              <Button
                label="Save application details"
                variant="primary"
                type="submit"
              />
            </VStack>
          </form>
        </Card>
        <Card padding={5}>
          <VStack gap={3}>
            <Heading level={3}>Resume draft</Heading>
            <Text type="supporting" color="secondary">
              The draft only reorders sections and highlights evidence from the
              reviewed source. Edit the text as needed; it does not add claims
              for you.
            </Text>
            <label>
              Source resume
              <select
                value={resumeId}
                onChange={(e) => setResumeId(e.target.value)}
              >
                <option value="">Select reviewed resume</option>
                {resumes
                  .filter((r) => r.reviewedAt)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.filename}
                    </option>
                  ))}
              </select>
            </label>
            <Button
              label="Prepare from selected resume"
              variant="secondary"
              onClick={() => void regenerateDraft()}
              isDisabled={!resumeId}
            />
            <section className="form-grid" aria-labelledby="groq-heading">
              <Heading level={4} id="groq-heading">
                Optional Groq AI suggestions
              </Heading>
              <Text type="supporting" color="secondary">
                Clicking Generate sends your reviewed resume text and this job’s
                description to Groq. Suggestions stay on this page until you
                choose to insert them; they are never saved automatically.
                Review every change because AI can make mistakes.
              </Text>
              <label>
                <input
                  type="checkbox"
                  checked={groqConsent}
                  onChange={(event) => setGroqConsent(event.target.checked)}
                />{" "}
                I agree to send this resume and job text to Groq for
                suggestions.
              </label>
              <Button
                label={groqBusy ? "Generating…" : "Generate Groq suggestions"}
                variant="secondary"
                onClick={() => void requestGroqSuggestions()}
                isDisabled={!resumeId || !groqConsent || groqBusy}
              />
              {groqSuggestions.map((item, index) => (
                <article key={`${item.sourceText}-${index}`}>
                  <Text type="supporting" color="secondary">
                    Existing resume line
                  </Text>
                  <blockquote>{item.sourceText}</blockquote>
                  <Text type="supporting" color="secondary">
                    Groq suggestion
                  </Text>
                  <blockquote>{item.suggestion}</blockquote>
                  <Button
                    label="Replace matching line in draft"
                    variant="secondary"
                    onClick={() => applyGroqSuggestion(item)}
                    isDisabled={!draftText.includes(item.sourceText)}
                  />
                </article>
              ))}
            </section>
            <label>
              Edit draft
              <textarea
                className="resume-json"
                aria-label="Edit tailored resume draft"
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
              />
            </label>
            {application.tailoredDraft && (
              <>
                <Text>
                  Relevant existing skills:{" "}
                  {application.tailoredDraft.relevantSkills.join(", ") ||
                    "None identified"}
                </Text>
                <Text>
                  Missing job skills:{" "}
                  {application.tailoredDraft.missingSkills.join(", ") ||
                    "None identified"}
                </Text>
              </>
            )}
            <Heading level={4}>Preview</Heading>
            <pre className="resume-preview">{draftText}</pre>
            <HStack gap={2} wrap="wrap">
              <Button
                label="Save resume draft"
                variant="primary"
                onClick={() => void saveDraft()}
              />
              <a
                className="apply"
                href={`${api}/api/applications/${id}/draft.docx`}
              >
                Export DOCX
              </a>
              <Button
                label="Print / Save PDF"
                variant="secondary"
                onClick={() => window.print()}
              />
            </HStack>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={3}>
            <Heading level={3}>Documents</Heading>
            <form className="form-grid" onSubmit={uploadAttachment}>
              <input
                name="file"
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                required
              />
              <Button
                label="Upload attachment"
                variant="secondary"
                type="submit"
              />
            </form>
            {application.documents.map((document: any) => (
              <HStack key={document.id} hAlign="between">
                <Text>
                  {document.filename} ·{" "}
                  {new Date(document.createdAt).toLocaleDateString()}
                </Text>
                <a
                  href={`${api}/api/application-documents/${document.id}/download`}
                >
                  Download
                </a>
              </HStack>
            ))}
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={2}>
            <Heading level={3}>Status history</Heading>
            {application.history.map((entry: any) => (
              <Text key={entry.id}>
                {new Date(entry.createdAt).toLocaleString()} ·{" "}
                {entry.fromStatus ?? "Created"} → {entry.toStatus}
                {entry.note ? ` · ${entry.note}` : ""}
              </Text>
            ))}
          </VStack>
        </Card>
      </VStack>
    </section>
  );
}
