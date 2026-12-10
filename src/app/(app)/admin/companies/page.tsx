"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Table, pixel, proportional } from "@astryxdesign/core/Table";
import { api } from "../../../../lib/api-base";
import { useSession } from "../../session";

const STATUSES = ["Verified", "Pending", "Unverified", "Failed", "Disabled"];
const PRIORITIES = ["High", "Medium", "Low"];
const PROVIDERS = ["greenhouse", "lever", "ashby", "smartrecruiters"];
const dot = {
  Verified: "success",
  Pending: "warning",
  Failed: "error",
  Unverified: "neutral",
  Disabled: "neutral",
} as const;
const json = { "content-type": "application/json" };
const status = (c: any): keyof typeof dot =>
  c.verificationStatus ?? "Unverified";
const fmt = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-IN") : "—";

export default function CompaniesAdminPage() {
  const session = useSession();
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [companies, setCompanies] = useState<any[]>([]);
  const [filters, setFilters] = useState({
    search: "",
    category: "",
    status: "",
    priority: "",
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPriority, setBulkPriority] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = () =>
    fetch(`${api}/api/companies`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setCompanies)
      .catch(() => {});
  useEffect(() => {
    if (session && session.role !== "admin") router.replace("/");
    if (session?.role === "admin") void load();
  }, [session, router]);

  const categories = useMemo(
    () => [...new Set(companies.map((c) => c.category))].sort(),
    [companies],
  );
  const rows = useMemo(() => {
    const term = filters.search.trim().toLowerCase();
    return companies.filter(
      (c) =>
        (!term ||
          `${c.name} ${c.category} ${c.atsProvider ?? ""}`
            .toLowerCase()
            .includes(term)) &&
        (!filters.category || c.category === filters.category) &&
        (!filters.status || status(c) === filters.status) &&
        (!filters.priority || c.priorityLevel === filters.priority),
    );
  }, [companies, filters]);

  const counts = useMemo(
    () =>
      Object.fromEntries(
        STATUSES.map((s) => [
          s,
          companies.filter((c) => status(c) === s).length,
        ]),
      ),
    [companies],
  );
  const live = companies.filter((c) => c.active);
  const topBoards = [...companies]
    .filter((c) => (c.verifiedJobCount ?? 0) > 0)
    .sort((a, b) => b.verifiedJobCount - a.verifiedJobCount)
    .slice(0, 8);
  const maxJobs = Math.max(1, ...topBoards.map((c) => c.verifiedJobCount));
  const totalJobs = companies.reduce(
    (n, c) => n + (c.verifiedJobCount ?? 0),
    0,
  );

  async function patch(
    path: string,
    method: string,
    body: unknown,
    ok: string,
    fail: string,
  ) {
    const r = await fetch(`${api}${path}`, {
      method,
      headers: json,
      body: JSON.stringify(body),
    }).catch(() => null);
    setNotice(r?.ok ? ok : fail);
    if (r?.ok) void load();
    return r;
  }
  const bulk = (body: Record<string, string>, label: string) =>
    patch(
      "/api/companies/bulk",
      "PATCH",
      { ids: selected, ...body },
      `Updated ${label} for ${selected.length} companies.`,
      "Bulk update failed.",
    ).then((r) => r?.ok && setSelected([]));

  async function addCompany(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const r = await fetch(`${api}/api/companies`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({
        name: f.get("name"),
        website: f.get("website"),
        careersUrl: f.get("careersUrl"),
        category: f.get("category"),
        ...(f.get("provider") ? { provider: f.get("provider") } : {}),
        ...(f.get("boardId") ? { boardId: f.get("boardId") } : {}),
        classificationVerified: false,
        isProductCompany: false,
      }),
    });
    if (r.ok) {
      void load();
      form.reset();
      setAdding(false);
      setNotice("Company added to the unverified review queue.");
    } else setNotice("Could not add company.");
  }

  if (session?.role !== "admin") return null;
  const open = companies.find((c) => c.id === openId);
  const allVisible =
    rows.length > 0 && rows.every((c) => selected.includes(c.id));

  return (
    <VStack gap={4}>
      <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
        <VStack gap={1}>
          <Heading level={1}>Companies</Heading>
          <Text type="supporting" color="secondary">
            Only verified product companies with an enabled board enter the job
            feed.
          </Text>
        </VStack>
        <Button
          label={adding ? "Cancel" : "Add company"}
          variant="primary"
          onClick={() => setAdding(!adding)}
        />
      </HStack>
      {notice && <p className="notice">{notice}</p>}

      {adding && (
        <form className="company-panel form-grid" onSubmit={addCompany}>
          <input name="name" placeholder="Company name" required />
          <input name="website" placeholder="Website URL" type="url" />
          <input
            name="careersUrl"
            placeholder="Official careers URL"
            type="url"
          />
          <input
            name="category"
            placeholder="Category (SaaS, fintech…)"
            required
          />
          <select name="provider">
            <option value="">ATS connector (optional)</option>
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <input name="boardId" placeholder="Public board identifier" />
          <Button
            label="Save to review queue"
            variant="primary"
            type="submit"
          />
        </form>
      )}

      <Grid columns={{ minWidth: 180, max: 4, repeat: "fit" }} gap={3}>
        {[
          ["Companies", companies.length, "In the registry"],
          ["Verified", counts.Verified ?? 0, "Board tested and confirmed"],
          ["Live discovery", live.length, "Synced every hour"],
          ["Open roles", totalJobs, "Found at verification"],
        ].map(([label, value, detail]) => (
          <Card key={label as string}>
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

      <Grid columns={{ minWidth: 320, max: 2, repeat: "fit" }} gap={3}>
        <Card>
          <VStack gap={3}>
            <Heading level={4}>Verification pipeline</Heading>
            <HStack
              className="stack-bar"
              role="img"
              aria-label="Companies by verification status"
            >
              {STATUSES.map((s) =>
                counts[s] ? (
                  <span
                    key={s}
                    className={`seg seg-${s.toLowerCase()}`}
                    style={{ flexGrow: counts[s] }}
                  />
                ) : null,
              )}
            </HStack>
            <HStack gap={3} wrap="wrap">
              {STATUSES.map((s) => (
                <HStack key={s} gap={1} vAlign="center">
                  <StatusDot variant={dot[s as keyof typeof dot]} label={s} />
                  <Text type="supporting" color="secondary">
                    {s} {counts[s] ?? 0}
                  </Text>
                </HStack>
              ))}
            </HStack>
          </VStack>
        </Card>
        <Card>
          <VStack gap={3}>
            <Heading level={4}>Open roles by company</Heading>
            {topBoards.length ? (
              topBoards.map((c) => (
                <HStack key={c.id} className="bar-row">
                  <Text type="supporting">{c.name}</Text>
                  <span className="bar-track">
                    <span
                      className="bar-fill"
                      style={{
                        width: `${(c.verifiedJobCount / maxJobs) * 100}%`,
                      }}
                    />
                  </span>
                  <Text type="supporting" color="secondary" className="bar-num">
                    {c.verifiedJobCount}
                  </Text>
                </HStack>
              ))
            ) : (
              <Text color="secondary">No verified boards yet.</Text>
            )}
          </VStack>
        </Card>
      </Grid>

      <HStack gap={3} wrap="wrap" vAlign="end">
        <label>
          Search
          <input
            value={filters.search}
            placeholder="Name, category, ATS"
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
        </label>
        <label>
          Category
          <select
            value={filters.category}
            onChange={(e) =>
              setFilters({ ...filters, category: e.target.value })
            }
          >
            <option value="">All</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            value={filters.priority}
            onChange={(e) =>
              setFilters({ ...filters, priority: e.target.value })
            }
          >
            <option value="">All</option>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <Text type="supporting" color="secondary">
          {rows.length} of {companies.length}
        </Text>
      </HStack>

      {selected.length > 0 && (
        <HStack gap={3} wrap="wrap" vAlign="end" className="company-panel">
          <Text type="label">{selected.length} selected</Text>
          <select
            aria-label="Bulk status"
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value)}
          >
            <option value="">Set status…</option>
            {["Unverified", "Pending", "Failed", "Disabled"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <Button
            label="Apply"
            variant="secondary"
            isDisabled={!bulkStatus}
            onClick={() =>
              void bulk({ verificationStatus: bulkStatus }, "status")
            }
          />
          <select
            aria-label="Bulk priority"
            value={bulkPriority}
            onChange={(e) => setBulkPriority(e.target.value)}
          >
            <option value="">Set priority…</option>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <Button
            label="Apply"
            variant="secondary"
            isDisabled={!bulkPriority}
            onClick={() =>
              void bulk({ priorityLevel: bulkPriority }, "priority")
            }
          />
          <Button
            label="Clear"
            variant="ghost"
            onClick={() => setSelected([])}
          />
        </HStack>
      )}

      <Table
        data={rows}
        idKey="id"
        density="compact"
        hasHover
        emptyState={
          <Text color="secondary">No companies match these filters.</Text>
        }
        columns={[
          {
            key: "select",
            width: pixel(48),
            header: (
              <input
                type="checkbox"
                aria-label="Select all visible"
                checked={allVisible}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...new Set([...selected, ...rows.map((c) => c.id)])]
                      : selected.filter((id) => !rows.some((c) => c.id === id)),
                  )
                }
              />
            ),
            renderCell: (c: any) => (
              <input
                type="checkbox"
                aria-label={`Select ${c.name}`}
                checked={selected.includes(c.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, c.id]
                      : selected.filter((id) => id !== c.id),
                  )
                }
              />
            ),
          },
          {
            key: "name",
            header: "Company",
            width: proportional(2, { minWidth: 200 }),
            renderCell: (c: any) => (
              <VStack gap={0}>
                <Button
                  label={c.name}
                  variant="ghost"
                  onClick={() => setOpenId(c.id)}
                />
                <Text type="supporting" color="secondary">
                  {c.category}
                </Text>
              </VStack>
            ),
          },
          {
            key: "status",
            header: "Status",
            width: pixel(130),
            renderCell: (c: any) => (
              <HStack gap={2} vAlign="center">
                <StatusDot variant={dot[status(c)]} label={status(c)} />
                <Text type="supporting">{status(c)}</Text>
              </HStack>
            ),
          },
          {
            key: "priority",
            header: "Priority",
            width: pixel(100),
            renderCell: (c: any) => (
              <Text type="supporting">{c.priorityLevel ?? "Low"}</Text>
            ),
          },
          {
            key: "ats",
            header: "ATS",
            width: pixel(140),
            renderCell: (c: any) => (
              <Text type="supporting" color="secondary">
                {c.atsProvider ?? c.source?.provider ?? "—"}
              </Text>
            ),
          },
          {
            key: "roles",
            header: "Roles",
            width: pixel(80),
            align: "end",
            renderCell: (c: any) => (
              <Text type="supporting">{c.verifiedJobCount ?? "—"}</Text>
            ),
          },
          {
            key: "live",
            header: "Discovery",
            width: pixel(120),
            renderCell: (c: any) => (
              <HStack gap={2} vAlign="center">
                <StatusDot
                  variant={c.active ? "success" : "neutral"}
                  label={c.active ? "Live" : "Off"}
                />
                <Text type="supporting">{c.active ? "Live" : "Off"}</Text>
              </HStack>
            ),
          },
          {
            key: "synced",
            header: "Verified",
            width: pixel(120),
            renderCell: (c: any) => (
              <Text type="supporting" color="secondary">
                {fmt(c.verifiedAt)}
              </Text>
            ),
          },
        ]}
      />

      {open && (
        <CompanyDrawer
          key={open.id}
          c={open}
          onClose={() => setOpenId(null)}
          patch={patch}
          reload={load}
          setNotice={setNotice}
        />
      )}
    </VStack>
  );
}

function CompanyDrawer({
  c,
  onClose,
  patch,
  reload,
  setNotice,
}: {
  c: any;
  onClose: () => void;
  patch: (
    p: string,
    m: string,
    b: unknown,
    ok: string,
    fail: string,
  ) => Promise<Response | null>;
  reload: () => void;
  setNotice: (s: string) => void;
}) {
  const [edit, setEdit] = useState<Record<string, any>>({});
  const [boardId, setBoardId] = useState(c.source?.boardId ?? "");
  const [provider, setProvider] = useState(c.source?.provider ?? "greenhouse");
  const [confirmed, setConfirmed] = useState(false);
  const val = (k: string, fallback: any = "") => edit[k] ?? c[k] ?? fallback;
  const set = (k: string) => (e: React.ChangeEvent<any>) =>
    setEdit({ ...edit, [k]: e.target.value });
  const canSync =
    c.active &&
    c.source?.active &&
    c.verificationStatus === "Verified" &&
    c.classificationVerified &&
    c.isProductCompany;
  const canEnable =
    c.active ||
    (c.verificationStatus === "Verified" && c.verifiedAt && c.source?.boardId);

  async function verify() {
    const r = await fetch(`${api}/api/companies/${c.id}/verify-source`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({
        provider,
        boardId,
        evidenceUrl: c.careersUrl,
        officialPageConfirmed: true,
      }),
    }).catch(() => null);
    const res = r ? await r.json().catch(() => ({})) : {};
    setNotice(
      r?.ok
        ? `${c.name}: verified ${res.jobsFound} live postings. Discovery stays off until you enable it.`
        : `${c.name}: verification failed. ${res.error ?? "Check the board details."}`,
    );
    if (r?.ok) reload();
  }
  async function sync() {
    const r = await fetch(`${api}/api/companies/${c.id}/sync`, {
      method: "POST",
      headers: json,
      body: "{}",
    }).catch(() => null);
    if (!r?.ok)
      return setNotice(
        `${c.name} board sync failed. Check the board identifier and API logs.`,
      );
    const m = await fetch(`${api}/api/matches/recalculate`, {
      method: "POST",
      headers: json,
      body: "{}",
    }).catch(() => null);
    setNotice(
      m?.ok
        ? `${c.name} synced and matches recalculated.`
        : `${c.name} synced. Complete your profile to recalculate matches.`,
    );
    reload();
  }

  return (
    <aside className="drawer" aria-label={`${c.name} details`}>
      <HStack hAlign="between" vAlign="center">
        <VStack gap={0}>
          <Heading level={3}>{c.name}</Heading>
          <Text type="supporting" color="secondary">
            {c.category}
          </Text>
        </VStack>
        <Button label="Close" variant="ghost" onClick={onClose} />
      </HStack>

      <VStack gap={3}>
        <Heading level={5}>Details</Heading>
        <label>
          Name
          <input value={val("name")} onChange={set("name")} />
        </label>
        <label>
          Website
          <input type="url" value={val("website")} onChange={set("website")} />
        </label>
        <label>
          Careers URL
          <input
            type="url"
            value={val("careersUrl")}
            onChange={set("careersUrl")}
          />
        </label>
        <label>
          Category
          <input value={val("category")} onChange={set("category")} />
        </label>
        <label>
          Origin
          <select
            value={val("companyOrigin", "Unknown")}
            onChange={set("companyOrigin")}
          >
            <option>India-origin</option>
            <option>Global</option>
            <option>Unknown</option>
          </select>
        </label>
        <label>
          Business model
          <select
            value={val("businessModel", "Unverified")}
            onChange={set("businessModel")}
          >
            <option>Product</option>
            <option>Product-led platform</option>
            <option>Hardware/product engineering</option>
            <option>Unverified</option>
          </select>
        </label>
        <label>
          Priority
          <select
            value={val("priorityLevel", "Low")}
            onChange={set("priorityLevel")}
          >
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Notes
          <textarea
            value={val("verificationNotes")}
            onChange={set("verificationNotes")}
          />
        </label>
        <Button
          label="Save details"
          variant="secondary"
          onClick={() =>
            void patch(
              `/api/companies/${c.id}`,
              "PATCH",
              {
                name: val("name"),
                ...(val("website") ? { website: val("website") } : {}),
                ...(val("careersUrl") ? { careersUrl: val("careersUrl") } : {}),
                category: val("category"),
                companyOrigin: val("companyOrigin", "Unknown"),
                businessModel: val("businessModel", "Unverified"),
                priorityLevel: val("priorityLevel", "Low"),
                verificationNotes: val("verificationNotes"),
              },
              "Company details saved.",
              "Could not update company details.",
            )
          }
        />
      </VStack>

      <VStack gap={3}>
        <Heading level={5}>Job board</Heading>
        <label>
          Connector
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          >
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label>
          Board ID
          <input
            value={boardId}
            placeholder="Public board identifier"
            onChange={(e) => setBoardId(e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />{" "}
          This exact board is linked from the official careers page
        </label>
        <Button
          label="Test source and verify"
          variant="secondary"
          isDisabled={!confirmed || !boardId || !c.careersUrl}
          onClick={() => void verify()}
        />
        {!c.careersUrl && (
          <Text type="supporting" color="secondary">
            Add an official careers URL first.
          </Text>
        )}
      </VStack>

      <VStack gap={3}>
        <Heading level={5}>Go live</Heading>
        {(!c.classificationVerified || !c.isProductCompany) && (
          <Button
            label="Confirm product company"
            variant="secondary"
            onClick={() =>
              void patch(
                `/api/companies/${c.id}`,
                "PATCH",
                { classificationVerified: true, isProductCompany: true },
                `${c.name} is classified as a product company.`,
                "Could not update classification.",
              )
            }
          />
        )}
        <Button
          label={c.active ? "Disable live discovery" : "Enable live discovery"}
          variant={c.active ? "secondary" : "primary"}
          isDisabled={!canEnable}
          onClick={() =>
            void patch(
              `/api/companies/${c.id}/activation`,
              "POST",
              { active: !c.active },
              c.active ? "Discovery disabled." : "Discovery enabled.",
              "Could not change discovery.",
            )
          }
        />
        <Button
          label="Sync board now"
          variant="secondary"
          isDisabled={!canSync}
          onClick={() => void sync()}
        />
        <Text type="supporting" color="secondary">
          Last verified {fmt(c.verifiedAt)}
          {c.verifiedJobCount != null ? ` · ${c.verifiedJobCount} roles` : ""}
        </Text>
      </VStack>
    </aside>
  );
}
