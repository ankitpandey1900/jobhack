"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Theme } from "@astryxdesign/core/theme";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { jobhackTheme } from "../themes/jobhack";

type Mode = "system" | "light" | "dark";
const Ctx = createContext<{ mode: Mode; setMode: (mode: Mode) => void }>({
  mode: "system",
  setMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<Mode>("system");
  useEffect(() => {
    const saved = localStorage.getItem("jh-theme");
    if (saved === "light" || saved === "dark" || saved === "system")
      setModeState(saved);
  }, []);
  const setMode = (next: Mode) => {
    setModeState(next);
    localStorage.setItem("jh-theme", next);
  };
  return (
    <Ctx.Provider value={{ mode, setMode }}>
      <Theme theme={jobhackTheme} mode={mode}>
        {children}
      </Theme>
    </Ctx.Provider>
  );
}

export function ThemeToggle() {
  const { mode, setMode } = useContext(Ctx);
  return (
    <SegmentedControl
      label="Color theme"
      size="sm"
      value={mode}
      onChange={(value) => setMode(value as Mode)}
    >
      <SegmentedControlItem value="system" label="Auto" />
      <SegmentedControlItem value="light" label="Light" />
      <SegmentedControlItem value="dark" label="Dark" />
    </SegmentedControl>
  );
}
