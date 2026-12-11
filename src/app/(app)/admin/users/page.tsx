"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { api } from "../../../../lib/api-base";
import { useSession } from "../../session";

export default function UsersAdminPage() {
  const session = useSession();
  const router = useRouter();
  const [users, setUsers] = useState<any[] | null>(null);
  useEffect(() => {
    if (session && session.role !== "admin") router.replace("/");
    if (session?.role === "admin")
      fetch(`${api}/api/admin/users`)
        .then((r) => (r.ok ? r.json() : []))
        .then(setUsers)
        .catch(() => setUsers([]));
  }, [session, router]);
  if (session?.role !== "admin") return null;
  return (
    <VStack gap={4}>
      <Heading level={1}>Users</Heading>
      <Text type="supporting" color="secondary">
        {users ? `${users.length} accounts` : "Loading"}
      </Text>
      {!users && (
        <VStack gap={2} role="status" aria-label="Loading users">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} width="100%" height={44} index={i} />
          ))}
        </VStack>
      )}
      <VStack gap={2}>
        {(users ?? []).map((u) => (
          <HStack key={u.id} hAlign="between" vAlign="center" wrap="wrap">
            <VStack gap={0}>
              <Text type="label">{u.name || u.email}</Text>
              <Text type="supporting" color="secondary">
                {u.email}
              </Text>
            </VStack>
            <Text type="supporting" color="secondary">
              {u.role} · {u.emailVerified ? "verified" : "unverified"}
              {u.banned ? " · banned" : ""} · {u._count.resumes} resumes ·{" "}
              {u._count.applications} applications · joined{" "}
              {new Date(u.createdAt).toLocaleDateString()}
            </Text>
          </HStack>
        ))}
      </VStack>
    </VStack>
  );
}
