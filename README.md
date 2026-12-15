# LÜRK CITY — Telegram bot

Persistent multiplayer city simulation operated through Telegram. Production uses a Vercel webhook; local development uses long polling.

## Requirements

- Node.js 22+
- Telegram bot token from @BotFather
- PostgreSQL (Neon supported)

## Environment

Configure these variables in Vercel Production and local `.env`:

- `TELEGRAM_BOT_TOKEN` — never commit or share it.
- `DATABASE_URL` — PostgreSQL connection URL.
- `TELEGRAM_WEBHOOK_SECRET` — random secret of at least 32 characters.
- `NODE_ENV` — `production` in Vercel, `development` locally.

See `.env.example`.

## Database migrations

Apply SQL files in `migrations/` in numeric order before deploying code that depends on them.

- `0001_init.sql` — players, districts, world state, events and actions.
- `0002_telegram_update_deduplication.sql` — idempotent webhook update tracking.
- `0003_playable_city.sql` — city economy and player assets.
- `0004_npc_world.sql` — persistent NPC profiles and interaction history.
- `0005_npc_economy.sql` — NPC wealth, reputation and evolving fortunes.
- `0006_population_and_spawn_rules.sql` — 120 named NPCs, hidden discoveries, rarity and conditional appearances.\n- `0007_npc_civil_identities.sql` — civil identities and aliases for the seven central characters.\n- `0008_additional_city_population.sql` — 200 additional residents, specialists and hidden actors.\n- `0009_city_economy_and_contracts.sql` — secure money transfers, company treasuries and daily solo contracts.

## Local development

```bash
npm install
cp .env.example .env
# Fill .env with development credentials
npm run typecheck
npm test
npm run dev
```

Use a **separate development Telegram bot token** for local polling. Do not run local long polling with the production bot token while its webhook is active; Telegram does not support both modes at once.

## Production

Telegram webhook URL:

`https://lurk-city.vercel.app/api/telegram`

The webhook validates Telegram's secret header, claims each update in PostgreSQL, runs the bot middleware, and marks successful updates as processed. Failed updates release their claim and return HTTP 500 so Telegram can retry. Completed duplicate updates are acknowledged without repeating commands.

The root URL performs a real database health check and returns HTTP 503 if PostgreSQL is unavailable. It does not re-register the webhook on every request.

## Commands

- `/start` — create or refresh the player profile
- `/profile` — player statistics
- `/city` — city districts
- `/news` — active world events
- `/npc` — NPC roster
- `/npc nyx` — open an NPC dossier
- `/npc agenda` — published presence windows\n- `/send @username 500` — player-to-player transfer\n- `/pay npc nyx 300` — pay an NPC\n- `/pay business 2 1000` — pay a company\n- `/history` — recent money movements\n- `/contracts` — daily solo objectives\n- `/contract claim shift` — claim a completed contract reward
- `/npc` — NPC roster
- `/npc nyx` — open an NPC dossier
- `/npc agenda` — published presence windows
- `/npc` — NPC roster
- `/npc nyx` — open an NPC dossier
- `/npc agenda` — published presence windows
- `/help` — command guide

## Quality checks

```bash
npm run typecheck
npm test
npm run build
```
