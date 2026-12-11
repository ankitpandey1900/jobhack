"use client";

import { useState, type FormEvent } from "react";
import { ThemeToggle } from "../ThemeProvider";
import { AuthBrand } from "../../components/Logo";
import { Center } from "@astryxdesign/core/Center";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Link } from "@astryxdesign/core/Link";
import { authClient } from "../../lib/auth-client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const verification =
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("verification") ?? "");

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setError("");
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError("Enter both your email and password to sign in.");
      return;
    }
    setLoading(true);
    try {
      const result = await authClient.signIn.email({
        email: cleanEmail,
        password,
      });
      if (result.error) {
        setError(result.error.message ?? "Sign-in failed.");
        return;
      }
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.assign(
        next?.startsWith("/") && !next.startsWith("//") ? next : "/",
      );
    } catch {
      setError("We could not reach the account service. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-screen">
      <div className="auth-theme">
        <ThemeToggle />
      </div>
      <Center axis="both" padding={6}>
        <VStack gap={4} hAlign="center" maxWidth="25rem" width="100%">
          <AuthBrand />
          <Heading level={1}>Sign in</Heading>
          <Card padding={6} width="100%">
            <form onSubmit={signIn}>
              <VStack gap={4}>
                <Text color="secondary">
                  Your resume, matches and applications stay private to you.
                </Text>
                {verification === "success" && (
                  <Banner
                    status="success"
                    title="Email verified. You can sign in."
                  />
                )}
                {verification === "invalid" && (
                  <Banner
                    status="error"
                    title="That verification link is invalid or expired."
                  />
                )}
                {error && <Banner status="error" title={error} />}
                <TextInput
                  label="Email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={setEmail}
                  isRequired
                  hasAutoFocus
                />
                <TextInput
                  label="Password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={setPassword}
                  isRequired
                />
                <Button
                  label="Sign in"
                  variant="primary"
                  type="submit"
                  isLoading={loading}
                />
                <HStack hAlign="between" wrap="wrap" gap={2}>
                  <Link href="/register">Create an account</Link>
                  <Link href="/forgot-password">Forgot password?</Link>
                </HStack>
              </VStack>
            </form>
          </Card>
        </VStack>
      </Center>
    </main>
  );
}
