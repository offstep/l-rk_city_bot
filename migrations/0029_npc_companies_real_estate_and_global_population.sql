-- NPC-owned companies, player real estate and a seven-billion-person aggregate population.
ALTER TABLE city_businesses
 ADD COLUMN IF NOT EXISTS owner_npc_id TEXT REFERENCES npc_characters(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS business_type TEXT NOT NULL DEFAULT 'player',
 ADD COLUMN IF NOT EXISTS simulation_status TEXT NOT NULL DEFAULT 'active'
   CHECK (simulation_status IN ('active','distressed','closed')),
 ADD COLUMN IF NOT EXISTS npc_strategy TEXT NOT NULL DEFAULT 'balanced'
   CHECK (npc_strategy IN ('growth','balanced','premium','low_cost','volatile')),
 ADD COLUMN IF NOT EXISTS inventory_units BIGINT NOT NULL DEFAULT 1000 CHECK (inventory_units>=0),
 ADD COLUMN IF NOT EXISTS loss_streak INTEGER NOT NULL DEFAULT 0 CHECK (loss_streak>=0),
 ADD COLUMN IF NOT EXISTS last_simulated_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_city_businesses_npc_owner ON city_businesses(owner_npc_id) WHERE owner_npc_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_city_businesses_simulation ON city_businesses(simulation_status,last_simulated_at);

INSERT INTO city_businesses
 (name,sector,description,district_id,share_price,total_shares,reputation,owner_npc_id,business_type,simulation_status,npc_strategy,treasury,valuation,employee_count,monthly_revenue,monthly_expenses,business_level,is_public,inventory_units)
SELECT LEFT(n.display_name || ' — ' || COALESCE(NULLIF(n.role,''),'Maison commerciale'),120),
 CASE WHEN n.role ILIKE '%banque%' OR n.role ILIKE '%financ%' OR n.role ILIKE '%analyste%' THEN 'Finance'
 WHEN n.role ILIKE '%tech%' OR n.role ILIKE '%développ%' OR n.role ILIKE '%cyber%' THEN 'Technologie'
 WHEN n.role ILIKE '%immob%' OR n.role ILIKE '%architect%' THEN 'Immobilier'
 WHEN n.role ILIKE '%restaur%' OR n.role ILIKE '%café%' OR n.role ILIKE '%boutique%' THEN 'Commerce & services'
 WHEN n.role ILIKE '%transport%' OR n.role ILIKE '%logist%' OR n.role ILIKE '%livr%' THEN 'Logistique' ELSE 'Services' END,
 'Entreprise dirigée par ' || n.display_name || '. ' || LEFT(n.biography,240),
 d.id,GREATEST(1,COALESCE(n.wealth,50000)/1000),10000,GREATEST(10,LEAST(100,n.influence)),n.id,'npc','active',
 CASE WHEN n.influence>=80 THEN 'premium' WHEN n.influence<=35 THEN 'low_cost' ELSE 'balanced' END,
 GREATEST(25000,COALESCE(n.wealth,80000)),GREATEST(50000,COALESCE(n.wealth,80000)*2),
 3+(ROW_NUMBER() OVER (ORDER BY n.id)::int%48),
 25000+(ROW_NUMBER() OVER (ORDER BY n.id)::bigint%24)*12500,
 12000+(ROW_NUMBER() OVER (ORDER BY n.id)::bigint%12)*6000,
 1+(n.influence/10),FALSE,100+(ROW_NUMBER() OVER (ORDER BY n.id)::bigint%50)*100
FROM npc_characters n LEFT JOIN districts d ON d.slug=n.district_slug
WHERE n.category IN ('business','corporate') ON CONFLICT(name) DO NOTHING;

CREATE TABLE IF NOT EXISTS city_properties (
 id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL,
 property_type TEXT NOT NULL CHECK(property_type IN ('studio','apartment','house','villa','shop','office','warehouse','building')),
 district_id BIGINT NOT NULL REFERENCES districts(id) ON DELETE RESTRICT,
 owner_player_id BIGINT REFERENCES players(id) ON DELETE SET NULL,
 owner_npc_id TEXT REFERENCES npc_characters(id) ON DELETE SET NULL,
 asking_price BIGINT NOT NULL CHECK(asking_price>0),monthly_rent BIGINT NOT NULL CHECK(monthly_rent>0),
 area_sqm INTEGER NOT NULL CHECK(area_sqm>0),condition SMALLINT NOT NULL DEFAULT 80 CHECK(condition BETWEEN 0 AND 100),
 is_listed BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),CHECK(num_nonnulls(owner_player_id,owner_npc_id)<=1)
);
CREATE INDEX IF NOT EXISTS idx_city_properties_district_listing ON city_properties(district_id,is_listed,property_type);
CREATE INDEX IF NOT EXISTS idx_city_properties_player_owner ON city_properties(owner_player_id) WHERE owner_player_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_city_properties_npc_owner ON city_properties(owner_npc_id) WHERE owner_npc_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS city_property_leases (
 id BIGSERIAL PRIMARY KEY,property_id BIGINT NOT NULL REFERENCES city_properties(id) ON DELETE CASCADE,
 tenant_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 monthly_rent BIGINT NOT NULL CHECK(monthly_rent>0),rent_due BIGINT NOT NULL DEFAULT 0 CHECK(rent_due>=0),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','ended','defaulted')),
 started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),next_due_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '30 days',
 last_paid_at TIMESTAMPTZ,UNIQUE(property_id,tenant_player_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_city_property_one_active_lease ON city_property_leases(property_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS idx_city_property_leases_tenant ON city_property_leases(tenant_player_id,status);

CREATE TABLE IF NOT EXISTS city_population_pools (
 district_id BIGINT PRIMARY KEY REFERENCES districts(id) ON DELETE CASCADE,
 resident_count BIGINT NOT NULL CHECK(resident_count>=0),
 employment_rate NUMERIC(5,2) NOT NULL CHECK(employment_rate BETWEEN 0 AND 100),
 average_monthly_income BIGINT NOT NULL CHECK(average_monthly_income>=0),
 consumption_index NUMERIC(6,2) NOT NULL DEFAULT 100 CHECK(consumption_index>0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO city_population_pools(district_id,resident_count,employment_rate,average_monthly_income,consumption_index)
SELECT d.id,v.population,v.employment,v.income,v.consumption FROM (VALUES
 ('central',420000000,72.0,4200,112.0),('harbor',350000000,66.0,3100,104.0),
 ('oldtown',210000000,58.0,2200,91.0),('industrial',350000000,69.0,2800,98.0),
 ('underground',140000000,42.0,1600,86.0),('babi',490000000,61.0,1900,108.0),
 ('molenbeek',280000000,64.0,2500,96.0),('belgrade',350000000,67.0,2700,101.0),
 ('monaco',70000000,78.0,9200,145.0),('paname',700000000,74.0,5100,128.0),
 ('the-district',490000000,71.0,4600,121.0),('marrakech',350000000,57.0,1800,103.0),
 ('bamenda',280000000,53.0,1200,89.0),('lyon',350000000,73.0,3900,109.0),
 ('cocody',350000000,70.0,3400,116.0),('douala',560000000,63.0,2100,114.0),
 ('chelsea',630000000,76.0,6400,132.0),('madrid',630000000,72.0,4100,119.0)
) AS v(slug,population,employment,income,consumption) JOIN districts d ON d.slug=v.slug
ON CONFLICT(district_id) DO UPDATE SET resident_count=EXCLUDED.resident_count,
 employment_rate=EXCLUDED.employment_rate,average_monthly_income=EXCLUDED.average_monthly_income,
 consumption_index=EXCLUDED.consumption_index,updated_at=NOW();

INSERT INTO city_properties(name,property_type,district_id,owner_npc_id,asking_price,monthly_rent,area_sqm,condition,is_listed)
SELECT d.name || ' ' || CASE gs.i%8 WHEN 0 THEN 'Studio ' WHEN 1 THEN 'Appartement ' WHEN 2 THEN 'Maison '
 WHEN 3 THEN 'Villa ' WHEN 4 THEN 'Commerce ' WHEN 5 THEN 'Bureau ' WHEN 6 THEN 'Entrepôt ' ELSE 'Résidence ' END || LPAD(gs.i::text,2,'0'),
 CASE gs.i%8 WHEN 0 THEN 'studio' WHEN 1 THEN 'apartment' WHEN 2 THEN 'house' WHEN 3 THEN 'villa'
 WHEN 4 THEN 'shop' WHEN 5 THEN 'office' WHEN 6 THEN 'warehouse' ELSE 'building' END,
 d.id,CASE WHEN gs.i%4=0 THEN NULL ELSE owner.id END,
 GREATEST(25000,(180000+d.economic_activity*11000+gs.i*17000)::bigint),
 GREATEST(500,(650+d.economic_activity*42+gs.i*65)::bigint),
 25+(gs.i%8)*18,GREATEST(35,LEAST(98,55+d.security_level/3+gs.i%17)),TRUE
FROM districts d CROSS JOIN generate_series(1,8) gs(i)
LEFT JOIN LATERAL (SELECT n.id FROM npc_characters n WHERE n.category IN ('business','corporate')
 ORDER BY n.id OFFSET ((gs.i+d.id::int*3)%GREATEST(1,(SELECT COUNT(*) FROM npc_characters WHERE category IN ('business','corporate')))) LIMIT 1) owner ON TRUE
WHERE NOT EXISTS(SELECT 1 FROM city_properties p WHERE p.name=d.name || ' ' ||
 CASE gs.i%8 WHEN 0 THEN 'Studio ' WHEN 1 THEN 'Appartement ' WHEN 2 THEN 'Maison ' WHEN 3 THEN 'Villa '
 WHEN 4 THEN 'Commerce ' WHEN 5 THEN 'Bureau ' WHEN 6 THEN 'Entrepôt ' ELSE 'Résidence ' END || LPAD(gs.i::text,2,'0'));

CREATE OR REPLACE VIEW city_population_summary AS
SELECT COALESCE(SUM(resident_count),0)::bigint total_residents,COUNT(*)::integer represented_districts,
 ROUND(SUM(resident_count*employment_rate)/NULLIF(SUM(resident_count),0),2) employment_rate
FROM city_population_pools;
