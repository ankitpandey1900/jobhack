"use client";

import { useState, type FormEvent } from "react";
import { Center } from "@astryxdesign/core/Center";
import { VStack } from "@astryxdesign/core/VStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Link } from "@astryxdesign/core/Link";
import { authClient } from "../../lib/auth-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function requestReset(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter a valid email address to request a password reset.");
      return;
    }
    setLoading(true);
    try {
      const result = await authClient.requestPasswordReset({
        email: cleanEmail,
        redirectTo: "/reset-password",
      });
      if (result.error) {
        setError(result.error.message ?? "Could not request a reset.");
        return;
      }
      setMessage(
        "If the account exists, a password reset link will arrive shortly.",
      );
    } catch {
      setError("We could not reach the account service. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-screen">
      <header className="auth-masthead">
        <strong>JH</strong>
        <p>JobHack</p>
      </header>
      <Center axis="both" padding={6}>
        <VStack gap={4} hAlign="center" maxWidth="25rem" width="100%">
          <Heading level={1}>Reset password</Heading>
          <Card padding={6} width="100%">
            <form onSubmit={requestReset}>
              <VStack gap={4}>
                <Text color="secondary">
                  If an account exists for that email, we’ll send a one-time
                  reset link.
                </Text>
                {error && <Banner status="error" title={error} />}
                {message && <Banner status="success" title={message} />}
                <TextInput
                  label="Email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={setEmail}
                  isRequired
                  hasAutoFocus
                />
                <Button
                  label="Send reset link"
                  variant="primary"
                  type="submit"
                  isLoading={loading}
                />
                <Link href="/login">Back to sign in</Link>
              </VStack>
            </form>
          </Card>
        </VStack>
      </Center>
    </main>
  );
}
