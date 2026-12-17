-- NPC encounter risk, agility and a verifiable fictional weapon inventory item.
ALTER TABLE players ADD COLUMN IF NOT EXISTS agility INTEGER NOT NULL DEFAULT 0 CHECK (agility BETWEEN 0 AND 100);

INSERT INTO city_black_market_items(name,category,description,price,min_level,min_reputation,underworld_only,stock,active,seller_id,base_price)
SELECT 'Réplique d’arme fictive','Armes fictives',
 'Accessoire narratif non fonctionnel, utilisable uniquement comme objet de scène dans LÜRK CITY.',
 4200,3,5,FALSE,40,TRUE,s.id,4200
FROM city_black_market_sellers s
WHERE s.slug='comptoir-gris'
AND NOT EXISTS (SELECT 1 FROM city_black_market_items i WHERE i.category='Armes fictives' AND i.name='Réplique d’arme fictive');
