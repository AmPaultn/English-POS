/**
 * Utility functions for El Fatoora / TTN certificate serial numbers.
 * Converts serial numbers between Hexadecimal (as displayed on certificates/tokens)
 * and Decimal (as required by TTN declarations and ASN.1 decoders).
 * Uses BigInt to support arbitrarily large X.509 serial numbers (up to 20 octets).
 */

export function cleanHexSerial(hex: string): string {
  return hex.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
}

export function cleanDecSerial(dec: string): string {
  return dec.replace(/[^0-9]/g, '');
}

/**
 * Converts a Hexadecimal certificate serial number to Decimal format.
 * Example: "1A2B3C4D" -> "439041101"
 */
export function hexToDecimal(hex: string): string {
  const cleaned = cleanHexSerial(hex);
  if (!cleaned) return '';
  try {
    return BigInt('0x' + cleaned).toString(10);
  } catch {
    return '';
  }
}

/**
 * Converts a Decimal certificate serial number to Hexadecimal format.
 * Example: "439041101" -> "1A2B3C4D"
 */
export function decimalToHex(dec: string): string {
  const cleaned = cleanDecSerial(dec);
  if (!cleaned) return '';
  try {
    return BigInt(cleaned).toString(16).toUpperCase();
  } catch {
    return '';
  }
}
