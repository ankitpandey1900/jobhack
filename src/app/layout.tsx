import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./styles.css";
import { ThemeProvider } from "./ThemeProvider";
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
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
