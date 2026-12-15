-- Give every NPC a civil identity while preserving known street aliases.
ALTER TABLE npc_characters
 ADD COLUMN IF NOT EXISTS first_name TEXT,
 ADD COLUMN IF NOT EXISTS last_name TEXT,
 ADD COLUMN IF NOT EXISTS alias TEXT;
UPDATE npc_characters
 SET first_name=split_part(display_name,' ',1),
     last_name=CASE WHEN position(' ' in display_name)>0 THEN substring(display_name from position(' ' in display_name)+1) ELSE '' END
 WHERE first_name IS NULL OR last_name IS NULL;
UPDATE npc_characters SET
 display_name='Naïma Sorel', first_name='Naïma', last_name='Sorel', alias='Nyx'
 WHERE id='nyx';
UPDATE npc_characters SET
 display_name='Elias Varga', first_name='Elias', last_name='Varga', alias='Rook'
 WHERE id='rook';
UPDATE npc_characters SET
 display_name='Mireya Solis', first_name='Mireya', last_name='Solis', alias='MiraVoid'
 WHERE id='miravoid';
UPDATE npc_characters SET
 display_name='Sami Kader', first_name='Sami', last_name='Kader', alias='ZeroDay'
 WHERE id='zeroday';
UPDATE npc_characters SET
 display_name='Cassandra Vale', first_name='Cassandra', last_name='Vale', alias='CassCrown'
 WHERE id='casscrown';
UPDATE npc_characters SET
 display_name='Aïcha N’Dour', first_name='Aïcha', last_name='N’Dour', alias='Moth'
 WHERE id='moth';
UPDATE npc_characters SET
 display_name='Vincenzo Moretti', first_name='Vincenzo', last_name='Moretti', alias='Vincenzo'
 WHERE id='vincenzo';
