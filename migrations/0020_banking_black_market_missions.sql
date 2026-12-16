-- LÜRK CITY: expanded player banking, fictional underworld banks, black market and daily missions.
CREATE TABLE IF NOT EXISTS city_player_loans (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 principal BIGINT NOT NULL CHECK (principal > 0),
 interest_rate SMALLINT NOT NULL CHECK (interest_rate BETWEEN 0 AND 100),
 total_due BIGINT NOT NULL CHECK (total_due >= principal),
 remaining BIGINT NOT NULL CHECK (remaining >= 0),
 status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','repaid','defaulted')),
 due_at TIMESTAMPTZ NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS city_player_loans_player_idx ON city_player_loans(player_id,status);
CREATE TABLE IF NOT EXISTS city_criminal_banks (
 id SMALLSERIAL PRIMARY KEY,
 name TEXT NOT NULL UNIQUE,
 description TEXT NOT NULL,
 min_level SMALLINT NOT NULL DEFAULT 1,
 min_reputation INTEGER NOT NULL DEFAULT 0,
 fee_rate SMALLINT NOT NULL DEFAULT 0 CHECK (fee_rate BETWEEN 0 AND 30),
 active BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO city_criminal_banks(name,description,min_level,min_reputation,fee_rate) VALUES
 ('Le Comptoir Gris','Réseau discret de quartier, accessible aux profils expérimentés.',4,15,5),
 ('La Chambre Noire','Cercle fermé réservé aux joueurs du parcours Underworld.',8,40,2),
 ('Le Consortium','Institution clandestine haut de gamme, réputation exigée.',12,75,1)
ON CONFLICT(name) DO NOTHING;
CREATE TABLE IF NOT EXISTS city_criminal_accounts (
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 bank_id SMALLINT NOT NULL REFERENCES city_criminal_banks(id) ON DELETE CASCADE,
 balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(player_id,bank_id)
);
CREATE TABLE IF NOT EXISTS city_black_market_items (
 id BIGSERIAL PRIMARY KEY,
 name TEXT NOT NULL,
 category TEXT NOT NULL,
 description TEXT NOT NULL,
 price BIGINT NOT NULL CHECK (price > 0),
 min_level SMALLINT NOT NULL DEFAULT 1,
 min_reputation INTEGER NOT NULL DEFAULT 0,
 underworld_only BOOLEAN NOT NULL DEFAULT FALSE,
 stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
 active BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO city_black_market_items(name,category,description,price,min_level,min_reputation,underworld_only,stock) VALUES
 ('Identité fictive','Documents de jeu','Objet narratif pour intrigues et quêtes, sans usage réel.',1800,3,5,FALSE,100),
 ('Téléphone crypté fictif','Équipement narratif','Accessoire de mission dans l’univers du jeu.',3200,5,15,TRUE,60),
 ('Dossier confidentiel','Renseignement','Indice scénarisé ouvrant des dialogues et missions.',4500,6,25,TRUE,40),
 ('Kit de couverture','Accessoire','Équipement abstrait destiné aux scènes de rôle.',7000,9,45,TRUE,25),
 ('Œuvre de collection','Objets rares','Objet de prestige échangeable dans les histoires.',12000,10,50,FALSE,12)
ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS city_black_market_purchases (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 item_id BIGINT NOT NULL REFERENCES city_black_market_items(id),
 quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
 total_paid BIGINT NOT NULL CHECK (total_paid > 0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS city_player_missions (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 mission_code TEXT NOT NULL,
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 action_type TEXT NOT NULL,
 target_count INTEGER NOT NULL CHECK (target_count > 0),
 reward BIGINT NOT NULL CHECK (reward >= 0),
 assigned_on DATE NOT NULL DEFAULT CURRENT_DATE,
 claimed_at TIMESTAMPTZ,
 UNIQUE(player_id,mission_code,assigned_on)
);
CREATE INDEX IF NOT EXISTS city_player_missions_daily_idx ON city_player_missions(player_id,assigned_on);
