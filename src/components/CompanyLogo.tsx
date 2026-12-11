import { Avatar } from "@astryxdesign/core/Avatar";

// Shows the company's icon, or its initials when it has no website or no icon.
export function CompanyLogo({
  name,
  website,
  size = 36,
}: {
  name: string;
  website?: string | null;
  size?: 24 | 32 | 36 | 40;
}) {
  let domain = "";
  try {
    domain = website ? new URL(website).hostname.replace(/^www\./, "") : "";
  } catch {}
  return (
    <Avatar
      name={name}
      src={domain ? `/api/logo/${domain}` : undefined}
      shape="rounded"
      size={size}
      tooltip={false}
    />
  );
}
