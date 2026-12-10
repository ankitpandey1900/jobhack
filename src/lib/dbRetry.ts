import type { PrismaClient } from "@prisma/client";

// The hosted Postgres pooler drops connections now and then. P1001/P1002 mean the query never ran,
// so it is safe to retry; P1017 (connection closed) is retried for reads only.
const neverRan = new Set(["P1001", "P1002"]);
const readOps = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

export function withDbRetry(client: PrismaClient) {
  return client.$extends({
    query: {
      $allOperations: async ({ operation, args, query }) => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await query(args);
          } catch (error) {
            const code = (error as { code?: string }).code ?? "";
            const retryable =
              neverRan.has(code) ||
              (code === "P1017" && readOps.has(operation));
            if (!retryable || attempt >= 3) throw error;
            await new Promise((resolve) =>
              setTimeout(resolve, 500 * (attempt + 1)),
            );
          }
        }
      },
    },
  });
}
