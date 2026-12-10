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

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resending, setResending] = useState(false);

  async function register(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) {
      setError("Enter your name to create an account.");
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(
        "Enter a valid email address so we can send your verification link.",
      );
      return;
    }
    if (password.length < 12) {
      setError("Choose a password with at least 12 characters.");
      return;
    }
    setVerificationSent(true);
    setLoading(true);
    try {
      const result = await authClient.signUp.email(
        {
          name: cleanName,
          email: cleanEmail,
          password,
          callbackURL: "/login?verification=success",
        },
        inviteCode.trim()
          ? { headers: { "x-invite-code": inviteCode.trim() } }
          : undefined,
      );
      if (result.error) {
        setError(result.error.message ?? "Could not create the account.");
        return;
      }
      if (result.data?.token) {
        window.location.href = "/";
        return;
      }
      setMessage(
        "If this address can receive a new verification link, it will arrive shortly.",
      );
    } catch {
      setError("We could not reach the account service. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function resendVerification() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter the email address you used to create your account.");
      return;
    }
    setError("");
    setResending(true);
    try {
      const result = await authClient.sendVerificationEmail({
        email: cleanEmail,
        callbackURL: "/login?verification=success",
      });
      if (result.error) {
        setError(
          result.error.message ?? "Could not request a verification link.",
        );
        return;
      }
      setMessage(
        "If this address can receive a new verification link, it will arrive shortly.",
      );
    } catch {
      setError("We could not reach the account service. Please try again.");
    } finally {
      setResending(false);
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
          <Heading level={1}>Create your account</Heading>
          <Card padding={6} width="100%">
            <form onSubmit={register}>
              <VStack gap={4}>
                <Text color="secondary">
                  Verify your email before signing in. Use at least 12
                  characters for your password.
                </Text>
                {error && <Banner status="error" title={error} />}
                {message && <Banner status="success" title={message} />}
                <TextInput
                  label="Name"
                  autoComplete="name"
                  value={name}
                  onChange={setName}
                  isRequired
                  hasAutoFocus
                />
                <TextInput
                  label="Email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={setEmail}
                  isRequired
                />
                <TextInput
                  label="Password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={setPassword}
                  isRequired
                />
                <TextInput
                  label="Invite code"
                  value={inviteCode}
                  onChange={setInviteCode}
                />
                <Button
                  label="Create account"
                  variant="primary"
                  type="submit"
                  isLoading={loading}
                />
                {verificationSent && (
                  <Button
                    label="Resend verification email"
                    variant="secondary"
                    type="button"
                    isLoading={resending}
                    onClick={resendVerification}
                  />
                )}
                <Link href="/login">Back to sign in</Link>
              </VStack>
            </form>
          </Card>
        </VStack>
      </Center>
    </main>
  );
}
