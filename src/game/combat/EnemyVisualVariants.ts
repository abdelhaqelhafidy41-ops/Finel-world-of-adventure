import type { BiomeType } from '../types';
import type { CharacterVisualSpec } from '../characters/characterVisualSpecs';
import type { EnemyArchetypeId } from './combatTypes';

export type BanditVisualRole =
  | 'scout'
  | 'raider'
  | 'marauder'
  | 'desert_raider'
  | 'captain';

export type BanditWeaponKind =
  | 'scimitar'
  | 'shortsword'
  | 'handaxe'
  | 'mace';

export interface BanditVisualProfile {
  variantKey: string;
  role: BanditVisualRole;
  charSpec: CharacterVisualSpec;
  hasBandanaMask: boolean;
  bandanaColor: number;
  headgearStyle: 'hood_cowl' | 'desert_wrap' | 'iron_helm' | 'captain_hat' | 'none';
  weaponKind: BanditWeaponKind;
  hasShield: boolean;
  hasQuiver: boolean;
  hasScar: boolean;
  hasEyePatch: boolean;
  hasStubble: boolean;
  warPaintColor: number | null;
}

export interface MonsterPaletteProfile {
  variantKey: string;
  primaryColor: number;
  secondaryColor: number;
  accentColor: number;
  boneOrHornColor: number;
  glowColor: number;
  glowEmissive: number;
}

export interface EnemyVariantOptions {
  seed?: number;
  id?: string;
  biome?: BiomeType;
  archetypeName?: string;
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function computeSeedHash(opts?: EnemyVariantOptions): number {
  const seed = opts?.seed ?? 17;
  const idHash = opts?.id ? hashString(opts.id) : 0;
  return (Math.imul(seed ^ 0x9e3779b9, 2654435761) ^ idHash) >>> 0;
}

const BANDIT_SKIN_PALETTE = [
  0xd9ae8e,
  0xc89673,
  0xb27b58,
  0xe2bfa3,
  0x9a6749,
] as const;

const BANDIT_HAIR_PALETTE = [
  0x261d18,
  0x3d281c,
  0x573b27,
  0x1c1c21,
  0x6b3a24,
] as const;

export function resolveBanditVisualProfile(
  opts?: EnemyVariantOptions,
): BanditVisualProfile {
  const hash = computeSeedHash(opts);
  const nameLower = (opts?.archetypeName ?? '').toLowerCase();
  const idLower = (opts?.id ?? '').toLowerCase();
  const combined = `${nameLower} ${idLower}`;

  let role: BanditVisualRole;
  if (combined.includes('captain') || combined.includes('leader') || combined.includes('chief')) {
    role = 'captain';
  } else if (
    combined.includes('desert') ||
    combined.includes('oasis') ||
    opts?.biome === 'Desert'
  ) {
    role = hash % 5 === 0 ? 'captain' : 'desert_raider';
  } else if (combined.includes('marauder') || combined.includes('brute')) {
    role = hash % 4 === 0 ? 'captain' : 'marauder';
  } else if (combined.includes('raider')) {
    role = hash % 3 === 0 ? 'marauder' : 'raider';
  } else {
    const roll = hash % 10;
    if (roll < 3) role = 'scout';
    else if (roll < 6) role = 'raider';
    else if (roll < 8) role = 'marauder';
    else if (roll === 8) role = 'desert_raider';
    else role = 'captain';
  }

  const skinIdx = (hash >>> 3) % BANDIT_SKIN_PALETTE.length;
  const hairIdx = (hash >>> 6) % BANDIT_HAIR_PALETTE.length;
  const skinColor = BANDIT_SKIN_PALETTE[skinIdx];
  const hairColor = BANDIT_HAIR_PALETTE[hairIdx];
  const variantBit = (hash >>> 9) & 3;
  const hasScar = ((hash >>> 11) & 1) === 1;
  const hasEyePatch = role !== 'scout' && ((hash >>> 12) & 7) === 0;
  const hasStubble = ((hash >>> 15) & 3) !== 0;

  if (role === 'scout') {
    const cloakPalettes = [0x6e2524, 0x324034, 0x3c3345, 0x4c3627];
    const tunicPalettes = [0x2c302b, 0x3b2c25, 0x263238, 0x3b3528];
    const cloakColor = cloakPalettes[variantBit % cloakPalettes.length];
    const tunicColor = tunicPalettes[variantBit % tunicPalettes.length];
    return {
      variantKey: `scout_${variantBit}_${skinIdx}`,
      role,
      charSpec: {
        id: `bandit_scout_${variantBit}`,
        gender: 'male',
        heightScale: 0.99,
        torsoTopRadius: 0.225,
        torsoBottomRadius: 0.195,
        skirtFlare: 0.23,
        armRadius: 0.065,
        legRadius: 0.084,
        shoulderPads: 'leather',
        skinColor,
        hairColor,
        eyeColor: 0x9c4d26,
        tunicColor,
        accentColor: 0x8f5b34,
        trouserColor: 0x25282c,
        bootColor: 0x2e2119,
        beltColor: 0x3d2819,
        metalColor: 0x9aa3ad,
        capeColor: cloakColor,
        hairStyle: 'short_crop',
        facialFeature: 'none',
        eyewear: 'none',
        headgear: 'none',
        outfitStyle: 'tunic_cape',
        backProp: 'none',
      },
      hasBandanaMask: true,
      bandanaColor: cloakColor,
      headgearStyle: 'hood_cowl',
      weaponKind: variantBit % 2 === 0 ? 'shortsword' : 'scimitar',
      hasShield: false,
      hasQuiver: true,
      hasScar,
      hasEyePatch: false,
      hasStubble,
      warPaintColor: null,
    };
  }

  if (role === 'desert_raider') {
    const wrapColors = [0xb38a58, 0x9e3f2e, 0x485663, 0x8b6e46];
    const sashColors = [0xa83324, 0x2f5f6b, 0x9b6d28, 0x6b2c2a];
    const wrapColor = wrapColors[variantBit % wrapColors.length];
    const sashColor = sashColors[variantBit % sashColors.length];
    return {
      variantKey: `desert_${variantBit}_${skinIdx}`,
      role,
      charSpec: {
        id: `bandit_desert_${variantBit}`,
        gender: 'male',
        heightScale: 1.01,
        torsoTopRadius: 0.235,
        torsoBottomRadius: 0.205,
        skirtFlare: 0.25,
        armRadius: 0.068,
        legRadius: 0.086,
        shoulderPads: 'cloth',
        skinColor: BANDIT_SKIN_PALETTE[Math.min(4, skinIdx + 1)],
        hairColor,
        eyeColor: 0x3b2618,
        tunicColor: 0x5c4734,
        accentColor: sashColor,
        trouserColor: 0x3a322a,
        bootColor: 0x3c291b,
        beltColor: 0x4a2f1c,
        metalColor: 0xc29c4b,
        capeColor: wrapColor,
        hairStyle: 'short_crop',
        facialFeature: 'none',
        eyewear: 'none',
        headgear: 'none',
        outfitStyle: 'duelist_cape',
        backProp: 'none',
      },
      hasBandanaMask: true,
      bandanaColor: sashColor,
      headgearStyle: 'desert_wrap',
      weaponKind: 'scimitar',
      hasShield: variantBit % 2 === 1,
      hasQuiver: false,
      hasScar,
      hasEyePatch,
      hasStubble,
      warPaintColor: null,
    };
  }

  if (role === 'marauder') {
    const vestColors = [0x422d26, 0x353230, 0x4f2626, 0x2c362c];
    const furColors = [0x594433, 0x433529, 0x614b3a, 0x362d26];
    const tunicColor = vestColors[variantBit % vestColors.length];
    const capeColor = furColors[variantBit % furColors.length];
    return {
      variantKey: `marauder_${variantBit}_${skinIdx}`,
      role,
      charSpec: {
        id: `bandit_marauder_${variantBit}`,
        gender: 'male',
        heightScale: 1.03,
        torsoTopRadius: 0.26,
        torsoBottomRadius: 0.22,
        skirtFlare: 0.255,
        armRadius: 0.074,
        legRadius: 0.092,
        shoulderPads: 'steel',
        skinColor,
        hairColor,
        eyeColor: 0x8c3a22,
        tunicColor,
        accentColor: 0x733224,
        trouserColor: 0x2b2928,
        bootColor: 0x261d17,
        beltColor: 0x3e271a,
        metalColor: 0x89929c,
        capeColor,
        hairStyle: variantBit % 2 === 0 ? 'mohawk_crest' : 'swept',
        facialFeature: variantBit === 1 ? 'full_beard' : 'short_beard',
        eyewear: 'none',
        headgear: 'none',
        outfitStyle: 'fur_mantle',
        backProp: 'none',
      },
      hasBandanaMask: false,
      bandanaColor: 0x5c2320,
      headgearStyle: variantBit % 2 === 0 ? 'iron_helm' : 'none',
      weaponKind: variantBit % 2 === 0 ? 'handaxe' : 'mace',
      hasShield: variantBit === 3,
      hasQuiver: false,
      hasScar: true,
      hasEyePatch,
      hasStubble: true,
      warPaintColor: variantBit % 2 === 1 ? 0x6b2019 : null,
    };
  }

  if (role === 'captain') {
    const coatColor = variantBit % 2 === 0 ? 0x5e1e20 : 0x2a2634;
    return {
      variantKey: `captain_${variantBit}_${skinIdx}`,
      role,
      charSpec: {
        id: `bandit_captain_${variantBit}`,
        gender: 'male',
        heightScale: 1.03,
        torsoTopRadius: 0.25,
        torsoBottomRadius: 0.215,
        skirtFlare: 0.26,
        armRadius: 0.072,
        legRadius: 0.09,
        shoulderPads: 'steel',
        skinColor,
        hairColor,
        eyeColor: 0xa63c29,
        tunicColor: coatColor,
        accentColor: 0xc9963f,
        trouserColor: 0x24262c,
        bootColor: 0x261b15,
        beltColor: 0x3b2416,
        metalColor: 0xc99f49,
        capeColor: 0x7d2322,
        hairStyle: 'swept',
        facialFeature: 'short_beard',
        eyewear: 'none',
        headgear: 'none',
        outfitStyle: 'pirate_coat',
        backProp: 'none',
      },
      hasBandanaMask: false,
      bandanaColor: 0x7d2322,
      headgearStyle: variantBit % 2 === 0 ? 'captain_hat' : 'iron_helm',
      weaponKind: 'scimitar',
      hasShield: true,
      hasQuiver: false,
      hasScar: true,
      hasEyePatch: variantBit % 2 === 0,
      hasStubble: true,
      warPaintColor: null,
    };
  }

  // 'raider' default outlaw swordsman
  const raiderCoats = [0x6e2b25, 0x3c3430, 0x453b4a, 0x5c3e26];
  const tunicColor = raiderCoats[variantBit % raiderCoats.length];
  return {
    variantKey: `raider_${variantBit}_${skinIdx}`,
    role: 'raider',
    charSpec: {
      id: `bandit_raider_${variantBit}`,
      gender: 'male',
      heightScale: 1.0,
      torsoTopRadius: 0.24,
      torsoBottomRadius: 0.208,
      skirtFlare: 0.245,
      armRadius: 0.068,
      legRadius: 0.088,
      shoulderPads: 'leather',
      skinColor,
      hairColor,
      eyeColor: 0x6b4528,
      tunicColor,
      accentColor: 0x8c392b,
      trouserColor: 0x2c2f34,
      bootColor: 0x2e2119,
      beltColor: 0x422a1b,
      metalColor: 0x9ca4ad,
      capeColor: 0x6e2524,
      hairStyle: variantBit % 2 === 0 ? 'swept' : 'short_crop',
      facialFeature: 'none',
      eyewear: 'none',
      headgear: 'none',
      outfitStyle: 'leather_vest',
      backProp: 'none',
    },
    hasBandanaMask: variantBit !== 2,
    bandanaColor: 0x7a2623,
    headgearStyle: variantBit === 2 ? 'iron_helm' : 'none',
    weaponKind: variantBit === 3 ? 'handaxe' : 'scimitar',
    hasShield: variantBit % 2 === 0,
    hasQuiver: false,
    hasScar,
    hasEyePatch: variantBit === 2,
    hasStubble,
    warPaintColor: variantBit === 1 ? 0x2a2422 : null,
  };
}

export function resolveMonsterPaletteProfile(
  archetype: Exclude<EnemyArchetypeId, 'bandit_scout'>,
  opts?: EnemyVariantOptions,
): MonsterPaletteProfile {
  const hash = computeSeedHash(opts);
  const roll = hash % 3;
  const biome = opts?.biome;

  if (archetype === 'thorn_stalker') {
    if (biome === 'Desert' || roll === 2) {
      return {
        variantKey: 'stalker_bramble',
        primaryColor: 0x4b422e, // sun-dried briar hide
        secondaryColor: 0x5c3e26, // gnarled wood bark
        accentColor: 0x7a6835,
        boneOrHornColor: 0x99815a,
        glowColor: 0xffaa2b,
        glowEmissive: 0xff6f00,
      };
    }
    if (roll === 1) {
      return {
        variantKey: 'stalker_twilight',
        primaryColor: 0x2b3d35, // deep shadow pine hide
        secondaryColor: 0x3b2f2a,
        accentColor: 0x47664b,
        boneOrHornColor: 0x877b68,
        glowColor: 0x96ff4a,
        glowEmissive: 0x57d618,
      };
    }
    return {
      variantKey: 'stalker_verdant',
      primaryColor: 0x344a2f, // moss-thick hide
      secondaryColor: 0x4a3524, // thorn bark
      accentColor: 0x4b6e3c,
      boneOrHornColor: 0x9c8866,
      glowColor: 0xffc145,
      glowEmissive: 0xff7b00,
    };
  }

  if (archetype === 'stone_sentinel') {
    if (biome === 'Desert' || roll === 2) {
      return {
        variantKey: 'sentinel_sandstone',
        primaryColor: 0x8a7459,
        secondaryColor: 0x5d6b43,
        accentColor: 0x69543c,
        boneOrHornColor: 0x9e8868,
        glowColor: 0xffcc4d,
        glowEmissive: 0xff8811,
      };
    }
    if (biome === 'Mountains' || roll === 1) {
      return {
        variantKey: 'sentinel_basalt',
        primaryColor: 0x4e555e,
        secondaryColor: 0x3e5245,
        accentColor: 0x343a42,
        boneOrHornColor: 0x798491,
        glowColor: 0x7be0ff,
        glowEmissive: 0x28b8ff,
      };
    }
    return {
      variantKey: 'sentinel_granite',
      primaryColor: 0x646a70,
      secondaryColor: 0x42613b,
      accentColor: 0x494f55,
      boneOrHornColor: 0x8a9299,
      glowColor: 0x6ef0ff,
      glowEmissive: 0x22c4ff,
    };
  }

  if (archetype === 'ancient_monster') {
    if (roll === 1) {
      return {
        variantKey: 'monster_void',
        primaryColor: 0x2f253d,
        secondaryColor: 0x1d1c26,
        accentColor: 0x49315e,
        boneOrHornColor: 0xb8a07a,
        glowColor: 0xd46bff,
        glowEmissive: 0xa028ff,
      };
    }
    if (roll === 2) {
      return {
        variantKey: 'monster_cinder',
        primaryColor: 0x3b2628,
        secondaryColor: 0x221d21,
        accentColor: 0x542e28,
        boneOrHornColor: 0xc29e67,
        glowColor: 0xff7733,
        glowEmissive: 0xff3b0d,
      };
    }
    return {
      variantKey: 'monster_abyssal',
      primaryColor: 0x362842,
      secondaryColor: 0x21242e,
      accentColor: 0x4a2f4d,
      boneOrHornColor: 0xc7a76c,
      glowColor: 0xff5a36,
      glowEmissive: 0xff2a14,
    };
  }

  // ancient_guardian (Colossal Dread-Knight Boss)
  return {
    variantKey: 'guardian_colossus',
    primaryColor: 0x232530, // obsidian dread plate
    secondaryColor: 0x38283e, // inner carapace mail
    accentColor: 0x702226, // tattered war mantle crimson
    boneOrHornColor: 0xd19f3d, // burnished ancient bronze-gold
    glowColor: 0xff6233,
    glowEmissive: 0xff3514,
  };
}
