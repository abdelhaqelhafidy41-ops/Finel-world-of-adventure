import type { CharacterGender } from '../../../shared/characters';
import type { NpcRole } from '../types';
import type {
  CharacterBackProp,
  CharacterEyewear,
  CharacterFacialFeature,
  CharacterHairStyle,
  CharacterHeadgear,
  CharacterOutfitStyle,
  CharacterVisualSpec,
} from '../characters/characterVisualSpecs';

export type NpcExtraHeadgear = CharacterHeadgear | 'farmer_straw' | 'miner_helm';

export interface NpcVisualProfile {
  paletteKey: string;
  spec: CharacterVisualSpec;
  npcHeadgear: NpcExtraHeadgear;
  ageTier: 'young' | 'adult' | 'elder';
}

const KNOWN_FEMALE_IDS = new Set<string>([
  'npc-clara',
  'npc-lyra',
  'npc-maren',
  'npc-sera',
  'npc-sq-nadia',
]);

const KNOWN_MALE_IDS = new Set<string>([
  'npc-rowan',
  'npc-bram',
  'npc-garrick',
  'npc-toby',
  'npc-alden',
  'npc-doran',
  'npc-finnian',
  'npc-corvin',
  'npc-thorne',
  'npc-sq-captain-hal',
  'npc-sq-tariq',
]);

const FEMALE_FIRST_NAMES = new Set<string>([
  'clara',
  'lyra',
  'maren',
  'sera',
  'nadia',
  'sylvia',
  'pippa',
  'talia',
  'helga',
  'nessa',
  'iris',
  'aurelia',
  'marta',
  'layla',
  'faye',
  'cora',
  'elara',
  'hana',
  'lina',
  'petra',
  'rhea',
  'tamsin',
  'vera',
  'yara',
  'briar',
  'elowen',
  'samira',
  'freya',
  'astrid',
  'marina',
  'nora',
  'bryn',
]);

const MALE_FIRST_NAMES = new Set<string>([
  'rowan',
  'bram',
  'garrick',
  'toby',
  'alden',
  'doran',
  'finnian',
  'corvin',
  'thorne',
  'hal',
  'tariq',
  'bramwell',
  'kaelen',
  'orin',
  'harlan',
  'gareth',
  'lukas',
  'dain',
  'varek',
  'bjorne',
  'marlin',
  'soren',
  'caleb',
  'wren',
  'jorah',
  'owen',
  'rashid',
  'borin',
  'alaric',
  'vance',
  'zahir',
  'faris',
  'hakim',
  'rory',
  'halvor',
  'kieran',
  'dorian',
  'fenn',
  'gideon',
  'idris',
  'joss',
  'kael',
  'merek',
  'orson',
  'quentin',
  'sami',
  'umar',
  'wyatt',
  'zane',
  'sylvan',
  'zayd',
  'torin',
  'ronan',
  'corin',
  'finn',
  'cedric',
  'miles',
]);

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function resolveNpcGender(
  npcId: string,
  name: string,
  hash: number,
): CharacterGender {
  if (KNOWN_FEMALE_IDS.has(npcId)) return 'female';
  if (KNOWN_MALE_IDS.has(npcId)) return 'male';

  const clean = name
    .trim()
    .toLowerCase()
    .replace(/^(elder|captain|master)\s+/i, '');
  const firstWord = clean.split(/[\s-]+/)[0] ?? '';

  if (FEMALE_FIRST_NAMES.has(firstWord)) return 'female';
  if (MALE_FIRST_NAMES.has(firstWord)) return 'male';

  return (hash & 1) === 0 ? 'male' : 'female';
}

interface PaletteHarmony {
  tunic: number;
  accent: number;
  trouser: number;
  boot: number;
  belt: number;
  cape: number;
  metal: number;
}

interface RolePresetTemplate {
  outfits: CharacterOutfitStyle[];
  backProps: CharacterBackProp[];
  maleHair: CharacterHairStyle[];
  femaleHair: CharacterHairStyle[];
  headgears: NpcExtraHeadgear[];
  shoulderPads: 'none' | 'leather' | 'steel' | 'fur' | 'cloth';
  palettes: PaletteHarmony[];
  eyewearChance?: number;
  facialFeaturesMale: CharacterFacialFeature[];
  facialFeaturesFemale: CharacterFacialFeature[];
  metallicTorso?: boolean;
  scaleBias?: number;
  bulkBias?: number;
}

const SKIN_TONES = [
  0xf2ceb6,
  0xe8bfa2,
  0xdfb08e,
  0xcf9b74,
  0xb9815b,
  0x9a6442,
];

const ADULT_HAIR_COLORS = [
  0x2c221d, // espresso
  0x4b3322, // chestnut
  0x6b472b, // walnut brown
  0x8a512a, // auburn
  0xb58d4f, // honey blond
  0x1c1c21, // raven black
  0x6c3224, // copper
];

const ELDER_HAIR_COLORS = [
  0xbab6b0, // warm silver
  0x99989a, // steel gray
  0xc8c3b8, // ivory gray
  0x7e7a76, // slate gray
];

const EYE_COLORS = [
  0x273647, // slate blue
  0x364d36, // moss green
  0x3b2a1e, // warm brown
  0x544026, // hazel amber
  0x2c3e4f, // deep teal
];

const ROLE_TEMPLATES: Record<NpcRole, RolePresetTemplate> = {
  villager: {
    outfits: ['tunic_cape', 'leather_vest', 'duelist_cape'],
    backProps: ['none', 'satchel', 'cape_short'],
    maleHair: ['swept', 'short_crop', 'long_wavy', 'braids'],
    femaleHair: ['long_wavy', 'ponytail', 'bob', 'bun', 'braids'],
    headgears: ['none', 'none', 'headband', 'flower_crown'],
    shoulderPads: 'none',
    facialFeaturesMale: ['none', 'none', 'short_beard', 'mustache'],
    facialFeaturesFemale: ['none', 'none', 'freckles'],
    eyewearChance: 0.12,
    palettes: [
      { tunic: 0x456953, accent: 0xc98a4b, trouser: 0x383e45, boot: 0x4a3121, belt: 0x5c3b24, cape: 0x355442, metal: 0xd1a854 },
      { tunic: 0x6b4f73, accent: 0xd8b16a, trouser: 0x343842, boot: 0x422d20, belt: 0x543826, cape: 0x523b59, metal: 0xc9b47a },
      { tunic: 0x3b6375, accent: 0xd48e54, trouser: 0x3a3f46, boot: 0x4d3422, belt: 0x5e3e27, cape: 0x2c4b59, metal: 0xc2ccd4 },
      { tunic: 0x8f5640, accent: 0xd9be7a, trouser: 0x3b3532, boot: 0x482f1f, belt: 0x543522, cape: 0x6e3f2d, metal: 0xd4a94f },
    ],
  },
  merchant: {
    outfits: ['long_coat', 'duelist_cape'],
    backProps: ['satchel', 'cape_short', 'scroll_case'],
    maleHair: ['swept', 'short_crop', 'long_wavy'],
    femaleHair: ['bun', 'long_wavy', 'bob', 'ponytail'],
    headgears: ['none', 'beret_plume', 'circlet'],
    shoulderPads: 'cloth',
    facialFeaturesMale: ['mustache', 'short_beard', 'none'],
    facialFeaturesFemale: ['none', 'freckles'],
    eyewearChance: 0.28,
    palettes: [
      { tunic: 0x8f3a32, accent: 0xe6bb5e, trouser: 0x2f2b30, boot: 0x3d2419, belt: 0x593121, cape: 0x692721, metal: 0xe8c25c },
      { tunic: 0x2d5b6e, accent: 0xe0b458, trouser: 0x2c323a, boot: 0x3e281b, belt: 0x543521, cape: 0x224654, metal: 0xe6be5c },
      { tunic: 0x5b3b6e, accent: 0xebd078, trouser: 0x2e2c36, boot: 0x3c251c, belt: 0x523322, cape: 0x462c54, metal: 0xe3bf64 },
    ],
  },
  farmer: {
    outfits: ['leather_vest', 'tunic_cape'],
    backProps: ['none', 'satchel'],
    maleHair: ['short_crop', 'swept'],
    femaleHair: ['braids', 'ponytail', 'bob'],
    headgears: ['farmer_straw'],
    shoulderPads: 'none',
    facialFeaturesMale: ['none', 'short_beard', 'freckles'],
    facialFeaturesFemale: ['freckles', 'none'],
    palettes: [
      { tunic: 0x637842, accent: 0xb88648, trouser: 0x473f34, boot: 0x4d3320, belt: 0x5e3c23, cape: 0x4f6134, metal: 0xc29e57 },
      { tunic: 0x85663e, accent: 0x5d824d, trouser: 0x403b35, boot: 0x472f1f, belt: 0x573720, cape: 0x6e5331, metal: 0xb89652 },
      { tunic: 0x4d6b56, accent: 0xc99c57, trouser: 0x454037, boot: 0x4a3120, belt: 0x593a24, cape: 0x3d5444, metal: 0xc7a35e },
    ],
  },
  guard: {
    outfits: ['plate_tabard'],
    backProps: ['cape_short', 'cape_long'],
    maleHair: ['short_crop', 'swept'],
    femaleHair: ['short_crop', 'ponytail'],
    headgears: ['knight_helm'],
    shoulderPads: 'steel',
    metallicTorso: true,
    scaleBias: 1.03,
    bulkBias: 0.018,
    facialFeaturesMale: ['short_beard', 'scar', 'none'],
    facialFeaturesFemale: ['none', 'scar'],
    palettes: [
      { tunic: 0x88939e, accent: 0xa8382c, trouser: 0x3c444f, boot: 0x3a3f47, belt: 0x4c2e1c, cape: 0x8c2920, metal: 0xc5ced6 },
      { tunic: 0x7b8896, accent: 0x2e5e87, trouser: 0x373f4a, boot: 0x383e46, belt: 0x482c1a, cape: 0x244969, metal: 0xcad3db },
      { tunic: 0x808991, accent: 0x3c704e, trouser: 0x3a4048, boot: 0x3b3f45, belt: 0x4d301d, cape: 0x2b543a, metal: 0xc4ccd4 },
    ],
  },
  blacksmith: {
    outfits: ['apron_forge'],
    backProps: ['none'],
    maleHair: ['short_crop', 'mohawk_crest', 'swept'],
    femaleHair: ['ponytail', 'bun', 'braids'],
    headgears: ['headband', 'none'],
    shoulderPads: 'leather',
    scaleBias: 1.03,
    bulkBias: 0.025,
    facialFeaturesMale: ['full_beard', 'short_beard', 'mustache'],
    facialFeaturesFemale: ['none', 'freckles'],
    palettes: [
      { tunic: 0x4b423f, accent: 0xd96b27, trouser: 0x2f2f34, boot: 0x3b2618, belt: 0x5c361f, cape: 0x523121, metal: 0xa2abb5 },
      { tunic: 0x3d3b42, accent: 0xc75c24, trouser: 0x2c2c30, boot: 0x362216, belt: 0x54311c, cape: 0x4a2c1c, metal: 0x9aa4ad },
    ],
  },
  hunter: {
    outfits: ['tunic_cape', 'fur_mantle'],
    backProps: ['quiver'],
    maleHair: ['swept', 'short_crop', 'braids'],
    femaleHair: ['ponytail', 'braids', 'short_crop'],
    headgears: ['ranger_hood', 'cowl'],
    shoulderPads: 'leather',
    facialFeaturesMale: ['short_beard', 'scar', 'none'],
    facialFeaturesFemale: ['none', 'freckles', 'scar'],
    palettes: [
      { tunic: 0x36593b, accent: 0x8a5b35, trouser: 0x33302b, boot: 0x452c1b, belt: 0x57361f, cape: 0x28452c, metal: 0xb8a06a },
      { tunic: 0x4b5734, accent: 0x7a4e2c, trouser: 0x36322c, boot: 0x422a19, belt: 0x54341e, cape: 0x3a4526, metal: 0xad9664 },
    ],
  },
  woodcutter: {
    outfits: ['fur_mantle', 'leather_vest'],
    backProps: ['backpack'],
    maleHair: ['short_crop', 'swept', 'braids'],
    femaleHair: ['braids', 'ponytail'],
    headgears: ['none', 'headband'],
    shoulderPads: 'fur',
    scaleBias: 1.02,
    bulkBias: 0.018,
    facialFeaturesMale: ['full_beard', 'short_beard'],
    facialFeaturesFemale: ['none', 'freckles'],
    palettes: [
      { tunic: 0x7a402c, accent: 0xc7924e, trouser: 0x38332f, boot: 0x452b1a, belt: 0x57341e, cape: 0x5e3020, metal: 0xaab2ba },
      { tunic: 0x574c3b, accent: 0xb36434, trouser: 0x34312d, boot: 0x422918, belt: 0x54321c, cape: 0x423a2c, metal: 0xa2abb3 },
    ],
  },
  fisherman: {
    outfits: ['poncho', 'tunic_cape'],
    backProps: ['satchel', 'backpack'],
    maleHair: ['short_crop', 'swept'],
    femaleHair: ['ponytail', 'bob', 'braids'],
    headgears: ['farmer_straw', 'headband'],
    shoulderPads: 'none',
    facialFeaturesMale: ['full_beard', 'mustache', 'short_beard'],
    facialFeaturesFemale: ['freckles', 'none'],
    palettes: [
      { tunic: 0x356475, accent: 0xd4be7a, trouser: 0x343d45, boot: 0x3d2e22, belt: 0x593d26, cape: 0x284e5c, metal: 0xc2ab6e },
      { tunic: 0x3a5c59, accent: 0xc99c59, trouser: 0x323b42, boot: 0x3b2c20, belt: 0x543924, cape: 0x2b4745, metal: 0xbda56a },
    ],
  },
  healer: {
    outfits: ['mystic_robe'],
    backProps: ['elixir_pack', 'satchel'],
    maleHair: ['swept', 'long_wavy'],
    femaleHair: ['long_wavy', 'bun', 'braids'],
    headgears: ['flower_crown', 'circlet', 'none'],
    shoulderPads: 'cloth',
    facialFeaturesMale: ['none', 'short_beard'],
    facialFeaturesFemale: ['none', 'freckles'],
    eyewearChance: 0.25,
    palettes: [
      { tunic: 0xc9d6bf, accent: 0x499465, trouser: 0x3d4d42, boot: 0x4f3926, belt: 0x61442c, cape: 0x3b7a52, metal: 0xd9bc68 },
      { tunic: 0xd4cfc0, accent: 0x4b878c, trouser: 0x3b484d, boot: 0x4d3826, belt: 0x5e422b, cape: 0x3a6c70, metal: 0xdcc06e },
    ],
  },
  innkeeper: {
    outfits: ['apron_forge', 'long_coat'],
    backProps: ['none', 'satchel'],
    maleHair: ['swept', 'short_crop'],
    femaleHair: ['bun', 'long_wavy', 'bob'],
    headgears: ['none', 'beret_plume'],
    shoulderPads: 'none',
    facialFeaturesMale: ['mustache', 'short_beard', 'none'],
    facialFeaturesFemale: ['none', 'freckles'],
    palettes: [
      { tunic: 0x6e3649, accent: 0xe6bf6e, trouser: 0x332d32, boot: 0x472d1f, belt: 0x593722, cape: 0x542736, metal: 0xdfb75e },
      { tunic: 0x804732, accent: 0xe3c376, trouser: 0x36302d, boot: 0x4a2f20, belt: 0x5c3923, cape: 0x633524, metal: 0xdcb45c },
    ],
  },
  carpenter: {
    outfits: ['apron_forge', 'leather_vest'],
    backProps: ['none', 'satchel'],
    maleHair: ['short_crop', 'swept'],
    femaleHair: ['ponytail', 'bob', 'short_crop'],
    headgears: ['headband', 'none'],
    shoulderPads: 'leather',
    facialFeaturesMale: ['short_beard', 'mustache', 'none'],
    facialFeaturesFemale: ['none', 'freckles'],
    palettes: [
      { tunic: 0x785e40, accent: 0xc29356, trouser: 0x3b3632, boot: 0x4a301e, belt: 0x5c3b23, cape: 0x5e4931, metal: 0x9aa3ad },
      { tunic: 0x596348, accent: 0xb88649, trouser: 0x383430, boot: 0x472e1c, belt: 0x593921, cape: 0x464e38, metal: 0x9fa8b0 },
    ],
  },
  miner: {
    outfits: ['leather_vest', 'apron_forge'],
    backProps: ['backpack'],
    maleHair: ['short_crop'],
    femaleHair: ['short_crop', 'ponytail'],
    headgears: ['miner_helm'],
    shoulderPads: 'leather',
    scaleBias: 1.01,
    bulkBias: 0.015,
    facialFeaturesMale: ['full_beard', 'short_beard'],
    facialFeaturesFemale: ['none', 'scar'],
    palettes: [
      { tunic: 0x50565e, accent: 0xd99b43, trouser: 0x32363d, boot: 0x3b291d, belt: 0x523622, cape: 0x3d424a, metal: 0x9aa4ad },
      { tunic: 0x5e5248, accent: 0x74b3cf, trouser: 0x33353b, boot: 0x3d2a1e, belt: 0x543823, cape: 0x473e36, metal: 0xa2acb5 },
    ],
  },
  elder: {
    outfits: ['mystic_robe', 'long_coat'],
    backProps: ['cape_long', 'scroll_case'],
    maleHair: ['long_wavy', 'swept'],
    femaleHair: ['bun', 'long_wavy'],
    headgears: ['circlet', 'none'],
    shoulderPads: 'cloth',
    facialFeaturesMale: ['full_beard', 'short_beard'],
    facialFeaturesFemale: ['none'],
    eyewearChance: 0.35,
    palettes: [
      { tunic: 0x54456e, accent: 0xe3c368, trouser: 0x342f42, boot: 0x473322, belt: 0x5e4129, cape: 0x413457, metal: 0xe6c360 },
      { tunic: 0x3d556e, accent: 0xdec06b, trouser: 0x2e3945, boot: 0x423020, belt: 0x573b26, cape: 0x2d4157, metal: 0xe0bd5e },
    ],
  },
  traveling_merchant: {
    outfits: ['long_coat', 'poncho'],
    backProps: ['backpack', 'satchel'],
    maleHair: ['short_crop', 'swept'],
    femaleHair: ['braids', 'long_wavy', 'ponytail'],
    headgears: ['desert_keffiyeh', 'tricorne', 'cowl'],
    shoulderPads: 'cloth',
    facialFeaturesMale: ['short_beard', 'mustache', 'none'],
    facialFeaturesFemale: ['none', 'freckles'],
    palettes: [
      { tunic: 0x965529, accent: 0x429c8d, trouser: 0x403831, boot: 0x4d311f, belt: 0x633c22, cape: 0x733f1d, metal: 0xe0b758 },
      { tunic: 0x3b6e66, accent: 0xd99b43, trouser: 0x3a3530, boot: 0x472d1c, belt: 0x5e3820, cape: 0x2c544e, metal: 0xdcb354 },
    ],
  },
};

export function resolveNpcVisualProfile(
  npcId: string,
  name: string,
  role: NpcRole,
): NpcVisualProfile {
  const seedInput = `${npcId || name}:${role}`;
  const hash = hashString(seedInput);
  const gender = resolveNpcGender(npcId, name, hash);
  const isElder = role === 'elder' || name.trim().toLowerCase().startsWith('elder ');
  const ageTier: 'young' | 'adult' | 'elder' = isElder ? 'elder' : (hash % 5 === 0 ? 'young' : 'adult');

  const tpl = ROLE_TEMPLATES[role] ?? ROLE_TEMPLATES.villager;
  const palIdx = hash % tpl.palettes.length;
  const palette = tpl.palettes[palIdx];

  const skinIdx = (hash >>> 3) % SKIN_TONES.length;
  const skinColor = SKIN_TONES[skinIdx];
  const hairPool = isElder ? ELDER_HAIR_COLORS : ADULT_HAIR_COLORS;
  const hairIdx = (hash >>> 6) % hairPool.length;
  const hairColor = hairPool[hairIdx];
  const eyeIdx = (hash >>> 9) % EYE_COLORS.length;
  const eyeColor = EYE_COLORS[eyeIdx];

  const hairList = gender === 'female' ? tpl.femaleHair : tpl.maleHair;
  const hairStyle = hairList[(hash >>> 12) % hairList.length];

  const outfitStyle = tpl.outfits[(hash >>> 15) % tpl.outfits.length];
  const backProp = tpl.backProps[(hash >>> 18) % tpl.backProps.length];
  const npcHeadgear = tpl.headgears[(hash >>> 21) % tpl.headgears.length];

  const ffList = gender === 'female' ? tpl.facialFeaturesFemale : tpl.facialFeaturesMale;
  const facialFeature = ffList[(hash >>> 24) % ffList.length];

  const eyewearRoll = ((hash >>> 27) & 0x1f) / 31;
  const eyewear: CharacterEyewear =
    tpl.eyewearChance && eyewearRoll < tpl.eyewearChance
      ? role === 'miner' || role === 'blacksmith'
        ? 'goggles'
        : 'glasses'
      : 'none';

  const bulk = tpl.bulkBias ?? 0;
  const isF = gender === 'female';
  const heightScale =
    (tpl.scaleBias ?? 1.0) *
    (isF ? 0.96 : 1.0) *
    (0.975 + ((hash % 9) * 0.006));

  const torsoTopRadius = (isF ? 0.208 : 0.232) + bulk;
  const torsoBottomRadius = (isF ? 0.198 : 0.214) + bulk * 0.85;
  const skirtFlare =
    outfitStyle === 'mystic_robe' || outfitStyle === 'long_coat'
      ? (isF ? 0.285 : 0.268)
      : (isF ? 0.255 : 0.238);

  const specHeadgear: CharacterHeadgear =
    npcHeadgear === 'farmer_straw' || npcHeadgear === 'miner_helm'
      ? 'none'
      : npcHeadgear;

  const paletteKey = [
    role,
    gender,
    palIdx,
    skinIdx,
    isElder ? `e${hairIdx}` : `a${hairIdx}`,
    eyeIdx,
    facialFeature,
    tpl.metallicTorso ? 1 : 0,
  ].join('_');

  const spec: CharacterVisualSpec = {
    id: `npc_${npcId || name}_${role}`,
    gender,
    heightScale,
    torsoTopRadius,
    torsoBottomRadius,
    skirtFlare,
    armRadius: (isF ? 0.058 : 0.068) + bulk * 0.3,
    legRadius: (isF ? 0.078 : 0.088) + bulk * 0.35,
    shoulderPads: tpl.shoulderPads,
    skinColor,
    hairColor,
    eyeColor,
    tunicColor: palette.tunic,
    accentColor: palette.accent,
    trouserColor: palette.trouser,
    bootColor: palette.boot,
    beltColor: palette.belt,
    metalColor: palette.metal,
    capeColor: palette.cape,
    hairStyle,
    facialFeature,
    eyewear,
    headgear: specHeadgear,
    outfitStyle,
    backProp,
    metallicTorso: tpl.metallicTorso,
  };

  return {
    paletteKey,
    spec,
    npcHeadgear,
    ageTier,
  };
}
