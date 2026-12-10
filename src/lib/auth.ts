import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin } from "better-auth/plugins";
import { prisma } from "./prisma";
import { verificationRequired } from "./verification";
import { sendAuthEmail } from "./email";

const baseURL = process.env.APP_BASE_URL ?? "http://localhost:3000";
const secret = process.env.BETTER_AUTH_SECRET;

if (!secret) {
  throw new Error("BETTER_AUTH_SECRET must be configured in the environment.");
}
if (process.env.NODE_ENV === "production" && !process.env.APP_BASE_URL) {
  throw new Error(
    "APP_BASE_URL must be configured for production authentication.",
  );
}

export const auth = betterAuth({
  appName: "JobHack",
  baseURL,
  secret,
  trustedOrigins: [baseURL, process.env.WEB_ORIGIN].filter(
    (origin): origin is string => Boolean(origin),
  ),
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    transaction: true,
  }),
  advanced: {
    database: { generateId: "uuid" },
    useSecureCookies: process.env.NODE_ENV === "production",
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    requireEmailVerification: verificationRequired,
    autoSignIn: !verificationRequired,
    revokeSessionsOnPasswordReset: true,
    customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
      ...coreFields,
      role: "user",
      banned: false,
      banReason: null,
      banExpires: null,
      ...additionalFields,
      id,
    }),
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail(user.email, "Reset your JobHack password", url);
    },
  },
  emailVerification: {
    sendOnSignUp: verificationRequired,
    autoSignInAfterVerification: false,
    expiresIn: 24 * 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail(user.email, "Verify your JobHack account", url);
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 3600, max: 10 },
      "/request-password-reset": { window: 3600, max: 5 },
      "/send-verification-email": { window: 3600, max: 5 },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  plugins: [admin({ defaultRole: "user" })],
  databaseHooks: {
    user: {
      update: {
        after: async (user) => {
          const initialAdminEmail =
            process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
          if (
            initialAdminEmail &&
            user.email.trim().toLowerCase() === initialAdminEmail &&
            user.emailVerified &&
            user.role !== "admin"
          ) {
            await prisma.user.update({
              where: { id: user.id },
              data: { role: "admin" },
            });
          }
        },
      },
    },
  },
});
