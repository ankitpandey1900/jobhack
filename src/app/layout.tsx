import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./styles.css";
import { Theme } from "@astryxdesign/core/theme";
import { jobhackTheme } from "../themes/jobhack";
import "../themes/jobhack.css";
import type { ReactNode } from "react";
export const metadata = {
  title: "JobHack | India product jobs",
  description: "Find and track product-company opportunities in India.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Theme theme={jobhackTheme} mode="system">
          {children}
        </Theme>
      </body>
    </html>
  );
}
