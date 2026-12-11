"use client";
import { useState } from "react";
import { TextInput } from "@astryxdesign/core/TextInput";

type Props = Omit<Parameters<typeof TextInput>[0], "type">;

// A password field with an eye button that shows or hides what was typed.
export function PasswordInput(props: Props) {
  const [shown, setShown] = useState(false);
  return (
    <span className="pw">
      <TextInput {...props} type={shown ? "text" : "password"} />
      <button
        type="button"
        className="pw-eye"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}
