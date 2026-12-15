-- Additive schema for LÜRK CITY gameplay.
ALTER TABLE players
 ADD COLUMN IF NOT EXISTS bank_balance BIGINT NOT NULL DEFAULT 0 CHECK (bank_balance >= 0),
 ADD COLUMN IF NOT EXISTS energy SMALLINT NOT NULL DEFAULT 100 CHECK (energy BETWEEN 0 AND 100),
 ADD COLUMN IF NOT EXISTS district_id BIGINT REFERENCES districts(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS last_daily_at TIMESTAMPTZ,
 ADD COLUMN IF NOT EXISTS last_work_at TIMESTAMPTZ;
UPDATE players SET district_id=(SELECT id FROM districts WHERE slug='central' LIMIT 1) WHERE district_id IS NULL;
CREATE TABLE IF NOT EXISTS city_businesses (
 id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, sector TEXT NOT NULL, description TEXT NOT NULL,
 district_id BIGINT REFERENCES districts(id) ON DELETE SET NULL, share_price BIGINT NOT NULL CHECK(share_price>0),
 total_shares INTEGER NOT NULL DEFAULT 10000 CHECK(total_shares>0), reputation SMALLINT NOT NULL DEFAULT 50 CHECK(reputation BETWEEN 0 AND 100),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS player_business_shares (
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0), PRIMARY KEY(player_id,business_id));
CREATE TABLE IF NOT EXISTS crypto_assets (
 symbol TEXT PRIMARY KEY, name TEXT NOT NULL, price BIGINT NOT NULL CHECK(price>0),
 change_24h NUMERIC(6,2) NOT NULL DEFAULT 0, volatility SMALLINT NOT NULL DEFAULT 5 CHECK(volatility BETWEEN 1 AND 100),
 district_id BIGINT REFERENCES districts(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS player_crypto_holdings (
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 asset_symbol TEXT NOT NULL REFERENCES crypto_assets(symbol) ON DELETE CASCADE,
 quantity BIGINT NOT NULL DEFAULT 0 CHECK(quantity>=0), PRIMARY KEY(player_id,asset_symbol));
INSERT INTO city_businesses(name,sector,description,district_id,share_price,reputation) VALUES
('Aurum Bank','Finance','Banque privée au cœur des flux financiers.',(SELECT id FROM districts WHERE slug='central'),180,88),
('Harbor Logistics','Logistique','Réseau de transport et d entreposage du port.',(SELECT id FROM districts WHERE slug='harbor'),95,72),
('Neon Systems','Technologie','Cybersécurité, logiciels et infrastructures numériques.',(SELECT id FROM districts WHERE slug='industrial'),145,80),
('Oldtown Holdings','Immobilier','Portefeuille immobilier et patrimoine historique.',(SELECT id FROM districts WHERE slug='oldtown'),110,64),
('Blackline Exchange','Marché alternatif','Plateforme de négoce dont les activités restent opaques.',(SELECT id FROM districts WHERE slug='underground'),70,42)
ON CONFLICT(name) DO NOTHING;
INSERT INTO crypto_assets(symbol,name,price,change_24h,volatility,district_id) VALUES
('LURK','Lürk Token',25,2.4,12,(SELECT id FROM districts WHERE slug='central')),
('AUR','Aurum Coin',140,1.2,5,(SELECT id FROM districts WHERE slug='central')),
('HBR','Harbor Credit',18,-0.8,9,(SELECT id FROM districts WHERE slug='harbor')),
('NEON','Neon Protocol',75,4.6,24,(SELECT id FROM districts WHERE slug='industrial')),
('OLD','Oldtown Ledger',42,0.3,7,(SELECT id FROM districts WHERE slug='oldtown')),
('BLK','Blackline',12,-3.2,38,(SELECT id FROM districts WHERE slug='underground')),
('VLT','Volt',55,1.8,16,(SELECT id FROM districts WHERE slug='industrial')),
('ECHO','Echo Network',33,-1.1,21,(SELECT id FROM districts WHERE slug='harbor')),
('NOVA','Nova',210,5.4,31,(SELECT id FROM districts WHERE slug='central')),
('SHADE','Shade',9,-2.7,44,(SELECT id FROM districts WHERE slug='underground'))
ON CONFLICT(symbol) DO NOTHING;
CREATE INDEX IF NOT EXISTS idx_city_businesses_reputation ON city_businesses(reputation DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_assets_price ON crypto_assets(price);
