"use client";
import { useEffect, useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { api } from "../../../lib/api-base";
import { authClient } from "../../../lib/auth-client";

const json = { "content-type": "application/json" };

export default function SettingsPage() {
  const [notice, setNotice] = useState("");
  const [searches, setSearches] = useState<{ id: string; name: string }[]>([]);
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [prefs, setPrefs] = useState({
    enabled: false,
    minimumScore: 85,
    frequency: "daily",
    dailyDigest: true,
  });
  useEffect(() => {
    fetch(`${api}/api/notifications`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setTelegramConnected(Boolean(d.telegramConnected));
        setPrefs({
          enabled: d.enabled,
          minimumScore: d.minimumScore,
          frequency: d.frequency,
          dailyDigest: d.dailyDigest,
        });
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    fetch(`${api}/api/saved-searches`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setSearches)
      .catch(() => {});
  }, []);
  async function deleteSearch(id: string) {
    const r = await fetch(`${api}/api/saved-searches/${id}`, {
      method: "DELETE",
    }).catch(() => null);
    if (r?.ok) setSearches(searches.filter((s) => s.id !== id));
    else setNotice("Could not delete this search.");
  }
  async function savePrefs(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch(`${api}/api/notifications`, {
      method: "PUT",
      headers: json,
      body: JSON.stringify(prefs),
    });
    setNotice(
      r.ok
        ? "Notification settings saved."
        : "Could not save notification settings.",
    );
  }
  async function connectTelegram() {
    const r = await fetch(`${api}/api/notifications/telegram/link`, {
      method: "POST",
      headers: json,
      body: "{}",
    }).catch(() => null);
    const link = r?.ok ? await r.json() : null;
    if (!link?.url) {
      setNotice("Telegram is not available right now.");
      return;
    }
    window.open(link.url, "_blank", "noopener");
    setNotice("Press Start in Telegram, then wait a few seconds.");
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const check = await fetch(`${api}/api/notifications/telegram/check`, {
        method: "POST",
        headers: json,
        body: "{}",
      })
        .then((x) => (x.ok ? x.json() : null))
        .catch(() => null);
      if (check?.connected) {
        setTelegramConnected(true);
        setPrefs((p) => ({ ...p, enabled: true }));
        setNotice("Telegram connected.");
        return;
      }
    }
    setNotice("Telegram was not connected. Try again.");
  }
  async function deleteAccount() {
    if (
      !window.confirm(
        "Delete your account and all your data? This cannot be undone.",
      )
    )
      return;
    const r = await fetch(`${api}/api/me`, {
      method: "DELETE",
      headers: json,
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    if (!r.ok) {
      setNotice("Could not delete the account.");
      return;
    }
    await authClient.signOut().catch(() => undefined);
    location.assign("/login");
  }
  return (
    <VStack gap={4}>
      <Heading level={1}>Settings</Heading>
      {notice && <p className="notice">{notice}</p>}
      <section className="company-panel">
        <Heading level={3}>Telegram alerts</Heading>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="supporting" color="secondary">
            {telegramConnected
              ? "Telegram is connected"
              : "Telegram is not connected"}
          </Text>
          <Button
            label={
              telegramConnected ? "Reconnect Telegram" : "Connect Telegram"
            }
            variant="secondary"
            onClick={() => void connectTelegram()}
          />
          {telegramConnected && (
            <Button
              label="Send test message"
              variant="secondary"
              onClick={async () => {
                const r = await fetch(`${api}/api/notifications/test`, {
                  method: "POST",
                  headers: json,
                  body: "{}",
                });
                setNotice(
                  r.ok
                    ? "Telegram test sent."
                    : "Telegram test failed. Try reconnecting.",
                );
              }}
            />
          )}
        </HStack>
        <form className="form-grid" onSubmit={savePrefs}>
          <CheckboxInput
            label="Enable alerts"
            value={prefs.enabled}
            onChange={(checked) => setPrefs({ ...prefs, enabled: checked })}
          />
          <Selector
            label="Frequency"
            value={prefs.frequency}
            onChange={(value) =>
              setPrefs({ ...prefs, frequency: value ?? "daily" })
            }
            options={[
              { value: "daily", label: "Daily digest" },
              { value: "instant", label: "As soon as found" },
              { value: "weekly", label: "Weekly digest" },
            ]}
          />
          <Selector
            label="Only alert for matches of"
            value={String(prefs.minimumScore)}
            onChange={(value) =>
              setPrefs({ ...prefs, minimumScore: Number(value ?? 85) })
            }
            options={[
              { value: "60", label: "60% and up" },
              { value: "70", label: "70% and up" },
              { value: "85", label: "85% and up" },
              { value: "95", label: "95% and up" },
            ]}
          />
          <CheckboxInput
            label="Group daily and weekly alerts into one message"
            value={prefs.dailyDigest}
            onChange={(checked) => setPrefs({ ...prefs, dailyDigest: checked })}
          />
          <Button
            label="Save notification settings"
            variant="primary"
            type="submit"
          />
        </form>
      </section>
      <section className="company-panel">
        <Heading level={3}>Saved searches</Heading>
        {searches.length === 0 ? (
          <Text type="supporting" color="secondary">
            None yet. Set filters on the Jobs page and choose Save this search.
            We message you on Telegram when new jobs match.
          </Text>
        ) : (
          searches.map((s) => (
            <HStack key={s.id} hAlign="between" vAlign="center" gap={2}>
              <Text>{s.name}</Text>
              <Button
                label="Delete"
                variant="ghost"
                onClick={() => void deleteSearch(s.id)}
              />
            </HStack>
          ))
        )}
      </section>
      <section className="company-panel">
        <Heading level={3}>Account</Heading>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="supporting" color="secondary">
            Deleting your account removes your resumes, applications and matches
          </Text>
          <Button
            label="Delete my account"
            variant="secondary"
            onClick={() => void deleteAccount()}
          />
        </HStack>
      </section>
    </VStack>
  );
}
