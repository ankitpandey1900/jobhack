import type { SVGProps } from "react";

// One set: 16px grid, 1.5 stroke, currentColor.
const base = (props: SVGProps<SVGSVGElement>, children: React.ReactNode) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    {children}
  </svg>
);

export const OverviewIcon = (p: SVGProps<SVGSVGElement>) =>
  base(
    p,
    <>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </>,
  );
export const SearchIcon = (p: SVGProps<SVGSVGElement>) =>
  base(
    p,
    <>
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" />
    </>,
  );
export const ApplicationsIcon = (p: SVGProps<SVGSVGElement>) =>
  base(
    p,
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M5 7h6M5 10h4" />
    </>,
  );
export const CompaniesIcon = (p: SVGProps<SVGSVGElement>) =>
  base(
    p,
    <>
      <path d="M3 14V3.5A1.5 1.5 0 0 1 4.5 2h5A1.5 1.5 0 0 1 11 3.5V14M11 6h1.5A1.5 1.5 0 0 1 14 7.5V14M2 14h12" />
      <path d="M6 5h2M6 8h2" />
    </>,
  );
export const ProfileIcon = (p: SVGProps<SVGSVGElement>) =>
  base(
    p,
    <>
      <circle cx="8" cy="5.5" r="2.5" />
      <path d="M3 14c.5-2.5 2.5-4 5-4s4.5 1.5 5 4" />
    </>,
  );
export const SettingsIcon = (p: SVGProps<SVGSVGElement>) =>
  base(
    p,
    <>
      <path d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7" />
      <circle cx="10.5" cy="4.5" r="1.5" />
      <circle cx="5.5" cy="11.5" r="1.5" />
    </>,
  );
export const UsersIcon = (p: SVGProps<SVGSVGElement>) =>
  base(
    p,
    <>
      <circle cx="6" cy="5.5" r="2.25" />
      <path d="M2 13c.4-2.2 2-3.5 4-3.5s3.6 1.3 4 3.5" />
      <circle cx="11.5" cy="6" r="1.75" />
      <path d="M11 9.6c1.7.1 2.7 1.2 3 3" />
    </>,
  );
