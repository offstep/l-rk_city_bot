import test from "node:test";
import assert from "node:assert/strict";
import { resolveNpcRoutine } from "../src/npc_routines.js";

test("NPC routine is deterministic for the same character and time", () => {
  const input = { id: "npc-ada", category: "business", homeDistrict: "downtown", workDistrict: "financial-district", hourUtc: 10, dayOfWeekUtc: 2 };
  assert.deepEqual(resolveNpcRoutine(input), resolveNpcRoutine(input));
});

test("NPC routine changes location and activity across the day", () => {
  const base = { id: "npc-ada", category: "business", homeDistrict: "downtown", workDistrict: "financial-district", dayOfWeekUtc: 2 };
  const morning = resolveNpcRoutine({ ...base, hourUtc: 10 });
  const night = resolveNpcRoutine({ ...base, hourUtc: 22 });
  assert.notEqual(morning.activity, night.activity);
  assert.notEqual(morning.district, night.district);
});

test("underworld NPCs have a different schedule from residents", () => {
  const base = { id: "npc-crew", homeDistrict: "black-alley", workDistrict: "black-alley", hourUtc: 21, dayOfWeekUtc: 3 };
  const criminal = resolveNpcRoutine({ ...base, category: "underworld" });
  const resident = resolveNpcRoutine({ ...base, category: "resident" });
  assert.equal(criminal.activity, "night_work");
  assert.notEqual(criminal.activity, resident.activity);
});
