import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const bot = readFileSync(new URL("../src/bot.ts", import.meta.url), "utf8");
const commands = readFileSync(new URL("../src/commands.ts", import.meta.url), "utf8");

test("every registered slash command is exposed in Telegram's command menu", () => {
  const registered = [...bot.matchAll(/bot\.command\("([^"]+)"/g)].map((match) => match[1]!);
  const exposed = new Set([...commands.matchAll(/\{command:"([^"]+)"/g)].map((match) => match[1]!));
  const missing = registered.filter((command) => !exposed.has(command));
  assert.deepEqual(missing, []);
});

test("every menu button has a matching callback handler", () => {
  const buttons = new Set([...commands.matchAll(/Markup\.button\.callback\([^,]+,"(menu:[^"]+)"/g)].map((match) => match[1]!));
  const handlers = new Set([...bot.matchAll(/bot\.action\("(menu:[^"]+)"/g)].map((match) => match[1]!));
  const missing = [...buttons].filter((action) => !handlers.has(action));
  assert.deepEqual(missing, []);
});
