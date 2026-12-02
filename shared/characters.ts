export type CharacterGender = 'male' | 'female';

export interface CharacterCatalogEntry {
  readonly id: string;
  readonly gender: CharacterGender;
  readonly archetypeEn: string;
  readonly archetypeAr: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly subtitleEn: string;
  readonly subtitleAr: string;
  readonly accentHex: string;
}

export const DEFAULT_CHARACTER_ID = 'male_adventurer_01';

export const CHARACTER_CATALOG: readonly CharacterCatalogEntry[] = [
  // 11 Male Characters
  {
    id: 'male_adventurer_01',
    gender: 'male',
    archetypeEn: 'Explorer',
    archetypeAr: 'مستكشف',
    nameEn: 'Rowan of Oakhollow',
    nameAr: 'روان من أوكهولو',
    subtitleEn: 'Emerald cloak & leather explorer tunic',
    subtitleAr: 'عباءة زمردية وسترة مستكشف جلدية',
    accentHex: '#3f8f5c',
  },
  {
    id: 'male_knight_02',
    gender: 'male',
    archetypeEn: 'Knight',
    archetypeAr: 'فارس',
    nameEn: 'Ser Aldric Sunstone',
    nameAr: 'الفارس ألدريك',
    subtitleEn: 'Burnished steel cuirass & crimson tabard',
    subtitleAr: 'درع فولاذي مصقول ووشاح قرمزي',
    accentHex: '#c94a38',
  },
  {
    id: 'male_nomad_03',
    gender: 'male',
    archetypeEn: 'Nomad',
    archetypeAr: 'رحّال',
    nameEn: 'Tariq the Wayfarer',
    nameAr: 'طارق الرحّالة',
    subtitleEn: 'Sand-woven desert wrap & ochre coat',
    subtitleAr: 'لثام صحراوي ومعطف بلون الكثبان',
    accentHex: '#d49a45',
  },
  {
    id: 'male_blacksmith_04',
    gender: 'male',
    archetypeEn: 'Artisan',
    archetypeAr: 'حدّاد',
    nameEn: 'Bram Emberforge',
    nameAr: 'برام صانع النصل',
    subtitleEn: 'Heavy forge apron & tempered bracers',
    subtitleAr: 'مئزر الحدادة الثقيل وواقيات الساعد',
    accentHex: '#e06d2b',
  },
  {
    id: 'male_scholar_05',
    gender: 'male',
    archetypeEn: 'Scholar',
    archetypeAr: 'باحث',
    nameEn: 'Caelen Archivist',
    nameAr: 'كايلن أمين المخطوطات',
    subtitleEn: 'Indigo longcoat & brass spectacles',
    subtitleAr: 'معطف نيلي طويل ونظارات نحاسية',
    accentHex: '#4f74b8',
  },
  {
    id: 'male_seafarer_06',
    gender: 'male',
    archetypeEn: 'Seafarer',
    archetypeAr: 'بحّار',
    nameEn: 'Captain Corin Tide',
    nameAr: 'القبطان كورين',
    subtitleEn: 'Tricorne hat & gilded maritime coat',
    subtitleAr: 'قبعة قبطان مثلثة ومعطف بحري مذهّب',
    accentHex: '#2f8da8',
  },
  {
    id: 'male_warden_07',
    gender: 'male',
    archetypeEn: 'Warden',
    archetypeAr: 'حارس الغابة',
    nameEn: 'Orin Timberline',
    nameAr: 'أورين حارس الغابة',
    subtitleEn: 'Moss-hooded mantle & stag-leather pauldrons',
    subtitleAr: 'غطاء رأس عشبي وأكتاف جلدية',
    accentHex: '#5e8c45',
  },
  {
    id: 'male_alchemist_08',
    gender: 'male',
    archetypeEn: 'Alchemist',
    archetypeAr: 'خيميائي',
    nameEn: 'Vesper Greenflask',
    nameAr: 'فيسبر الخيميائي',
    subtitleEn: 'Brass goggles & potion-strapped vest',
    subtitleAr: 'نظارات نحاسية وحزام قوارير الأعشاب',
    accentHex: '#45a889',
  },
  {
    id: 'male_highlander_09',
    gender: 'male',
    archetypeEn: 'Highlander',
    archetypeAr: 'محارب القمم',
    nameEn: 'Torin Frostpeak',
    nameAr: 'تورين بطل القمم',
    subtitleEn: 'Fur-trimmed mantle & highland sash',
    subtitleAr: 'عباءة بفرو دافئ ووشاح جبلي',
    accentHex: '#7898c4',
  },
  {
    id: 'male_noble_10',
    gender: 'male',
    archetypeEn: 'Envoy',
    archetypeAr: 'مبعوث',
    nameEn: 'Julian Dawncrest',
    nameAr: 'جوليان مبعوث الفجر',
    subtitleEn: 'Plumed beret & royal burgundy doublet',
    subtitleAr: 'قبعة مريّشة وسترة ملكية عنابية',
    accentHex: '#a83c5e',
  },
  {
    id: 'male_shadow_11',
    gender: 'male',
    archetypeEn: 'Scout',
    archetypeAr: 'كشّاف',
    nameEn: 'Kaelen Duskblade',
    nameAr: 'كايلن نصل الغسق',
    subtitleEn: 'Shadow cowl, face wrap & crimson sash',
    subtitleAr: 'قلنسوة داكنة ولثام مع وشاح قرمزي',
    accentHex: '#8d53a8',
  },

  // 11 Female Characters
  {
    id: 'female_ranger_01',
    gender: 'female',
    archetypeEn: 'Ranger',
    archetypeAr: 'كشّافة',
    nameEn: 'Lyra Briarwood',
    nameAr: 'ليرا كشّافة الغابة',
    subtitleEn: 'Sylvan ranger tunic & leaf-clasped capelet',
    subtitleAr: 'سترة الغابة الخضراء ووشاح أوراق الشجر',
    accentHex: '#429c64',
  },
  {
    id: 'female_valkyrie_02',
    gender: 'female',
    archetypeEn: 'Paladin',
    archetypeAr: 'فارسة',
    nameEn: 'Freya Dawnshield',
    nameAr: 'فريا درع الفجر',
    subtitleEn: 'Ivory gilded breastplate & winged circlet',
    subtitleAr: 'درع عاجي مذهّب وإكليل مجنّح',
    accentHex: '#e5a93c',
  },
  {
    id: 'female_mirage_03',
    gender: 'female',
    archetypeEn: 'Wayfarer',
    archetypeAr: 'رحّالة',
    nameEn: 'Zara Oasis-Walker',
    nameAr: 'زارا رحّالة الواحة',
    subtitleEn: 'Turquoise desert shawl & golden bangles',
    subtitleAr: 'شال فيروزي صحراوي وتفاصيل ذهبية',
    accentHex: '#2ca6a4',
  },
  {
    id: 'female_mage_04',
    gender: 'female',
    archetypeEn: 'Mystic',
    archetypeAr: 'ساحرة',
    nameEn: 'Seraphina Starweave',
    nameAr: 'سيرافينا ناسجة النجوم',
    subtitleEn: 'Brimmed mystic hat & violet rune mantle',
    subtitleAr: 'قبعة ساحرة مهيبة وعباءة بنفسجية',
    accentHex: '#8b5cf6',
  },
  {
    id: 'female_captain_05',
    gender: 'female',
    archetypeEn: 'Captain',
    archetypeAr: 'قبطانة',
    nameEn: 'Maeve Stormsail',
    nameAr: 'مايف قبطانة العواصف',
    subtitleEn: 'Crimson sea-captain coat & compass belt',
    subtitleAr: 'معطف قبطانة قرمزي وحزام البوصلة',
    accentHex: '#d64545',
  },
  {
    id: 'female_herbalist_06',
    gender: 'female',
    archetypeEn: 'Healer',
    archetypeAr: 'معالجة',
    nameEn: 'Elara Meadowbloom',
    nameAr: 'إيلارا زهرة المروج',
    subtitleEn: 'Blossom circlet, sage apron & herb satchel',
    subtitleAr: 'تاج أزهار ومئزر عشبي وحقيبة تداوي',
    accentHex: '#63b579',
  },
  {
    id: 'female_huntress_07',
    gender: 'female',
    archetypeEn: 'Huntress',
    archetypeAr: 'صيّادة',
    nameEn: 'Nyx Moonbow',
    nameAr: 'نيكس قوس القمر',
    subtitleEn: 'Midnight cowl & silver-trimmed leathers',
    subtitleAr: 'قلنسوة ليلية وجلد مزخرف بالفضة',
    accentHex: '#6479a8',
  },
  {
    id: 'female_artisan_08',
    gender: 'female',
    archetypeEn: 'Tinker',
    archetypeAr: 'مبتكرة',
    nameEn: 'Pippa Coppergear',
    nameAr: 'بيبا صانعة التروس',
    subtitleEn: 'Forehead brass goggles & ochre work vest',
    subtitleAr: 'نظارات نحاسية وسترة أدوات ذهبية',
    accentHex: '#d9843b',
  },
  {
    id: 'female_duchess_09',
    gender: 'female',
    archetypeEn: 'Duelist',
    archetypeAr: 'مبارِزة',
    nameEn: 'Camille Sunspire',
    nameAr: 'كاميل مبارِزة القصر',
    subtitleEn: 'Sapphire duelist cape & feathered hat',
    subtitleAr: 'عباءة ياقوتية وقبعة بريشة فاخرة',
    accentHex: '#3b82f6',
  },
  {
    id: 'female_frost_10',
    gender: 'female',
    archetypeEn: 'Sentinel',
    archetypeAr: 'حارسة الجليد',
    nameEn: 'Astrid Glaciersong',
    nameAr: 'أستريد حارسة الجليد',
    subtitleEn: 'Frost-blue fur cloak & twin silver braids',
    subtitleAr: 'معطف جليدي مبطن بالفرو وضفائر فضية',
    accentHex: '#5bb3d6',
  },
  {
    id: 'female_nomad_11',
    gender: 'female',
    archetypeEn: 'Tracker',
    archetypeAr: 'متعقّبة',
    nameEn: 'Sora Emberwind',
    nameAr: 'سورا متعقّبة الريح',
    subtitleEn: 'Terracotta poncho & braided headband',
    subtitleAr: 'رداء طيني دافئ وعصابة رأس منسوجة',
    accentHex: '#c96248',
  },
];

export const CHARACTER_BY_ID: ReadonlyMap<string, CharacterCatalogEntry> =
  new Map(CHARACTER_CATALOG.map((entry) => [entry.id, entry]));

export const ALLOWED_CHARACTER_IDS: ReadonlySet<string> = new Set(
  CHARACTER_CATALOG.map((entry) => entry.id),
);

export function isValidCharacterId(value: unknown): value is string {
  return typeof value === 'string' && ALLOWED_CHARACTER_IDS.has(value);
}

export function resolveSafeCharacterId(
  value: unknown,
  fallback: string = DEFAULT_CHARACTER_ID,
): string {
  if (typeof value === 'string' && ALLOWED_CHARACTER_IDS.has(value)) {
    return value;
  }
  return ALLOWED_CHARACTER_IDS.has(fallback) ? fallback : DEFAULT_CHARACTER_ID;
}

export function getCharacterCatalogEntry(
  characterId: unknown,
): CharacterCatalogEntry {
  const safeId = resolveSafeCharacterId(characterId);
  return (
    CHARACTER_BY_ID.get(safeId) ??
    CHARACTER_CATALOG[0]
  );
}

export function getCharacterDisplayName(
  characterId: unknown,
  lang: 'en' | 'ar',
): string {
  const entry = getCharacterCatalogEntry(characterId);
  return lang === 'ar' ? entry.nameAr : entry.nameEn;
}
