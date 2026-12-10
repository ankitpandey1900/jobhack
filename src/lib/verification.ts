// Set REQUIRE_EMAIL_VERIFICATION=false to let people sign in right after registering. That is the
// simple option when no email domain is verified, because the email provider would not deliver the link.
export const verificationRequired =
  process.env.REQUIRE_EMAIL_VERIFICATION !== "false";
