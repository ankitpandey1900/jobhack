"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Selector } from "@astryxdesign/core/Selector";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
} from "@astryxdesign/core/Table";
import { api } from "../../../../lib/api-base";
import { ago, syncHealth } from "../../../../domain/syncHealth";
import { useSession } from "../../session";
import { CompanyLogo } from "../../../../components/CompanyLogo";

const STATUSES = ["Verified", "Pending", "Unverified", "Failed", "Disabled"];
const PRIORITIES = ["High", "Medium", "Low"];
const PROVIDERS = [
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
  "jooble",
  "workday",
  "amazon",
];
const dot = {
  Verified: "success",
  Pending: "warning",
  Failed: "error",
  Unverified: "neutral",
  Disabled: "neutral",
} as const;
const emptyDraft = {
  name: "",
  website: "",
  careersUrl: "",
  category: "",
  provider: "",
  boardId: "",
};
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
  const [loaded, setLoaded] = useState(false);
  const [filters, setFilters] = useState({
    search: "",
    category: "",
    status: "",
    priority: "",
  });
  const [sort, setSort] = useState<
    { sortKey: string; direction: "ascending" | "descending" }[]
  >([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPriority, setBulkPriority] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);

  const load = () =>
    fetch(`${api}/api/companies`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setCompanies)
      .catch(() => {})
      .finally(() => setLoaded(true));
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
    const matching = companies.filter(
      (c) =>
        (!term ||
          `${c.name} ${c.category} ${c.atsProvider ?? ""}`
            .toLowerCase()
            .includes(term)) &&
        (!filters.category || c.category === filters.category) &&
        (!filters.status || status(c) === filters.status) &&
        (!filters.priority || c.priorityLevel === filters.priority),
    );
    const by = sort[0];
    if (!by) return matching;
    const sign = by.direction === "ascending" ? 1 : -1;
    return [...matching].sort((a, b) =>
      by.sortKey === "roles"
        ? sign * (a.openJobs - b.openJobs)
        : sign * a.name.localeCompare(b.name),
    );
  }, [companies, filters, sort]);
  const sortPlugin = useTableSortable({ sort, onSortChange: setSort });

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
  const health = syncHealth(companies);
  const topBoards = [...companies]
    .filter((c) => (c.openJobs ?? 0) > 0)
    .sort((a, b) => b.openJobs - a.openJobs)
    .slice(0, 8);
  const maxJobs = Math.max(1, ...topBoards.map((c) => c.openJobs));
  const totalJobs = companies.reduce((n, c) => n + (c.openJobs ?? 0), 0);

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
    const f = draft;
    const r = await fetch(`${api}/api/companies`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({
        name: f.name,
        website: f.website,
        careersUrl: f.careersUrl,
        category: f.category,
        ...(f.provider ? { provider: f.provider } : {}),
        ...(f.boardId ? { boardId: f.boardId } : {}),
        classificationVerified: false,
        isProductCompany: false,
      }),
    });
    if (r.ok) {
      void load();
      setDraft(emptyDraft);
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
            Only verified companies with an enabled board enter the job feed.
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
          <TextInput
            label="Company name"
            isRequired
            value={draft.name}
            onChange={(value) => setDraft({ ...draft, name: value })}
          />
          <TextInput
            label="Website URL"
            type="url"
            value={draft.website}
            onChange={(value) => setDraft({ ...draft, website: value })}
          />
          <TextInput
            label="Official careers URL"
            type="url"
            value={draft.careersUrl}
            onChange={(value) => setDraft({ ...draft, careersUrl: value })}
          />
          <TextInput
            label="Category"
            placeholder="SaaS, fintech…"
            isRequired
            value={draft.category}
            onChange={(value) => setDraft({ ...draft, category: value })}
          />
          <Selector
            label="ATS connector"
            placeholder="None yet"
            hasClear
            value={draft.provider || null}
            onChange={(value) => setDraft({ ...draft, provider: value ?? "" })}
            options={PROVIDERS}
          />
          <TextInput
            label="Board identifier"
            placeholder="Public board identifier"
            value={draft.boardId}
            onChange={(value) => setDraft({ ...draft, boardId: value })}
          />
          <Button
            label="Save to review queue"
            variant="primary"
            type="submit"
          />
        </form>
      )}

      {loaded && (
        <Card>
          <VStack gap={2}>
            <Heading level={4}>Sync health</Heading>
            <Text className={health.stalled ? "sync-bad" : undefined}>
              {health.minutesAgo === null
                ? "No live company has synced yet"
                : `${health.stalled ? "Stalled. " : ""}Last sync ${ago(health.minutesAgo)}`}
            </Text>
            {health.behind.length > 0 && (
              <Text type="supporting" color="secondary">
                Not synced in over 3 hours ({health.behind.length}):{" "}
                {health.behind.slice(0, 8).join(", ")}
                {health.behind.length > 8 ? "…" : ""}
              </Text>
            )}
            {health.failing.length > 0 && (
              <Text type="supporting" color="secondary">
                Last sync failed ({health.failing.length}):{" "}
                {health.failing
                  .slice(0, 6)
                  .map((f) => `${f.name} (${f.error})`)
                  .join(", ")}
                {health.failing.length > 6 ? "…" : ""}
              </Text>
            )}
          </VStack>
        </Card>
      )}

      <Grid columns={{ minWidth: 180, max: 4, repeat: "fit" }} gap={3}>
        {[
          ["Companies", companies.length, "In the registry"],
          ["Verified", counts.Verified ?? 0, "Board tested and confirmed"],
          ["Live discovery", live.length, "Synced every hour"],
          ["Open roles", totalJobs, "Open now, after the tech filter"],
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
                        width: `${(c.openJobs / maxJobs) * 100}%`,
                      }}
                    />
                  </span>
                  <Text type="supporting" color="secondary" className="bar-num">
                    {c.openJobs}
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
        <TextInput
          label="Search"
          placeholder="Name, category, ATS"
          hasClear
          startIcon="search"
          value={filters.search}
          onChange={(value) => setFilters({ ...filters, search: value })}
        />
        <Selector
          label="Category"
          hasClear
          placeholder="All"
          value={filters.category || null}
          onChange={(value) =>
            setFilters({ ...filters, category: value ?? "" })
          }
          options={categories}
        />
        <Selector
          label="Status"
          hasClear
          placeholder="All"
          value={filters.status || null}
          onChange={(value) => setFilters({ ...filters, status: value ?? "" })}
          options={STATUSES}
        />
        <Selector
          label="Priority"
          hasClear
          placeholder="All"
          value={filters.priority || null}
          onChange={(value) =>
            setFilters({ ...filters, priority: value ?? "" })
          }
          options={PRIORITIES}
        />
        <Text type="supporting" color="secondary">
          {rows.length} of {companies.length}
        </Text>
      </HStack>

      {selected.length > 0 && (
        <HStack gap={3} wrap="wrap" vAlign="end" className="company-panel">
          <Text type="label">{selected.length} selected</Text>
          <Selector
            label="Bulk status"
            hasClear
            isLabelHidden
            placeholder="Set status…"
            value={bulkStatus || null}
            onChange={(value) => setBulkStatus(value ?? "")}
            options={["Unverified", "Pending", "Failed", "Disabled"]}
          />
          <Button
            label="Apply"
            variant="secondary"
            isDisabled={!bulkStatus}
            onClick={() =>
              void bulk({ verificationStatus: bulkStatus }, "status")
            }
          />
          <Selector
            label="Bulk priority"
            hasClear
            isLabelHidden
            placeholder="Set priority…"
            value={bulkPriority || null}
            onChange={(value) => setBulkPriority(value ?? "")}
            options={PRIORITIES}
          />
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

      {!loaded && (
        <VStack gap={2} role="status" aria-label="Loading companies">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} width="100%" height={44} index={i} />
          ))}
        </VStack>
      )}
      <Table
        data={rows}
        idKey="id"
        density="compact"
        hasHover
        plugins={{ sort: sortPlugin }}
        emptyState={
          <Text color="secondary">No companies match these filters.</Text>
        }
        columns={[
          {
            key: "select",
            width: pixel(48),
            header: (
              <CheckboxInput
                label="Select all visible"
                isLabelHidden
                value={allVisible}
                onChange={(checked) =>
                  setSelected(
                    checked
                      ? [...new Set([...selected, ...rows.map((c) => c.id)])]
                      : selected.filter((id) => !rows.some((c) => c.id === id)),
                  )
                }
              />
            ),
            renderCell: (c: any) => (
              <CheckboxInput
                label={`Select ${c.name}`}
                isLabelHidden
                value={selected.includes(c.id)}
                onChange={(checked) =>
                  setSelected(
                    checked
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
            sortable: true,
            width: proportional(2, { minWidth: 200 }),
            renderCell: (c: any) => (
              <HStack gap={2} vAlign="center">
                <CompanyLogo name={c.name} website={c.website} size={32} />
                <VStack gap={0} hAlign="start">
                  <Button
                    label={c.name}
                    variant="ghost"
                    onClick={() => setOpenId(c.id)}
                  />
                  <Text type="supporting" color="secondary">
                    {c.category}
                  </Text>
                </VStack>
              </HStack>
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
            sortable: true,
            width: pixel(80),
            align: "end",
            renderCell: (c: any) => (
              <Text type="supporting">{c.openJobs ?? "—"}</Text>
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
  const set = (k: string) => (value: string | null) =>
    setEdit({ ...edit, [k]: value ?? "" });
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
        <TextInput label="Name" value={val("name")} onChange={set("name")} />
        <TextInput
          label="Website"
          type="url"
          value={val("website")}
          onChange={set("website")}
        />
        <TextInput
          label="Careers URL"
          type="url"
          value={val("careersUrl")}
          onChange={set("careersUrl")}
        />
        <TextInput
          label="Category"
          value={val("category")}
          onChange={set("category")}
        />
        <Selector
          label="Origin"
          value={val("companyOrigin", "Unknown")}
          onChange={set("companyOrigin")}
          options={["India-origin", "Global", "Unknown"]}
        />
        <Selector
          label="Business model"
          value={val("businessModel", "Unverified")}
          onChange={set("businessModel")}
          options={[
            "Product",
            "Product-led platform",
            "Hardware/product engineering",
            "Services",
            "Unverified",
          ]}
        />
        <Selector
          label="Priority"
          value={val("priorityLevel", "Low")}
          onChange={set("priorityLevel")}
          options={PRIORITIES}
        />
        <TextArea
          label="Notes"
          rows={3}
          value={val("verificationNotes")}
          onChange={set("verificationNotes")}
        />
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
        <Selector
          label="Connector"
          value={provider}
          onChange={(value) => setProvider(value ?? provider)}
          options={PROVIDERS}
        />
        <TextInput
          label="Board ID"
          placeholder="Public board identifier"
          value={boardId}
          onChange={(value) => setBoardId(value)}
        />
        <CheckboxInput
          label="This exact board is linked from the official careers page"
          value={confirmed}
          onChange={(checked) => setConfirmed(checked)}
        />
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
          {c.openJobs != null ? ` · ${c.openJobs} roles` : ""}
        </Text>
      </VStack>
    </aside>
  );
}
