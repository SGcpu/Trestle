/**
 * Integer monetary arithmetic in paise (1 INR = 100 paise).
 * Never uses IEEE-754 floating-point math for financial calculations.
 */

export function paiseToInrString(paise: bigint | number | string): string {
  const val = typeof paise === 'bigint' ? paise : BigInt(paise);
  const isNegative = val < 0n;
  const abs = isNegative ? -val : val;
  const rupees = abs / 100n;
  const remPaise = abs % 100n;
  const formatted = `${rupees.toString()}.${remPaise.toString().padStart(2, '0')}`;
  return isNegative ? `-${formatted}` : formatted;
}

export function inrStringToPaise(inr: string | number): bigint {
  const raw = typeof inr === 'number' ? inr.toFixed(2) : inr.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid INR amount format: "${raw}"`);
  }
  const isNegative = raw.startsWith('-');
  const unsigned = isNegative ? raw.slice(1) : raw;
  const [rupeesPart, paisePart = ''] = unsigned.split('.');
  const rupees = BigInt(rupeesPart);
  const paise = BigInt(paisePart.padEnd(2, '0'));
  const total = rupees * 100n + paise;
  return isNegative ? -total : total;
}
