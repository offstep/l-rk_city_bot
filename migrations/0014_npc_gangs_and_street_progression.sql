-- NPC-led criminal factions and earned progression.
CREATE TABLE IF NOT EXISTS npc_gangs (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL UNIQUE,
 gang_type TEXT NOT NULL CHECK (gang_type IN ('street_gang','mafia','cartel')),
 description TEXT NOT NULL,
 district_slug TEXT NOT NULL,
 leader_npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE RESTRICT,
 influence INTEGER NOT NULL CHECK (influence BETWEEN 1 AND 100),
 reputation INTEGER NOT NULL DEFAULT 50 CHECK (reputation BETWEEN 0 AND 100),
 recruitment_min_level INTEGER NOT NULL DEFAULT 1,
 recruitment_min_reputation INTEGER NOT NULL DEFAULT 0,
 recruitment_min_street_jobs INTEGER NOT NULL DEFAULT 0,
 recruitment_min_crimes INTEGER NOT NULL DEFAULT 0,
 is_recruiting BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS player_street_progress (
 player_id BIGINT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 completed_jobs INTEGER NOT NULL DEFAULT 0 CHECK (completed_jobs >= 0),
 reputation INTEGER NOT NULL DEFAULT 0 CHECK (reputation >= 0),
 last_job_at TIMESTAMPTZ NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS player_npc_gangs (
 player_id BIGINT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 gang_id TEXT NOT NULL REFERENCES npc_gangs(id) ON DELETE RESTRICT,
 member_rank TEXT NOT NULL DEFAULT 'recruit' CHECK (member_rank IN ('recruit','member','lieutenant','leader')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS gang_recruitment_offers (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 gang_id TEXT NOT NULL REFERENCES npc_gangs(id) ON DELETE CASCADE,
 recruiter_npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE RESTRICT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(player_id, gang_id)
);
CREATE INDEX IF NOT EXISTS idx_npc_gangs_influence ON npc_gangs(influence DESC);
CREATE INDEX IF NOT EXISTS idx_gang_offers_player ON gang_recruitment_offers(player_id,status);
INSERT INTO npc_gangs(id,name,gang_type,description,district_slug,leader_npc_id,influence,reputation,recruitment_min_level,recruitment_min_reputation,recruitment_min_street_jobs,recruitment_min_crimes)
VALUES
('chiens-noirs','Les Chiens Noirs','street_gang','Un réseau de rue territorial. Les nouveaux commencent comme petites mains et doivent gagner la confiance du quartier.','black-alley','ruben-tchalla-068',58,42,1,3,3,0),
('dock-9','Dock 9','street_gang','Une bande implantée autour du port, connue pour ses contacts et ses rivalités locales.','old-harbor','aidanyao-309',67,48,2,8,5,1),
('cercle-obsidienne','Le Cercle Obsidienne','mafia','Une organisation ancienne, structurée et sélective, qui privilégie loyauté, patience et influence.','financial-district','vincenzo',96,88,8,45,12,4),
('cartel-solis','Le Cartel Solis','cartel','Un cartel puissant contrôlant des réseaux économiques clandestins et des alliances transfrontalières fictives.','neon-heights','miravoid',94,84,7,40,10,3),
('reseau-reddington','Le Réseau Reddington','mafia','Un cercle fermé de courtiers, d’intermédiaires et de décideurs. L’accès se mérite par des recommandations.','financial-district','raymondreddington',99,95,12,60,15,5)
ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,district_slug=EXCLUDED.district_slug,leader_npc_id=EXCLUDED.leader_npc_id,influence=EXCLUDED.influence,reputation=EXCLUDED.reputation,recruitment_min_level=EXCLUDED.recruitment_min_level,recruitment_min_reputation=EXCLUDED.recruitment_min_reputation,recruitment_min_street_jobs=EXCLUDED.recruitment_min_street_jobs,recruitment_min_crimes=EXCLUDED.recruitment_min_crimes;
