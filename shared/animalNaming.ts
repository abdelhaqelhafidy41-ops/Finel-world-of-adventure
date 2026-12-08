/**
 * Shared validation, sanitization, and constants for Tamed Animal Custom Naming.
 * Imported across Client, Game Engine, Save Migrations, and Cloudflare Worker DO.
 */

export const ANIMAL_NAME_TAG_ITEM_ID = 'animal-name-tag' as const;
export const DEFAULT_MAX_ANIMAL_NAME_LENGTH = 24;
export const DEFAULT_ANIMAL_NAME_VISIBILITY_DISTANCE = 26;
export const DEFAULT_ANIMAL_NAME_FADE_START_DISTANCE = 15;

export type AnimalNameValidationErrorReason =
  | 'empty'
  | 'too_long'
  | 'invalid_chars';

export type AnimalNameValidationResult =
  | { ok: true; name: string }
  | { ok: false; reason: AnimalNameValidationErrorReason };

export type AnimalNameEligibilityResult =
  | { ok: true }
  | { ok: false; reason: 'dead' | 'wild' | 'not_owner' };

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/;
const INVISIBLE_FORMAT_RE = /[\u200B-\u200D\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const FORBIDDEN_SCRIPT_CHARS_RE = /[<>{}`"\\]/;
const FORBIDDEN_SCRIPT_PATTERN_RE = /(javascript:|<\/?[a-z]|on[a-z]+\s*=)/i;
const ALLOWED_ANIMAL_NAME_RE = /^[\p{L}\p{M}\p{N} ._\-!'’]+$/u;
const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

/**
 * Validates and normalizes an animal custom name:
 * - Rejects control chars, HTML/script injection syntax, and disallowed symbols
 * - Supports Arabic (with optional diacritics), English/Latin, Unicode letters, digits, spaces, and safe punctuation
 * - Collapses repeated whitespace and enforces configurable max codepoint length
 */
export function sanitizeAndValidateAnimalName(
  rawInput: unknown,
  maxLength = DEFAULT_MAX_ANIMAL_NAME_LENGTH,
): AnimalNameValidationResult {
  if (typeof rawInput !== 'string') {
    return { ok: false, reason: 'invalid_chars' };
  }

  if (CONTROL_CHARS_RE.test(rawInput)) {
    return { ok: false, reason: 'invalid_chars' };
  }

  if (
    FORBIDDEN_SCRIPT_CHARS_RE.test(rawInput) ||
    FORBIDDEN_SCRIPT_PATTERN_RE.test(rawInput)
  ) {
    return { ok: false, reason: 'invalid_chars' };
  }

  const collapsed = rawInput
    .replace(INVISIBLE_FORMAT_RE, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!collapsed) {
    return { ok: false, reason: 'empty' };
  }

  const boundedMax = Math.max(4, Math.min(48, Math.floor(maxLength)));
  const chars = Array.from(collapsed);
  if (chars.length > boundedMax) {
    return { ok: false, reason: 'too_long' };
  }

  if (!ALLOWED_ANIMAL_NAME_RE.test(collapsed)) {
    return { ok: false, reason: 'invalid_chars' };
  }

  return { ok: true, name: collapsed };
}

/**
 * Best-effort sanitizer for persisted save data / legacy imports (returns trimmed valid string or undefined).
 */
export function sanitizePersistedAnimalName(
  rawInput: unknown,
  maxLength = DEFAULT_MAX_ANIMAL_NAME_LENGTH,
): string | undefined {
  const res = sanitizeAndValidateAnimalName(rawInput, maxLength);
  return res.ok ? res.name : undefined;
}

/**
 * Validates whether a player is allowed to name or rename a given animal.
 * Works across all animal species based purely on taming/ownership state.
 */
export function canPlayerNameAnimal(
  animal: {
    isDead?: boolean;
    ownershipState?: string;
    ownerPlayerId?: string | null;
  },
  playerId: string,
  options?: { requireExplicitOwner?: boolean },
): AnimalNameEligibilityResult {
  if (animal.isDead) {
    return { ok: false, reason: 'dead' };
  }
  if (!animal.ownershipState || animal.ownershipState === 'wild') {
    return { ok: false, reason: 'wild' };
  }
  if (animal.ownerPlayerId && animal.ownerPlayerId !== playerId) {
    return { ok: false, reason: 'not_owner' };
  }
  if (options?.requireExplicitOwner && !animal.ownerPlayerId) {
    return { ok: false, reason: 'not_owner' };
  }
  return { ok: true };
}

export function containsArabicScript(text: string): boolean {
  return ARABIC_SCRIPT_RE.test(text);
}
