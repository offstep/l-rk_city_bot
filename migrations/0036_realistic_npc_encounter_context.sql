-- Store structured facts about each NPC encounter so dialogue choices and reactions
-- can use the actual scene instead of guessing from prose.
ALTER TABLE npc_conversations
 ADD COLUMN IF NOT EXISTS encounter_context JSONB NOT NULL DEFAULT '{}'::jsonb;
