import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./styles.css";
import { ThemeProvider } from "./ThemeProvider";
import "../themes/jobhack.css";
import type { ReactNode } from "react";
export const metadata = {
  title: "JobHack | India product jobs",
  description: "Find and track product-company opportunities in India.",
  appleWebApp: { capable: true, title: "JobHack", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};
export const viewport = { themeColor: "#0B0B0F" };
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
