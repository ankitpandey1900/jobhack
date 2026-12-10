import { defineTheme } from "@astryxdesign/core/theme";

// Token order is [light, dark]. Dark mode is pure black: hierarchy comes from the 1px border,
// spacing and type, never from charcoal fills.
export const jobhackTheme = defineTheme({
  name: "jobhack",
  tokens: {
    // bg / surface / surface2 / cardBg / inputBg
    "--color-background-body": ["#F8FAFC", "#000000"],
    "--color-background-surface": ["#FFFFFF", "#000000"],
    "--color-background-card": ["#FFFFFF", "#000000"],
    "--color-background-muted": ["#F1F5F9", "#000000"],
    // textPrimary / textSecondary / textMuted
    "--color-text-primary": ["#0F172A", "#FFFFFF"],
    "--color-text-secondary": ["#475569", "#9CA3AF"],
    // orange (brand action, selected state)
    "--color-accent": ["#FF4D26", "#FF4D26"],
    "--color-on-accent": ["#FFFFFF", "#FFFFFF"],
    // border / cardBorder
    "--color-border": ["#E2E8F0", "#2A2D38"],
    "--color-border-emphasized": ["#E2E8F0", "#2A2D38"],
    // semantic colors keep their meaning only
    "--color-success": ["#16A34A", "#22C55E"],
    "--color-warning": ["#B45309", "#FBBF24"],
    "--color-error": ["#DC2626", "#EF4444"],
    "--color-info": ["#0284C7", "#38BDF8"],
  },
  components: {
    card: {
      base: {
        borderRadius: "1rem",
        borderColor: "var(--color-border)",
        boxShadow: "none",
      },
    },
    button: {
      base: { borderRadius: "0.75rem", fontWeight: "600" },
    },
  },
});
