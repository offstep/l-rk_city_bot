export type MarketStanding = number;

/**
 * Deterministic market pricing: the same item has the same quote during a
 * four-hour market window. Prices move by up to 12%, scarcity adds a premium,
 * and earned seller standing grants a small discount.
 */
export function calculateMarketPrice(
 basePrice: bigint,
 itemId: number,
 epochMs: number,
 stock: number,
 standing: MarketStanding
): bigint {
 if (basePrice <= 0n || !Number.isSafeInteger(itemId) || itemId < 1) {
  throw new Error("Invalid market price inputs");
 }
 const marketWindow = Math.floor(epochMs / (4 * 60 * 60 * 1000));
 const phase = (((marketWindow * 13 + itemId * 7) % 37) / 37) * Math.PI * 2;
 const movement = 1 + Math.sin(phase) * 0.12;
 const scarcity = stock <= 5 ? 1.15 : stock <= 15 ? 1.07 : stock >= 80 ? 0.94 : 1;
 const discount = standing >= 30 ? 0.92 : standing >= 15 ? 0.96 : standing >= 5 ? 0.98 : 1;
 const multiplier = movement * scarcity * discount;
 const quote = BigInt(Math.floor(Number(basePrice) * multiplier));
 return quote > 0n ? quote : 1n;
}

export function calculateMarketResale(unitPrice: bigint): bigint {
 if (unitPrice <= 0n) throw new Error("Invalid resale price");
 const resale = unitPrice * 55n / 100n;
 return resale > 0n ? resale : 1n;
}

export function marketDiscountLabel(standing: number): string {
 if (standing >= 30) return "8 %";
 if (standing >= 15) return "4 %";
 if (standing >= 5) return "2 %";
 return "aucune";
}
