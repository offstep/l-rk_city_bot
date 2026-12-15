# LÜRK CITY

Persistent multiplayer city simulation operated through Telegram.

## Requirements

- Node.js 20+
- A Telegram bot token from [@BotFather](https://t.me/BotFather)
- A PostgreSQL database (the project is configured for Neon)

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create your local environment file:

   ```bash
   cp .env.example .env
   ```

3. Set `TELEGRAM_BOT_TOKEN` and `DATABASE_URL` in `.env`.
4. Apply the initial database migration from `migrations/0001_init.sql` to your Neon database.
5. Start the bot:

   ```bash
   npm run dev
   ```

## Commands

- `/start` — register / enter the city
- `/profile` — show player profile
- `/city` — list city districts
- `/news` — latest world events
- `/help` — command guide

## Security

- Never commit `.env`.
- Never share your Telegram bot token.
- Rotate the token with @BotFather immediately if it is exposed.
- The simulation engine, AI analysis and narrative generation will be kept as separate layers. AI-generated suggestions must not directly modify balances or permissions.

## Deployment

The Telegram bot currently uses long polling and must run as a persistent worker (for example, Railway). Vercel can host a future web dashboard and HTTP API. Do not run this long-polling process as a short-lived Vercel Function.
