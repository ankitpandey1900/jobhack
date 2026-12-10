import { Center } from "@astryxdesign/core/Center";
import { VStack } from "@astryxdesign/core/VStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";

export default function CompleteRegistrationPage() {
  return (
    <main className="auth-screen">
      <header className="auth-masthead">
        <strong>JH</strong>
        <p>JobHack</p>
      </header>
      <Center axis="both" padding={6}>
        <VStack gap={4} hAlign="center" maxWidth="27rem" width="100%">
          <Heading level={1}>Continue to your account</Heading>
          <Card padding={6} width="100%">
            <VStack gap={3}>
              <Text color="secondary">
                This is an older registration link. Create an account with your
                email and password, then verify your email from the message we
                send. If you already verified your address, sign in below.
              </Text>
              <Link href="/register">Create an account</Link>
              <Link href="/login">Go to sign in</Link>
            </VStack>
          </Card>
        </VStack>
      </Center>
    </main>
  );
}
