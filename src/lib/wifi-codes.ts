/**
 * Generates an easy-to-read 6-character alphanumeric Wi-Fi access code
 * for printing on Day Pass / Hourly Pass thermal receipts.
 * Excludes ambiguous characters (0, O, 1, I, L).
 */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateWifiCode(length: number = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * CODE_ALPHABET.length);
    code += CODE_ALPHABET[idx];
  }
  return code;
}

/**
 * Generates candidate phone string variants for flexible Firestore matching
 * (e.g., "50 000 000", "50000000", "+21650000000", "+216 50 000 000", "0021650000000").
 */
export function buildPhoneCandidates(rawInput: string): string[] {
  const trimmed = rawInput.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  const candidates = new Set<string>();

  if (trimmed) candidates.add(trimmed);
  const noSpaces = trimmed.replace(/[\s\-().]/g, '');
  if (noSpaces) candidates.add(noSpaces);
  if (digitsOnly) candidates.add(digitsOnly);

  // Strip country prefix 216 or 00216 to get 8-digit Tunisian local number, and add +216 variants
  let local = digitsOnly;
  if (digitsOnly.startsWith('00216') && digitsOnly.length > 5) {
    local = digitsOnly.slice(5);
  } else if (digitsOnly.startsWith('216') && digitsOnly.length > 8) {
    local = digitsOnly.slice(3);
  }

  if (local.length >= 6) {
    candidates.add(local);
    candidates.add(`+216${local}`);
    candidates.add(`+216 ${local}`);
    candidates.add(`216${local}`);
    if (local.length === 8) {
      candidates.add(`${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`);
      candidates.add(`+216 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`);
    }
  }

  return Array.from(candidates);
}

/**
 * Normalizes a MAC address to standard uppercase colon-separated format (AA:BB:CC:DD:EE:FF)
 * and provides hyphenated variant for Omada APIs that prefer hyphens.
 */
export function normalizeMacAddress(mac: string): string {
  const hex = mac.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  if (hex.length !== 12) return mac.trim().toUpperCase();
  return hex.match(/.{1,2}/g)!.join(':');
}

export function formatMacHyphen(mac: string): string {
  return normalizeMacAddress(mac).replace(/:/g, '-');
}
