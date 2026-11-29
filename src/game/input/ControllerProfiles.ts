import {
  CONTROLLER_BUTTON_IDS,
  CONTROLLER_LOGICAL_ACTIONS,
  type ControllerButtonId,
  type ControllerFamily,
  type ControllerLogicalAction,
  type ControllerProfileMappings,
  type CustomControllerMappings,
} from './ControllerTypes';

export interface ControllerButtonDisplayMeta {
  id: ControllerButtonId;
  standardIndex: number;
  glyph: string;
  shortLabel: string;
  nameEn: string;
  nameAr: string;
}

export const STANDARD_GAMEPAD_BUTTON_INDEX: Record<ControllerButtonId, number> = {
  face_bottom: 0,
  face_right: 1,
  face_left: 2,
  face_top: 3,
  l1: 4,
  r1: 5,
  l2: 6,
  r2: 7,
  select_share: 8,
  start_options: 9,
  l3: 10,
  r3: 11,
  dpad_up: 12,
  dpad_down: 13,
  dpad_left: 14,
  dpad_right: 15,
  home: 16,
  touchpad: 17,
};

export const INDEX_TO_CONTROLLER_BUTTON: Record<number, ControllerButtonId> = {
  0: 'face_bottom',
  1: 'face_right',
  2: 'face_left',
  3: 'face_top',
  4: 'l1',
  5: 'r1',
  6: 'l2',
  7: 'r2',
  8: 'select_share',
  9: 'start_options',
  10: 'l3',
  11: 'r3',
  12: 'dpad_up',
  13: 'dpad_down',
  14: 'dpad_left',
  15: 'dpad_right',
  16: 'home',
  17: 'touchpad',
};

const PS_COMMON_BUTTONS: Record<ControllerButtonId, ControllerButtonDisplayMeta> = {
  face_bottom: {
    id: 'face_bottom',
    standardIndex: 0,
    glyph: '×',
    shortLabel: '×',
    nameEn: 'Cross (×)',
    nameAr: 'زر إكس (×)',
  },
  face_right: {
    id: 'face_right',
    standardIndex: 1,
    glyph: '○',
    shortLabel: '○',
    nameEn: 'Circle (○)',
    nameAr: 'زر الدائرة (○)',
  },
  face_left: {
    id: 'face_left',
    standardIndex: 2,
    glyph: '□',
    shortLabel: '□',
    nameEn: 'Square (□)',
    nameAr: 'زر المربع (□)',
  },
  face_top: {
    id: 'face_top',
    standardIndex: 3,
    glyph: '△',
    shortLabel: '△',
    nameEn: 'Triangle (△)',
    nameAr: 'زر المثلث (△)',
  },
  l1: {
    id: 'l1',
    standardIndex: 4,
    glyph: 'L1',
    shortLabel: 'L1',
    nameEn: 'L1 Bumper',
    nameAr: 'زر الكتف L1',
  },
  r1: {
    id: 'r1',
    standardIndex: 5,
    glyph: 'R1',
    shortLabel: 'R1',
    nameEn: 'R1 Bumper',
    nameAr: 'زر الكتف R1',
  },
  l2: {
    id: 'l2',
    standardIndex: 6,
    glyph: 'L2',
    shortLabel: 'L2',
    nameEn: 'L2 Trigger',
    nameAr: 'زناد L2',
  },
  r2: {
    id: 'r2',
    standardIndex: 7,
    glyph: 'R2',
    shortLabel: 'R2',
    nameEn: 'R2 Trigger',
    nameAr: 'زناد R2',
  },
  select_share: {
    id: 'select_share',
    standardIndex: 8,
    glyph: 'Select',
    shortLabel: 'Select',
    nameEn: 'Select',
    nameAr: 'زر Select',
  },
  start_options: {
    id: 'start_options',
    standardIndex: 9,
    glyph: 'Start',
    shortLabel: 'Start',
    nameEn: 'Start',
    nameAr: 'زر Start',
  },
  l3: {
    id: 'l3',
    standardIndex: 10,
    glyph: 'L3',
    shortLabel: 'L3',
    nameEn: 'L3 (Left Stick Press)',
    nameAr: 'ضغط عصا L3',
  },
  r3: {
    id: 'r3',
    standardIndex: 11,
    glyph: 'R3',
    shortLabel: 'R3',
    nameEn: 'R3 (Right Stick Press)',
    nameAr: 'ضغط عصا R3',
  },
  dpad_up: {
    id: 'dpad_up',
    standardIndex: 12,
    glyph: 'D-Pad ↑',
    shortLabel: '↑',
    nameEn: 'D-Pad Up',
    nameAr: 'لوحة الاتجاهات للأعلى',
  },
  dpad_down: {
    id: 'dpad_down',
    standardIndex: 13,
    glyph: 'D-Pad ↓',
    shortLabel: '↓',
    nameEn: 'D-Pad Down',
    nameAr: 'لوحة الاتجاهات للأسفل',
  },
  dpad_left: {
    id: 'dpad_left',
    standardIndex: 14,
    glyph: 'D-Pad ←',
    shortLabel: '←',
    nameEn: 'D-Pad Left',
    nameAr: 'لوحة الاتجاهات لليسار',
  },
  dpad_right: {
    id: 'dpad_right',
    standardIndex: 15,
    glyph: 'D-Pad →',
    shortLabel: '→',
    nameEn: 'D-Pad Right',
    nameAr: 'لوحة الاتجاهات لليمين',
  },
  home: {
    id: 'home',
    standardIndex: 16,
    glyph: 'PS',
    shortLabel: 'PS',
    nameEn: 'PS Button',
    nameAr: 'زر PS',
  },
  touchpad: {
    id: 'touchpad',
    standardIndex: 17,
    glyph: 'Touchpad',
    shortLabel: 'Pad',
    nameEn: 'Touchpad Click',
    nameAr: 'لوحة اللمس',
  },
};

const PS4_BUTTONS: Record<ControllerButtonId, ControllerButtonDisplayMeta> = {
  ...PS_COMMON_BUTTONS,
  select_share: {
    id: 'select_share',
    standardIndex: 8,
    glyph: 'Share',
    shortLabel: 'Share',
    nameEn: 'Share Button',
    nameAr: 'زر المشاركة Share',
  },
  start_options: {
    id: 'start_options',
    standardIndex: 9,
    glyph: 'Options',
    shortLabel: 'Options',
    nameEn: 'Options Button',
    nameAr: 'زر الخيارات Options',
  },
};

const XBOX_BUTTONS: Record<ControllerButtonId, ControllerButtonDisplayMeta> = {
  face_bottom: {
    id: 'face_bottom',
    standardIndex: 0,
    glyph: 'A',
    shortLabel: 'A',
    nameEn: 'A Button',
    nameAr: 'زر A',
  },
  face_right: {
    id: 'face_right',
    standardIndex: 1,
    glyph: 'B',
    shortLabel: 'B',
    nameEn: 'B Button',
    nameAr: 'زر B',
  },
  face_left: {
    id: 'face_left',
    standardIndex: 2,
    glyph: 'X',
    shortLabel: 'X',
    nameEn: 'X Button',
    nameAr: 'زر X',
  },
  face_top: {
    id: 'face_top',
    standardIndex: 3,
    glyph: 'Y',
    shortLabel: 'Y',
    nameEn: 'Y Button',
    nameAr: 'زر Y',
  },
  l1: {
    id: 'l1',
    standardIndex: 4,
    glyph: 'LB',
    shortLabel: 'LB',
    nameEn: 'Left Bumper (LB)',
    nameAr: 'الزر العلوي الأيسر LB',
  },
  r1: {
    id: 'r1',
    standardIndex: 5,
    glyph: 'RB',
    shortLabel: 'RB',
    nameEn: 'Right Bumper (RB)',
    nameAr: 'الزر العلوي الأيمن RB',
  },
  l2: {
    id: 'l2',
    standardIndex: 6,
    glyph: 'LT',
    shortLabel: 'LT',
    nameEn: 'Left Trigger (LT)',
    nameAr: 'الزناد الأيسر LT',
  },
  r2: {
    id: 'r2',
    standardIndex: 7,
    glyph: 'RT',
    shortLabel: 'RT',
    nameEn: 'Right Trigger (RT)',
    nameAr: 'الزناد الأيمن RT',
  },
  select_share: {
    id: 'select_share',
    standardIndex: 8,
    glyph: 'View',
    shortLabel: 'View',
    nameEn: 'View Button',
    nameAr: 'زر العرض View',
  },
  start_options: {
    id: 'start_options',
    standardIndex: 9,
    glyph: 'Menu',
    shortLabel: 'Menu',
    nameEn: 'Menu Button',
    nameAr: 'زر القائمة Menu',
  },
  l3: {
    id: 'l3',
    standardIndex: 10,
    glyph: 'LS',
    shortLabel: 'LS',
    nameEn: 'LS (Left Stick Press)',
    nameAr: 'ضغط العصا اليسرى LS',
  },
  r3: {
    id: 'r3',
    standardIndex: 11,
    glyph: 'RS',
    shortLabel: 'RS',
    nameEn: 'RS (Right Stick Press)',
    nameAr: 'ضغط العصا اليمنى RS',
  },
  dpad_up: { ...PS_COMMON_BUTTONS.dpad_up },
  dpad_down: { ...PS_COMMON_BUTTONS.dpad_down },
  dpad_left: { ...PS_COMMON_BUTTONS.dpad_left },
  dpad_right: { ...PS_COMMON_BUTTONS.dpad_right },
  home: {
    id: 'home',
    standardIndex: 16,
    glyph: 'Xbox',
    shortLabel: 'Guide',
    nameEn: 'Xbox Button',
    nameAr: 'زر Xbox',
  },
  touchpad: {
    id: 'touchpad',
    standardIndex: 17,
    glyph: 'Aux',
    shortLabel: 'Aux',
    nameEn: 'Auxiliary Button',
    nameAr: 'زر إضافي',
  },
};

const GENERIC_BUTTONS: Record<ControllerButtonId, ControllerButtonDisplayMeta> = {
  face_bottom: {
    id: 'face_bottom',
    standardIndex: 0,
    glyph: 'B1',
    shortLabel: 'B1',
    nameEn: 'Bottom Face Button (1)',
    nameAr: 'زر الوجه السفلي (1)',
  },
  face_right: {
    id: 'face_right',
    standardIndex: 1,
    glyph: 'B2',
    shortLabel: 'B2',
    nameEn: 'Right Face Button (2)',
    nameAr: 'زر الوجه الأيمن (2)',
  },
  face_left: {
    id: 'face_left',
    standardIndex: 2,
    glyph: 'B3',
    shortLabel: 'B3',
    nameEn: 'Left Face Button (3)',
    nameAr: 'زر الوجه الأيسر (3)',
  },
  face_top: {
    id: 'face_top',
    standardIndex: 3,
    glyph: 'B4',
    shortLabel: 'B4',
    nameEn: 'Top Face Button (4)',
    nameAr: 'زر الوجه العلوي (4)',
  },
  l1: {
    id: 'l1',
    standardIndex: 4,
    glyph: 'L1',
    shortLabel: 'L1',
    nameEn: 'Left Shoulder (L1)',
    nameAr: 'الكتف الأيسر L1',
  },
  r1: {
    id: 'r1',
    standardIndex: 5,
    glyph: 'R1',
    shortLabel: 'R1',
    nameEn: 'Right Shoulder (R1)',
    nameAr: 'الكتف الأيمن R1',
  },
  l2: {
    id: 'l2',
    standardIndex: 6,
    glyph: 'L2',
    shortLabel: 'L2',
    nameEn: 'Left Trigger (L2)',
    nameAr: 'الزناد الأيسر L2',
  },
  r2: {
    id: 'r2',
    standardIndex: 7,
    glyph: 'R2',
    shortLabel: 'R2',
    nameEn: 'Right Trigger (R2)',
    nameAr: 'الزناد الأيمن R2',
  },
  select_share: {
    id: 'select_share',
    standardIndex: 8,
    glyph: 'Select',
    shortLabel: 'Select',
    nameEn: 'Select / Back',
    nameAr: 'تحديد / رجوع',
  },
  start_options: {
    id: 'start_options',
    standardIndex: 9,
    glyph: 'Start',
    shortLabel: 'Start',
    nameEn: 'Start / Menu',
    nameAr: 'البدء / القائمة',
  },
  l3: {
    id: 'l3',
    standardIndex: 10,
    glyph: 'L3',
    shortLabel: 'L3',
    nameEn: 'Left Stick Click',
    nameAr: 'ضغط العصا اليسرى',
  },
  r3: {
    id: 'r3',
    standardIndex: 11,
    glyph: 'R3',
    shortLabel: 'R3',
    nameEn: 'Right Stick Click',
    nameAr: 'ضغط العصا اليمنى',
  },
  dpad_up: { ...PS_COMMON_BUTTONS.dpad_up },
  dpad_down: { ...PS_COMMON_BUTTONS.dpad_down },
  dpad_left: { ...PS_COMMON_BUTTONS.dpad_left },
  dpad_right: { ...PS_COMMON_BUTTONS.dpad_right },
  home: {
    id: 'home',
    standardIndex: 16,
    glyph: 'Home',
    shortLabel: 'Home',
    nameEn: 'Home Button',
    nameAr: 'زر الرئيسية',
  },
  touchpad: {
    id: 'touchpad',
    standardIndex: 17,
    glyph: 'Aux',
    shortLabel: 'Aux',
    nameEn: 'Aux Button',
    nameAr: 'زر إضافي',
  },
};

export const DEFAULT_CONTROLLER_MAPPINGS: ControllerProfileMappings = {
  jump: 'face_bottom',
  crouch: 'face_right',
  interact: 'face_left',
  useItem: 'face_top',
  attack: 'r2',
  aim: 'l2',
  prevItem: 'l1',
  nextItem: 'r1',
  sprint: 'l3',
  cameraMode: 'r3',
  inventory: 'dpad_up',
  buildMode: 'dpad_down',
  questJournal: 'dpad_left',
  map: 'select_share',
  pause: 'start_options',
};

export const DEFAULT_PROFILE_MAPPINGS: Record<
  ControllerFamily,
  ControllerProfileMappings
> = {
  ps3: { ...DEFAULT_CONTROLLER_MAPPINGS },
  ps4: { ...DEFAULT_CONTROLLER_MAPPINGS },
  xbox: { ...DEFAULT_CONTROLLER_MAPPINGS },
  generic: { ...DEFAULT_CONTROLLER_MAPPINGS },
};

export function getButtonsForProfile(
  profile: ControllerFamily,
): Record<ControllerButtonId, ControllerButtonDisplayMeta> {
  switch (profile) {
    case 'ps3':
      return PS_COMMON_BUTTONS;
    case 'ps4':
      return PS4_BUTTONS;
    case 'xbox':
      return XBOX_BUTTONS;
    default:
      return GENERIC_BUTTONS;
  }
}

export function getButtonMeta(
  profile: ControllerFamily,
  buttonId: ControllerButtonId,
): ControllerButtonDisplayMeta {
  const table = getButtonsForProfile(profile);
  return table[buttonId] ?? GENERIC_BUTTONS[buttonId];
}

export function resolveProfileMappings(
  profile: ControllerFamily,
  customMappings?: CustomControllerMappings,
): ControllerProfileMappings {
  const base = DEFAULT_PROFILE_MAPPINGS[profile] ?? DEFAULT_CONTROLLER_MAPPINGS;
  const overrides = customMappings?.[profile];
  if (!overrides) {
    return { ...base };
  }
  const out: ControllerProfileMappings = { ...base };
  for (const action of CONTROLLER_LOGICAL_ACTIONS) {
    const candidate = overrides[action];
    if (candidate && CONTROLLER_BUTTON_IDS.includes(candidate)) {
      out[action] = candidate;
    }
  }
  return out;
}

export function getSupportedDiagramButtons(
  profile: ControllerFamily,
): ControllerButtonId[] {
  const base: ControllerButtonId[] = [
    'face_bottom',
    'face_right',
    'face_left',
    'face_top',
    'l1',
    'r1',
    'l2',
    'r2',
    'select_share',
    'start_options',
    'l3',
    'r3',
    'dpad_up',
    'dpad_down',
    'dpad_left',
    'dpad_right',
  ];
  if (profile === 'ps4') {
    return [...base, 'home', 'touchpad'];
  }
  if (profile === 'xbox') {
    return [...base, 'home'];
  }
  return base;
}

export function findActionForButton(
  mappings: ControllerProfileMappings,
  buttonId: ControllerButtonId,
): ControllerLogicalAction | null {
  for (const action of CONTROLLER_LOGICAL_ACTIONS) {
    if (mappings[action] === buttonId) {
      return action;
    }
  }
  return null;
}

export function findMappingConflict(
  mappings: ControllerProfileMappings,
  targetAction: ControllerLogicalAction,
  candidateButton: ControllerButtonId,
): ControllerLogicalAction | null {
  for (const action of CONTROLLER_LOGICAL_ACTIONS) {
    if (action !== targetAction && mappings[action] === candidateButton) {
      return action;
    }
  }
  return null;
}
