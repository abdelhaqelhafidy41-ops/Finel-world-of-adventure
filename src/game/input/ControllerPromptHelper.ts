import type { Language } from '../i18n/translations';
import { getButtonMeta, resolveProfileMappings } from './ControllerProfiles';
import type {
  ActiveInputDevice,
  ControllerFamily,
  ControllerLogicalAction,
  CustomControllerMappings,
} from './ControllerTypes';

export interface DynamicActionPrompt {
  device: ActiveInputDevice;
  profile: ControllerFamily | null;
  glyph: string;
  buttonName: string;
  /** Ready-to-render prompt prefix or full touch prompt */
  displayText: string;
}

const KEYBOARD_ACTION_LABELS: Record<ControllerLogicalAction, string> = {
  jump: 'Space',
  attack: 'LMB / F',
  aim: 'RMB / C',
  interact: 'E',
  crouch: 'Ctrl',
  sprint: 'Shift',
  useItem: '1-9',
  prevItem: 'Q',
  nextItem: 'Q',
  inventory: 'I',
  map: 'M',
  questJournal: 'J',
  cameraMode: 'V',
  buildMode: 'B',
  pause: 'Esc',
};

export function resolveActionPromptGlyph(opts: {
  action: ControllerLogicalAction;
  activeInputDevice: ActiveInputDevice;
  controllerProfile: ControllerFamily;
  customMappings?: CustomControllerMappings;
}): { glyph: string; nameEn: string; nameAr: string } {
  if (opts.activeInputDevice === 'controller') {
    const mappings = resolveProfileMappings(
      opts.controllerProfile,
      opts.customMappings,
    );
    const buttonId = mappings[opts.action];
    const meta = getButtonMeta(opts.controllerProfile, buttonId);
    return {
      glyph: meta.shortLabel,
      nameEn: meta.nameEn,
      nameAr: meta.nameAr,
    };
  }
  if (opts.activeInputDevice === 'touch') {
    return {
      glyph: 'Tap',
      nameEn: 'Touch',
      nameAr: 'لمس',
    };
  }
  const key = KEYBOARD_ACTION_LABELS[opts.action] ?? 'E';
  return {
    glyph: key,
    nameEn: key,
    nameAr: key,
  };
}

export function formatInteractPromptParts(opts: {
  actionVerb: string;
  targetLabel: string;
  lang: Language;
  activeInputDevice: ActiveInputDevice;
  controllerProfile: ControllerFamily;
  customMappings?: CustomControllerMappings;
}): {
  isTouch: boolean;
  prefix: string;
  glyph: string;
  middle: string;
  actionText: string;
  fullText: string;
} {
  const actionText = `${opts.actionVerb} ${opts.targetLabel}`.trim();

  if (opts.activeInputDevice === 'touch') {
    const prefix = opts.lang === 'ar' ? 'المس' : 'Tap';
    const fullText =
      opts.lang === 'ar'
        ? `المس التفاعل لـ ${actionText}`
        : `Tap Interact to ${actionText}`;
    return {
      isTouch: true,
      prefix,
      glyph: opts.lang === 'ar' ? 'تفاعل' : 'Interact',
      middle: opts.lang === 'ar' ? 'لـ' : 'to',
      actionText,
      fullText,
    };
  }

  const resolved = resolveActionPromptGlyph({
    action: 'interact',
    activeInputDevice: opts.activeInputDevice,
    controllerProfile: opts.controllerProfile,
    customMappings: opts.customMappings,
  });

  const prefix = opts.lang === 'ar' ? 'اضغط' : 'Press';
  const middle = opts.lang === 'ar' ? 'لـ' : 'to';
  return {
    isTouch: false,
    prefix,
    glyph: resolved.glyph,
    middle,
    actionText,
    fullText: `${prefix} ${resolved.glyph} ${middle} ${actionText}`,
  };
}

export function formatActionHint(opts: {
  action: ControllerLogicalAction;
  verbEn: string;
  verbAr: string;
  lang: Language;
  activeInputDevice: ActiveInputDevice;
  controllerProfile: ControllerFamily;
  customMappings?: CustomControllerMappings;
}): string {
  if (opts.activeInputDevice === 'touch') {
    return opts.lang === 'ar'
      ? `المس ${opts.verbAr}`
      : `Tap ${opts.verbEn}`;
  }
  const { glyph } = resolveActionPromptGlyph({
    action: opts.action,
    activeInputDevice: opts.activeInputDevice,
    controllerProfile: opts.controllerProfile,
    customMappings: opts.customMappings,
  });
  return opts.lang === 'ar'
    ? `${opts.verbAr} (${glyph})`
    : `${opts.verbEn} (${glyph})`;
}
