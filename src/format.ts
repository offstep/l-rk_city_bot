export function formatInteger(value: string | number | bigint): string {
  return new Intl.NumberFormat("fr-FR").format(BigInt(value));
}

/** Shared visual language for Telegram's text-only interface. */
export const UI_RULE = "────────────────────";

export function uiHeader(icon: string, title: string, subtitle?: string): string {
  return `<b>${icon}  ${title.toUpperCase()}</b>\n<code>${UI_RULE}</code>${subtitle ? `\n<i>${subtitle}</i>` : ""}\n`;
}

export function uiMeter(value: number, max = 100, width = 10): string {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const filled = Math.round(ratio * width);
  return "▰".repeat(filled) + "▱".repeat(width - filled);
}

export function uiMetric(label: string, value: string | number): string {
  return `<b>${label}</b>  <b>${value}</b>`;
}

export function uiNotice(kind: "success" | "warning" | "error" | "info", title: string, detail: string): string {
  const icons = { success: "✓", warning: "⚠", error: "✕", info: "i" };
  return `<b>${icons[kind]}  ${title.toUpperCase()}</b>\n<code>${UI_RULE}</code>\n${detail}`;
}
