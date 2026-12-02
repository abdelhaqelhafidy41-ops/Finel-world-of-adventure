import catalogJson from './characterCatalog.json';

export type CharacterGender = 'male' | 'female';
export type CharacterTorsoStyle = 'tunic' | 'plate' | 'coat' | 'jerkin' | 'robe' | 'vest';
export type CharacterHatStyle =
  | 'wide-brim'
  | 'hood'
  | 'helm'
  | 'plumed-helm'
  | 'circlet'
  | 'beret'
  | 'goggles'
  | 'pointed-hat'
  | 'none';
export type CharacterHairStyle =
  | 'short'
  | 'swept'
  | 'long'
  | 'ponytail'
  | 'twin-braids'
  | 'bun'
  | 'braid';
export type CharacterMantleStyle =
  | 'scarf'
  | 'cape'
  | 'pauldrons'
  | 'fur-collar'
  | 'cloak-collar'
  | 'apron'
  | 'none';
export type CharacterPackStyle =
  | 'explorer'
  | 'quiver'
  | 'satchel'
  | 'craft'
  | 'warden-lantern'
  | 'none';

export interface CharacterVisualSpec {
  bodyType: CharacterGender;
  torsoStyle: CharacterTorsoStyle;
  hatStyle: CharacterHatStyle;
  hairStyle: CharacterHairStyle;
  mantleStyle: CharacterMantleStyle;
  packStyle: CharacterPackStyle;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  trouserHex: string;
  leatherHex: string;
  metalHex: string;
  skinHex: string;
  hairHex: string;
  eyeHex: string;
  glowHex: string;
  armorMetalness: number;
  armorRoughness: number;
}

export interface CharacterDefinition {
  id: string;
  gender: CharacterGender;
  archetype: string;
  nameKey: string;
  archetypeKey: string;
  visual: CharacterVisualSpec;
}

const RAW_CHARACTERS = catalogJson.characters as readonly CharacterDefinition[];

export const DEFAULT_CHARACTER_ID: string =
  typeof catalogJson.defaultCharacterId === 'string' &&
  RAW_CHARACTERS.some((c) => c.id === catalogJson.defaultCharacterId)
    ? catalogJson.defaultCharacterId
    : 'male_adventurer_01';

export const PLAYABLE_CHARACTERS: readonly CharacterDefinition[] = RAW_CHARACTERS;

export type CharacterId = (typeof RAW_CHARACTERS)[number]['id'];

const CHARACTER_BY_ID = new Map<string, CharacterDefinition>(
  RAW_CHARACTERS.map((charDef) => [charDef.id, charDef]),
);

export const ALLOWED_CHARACTER_IDS: readonly string[] = RAW_CHARACTERS.map(
  (charDef) => charDef.id,
);

const ALLOWED_CHARACTER_ID_SET = new Set<string>(ALLOWED_CHARACTER_IDS);

export function isValidCharacterId(value: unknown): value is CharacterId {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 48) return false;
  return ALLOWED_CHARACTER_ID_SET.has(trimmed);
}

export function normalizeCharacterId(value: unknown): CharacterId {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (ALLOWED_CHARACTER_ID_SET.has(trimmed)) {
      return trimmed as CharacterId;
    }
  }
  return DEFAULT_CHARACTER_ID;
}

export function getCharacterDefinition(characterId?: unknown): CharacterDefinition {
  const normalized = normalizeCharacterId(characterId);
  return CHARACTER_BY_ID.get(normalized) ?? RAW_CHARACTERS[0];
}

export function getCharactersByGender(gender: CharacterGender | 'all'): readonly CharacterDefinition[] {
  if (gender === 'all') return PLAYABLE_CHARACTERS;
  return PLAYABLE_CHARACTERS.filter((c) => c.gender === gender);
}
