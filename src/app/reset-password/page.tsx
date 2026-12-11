"use client";

import { useState, type FormEvent } from "react";
import { AuthBrand } from "../../components/Logo";
import { PasswordInput } from "../../components/PasswordInput";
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

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function reset(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    const token =
      new URLSearchParams(window.location.search).get("token") ?? "";
    if (!token) {
      setError("This reset link is missing or invalid. Request a new one.");
      return;
    }
    if (password.length < 12) {
      setError("Choose a password with at least 12 characters.");
      return;
    }
    setLoading(true);
    try {
      const result = await authClient.resetPassword({
        newPassword: password,
        token,
      });
      if (result.error) {
        setError(result.error.message ?? "Could not reset password.");
        return;
      }
      setMessage("Your password was updated. Sign in with the new password.");
    } catch {
      setError("We could not reach the account service. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-screen">
      <Center axis="both" padding={6}>
        <VStack gap={4} hAlign="center" maxWidth="25rem" width="100%">
          <AuthBrand />
          <Heading level={1}>Choose a new password</Heading>
          <Card padding={6} width="100%">
            <form onSubmit={reset}>
              <VStack gap={4}>
                <Text color="secondary">
                  Use at least 12 characters. Your other sessions will be
                  revoked.
                </Text>
                {error && <Banner status="error" title={error} />}
                {message && <Banner status="success" title={message} />}
                <PasswordInput
                  label="New password"

                  autoComplete="new-password"
                  value={password}
                  onChange={setPassword}
                  isRequired
                  hasAutoFocus
                />
                <Button
                  label="Update password"
                  variant="primary"
                  type="submit"
                  isLoading={loading}
                />
                {message && <Link href="/login">Back to sign in</Link>}
              </VStack>
            </form>
          </Card>
        </VStack>
      </Center>
    </main>
  );
}
