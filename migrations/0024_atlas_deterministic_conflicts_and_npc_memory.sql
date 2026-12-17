-- Deterministic conflict resolution, ATLAS security coverage and persistent NPC/player bonds.
ALTER TABLE player_crime_operations
  ADD COLUMN IF NOT EXISTS last_skill_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_difficulty INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS atlas_security_score INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS player_duels (
  id BIGSERIAL PRIMARY KEY,
  challenger_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  opponent_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','completed','expired')),
  challenger_score INTEGER,
  opponent_score INTEGER,
  winner_player_id BIGINT REFERENCES players(id) ON DELETE SET NULL,
  result TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '24 hours',
  CHECK(challenger_player_id<>opponent_player_id)
);
CREATE INDEX IF NOT EXISTS player_duels_opponent_idx ON player_duels(opponent_player_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS npc_player_relationships (
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  trust SMALLINT NOT NULL DEFAULT 0 CHECK(trust BETWEEN -100 AND 100),
  respect SMALLINT NOT NULL DEFAULT 0 CHECK(respect BETWEEN -100 AND 100),
  fear SMALLINT NOT NULL DEFAULT 0 CHECK(fear BETWEEN 0 AND 100),
  familiarity SMALLINT NOT NULL DEFAULT 0 CHECK(familiarity BETWEEN 0 AND 100),
  favors_owed INTEGER NOT NULL DEFAULT 0,
  last_interaction_at TIMESTAMPTZ,
  memory_summary TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(npc_id,player_id)
);
CREATE INDEX IF NOT EXISTS npc_player_relationships_player_idx ON npc_player_relationships(player_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS npc_world_actions (
  id BIGSERIAL PRIMARY KEY,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  impact INTEGER NOT NULL DEFAULT 0,
  district_slug TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS npc_world_actions_time_idx ON npc_world_actions(created_at DESC);

CREATE TABLE IF NOT EXISTS npc_player_outreach (
  id BIGSERIAL PRIMARY KEY,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES npc_conversations(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_day DATE NOT NULL DEFAULT CURRENT_DATE,
  UNIQUE(npc_id,player_id,sent_day)
);
CREATE INDEX IF NOT EXISTS npc_player_outreach_player_idx ON npc_player_outreach(player_id,sent_at DESC);

CREATE TABLE IF NOT EXISTS atlas_guard_profiles (
  npc_id TEXT PRIMARY KEY REFERENCES npc_characters(id) ON DELETE CASCADE,
  strength SMALLINT NOT NULL CHECK(strength BETWEEN 0 AND 100),
  endurance SMALLINT NOT NULL CHECK(endurance BETWEEN 0 AND 100),
  discipline SMALLINT NOT NULL CHECK(discipline BETWEEN 0 AND 100),
  perception SMALLINT NOT NULL CHECK(perception BETWEEN 0 AND 100),
  dexterity SMALLINT NOT NULL CHECK(dexterity BETWEEN 0 AND 100),
  leadership SMALLINT NOT NULL CHECK(leadership BETWEEN 0 AND 100),
  rank TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS atlas_security_posts (
  id BIGSERIAL PRIMARY KEY,
  site_kind TEXT NOT NULL CHECK(site_kind IN ('institution','business')),
  site_id BIGINT NOT NULL,
  location_label TEXT NOT NULL,
  district_slug TEXT,
  guard_npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE RESTRICT,
  security_rating SMALLINT NOT NULL CHECK(security_rating BETWEEN 0 AND 100),
  shift_name TEXT NOT NULL DEFAULT '24/7',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(site_kind,site_id,guard_npc_id)
);
CREATE INDEX IF NOT EXISTS atlas_security_posts_site_idx ON atlas_security_posts(site_kind,site_id,status);
CREATE INDEX IF NOT EXISTS atlas_security_posts_name_idx ON atlas_security_posts(LOWER(location_label));

CREATE TABLE IF NOT EXISTS atlas_security_incidents (
  id BIGSERIAL PRIMARY KEY,
  post_id BIGINT REFERENCES atlas_security_posts(id) ON DELETE SET NULL,
  crime_operation_id BIGINT REFERENCES player_crime_operations(id) ON DELETE SET NULL,
  player_id BIGINT REFERENCES players(id) ON DELETE SET NULL,
  site_label TEXT NOT NULL,
  attacker_score INTEGER NOT NULL,
  guard_score INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('prevented','breach','deterrence')),
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS npc_business_investments (
  id BIGSERIAL PRIMARY KEY,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
  amount BIGINT NOT NULL CHECK(amount>0),
  terms TEXT NOT NULL DEFAULT 'Participation minoritaire',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(npc_id,business_id)
);

-- ATLAS is a city-wide private protection company. Its NPC leadership and agents are persistent residents.
INSERT INTO city_businesses(name,sector,description,district_id,share_price,total_shares,reputation,valuation,employee_count,monthly_revenue,monthly_expenses,business_level,is_public,treasury)
VALUES('ATLAS Protection','Sécurité privée','Société de protection rapprochée, de gardiennage, de surveillance des banques, des institutions et des sites stratégiques de LÜRK CITY.',(SELECT id FROM districts WHERE slug='financial-district' LIMIT 1),250,100000,92,25000000,18,420000,260000,12,FALSE,2500000)
ON CONFLICT(name) DO UPDATE SET sector=EXCLUDED.sector,description=EXCLUDED.description,reputation=GREATEST(city_businesses.reputation,EXCLUDED.reputation);

INSERT INTO npc_characters
(id,display_name,role,district_slug,temperament,biography,public_goal,secret,active_hours,activity_days,influence,status,wealth,reputation,category,spawn_rule,min_level,min_crime,min_wealth,spawn_district,rare,spawn_weight,schedule_start_hour,schedule_end_hour,is_core,first_name,last_name,alias)
VALUES
('atlas-director','Amina Kone','Directrice générale d’ATLAS Protection','financial-district','Disciplinée, stratégique, exigeante','Amina Kone a fondé ATLAS Protection pour professionnaliser la sécurité privée de LÜRK CITY. Elle dirige les contrats, les équipes de garde et la protection rapprochée des personnalités exposées. Elle privilégie la prévention, la discipline et les rapports vérifiables.','Faire d’ATLAS le premier opérateur de sécurité de la ville.','Elle refuse les contrats qui impliquent de protéger une activité manifestement criminelle.','07:00–21:00','Tous les jours',91,'active',850000,90,'business','always',1,0,0,'',FALSE,35,7,21,TRUE,'Amina','Kone','ATLAS'),
('atlas-chief-guard','Malik Dossou','Directeur des opérations ATLAS','financial-district','Vigilant, méthodique, loyal','Malik Dossou supervise les postes de garde, les rondes et les procédures de sécurité des établissements clients. Il est connu pour ses rapports précis et sa faible tolérance aux négligences.','Maintenir chaque site client sous surveillance effective.','Il enquête sur les failles de sécurité internes avant qu’elles ne deviennent publiques.','Toute la journée','Tous les jours',78,'active',180000,82,'authority','always',1,0,0,'',FALSE,25,0,24,TRUE,'Malik','Dossou','Chief'),
('atlas-guard-01','Sofia Mensah','Cheffe d’équipe de protection ATLAS','financial-district','Calme, observatrice, ferme','Sofia Mensah dirige les équipes de terrain et coordonne les agents affectés aux sites financiers.','Assurer la protection des clients et des équipes.','Elle garde un registre des incidents que la direction n’a pas encore publiés.','Toute la journée','Tous les jours',66,'active',65000,75,'authority','always',1,0,0,'',FALSE,18,0,24,FALSE,'Sofia','Mensah',NULL),
('atlas-guard-02','Yann Ahouandjinou','Agent de sécurité ATLAS','financial-district','Rigoureux, patient, attentif','Yann Ahouandjinou est un agent expérimenté affecté aux institutions financières et aux bâtiments administratifs.','Prévenir les incidents et protéger les personnes présentes.','Il connaît plusieurs habitants du quartier et partage parfois des informations utiles à la prévention.','Toute la journée','Tous les jours',52,'active',42000,68,'authority','always',1,0,0,'',FALSE,15,0,24,FALSE,'Yann','Ahouandjinou',NULL),
('atlas-guard-03','Nadia Soglo','Agente de protection rapprochée ATLAS','financial-district','Professionnelle, directe, loyale','Nadia Soglo intervient dans la protection rapprochée des dirigeants, des témoins et des personnalités exposées.','Garantir la sécurité des personnes confiées à ATLAS.','Elle privilégie la désescalade et refuse les missions qui mettent des civils en danger.','Toute la journée','Tous les jours',59,'active',52000,72,'authority','always',1,0,0,'',FALSE,16,0,24,FALSE,'Nadia','Soglo',NULL)
ON CONFLICT(id) DO UPDATE SET display_name=EXCLUDED.display_name,role=EXCLUDED.role,temperament=EXCLUDED.temperament,biography=EXCLUDED.biography,public_goal=EXCLUDED.public_goal,secret=EXCLUDED.secret,influence=EXCLUDED.influence,category=EXCLUDED.category,is_core=EXCLUDED.is_core;

INSERT INTO atlas_guard_profiles(npc_id,strength,endurance,discipline,perception,dexterity,leadership,rank) VALUES
('atlas-chief-guard',82,88,96,92,84,94,'Directeur des opérations'),
('atlas-guard-01',76,84,91,95,88,82,'Cheffe d’équipe'),
('atlas-guard-02',72,86,88,89,80,65,'Agent confirmé'),
('atlas-guard-03',78,82,93,94,92,78,'Protection rapprochée')
ON CONFLICT(npc_id) DO UPDATE SET strength=EXCLUDED.strength,endurance=EXCLUDED.endurance,discipline=EXCLUDED.discipline,perception=EXCLUDED.perception,dexterity=EXCLUDED.dexterity,leadership=EXCLUDED.leadership,rank=EXCLUDED.rank;

-- Banks, exchanges and other sensitive institutions receive permanent ATLAS coverage by default.
INSERT INTO atlas_security_posts(site_kind,site_id,location_label,district_slug,guard_npc_id,security_rating,shift_name)
SELECT 'institution',i.id,i.name,d.slug,g.npc_id,g.rating,'24/7'
FROM city_institutions i
LEFT JOIN districts d ON d.id=i.district_id
CROSS JOIN (VALUES
 ('atlas-chief-guard',92),('atlas-guard-01',88),('atlas-guard-02',84),('atlas-guard-03',86)
) AS g(npc_id,rating)
WHERE i.status='active'
ON CONFLICT(site_kind,site_id,guard_npc_id) DO NOTHING;

INSERT INTO atlas_security_posts(site_kind,site_id,location_label,district_slug,guard_npc_id,security_rating,shift_name)
SELECT 'business',b.id,b.name,d.slug,g.npc_id,g.rating,'24/7'
FROM city_businesses b
LEFT JOIN districts d ON d.id=b.district_id
CROSS JOIN (VALUES
 ('atlas-chief-guard',92),('atlas-guard-01',88),('atlas-guard-02',84),('atlas-guard-03',86)
) AS g(npc_id,rating)
WHERE b.sector ILIKE '%finance%' OR b.sector ILIKE '%bank%' OR b.name ILIKE '%bank%' OR b.sector ILIKE '%exchange%'
ON CONFLICT(site_kind,site_id,guard_npc_id) DO NOTHING;

INSERT INTO npc_world_actions(npc_id,action_type,summary,impact,district_slug)
VALUES('atlas-director','company_launch','ATLAS Protection ouvre son service de protection des banques et des institutions de la ville.',8,'financial-district')
ON CONFLICT DO NOTHING;

INSERT INTO npc_relationships(npc_a_id,npc_b_id,relation_type,intensity,status,description,secret)
VALUES
('atlas-director','atlas-chief-guard','partner',96,'active','Amina Kone et Malik Dossou dirigent ensemble ATLAS : la stratégie de la société et les opérations de terrain sont coordonnées en permanence.','Malik est le seul à pouvoir suspendre un déploiement qu’il juge dangereux pour les civils.'),
('atlas-director','atlas-guard-01','business',82,'active','Sofia Mensah dirige les équipes de protection rapprochée et rend compte directement à Amina.','Amina prépare Sofia à prendre la direction des opérations.'),
('atlas-chief-guard','atlas-guard-02','mentor',88,'active','Malik forme Yann aux procédures de surveillance, de prévention et de rapport d’incident.','Malik lui confie les sites qui demandent le plus de rigueur.'),
('atlas-chief-guard','atlas-guard-03','partner',86,'active','Nadia et Malik coordonnent la protection rapprochée des dirigeants et des témoins.','Nadia refuse les missions qui exposent inutilement les personnes protégées.')
ON CONFLICT(npc_a_id,npc_b_id) DO UPDATE SET relation_type=EXCLUDED.relation_type,intensity=EXCLUDED.intensity,status=EXCLUDED.status,description=EXCLUDED.description,secret=EXCLUDED.secret,updated_at=NOW();

CREATE TABLE IF NOT EXISTS atlas_security_contracts (
  id BIGSERIAL PRIMARY KEY,
  owner_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  site_kind TEXT NOT NULL CHECK(site_kind IN ('institution','business')),
  site_id BIGINT NOT NULL,
  site_name TEXT NOT NULL,
  monthly_fee BIGINT NOT NULL CHECK(monthly_fee>0),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(site_kind,site_id)
);
ALTER TABLE atlas_security_posts
  ADD COLUMN IF NOT EXISTS contract_id BIGINT REFERENCES atlas_security_contracts(id) ON DELETE SET NULL;

ALTER TABLE atlas_security_contracts
  ADD COLUMN IF NOT EXISTS last_billed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS world_tick_runs (
  tick_hour TIMESTAMPTZ PRIMARY KEY,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  summary JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS atlas_personal_protection_contracts (
  id BIGSERIAL PRIMARY KEY,
  player_id BIGINT NOT NULL UNIQUE REFERENCES players(id) ON DELETE CASCADE,
  monthly_fee BIGINT NOT NULL DEFAULT 15000 CHECK(monthly_fee>0),
  guards_count SMALLINT NOT NULL DEFAULT 2 CHECK(guards_count BETWEEN 1 AND 8),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','cancelled')),
  last_billed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
