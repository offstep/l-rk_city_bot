import type { Context } from "telegraf";
import { pool } from "./db.js";

const TELEGRAM_SAFE_LIMIT = 3_500;

function formatInteger(value: string | number | bigint): string {
  return new Intl.NumberFormat("fr-FR").format(BigInt(value));
}

async function replyLongMessage(ctx: Context, title: string, sections: string[]): Promise<void> {
  let message = title;
  for (const section of sections) {
    const candidate = message ? `${message}\n\n${section}` : section;
    if (candidate.length > TELEGRAM_SAFE_LIMIT && message) {
      await ctx.reply(message);
      message = section;
    } else {
      message = candidate;
    }
  }
  if (message) await ctx.reply(message);
}

export async function startCommand(ctx: Context): Promise<void> {
  const from = ctx.from;
  if (!from) return;

  const displayName = [from.first_name, from.last_name].filter(Boolean).join(" ").slice(0, 160);
  await pool.query(
    `INSERT INTO players (telegram_id, username, first_name, last_name, display_name)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (telegram_id) DO UPDATE SET
       username = EXCLUDED.username,
       first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name,
       display_name = EXCLUDED.display_name,
       last_seen_at = NOW()`,
    [from.id, from.username ?? null, from.first_name.slice(0, 128), from.last_name?.slice(0, 128) ?? null, displayName]
  );

  await ctx.reply(
    `Bienvenue dans LÜRK CITY, ${from.first_name} 🏙️\n\n` +
    "Ici, la ville continue d'évoluer. Tes décisions, tes alliances et tes découvertes peuvent changer son histoire.\n\n" +
    "Commandes disponibles :\n" +
    "/profile — ton profil\n" +
    "/city — les quartiers\n" +
    "/news — les événements\n" +
    "/help — aide"
  );
}

export async function profileCommand(ctx: Context): Promise<void> {
  if (!ctx.from) return;
  const result = await pool.query<{
    display_name: string; cash: string; level: number; experience: string; reputation: number;
  }>(
    "SELECT display_name, cash, level, experience, reputation FROM players WHERE telegram_id = $1",
    [ctx.from.id]
  );
  const player = result.rows[0];
  if (!player) {
    await ctx.reply("Tu n'as pas encore de profil. Utilise /start pour entrer dans la ville.");
    return;
  }
  await ctx.reply(
    `👤 ${player.display_name}\n\n` +
    `💵 Argent : ${formatInteger(player.cash)} ₡\n` +
    `⭐ Niveau : ${player.level}\n` +
    `✨ Expérience : ${formatInteger(player.experience)}\n` +
    `🏅 Réputation : ${player.reputation}`
  );
}

export async function cityCommand(ctx: Context): Promise<void> {
  const result = await pool.query<{
    name: string; description: string; security_level: number; crime_level: number;
  }>(
    "SELECT name, description, security_level, crime_level FROM districts ORDER BY name"
  );
  if (!result.rowCount) {
    await ctx.reply("La ville est en cours de construction. Reviens bientôt.");
    return;
  }
  const sections = result.rows.map((district) =>
    `• ${district.name}\n  ${district.description}\n  Sécurité : ${district.security_level}/100 · Criminalité : ${district.crime_level}/100`
  );
  await replyLongMessage(ctx, "🗺️ QUARTIERS DE LÜRK CITY", sections);
}

export async function newsCommand(ctx: Context): Promise<void> {
  const result = await pool.query<{
    title: string; description: string; severity: number;
  }>(
    `SELECT title, description, severity
     FROM world_events
     WHERE status = 'active' AND (expires_at IS NULL OR expires_at > NOW())
     ORDER BY created_at DESC
     LIMIT 5`
  );
  if (!result.rowCount) {
    await ctx.reply("📰 Aucun événement majeur pour le moment. La ville est calme… pour l'instant.");
    return;
  }
  const sections = result.rows.map((event) =>
    `• ${event.title} (intensité ${event.severity}/5)\n  ${event.description}`
  );
  await replyLongMessage(ctx, "📰 LÜRK NEWS", sections);
}

export async function helpCommand(ctx: Context): Promise<void> {
  await ctx.reply(
    "🏙️ LÜRK CITY — Guide rapide\n\n" +
    "/start — entrer dans la ville\n" +
    "/profile — consulter ton profil\n" +
    "/city — découvrir les quartiers\n" +
    "/news — suivre les événements\n" +
    "/help — afficher cette aide"
  );
}
