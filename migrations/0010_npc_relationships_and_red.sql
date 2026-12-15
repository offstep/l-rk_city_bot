-- Build a persistent relationship graph between city residents and add two iconic criminal-world figures.
CREATE TABLE IF NOT EXISTS npc_relationships (
 id BIGSERIAL PRIMARY KEY,
 npc_a_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
 npc_b_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
 relation_type TEXT NOT NULL CHECK (relation_type IN ('ally','friend','family','mentor','partner','rival','enemy','debtor','business','romance','informant','protector')),
 intensity SMALLINT NOT NULL DEFAULT 50 CHECK (intensity BETWEEN 0 AND 100),
 status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','strained','broken','secret')),
 description TEXT NOT NULL,
 secret TEXT,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK (npc_a_id <> npc_b_id),
 UNIQUE(npc_a_id,npc_b_id)
);
CREATE INDEX IF NOT EXISTS idx_npc_relationships_a ON npc_relationships(npc_a_id,status);
CREATE INDEX IF NOT EXISTS idx_npc_relationships_b ON npc_relationships(npc_b_id,status);

INSERT INTO npc_characters
(id,display_name,role,district_slug,temperament,biography,public_goal,secret,active_hours,activity_days,influence,status,wealth,reputation,category,spawn_rule,min_level,min_crime,min_wealth,spawn_district,rare,spawn_weight,schedule_start_hour,schedule_end_hour,is_core,first_name,last_name,alias)
VALUES
('raymondreddington','Raymond Reddington','Fixer international / courtier du crime','financial-district','Charismatique, patient, imprévisible',
'Figure légendaire des réseaux clandestins, Raymond Reddington transforme les secrets en monnaie d’échange. Il entretient un vaste réseau de contacts, de dettes et de faveurs dans la ville.',
'Constituer un réseau d’influence impossible à démanteler et garder une longueur d’avance sur tous ses rivaux.',
'Il possède un dossier compromettant sur plusieurs puissants acteurs de la ville, mais personne ne sait à qui il compte le vendre.',
'18:00–03:00','Tous les jours',98,'active',950000,95,'underworld','time_window',5,0,0,'',true,1,18,3,true,'Raymond','Reddington','Red'),
('dembe','Dembe Zuma','Protecteur, conseiller et homme de confiance','financial-district','Loyal, calme, observateur',
'Dembe Zuma est le confident et le protecteur de Reddington. Sa loyauté est profonde, mais elle repose sur une conscience morale qui peut le pousser à s’opposer à son allié.',
'Protéger les personnes auxquelles il tient et empêcher que le pouvoir de son entourage ne détruise des innocents.',
'Il conserve des informations capables de faire changer Reddington de décision au moment le plus inattendu.',
'18:00–03:00','Tous les jours',86,'active',180000,92,'resident','time_window',3,0,0,'',true,1,18,3,true,'Dembe','Zuma',NULL)
ON CONFLICT(id) DO UPDATE SET display_name=EXCLUDED.display_name,role=EXCLUDED.role,biography=EXCLUDED.biography,public_goal=EXCLUDED.public_goal,secret=EXCLUDED.secret,active_hours=EXCLUDED.active_hours,activity_days=EXCLUDED.activity_days,influence=EXCLUDED.influence,category=EXCLUDED.category,spawn_rule=EXCLUDED.spawn_rule,rare=EXCLUDED.rare,is_core=TRUE,first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,alias=EXCLUDED.alias;

INSERT INTO npc_relationships(npc_a_id,npc_b_id,relation_type,intensity,status,description,secret)
VALUES
('raymondreddington','dembe','partner',100,'active','Dembe est le confident, le conseiller et le protecteur le plus proche de Reddington. Leur confiance a résisté à de nombreuses crises.','Leur loyauté n’est pas aveugle : Dembe peut refuser un ordre s’il estime qu’il franchit une limite morale.'),
('raymondreddington','vincenzo','business',76,'secret','Reddington et Vincenzo Moretti échangent des services, des informations et des accès à des réseaux différents.','Chacun conserve un dossier de secours sur l’autre.'),
('raymondreddington','casscrown','business',68,'active','Cassandra Vale peut ouvrir les portes de la finance légale que le réseau de Reddington ne peut franchir directement.','Un ancien accord financier les lie à une société écran.'),
('raymondreddington','nyx','informant',59,'secret','Nyx fournit parfois des renseignements vérifiés en échange de protections et de ressources.','Nyx ne transmet jamais toutes ses sources à Reddington.'),
('raymondreddington','rook','rival',42,'strained','Rook accepte certains contrats qui contrarient les intérêts du réseau de Reddington.','Un contrat ancien pourrait les forcer à coopérer.'),
('dembe','moth','friend',73,'active','Dembe respecte la discrétion et la compassion de Moth. Ils se retrouvent parfois pour protéger des habitants pris entre deux groupes.','Moth a déjà aidé une personne que Reddington cherchait à retrouver.'),
('dembe','nyx','ally',62,'active','Dembe et Nyx partagent des informations lorsqu’une opération risque de mettre des civils en danger.','Dembe est l’un des rares à connaître une limite que Nyx refuse de franchir.'),
('dembe','rook','friend',51,'strained','Ils se respectent, mais leurs méthodes et leurs priorités divergent.','Dembe a déjà empêché Rook de commettre une erreur irréversible.'),
('vincenzo','rook','rival',67,'active','Leurs réseaux se disputent certains contrats et territoires d’influence.','Un ancien service impayé entretient leur hostilité.'),
('vincenzo','moth','informant',48,'secret','Moth entend des rumeurs qui intéressent parfois Vincenzo.','Moth lui transmet des informations incomplètes pour protéger ses propres contacts.'),
('casscrown','miravoid','business',74,'active','Cassandra finance certaines opérations commerciales de Mireya Solis.','Un investissement commun pourrait devenir un scandale public.'),
('miravoid','zeroday','partner',65,'active','Mireya et Sami collaborent sur des opérations numériques et des circuits de revente.','Ils ne s’accordent pas sur la frontière entre opportunisme et sabotage.'),
('zeroday','nyx','rival',39,'strained','Deux spécialistes de l’information se disputent parfois les mêmes sources.','Ils ont déjà échangé leurs identités numériques pour piéger un tiers.'),
('rook','nyx','ally',57,'active','Nyx et Rook échangent des renseignements sur les contrats sensibles.','Leur alliance dépend d’une dette jamais soldée.'),
('casscrown','vincenzo','enemy',34,'strained','Cassandra et Vincenzo se méfient de leurs ambitions respectives.','Une négociation secrète pourrait les réconcilier temporairement.')
ON CONFLICT(npc_a_id,npc_b_id) DO UPDATE SET relation_type=EXCLUDED.relation_type,intensity=EXCLUDED.intensity,status=EXCLUDED.status,description=EXCLUDED.description,secret=EXCLUDED.secret,updated_at=NOW();

-- Give the wider population its own social fabric: district contacts, professional partnerships and rivalries.
WITH residents AS (
 SELECT id, district_slug, category, row_number() OVER(ORDER BY id) AS rn
 FROM npc_characters WHERE id NOT IN ('raymondreddington','dembe','nyx','rook','miravoid','zeroday','casscrown','moth','vincenzo')
), pairs AS (
 SELECT a.id a_id,b.id b_id,
 CASE WHEN a.category=b.category THEN 'rival' ELSE 'business' END rel,
 CASE WHEN a.district_slug=b.district_slug THEN 'active' ELSE 'secret' END st
 FROM residents a JOIN residents b ON a.rn<b.rn AND b.rn<=a.rn+1
)
INSERT INTO npc_relationships(npc_a_id,npc_b_id,relation_type,intensity,status,description,secret)
SELECT a_id,b_id,rel,35+(abs(hashtext(a_id||b_id))%55),st,
 CASE WHEN rel='rival' THEN 'Ils convoitent les mêmes opportunités et se surveillent de près.' ELSE 'Ils entretiennent un lien professionnel discret qui peut devenir une alliance ou un conflit.' END,
 'Leur relation cache une faveur, une dette ou une information que les autres habitants ignorent.'
FROM pairs
ON CONFLICT(npc_a_id,npc_b_id) DO NOTHING;
