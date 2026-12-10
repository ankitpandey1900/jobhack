import { PrismaClient } from "@prisma/client";
import { withDbRetry } from "./dbRetry";

const create = () =>
  withDbRetry(
    new PrismaClient({
      log: ["error"],
      transactionOptions: { maxWait: 10_000, timeout: 30_000 },
    }),
  );
const globalForPrisma = globalThis as unknown as {
  prisma?: ReturnType<typeof create>;
};
export const prisma = globalForPrisma.prisma ?? create();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
