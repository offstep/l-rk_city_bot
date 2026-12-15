export function formatInteger(value: string | number | bigint): string {
  return new Intl.NumberFormat("fr-FR").format(BigInt(value));
}
