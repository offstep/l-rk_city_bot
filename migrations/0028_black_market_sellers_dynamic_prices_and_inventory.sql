-- LÜRK CITY step 4: a seller-driven fictional black market economy.
CREATE TABLE IF NOT EXISTS city_black_market_sellers (
 id BIGSERIAL PRIMARY KEY,
 slug TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 description TEXT NOT NULL,
 district_slug TEXT NOT NULL,
 min_level SMALLINT NOT NULL DEFAULT 1 CHECK (min_level >= 1),
 min_reputation INTEGER NOT NULL DEFAULT 0,
 required_path TEXT CHECK (required_path IN ('corporate','high_society','underworld')),
 contact_npc_id TEXT REFERENCES npc_characters(id) ON DELETE SET NULL,
 active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO city_black_market_sellers(slug,name,description,district_slug,min_level,min_reputation,required_path,contact_npc_id) VALUES
 ('comptoir-gris','Le Comptoir Gris','Un réseau de revendeurs de quartier. Les nouveaux clients y trouvent des articles narratifs courants.','underground',1,0,NULL,'moth'),
 ('chambre-noire','La Chambre Noire','Un cercle fermé qui réserve ses collections aux profils Underworld confirmés.','underground',5,20,'underworld','vincenzo'),
 ('consortium','Le Consortium','Un courtier haut de gamme qui privilégie réputation, discrétion et relations solides.','financial-district',10,50,'underworld','casscrown'),
 ('galerie-des-brumes','La Galerie des Brumes','Un collectionneur indépendant spécialisé dans les pièces rares et les objets de prestige fictifs.','oldtown',7,30,NULL,'raymondreddington')
ON CONFLICT(slug) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,district_slug=EXCLUDED.district_slug,min_level=EXCLUDED.min_level,min_reputation=EXCLUDED.min_reputation,required_path=EXCLUDED.required_path,contact_npc_id=EXCLUDED.contact_npc_id;

ALTER TABLE city_black_market_items
 ADD COLUMN IF NOT EXISTS seller_id BIGINT REFERENCES city_black_market_sellers(id),
 ADD COLUMN IF NOT EXISTS base_price BIGINT;

UPDATE city_black_market_items
SET base_price=COALESCE(base_price,price),
 seller_id=COALESCE(seller_id,(SELECT id FROM city_black_market_sellers WHERE slug=CASE
  WHEN category IN ('Documents de jeu','Renseignement') THEN 'comptoir-gris'
  WHEN category IN ('Équipement narratif','Accessoire') THEN 'chambre-noire'
  WHEN category='Objets rares' THEN 'galerie-des-brumes'
  ELSE 'comptoir-gris' END))
WHERE base_price IS NULL OR seller_id IS NULL;

ALTER TABLE city_black_market_items ALTER COLUMN seller_id SET NOT NULL;
ALTER TABLE city_black_market_items ALTER COLUMN base_price SET NOT NULL;

CREATE TABLE IF NOT EXISTS city_black_market_inventory (
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 item_id BIGINT NOT NULL REFERENCES city_black_market_items(id) ON DELETE CASCADE,
 quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(player_id,item_id)
);

INSERT INTO city_black_market_inventory(player_id,item_id,quantity)
SELECT player_id,item_id,SUM(quantity)::integer
FROM city_black_market_purchases
GROUP BY player_id,item_id
ON CONFLICT(player_id,item_id) DO UPDATE
SET quantity=GREATEST(city_black_market_inventory.quantity,EXCLUDED.quantity),updated_at=NOW();

CREATE TABLE IF NOT EXISTS city_black_market_standing (
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 seller_id BIGINT NOT NULL REFERENCES city_black_market_sellers(id) ON DELETE CASCADE,
 reputation INTEGER NOT NULL DEFAULT 0 CHECK (reputation >= 0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(player_id,seller_id)
);

CREATE TABLE IF NOT EXISTS city_black_market_trades (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 seller_id BIGINT NOT NULL REFERENCES city_black_market_sellers(id),
 item_id BIGINT NOT NULL REFERENCES city_black_market_items(id),
 operation TEXT NOT NULL CHECK (operation IN ('buy','sell')),
 quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
 unit_price BIGINT NOT NULL CHECK (unit_price > 0),
 total_amount BIGINT NOT NULL CHECK (total_amount > 0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS city_black_market_trades_player_idx
 ON city_black_market_trades(player_id,created_at DESC);
CREATE INDEX IF NOT EXISTS city_black_market_items_seller_idx
 ON city_black_market_items(seller_id,active,category);
CREATE INDEX IF NOT EXISTS city_black_market_inventory_player_idx
 ON city_black_market_inventory(player_id,quantity) WHERE quantity>0;
