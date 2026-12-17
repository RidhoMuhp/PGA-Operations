/**
 * Decimal-safe money arithmetic for PGA Payroll.
 * - Standard currency math uses integer hundredths (cents, 10^2) via BigInt.
 * - Piecework daily share division uses 6-decimal micro-Rupiah (10^6) via BigInt
 *   because HRD rule specifies: NO daily rounding — rounding is applied ONLY
 *   after accumulating all 6 workdays (period total).
 */

const SCALE = BigInt(100);
const MICRO_SCALE = BigInt(1_000_000);
const HALF_MICRO = BigInt(500_000);

/** Converts a numeric value (up to 2 decimals) into exact integer cents. */
export function toCents(amount: number): bigint {
  if (!Number.isFinite(amount)) {
    throw new Error(`Nominal tidak valid: ${String(amount)}`);
  }
  return BigInt(Math.round(amount * 100));
}

/** Converts integer cents back to a safe 2-decimal number. */
export function fromCents(cents: bigint): number {
  const negative = cents < BigInt(0);
  const abs = negative ? -cents : cents;
  const whole = abs / SCALE;
  const frac = abs % SCALE;
  const result = Number(whole) + Number(frac) / 100;
  return negative ? -result : result;
}

/** Converts a numeric value into 6-decimal micro-Rupiah BigInt. */
export function toMicroRupiah(amount: number): bigint {
  if (!Number.isFinite(amount)) {
    throw new Error(`Nominal tidak valid: ${String(amount)}`);
  }
  return BigInt(Math.round(amount * 1_000_000));
}

/** Converts 6-decimal micro-Rupiah BigInt back to JS number (6 decimals). */
export function fromMicroRupiah(micro: bigint): number {
  const negative = micro < BigInt(0);
  const abs = negative ? -micro : micro;
  const whole = abs / MICRO_SCALE;
  const frac = abs % MICRO_SCALE;
  const result = Number(whole) + Number(frac) / 1_000_000;
  return negative ? -result : result;
}

/**
 * Multiplies a decimal quantity (up to 4 decimals) by a money rate (up to 2 decimals)
 * with half-up rounding to the nearest cent (0.01 Rp).
 */
export function multiplyQuantityByRate(quantity: number, rateAmount: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(rateAmount)) {
    throw new Error("Kuantitas dan tarif harus berupa angka valid.");
  }
  const qtyScaled = BigInt(Math.round(quantity * 10000)); // 4 decimal places
  const rateCents = toCents(rateAmount); // 2 decimal places
  const product = qtyScaled * rateCents; // 6 decimal places (10^6)
  const divisor = BigInt(10000);
  const halfDivisor = BigInt(5000);
  const roundedCents =
    product >= BigInt(0)
      ? (product + halfDivisor) / divisor
      : (product - halfDivisor) / divisor;
  return fromCents(roundedCents);
}

/**
 * Divides a gross piecework value by participant count preserving 6 decimal places
 * (NO daily rounding to whole Rupiah — per HRD rule, rounding happens only at period end / day 6).
 */
export function dividePieceworkUnrounded(
  totalProductionValue: number,
  participantCount: number,
): number {
  if (!Number.isFinite(totalProductionValue)) {
    throw new Error("Nilai produksi tidak valid.");
  }
  if (!Number.isInteger(participantCount) || participantCount <= 0) {
    throw new Error("Jumlah pekerja borongan harus bilangan bulat positif.");
  }
  const numerator = toMicroRupiah(totalProductionValue);
  const divisor = BigInt(participantCount);
  const halfDivisor = divisor / BigInt(2);
  const quotient =
    numerator >= BigInt(0)
      ? (numerator + halfDivisor) / divisor
      : (numerator - halfDivisor) / divisor;
  return fromMicroRupiah(quotient);
}

/** Sums high-precision (up to 6 decimal) amounts without daily rounding drift. */
export function sumHighPrecisionMoney(amounts: readonly number[]): number {
  let totalMicro = BigInt(0);
  for (const amount of amounts) {
    totalMicro += toMicroRupiah(amount);
  }
  return fromMicroRupiah(totalMicro);
}

/** Sums an array of money amounts safely without floating-point accumulation errors. */
export function sumMoney(amounts: readonly number[]): number {
  let totalCents = BigInt(0);
  for (const amount of amounts) {
    totalCents += toCents(amount);
  }
  return fromCents(totalCents);
}

/** Adds two money amounts safely. */
export function addMoney(left: number, right: number): number {
  return fromCents(toCents(left) + toCents(right));
}

/** Subtracts two money amounts safely (left - right). */
export function subtractMoney(left: number, right: number): number {
  return fromCents(toCents(left) - toCents(right));
}

/**
 * Rounds a period/6-day accumulated Rupiah value to whole Rupiah (half-up).
 * Applied ONLY on final accumulated period pay, NEVER on individual daily piecework shares.
 */
export function roundRupiah(amount: number): number {
  const micro = toMicroRupiah(amount);
  const roundedWhole =
    micro >= BigInt(0)
      ? (micro + HALF_MICRO) / MICRO_SCALE
      : (micro - HALF_MICRO) / MICRO_SCALE;
  return Number(roundedWhole);
}

/** Formats a numeric Rupiah value for Indonesian UI display (whole or 2 decimals). */
export function formatRupiah(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "—";
  }
  const hasDecimals = Math.round(amount * 100) % 100 !== 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(amount);
}

/** Formats an unrounded daily piecework share showing up to 2–4 decimal places transparently. */
export function formatRupiahUnrounded(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "—";
  }
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount);
}
