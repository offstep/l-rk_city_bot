-- LÜRK CITY: curated districts, district stories, and fictional underworld hotels.
-- Existing legacy districts are retained in storage for foreign-key safety, but the city
-- explorer and travel command expose only this curated district set.
INSERT INTO districts (slug, name, description, security_level, crime_level, economic_activity) VALUES
 ('babi','Babi','Abidjan. Une métropole où les ambitions se croisent entre affaires, musique et réseaux de rue.',48,58,88),
 ('molenbeek','Molenbeek','Un district populaire et dense, réputé pour ses solidarités, ses rivalités et ses petits commerces.',42,62,70),
 ('belgrade','Belgrade','Une scène nocturne intense, des cercles d’influence et des négociations qui se prolongent tard.',52,55,78),
 ('monaco','Monaco','Le luxe, les casinos et les fortunes internationales. Ici, la réputation ouvre les portes.',92,18,98),
 ('paname','Paname','Paris. Mode, culture, affaires et rencontres décisives dans les salons de la capitale.',72,35,95),
 ('the-district','The District','Un secteur contemporain de tours, de rooftops et de transactions confidentielles.',68,48,92),
 ('marrakech','Marrakech','Palais, riads, tourisme de prestige et rencontres dans les lieux les plus discrets.',66,32,82),
 ('bamenda','Bamenda','Une ville de caractère où les alliances locales et le commerce font la différence.',48,45,62),
 ('lyon','Lyon','Un district élégant entre gastronomie, entrepreneuriat et réseaux d’affaires.',78,28,86),
 ('cocody','Cocody','Abidjan côté résidentiel et prestige : villas, institutions, restaurants et cercles privés.',82,24,90),
 ('douala','Douala','Le grand rythme économique : port, commerce, logistique et opportunités.',54,48,94),
 ('chelsea','Chelsea','Londres. Galeries, clubs sélects, résidences huppées et mondanités.',86,22,90),
 ('madrid','Madrid','Une capitale vibrante, entre quartiers d’affaires, football, vie nocturne et grands événements.',70,38,91)
ON CONFLICT (slug) DO UPDATE SET
 name=EXCLUDED.name, description=EXCLUDED.description,
 security_level=EXCLUDED.security_level, crime_level=EXCLUDED.crime_level,
 economic_activity=EXCLUDED.economic_activity;

CREATE TABLE IF NOT EXISTS underworld_hotels (
 id BIGSERIAL PRIMARY KEY,
 slug TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 district_slug TEXT NOT NULL,
 description TEXT NOT NULL,
 access_level INTEGER NOT NULL DEFAULT 1 CHECK (access_level BETWEEN 1 AND 10),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO underworld_hotels (slug,name,district_slug,description,access_level) VALUES
 ('nocturne-palace','Nocturne Palace','monaco','Hôtel fictif ultra-exclusif : salons privés, suites sécurisées et rendez-vous entre grands joueurs.',7),
 ('black-crown','Black Crown Hotel','paname','Hôtel fictif discret où les intermédiaires organisent leurs rencontres loin des regards.',5),
 ('royal-onyx','Royal Onyx','the-district','Tour-hôtel fictive fréquentée par les financiers de l’ombre et les négociateurs.',6),
 ('atlas-imperial','Atlas Imperial','marrakech','Palace fictif avec riad privé, banquets confidentiels et clientèle influente.',5),
 ('the-meridian','The Meridian','belgrade','Hôtel fictif de nuit, point de rencontre des bookmakers et des réseaux clandestins.',4),
 ('ivory-suite','Ivory Suite','cocody','Résidence-hôtel fictive réservée aux personnalités et aux affaires sensibles.',6),
 ('port-noir','Port Noir Hotel','douala','Hôtel fictif proche du port, connu dans le jeu pour ses rendez-vous commerciaux secrets.',4)
ON CONFLICT (slug) DO UPDATE SET
 name=EXCLUDED.name, district_slug=EXCLUDED.district_slug,
 description=EXCLUDED.description, access_level=EXCLUDED.access_level;

-- Precise destinations are independent points of interest, not districts.
CREATE TABLE IF NOT EXISTS city_destinations (
 id BIGSERIAL PRIMARY KEY,
 slug TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 location_label TEXT NOT NULL,
 category TEXT NOT NULL,
 description TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO city_destinations (slug,name,location_label,category,description) VALUES
 ('palace-kempinski','Palace Kempinski','Djibouti','Hôtel de luxe','Destination internationale de prestige : suites, salons et rencontres de haut niveau.'),
 ('casino-monte-carlo','Casino de Monte-Carlo','Monaco','Casino','Destination emblématique pour les joueurs qui veulent bâtir une réputation dans les casinos.'),
 ('la-mamounia','La Mamounia','Marrakech','Palace','Palace iconique, jardins et hospitalité de très grand luxe.'),
 ('hotel-de-paris','Hôtel de Paris','Monaco','Hôtel de luxe','Adresse prestigieuse au cœur de Monaco, à deux pas du casino.'),
 ('burj-al-arab','Burj Al Arab','Dubaï','Hôtel de luxe','Hôtel emblématique associé au luxe spectaculaire et aux séjours exclusifs.'),
 ('hotel-martinez','Hôtel Martinez','Cannes','Hôtel de luxe','Adresse de prestige sur la Croisette, associée aux grands événements et au cinéma.')
ON CONFLICT (slug) DO UPDATE SET
 name=EXCLUDED.name,location_label=EXCLUDED.location_label,
 category=EXCLUDED.category,description=EXCLUDED.description;
