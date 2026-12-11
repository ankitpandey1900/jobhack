"use client";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { HStack } from "@astryxdesign/core/HStack";

// Shows the company's icon, or its initials when it has no website or no icon.
// The icon is requested only once the logo scrolls near the screen, so a long list does not fetch 100 icons at once.
export function CompanyLogo({
  name,
  website,
  size = 36,
}: {
  name: string;
  website?: string | null;
  size?: 24 | 32 | 36 | 40;
}) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const watcher = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && setNear(true),
      { rootMargin: "300px" },
    );
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [near]);
  let domain = "";
  try {
    domain = website ? new URL(website).hostname.replace(/^www\./, "") : "";
  } catch {}
  return (
    <HStack ref={ref}>
      <Avatar
        name={name}
        src={domain && near ? `/api/logo/${domain}?v=2` : undefined}
        shape="rounded"
        size={size}
        tooltip={false}
      />
    </HStack>
  );
}
