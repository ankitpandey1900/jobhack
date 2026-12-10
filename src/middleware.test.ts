import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

describe("auth-aware middleware routing", () => {
  it("lets unauthenticated Better Auth endpoints return their own responses", async () => {
    const response = await middleware(
      new NextRequest("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
      }),
    );

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("location")).toBeNull();
  });

  it("keeps protecting app pages from users without a session cookie", async () => {
    const response = await middleware(
      new NextRequest("http://localhost:3000/applications"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain(
      "/login?next=%2Fapplications",
    );
  });
});
