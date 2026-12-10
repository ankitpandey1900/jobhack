# Launching JobHack

Anyone can register with an email and password and start using it. No invite code, no email domain.
Run `npm run preflight` with the production variables at any time to see what is still missing.

## What you need

- A GitHub account (to hold the code)
- Vercel (web app, free)
- Railway, Render or Fly (the API, about 5 USD a month)
- Supabase (database, already set up; use a paid plan for reliability)
- A Telegram bot (free, 2 minutes)

## Steps

1. **Rotate secrets that were shared in chat:** the Supabase password and the Groq key.
2. **Telegram bot:** in Telegram message @BotFather, send `/newbot`, copy the token.
3. **Make three random secrets** (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` three times): `BETTER_AUTH_SECRET`, `API_BEARER_TOKEN`, `JOB_HUNTER_API_TOKEN`.
4. **Push the code** to a private GitHub repo.
5. **Deploy the API** from `Dockerfile.api`. Add a volume at `/data/resumes` or uploaded resumes are lost on each deploy. Set:
   `DATABASE_URL`, `DIRECT_URL`, `API_HOST=0.0.0.0`, `API_PORT=4000`, `API_BEARER_TOKEN`, `JOB_HUNTER_API_TOKEN`, `BETTER_AUTH_SECRET`, `TELEGRAM_BOT_TOKEN`, `GROQ_API_KEY`, `RESUME_STORAGE_DIR=/data/resumes`, `REQUIRE_EMAIL_VERIFICATION=false`, `NODE_ENV=production`, plus `WEB_ORIGIN` and `APP_BASE_URL` (your Vercel address, once you have it).
6. **Deploy the web app on Vercel** with `API_INTERNAL_URL` (the API address), `API_BEARER_TOKEN`, `BETTER_AUTH_SECRET`, `DATABASE_URL`, `DIRECT_URL`, `APP_BASE_URL`, `WEB_ORIGIN`, `ALLOW_USER_REGISTRATION=true`, `REQUIRE_EMAIL_VERIFICATION=false`, `INITIAL_ADMIN_EMAIL`.
7. **Hourly job sync:** in the GitHub repo add the variable `JOB_HUNTER_API_URL` (the API address) and the secret `JOB_HUNTER_API_TOKEN`. Run the "Job board sync and digest" workflow once by hand.
8. **Check:** `npm run preflight`, then register a test account on the live site.
9. **Share the address** with your friends.

## How a friend uses it

Register, sign in. Open **Profile**: add roles, cities and skills, upload a resume, check what was read, confirm. Open **Settings** and press Connect Telegram, then Start in the bot. **Discover jobs** shows ranked matches; **Applications** tracks what they applied for.

## Limits to know

- Email verification is off, so password reset by email does not work. If someone forgets a password, an admin must reset it.
- Your admin account already exists. A brand new database would need its first admin set by hand.
- Applying is manual: alerts carry the apply link and a prepared draft.
- Rate limits are kept in memory, which is fine for one web server.
- Supabase free projects pause and the connection has dropped often in testing. Use a paid plan.
