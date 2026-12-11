import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";

// The mark: a briefcase with a terminal prompt, job plus hack. Orange tile with a white glyph in light mode, black tile with an orange glyph in dark mode.
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="JobHack"
    >
      <rect className="logo-tile" width="64" height="64" rx="16" />
      <rect
        x=".75"
        y=".75"
        width="62.5"
        height="62.5"
        rx="15.25"
        fill="none"
        className="logo-ring"
        strokeWidth="1.5"
      />
      <g
        fill="none"
        className="logo-glyph"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M24 22v-3.5a3.5 3.5 0 0 1 3.5-3.5h9a3.5 3.5 0 0 1 3.5 3.5V22" />
        <rect x="12" y="22" width="40" height="28" rx="7" />
        <path d="M24 31l6.5 5-6.5 5" />
        <path d="M35 41h6" />
      </g>
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <HStack gap={2} vAlign="center">
      <LogoMark size={size} />
      <Heading level={4}>JobHack</Heading>
    </HStack>
  );
}

// Centered brand block for the top of sign-in style screens.
export function AuthBrand() {
  return (
    <VStack gap={2} hAlign="center">
      <LogoMark size={56} />
      <Heading level={3}>JobHack</Heading>
      <Text type="supporting" color="secondary">
        Product jobs in India, matched to your resume
      </Text>
    </VStack>
  );
}
