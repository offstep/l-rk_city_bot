-- Persistent NPC cast and interaction history for LÜRK CITY.
CREATE TABLE IF NOT EXISTS npc_characters (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  district_slug TEXT NOT NULL,
  temperament TEXT NOT NULL,
  biography TEXT NOT NULL,
  public_goal TEXT NOT NULL,
  secret TEXT NOT NULL,
  active_hours TEXT NOT NULL DEFAULT 'Toute la journée',
  activity_days TEXT NOT NULL DEFAULT 'Tous les jours',
  influence SMALLINT NOT NULL DEFAULT 50 CHECK (influence BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','missing','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS npc_interactions (
  id BIGSERIAL PRIMARY KEY,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  player_id BIGINT REFERENCES players(id) ON DELETE SET NULL,
  interaction_type TEXT NOT NULL,
  outcome TEXT NOT NULL,
  district_slug TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_npc_interactions_npc_time ON npc_interactions(npc_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_npc_interactions_player_time ON npc_interactions(player_id, created_at DESC);

INSERT INTO npc_characters
(id,display_name,role,district_slug,temperament,biography,public_goal,secret,active_hours,activity_days,influence)
VALUES
('nyx','Nyx','Fixeuse de données','black-alley','Froide, méthodique','Ancienne analyste d’un cabinet de renseignement privé, Nyx a disparu des radars après la fuite d’un dossier qui a ruiné plusieurs dirigeants. Elle vend désormais des fragments de données, mais ne livre jamais une information sans en connaître la valeur réelle. Elle mémorise les dettes, les promesses et les contradictions.','Cartographier les réseaux d’influence de la ville.','Elle conserve une copie chiffrée du dossier qui a provoqué sa disparition.','22:00–04:00','Mardi, jeudi, samedi',88),
('rook','Rook','Chasseur de primes','old-harbor','Direct, compétitif','Ancien agent de sécurité portuaire, Rook s’est reconverti dans la traque des débiteurs et des fugitifs. Il respecte les règles qu’il a lui-même acceptées, mais considère chaque contrat comme une compétition. Sa réputation repose sur sa capacité à retrouver ceux qui pensent avoir disparu.','Décrocher les contrats les plus difficiles.','Il refuse secrètement les contrats visant les travailleurs du port qui l’ont autrefois aidé.','06:00–18:00','Lundi à samedi',72),
('miravoid','MiraVoid','Reine du marché noir','neon-heights','Charismatique, imprévisible','MiraVoid a bâti son réseau en transformant des soirées clandestines en lieux d’échange. Elle connaît les intermédiaires, les prix et les faiblesses de presque tout le monde. Elle adore provoquer les puissants, mais ne prend jamais un risque sans issue de secours.','Contrôler les routes d’approvisionnement clandestines.','Elle prépare une sortie du marché noir en investissant dans des sociétés légales.','20:00–03:00','Mercredi, vendredi, dimanche',96),
('zeroday','ZeroDay','Militant cyber','industrial-zone','Idéaliste, nerveux','ZeroDay a appris la programmation en réparant les terminaux abandonnés de l’Industrial Zone. Il défend l’accès libre à l’information et dénonce les abus des grandes entreprises. Ses opérations sont parfois brillantes, parfois précipitées, et il supporte mal les compromis.','Exposer les abus technologiques et protéger les habitants.','Il a découvert une faille qu’il n’ose pas encore divulguer, car elle pourrait mettre tout un quartier en danger.','00:00–06:00','Tous les jours',81),
('casscrown','CassCrown','Héritière corporate','financial-district','Élégante, calculatrice','Héritière d’un groupe financier historique, CassCrown a grandi dans les salles de conseil et les négociations privées. Elle préfère acheter une dette plutôt que menacer un adversaire. Derrière son calme impeccable, elle mène une bataille pour prendre le contrôle de l’empire familial.','Étendre son influence dans les entreprises de la ville.','Elle cherche à prouver que la fortune familiale repose sur une fraude ancienne.','09:00–17:00','Lundi à vendredi',94),
('moth','Moth','Livreuse fantôme','downtown','Silencieuse, loyale','Personne ne sait vraiment où Moth dort. Elle traverse Downtown à toute heure, livre des colis sans poser de questions et n’oublie jamais un visage. Elle parle peu, mais ses itinéraires lui donnent une vision unique des mouvements de la ville.','Protéger son réseau de livreurs indépendants.','Elle transporte parfois des messages pour des personnes qui ne se rencontrent jamais directement.','05:00–23:00','Tous les jours',67),
('vincenzo','Vincenzo','Grand opérateur','black-alley','Calme, calculateur, insaisissable','Vincenzo est un nom qui circule depuis des années dans les arrière-salles de Black Alley. Il ne revendique aucun territoire et ne s’affiche jamais en public. Il préfère relier des personnes qui s’ignorent, puis laisser leurs intérêts produire le résultat qu’il avait anticipé.','Maintenir l’équilibre entre les réseaux rivaux.','Il finance discrètement plusieurs camps opposés afin qu’aucun ne devienne assez puissant pour lui échapper.','Heures variables','Apparitions rares',99)
ON CONFLICT(id) DO UPDATE SET
 display_name=EXCLUDED.display_name, role=EXCLUDED.role, district_slug=EXCLUDED.district_slug,
 temperament=EXCLUDED.temperament, biography=EXCLUDED.biography, public_goal=EXCLUDED.public_goal,
 secret=EXCLUDED.secret, active_hours=EXCLUDED.active_hours, activity_days=EXCLUDED.activity_days,
 influence=EXCLUDED.influence;