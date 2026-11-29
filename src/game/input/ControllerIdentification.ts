import type {
  ControllerConnectionType,
  ControllerFamily,
} from './ControllerTypes';

export interface IdentifiedControllerMeta {
  family: ControllerFamily;
  displayName: string;
  connectionType: ControllerConnectionType;
  vendorId: string | null;
  productId: string | null;
  isXInput: boolean;
}

const SONY_VENDOR_ID = '054c';
const MICROSOFT_VENDOR_ID = '045e';

const PS3_PRODUCT_IDS = new Set([
  '0268', // DualShock 3 / SIXAXIS
  '03d5', // PlayStation Move Navigation
]);

const PS4_PRODUCT_IDS = new Set([
  '05c4', // DualShock 4 v1 (CUH-ZCT1)
  '09cc', // DualShock 4 v2 (CUH-ZCT2)
  '0ba0', // DualShock 4 USB Wireless Adaptor
  '0ce6', // DualSense (PS4/PlayStation glyph compatibility)
  '0df2', // DualSense Edge (PlayStation glyph compatibility)
]);

const XBOX_PRODUCT_IDS = new Set([
  '0202', '0285', '0287', '0288', '0289', // Original Xbox
  '028e', '028f', '0291', '02a0', '02a1', '0719', // Xbox 360
  '02d1', '02dd', '02e0', '02e3', '02ea', '02fd', '02ff', // Xbox One
  '0b00', '0b05', '0b0a', '0b12', '0b13', '0b20', '0b22', // Xbox Elite 2 / Series X|S
]);

// Known third-party licensed Xbox USB VIDs (only treated as Xbox if Xbox/XInput clues or standard VID)
const LICENSED_XBOX_VENDOR_IDS = new Set([
  '0e6f', // PDP
  '0f0d', // Hori
  '1532', // Razer
  '24c6', // PowerA
  '0738', // Mad Catz
]);

function normalizeHex4(value: string | number | null | undefined): string | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value.toString(16).toLowerCase().padStart(4, '0');
  }
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase().replace(/^0x/, '');
    if (/^[0-9a-f]{1,4}$/.test(trimmed)) {
      const parsed = parseInt(trimmed, 16);
      if (parsed > 0) return parsed.toString(16).padStart(4, '0');
    }
  }
  return null;
}

export function extractVendorAndProductIds(
  rawId: string,
  explicitVendorId?: number | null,
  explicitProductId?: number | null,
): { vendorId: string | null; productId: string | null } {
  let vendorId = normalizeHex4(explicitVendorId);
  let productId = normalizeHex4(explicitProductId);

  if (!vendorId || !productId) {
    // Chromium / Linux style: "(Vendor: 054c Product: 09cc)" or "054c-09cc-..."
    const vendorMatch = rawId.match(
      /(?:vendor|vid)[:_\s=-]*([0-9a-f]{4})/i,
    );
    const productMatch = rawId.match(
      /(?:product|pid)[:_\s=-]*([0-9a-f]{4})/i,
    );
    if (!vendorId && vendorMatch) {
      vendorId = normalizeHex4(vendorMatch[1]);
    }
    if (!productId && productMatch) {
      productId = normalizeHex4(productMatch[1]);
    }

    if (!vendorId || !productId) {
      const macPrefixMatch = rawId.match(/^([0-9a-f]{4})-([0-9a-f]{4})-/i);
      if (macPrefixMatch) {
        if (!vendorId) vendorId = normalizeHex4(macPrefixMatch[1]);
        if (!productId) productId = normalizeHex4(macPrefixMatch[2]);
      }
    }
  }

  return { vendorId, productId };
}

export function inferConnectionType(
  rawId: string,
  descriptor = '',
  explicitTransport?: ControllerConnectionType,
): ControllerConnectionType {
  if (explicitTransport === 'bluetooth' || explicitTransport === 'usb') {
    return explicitTransport;
  }
  const combined = `${rawId} ${descriptor}`.toLowerCase();
  if (
    combined.includes('bluetooth') ||
    combined.includes('wireless controller') ||
    /\bbt\b/.test(combined) ||
    combined.includes('0005:') || // HID over Bluetooth bus on Linux/Android
    combined.includes('bthid')
  ) {
    return 'bluetooth';
  }
  if (
    combined.includes('usb') ||
    combined.includes('xusb') ||
    combined.includes('xinput') ||
    combined.includes('0003:') || // USB HID bus
    combined.includes('hid#vid_')
  ) {
    return 'usb';
  }
  return 'unknown';
}

function cleanHumanDeviceName(rawId: string): string {
  // Strip noisy Chromium / WebView "(STANDARD GAMEPAD Vendor: 054c Product: 09cc)" or bare VID/PID tags
  const cleaned = rawId
    .replace(/\((?:STANDARD\s+GAMEPAD\s*)?(?:Vendor:\s*[0-9a-f]{4}\s*Product:\s*[0-9a-f]{4})?\)/gi, '')
    .replace(/\bVendor:\s*[0-9a-f]{4}\s*Product:\s*[0-9a-f]{4}\b/gi, '')
    .replace(/\bSTANDARD\s+GAMEPAD\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '')
    .trim();
  return cleaned;
}

export function identifyController(params: {
  rawId: string;
  vendorId?: number | null;
  productId?: number | null;
  descriptor?: string;
  explicitTransport?: ControllerConnectionType;
}): IdentifiedControllerMeta {
  const rawId = params.rawId ?? '';
  const lower = rawId.toLowerCase();
  const { vendorId, productId } = extractVendorAndProductIds(
    rawId,
    params.vendorId,
    params.productId,
  );
  const connectionType = inferConnectionType(
    rawId,
    params.descriptor,
    params.explicitTransport,
  );
  const isXInput = lower.includes('xinput');

  // 1. PlayStation 3 / DualShock 3 / SIXAXIS
  if (
    (vendorId === SONY_VENDOR_ID && productId && PS3_PRODUCT_IDS.has(productId)) ||
    /playstation\(r\)3|playstation 3|dualshock 3|\bps3\b|sixaxis|motioninjoy|scp virtual/.test(
      lower,
    )
  ) {
    return {
      family: 'ps3',
      displayName:
        connectionType === 'usb'
          ? 'PlayStation 3 USB Controller'
          : 'PlayStation 3 Wireless Controller',
      connectionType,
      vendorId,
      productId,
      isXInput,
    };
  }

  // 2. PlayStation 4 / DualShock 4 (and PlayStation Sony Wireless Controllers)
  if (
    (vendorId === SONY_VENDOR_ID && productId && PS4_PRODUCT_IDS.has(productId)) ||
    /dualshock 4|playstation 4|\bps4\b/.test(lower) ||
    (vendorId === SONY_VENDOR_ID && lower.includes('wireless controller'))
  ) {
    const isDualSense = productId === '0ce6' || productId === '0df2' || lower.includes('dualsense');
    return {
      family: 'ps4',
      displayName: isDualSense
        ? 'PlayStation Wireless Controller'
        : connectionType === 'usb'
          ? 'PlayStation 4 USB Controller'
          : 'PlayStation 4 Wireless Controller',
      connectionType,
      vendorId,
      productId,
      isXInput,
    };
  }

  // 3. Xbox / XInput Compatible Controllers
  if (
    vendorId === MICROSOFT_VENDOR_ID ||
    (productId && vendorId === MICROSOFT_VENDOR_ID && XBOX_PRODUCT_IDS.has(productId)) ||
    /\bxbox\b|x-box|xbox 360|xbox one|xbox series|\bxinput\b/.test(lower) ||
    (vendorId && LICENSED_XBOX_VENDOR_IDS.has(vendorId) && /\bxbox|xinput|360|one\b/.test(lower))
  ) {
    let displayName = 'Xbox Wireless Controller';
    if (lower.includes('360')) {
      displayName = 'Xbox 360 Controller';
    } else if (isXInput && !lower.includes('xbox')) {
      displayName = 'Xbox Compatible Controller (XInput)';
    } else if (connectionType === 'usb') {
      displayName = 'Xbox Controller';
    }
    return {
      family: 'xbox',
      displayName,
      connectionType,
      vendorId,
      productId,
      isXInput: isXInput || vendorId === MICROSOFT_VENDOR_ID,
    };
  }

  // 4. Generic Sony VID fallback without mislabeling PS3 vs PS4
  if (vendorId === SONY_VENDOR_ID) {
    return {
      family: 'ps4',
      displayName: 'PlayStation Controller',
      connectionType,
      vendorId,
      productId,
      isXInput,
    };
  }

  // 5. Honest Generic Fallback — NEVER mislabel an unknown controller as PS3/PS4/Xbox
  const human = cleanHumanDeviceName(rawId);
  const looksGenericOrBlank =
    !human ||
    human.length < 3 ||
    /unknown|standard gamepad|hid gamepad|usb gamepad|bluetooth gamepad/i.test(human);
  return {
    family: 'generic',
    displayName: looksGenericOrBlank
      ? 'Generic Game Controller'
      : `Generic Game Controller (${human})`,
    connectionType,
    vendorId,
    productId,
    isXInput: false,
  };
}

export function normalizeStandardGamepadInputs(pad: Gamepad): {
  buttons: number[];
  axes: number[];
  isLikelyUnmappedPs3: boolean;
} {
  const buttons = new Array<number>(18).fill(0);
  const axes = new Array<number>(6).fill(0);

  const lower = (pad.id ?? '').toLowerCase();
  const { vendorId, productId } = extractVendorAndProductIds(pad.id ?? '');
  const isUnmappedPs3 =
    pad.mapping !== 'standard' &&
    ((vendorId === SONY_VENDOR_ID && productId === '0268') ||
      /playstation\(r\)3|dualshock 3|sixaxis|ps3/.test(lower));

  if (pad.mapping === 'standard' || !isUnmappedPs3) {
    const btnCount = Math.min(18, pad.buttons.length);
    for (let i = 0; i < btnCount; i++) {
      const b = pad.buttons[i];
      buttons[i] = b ? (b.pressed ? Math.max(1, b.value || 1) : b.value || 0) : 0;
    }

    for (let i = 0; i < Math.min(4, pad.axes.length); i++) {
      axes[i] = Number.isFinite(pad.axes[i]) ? pad.axes[i] : 0;
    }

    // Read analog triggers from buttons[6]/[7] into axes[4]/[5] for uniform analog reads
    axes[4] = buttons[6];
    axes[5] = buttons[7];

    // Non-standard DirectInput / Linux / WebView hat axis fallback:
    // - 8/9 axes devices often map AXIS_HAT_X / AXIS_HAT_Y to axes[6] / axes[7]
    // - 10+ axes DirectInput drivers often encode single POV hat on axis[9]
    if (pad.mapping !== 'standard') {
      if (pad.axes.length >= 8 && pad.axes.length < 10) {
        const hatX = pad.axes[6];
        const hatY = pad.axes[7];
        if (Number.isFinite(hatX)) {
          if (hatX <= -0.5) buttons[14] = Math.max(buttons[14], 1); // Left
          else if (hatX >= 0.5) buttons[15] = Math.max(buttons[15], 1); // Right
        }
        if (Number.isFinite(hatY)) {
          if (hatY <= -0.5) buttons[12] = Math.max(buttons[12], 1); // Up
          else if (hatY >= 0.5) buttons[13] = Math.max(buttons[13], 1); // Down
        }
      } else if (pad.axes.length >= 10) {
        const hat = pad.axes[9];
        if (Number.isFinite(hat) && Math.abs(hat) <= 1.05) {
          // Standard HID hat encoding in Chromium Linux/DirectInput (-1..+1 stepped around circle)
          if (hat < -0.9) buttons[12] = Math.max(buttons[12], 1); // Up
          else if (hat > -0.8 && hat < -0.4) {
            buttons[12] = Math.max(buttons[12], 1);
            buttons[15] = Math.max(buttons[15], 1);
          } else if (hat >= -0.4 && hat < -0.1) buttons[15] = Math.max(buttons[15], 1); // Right
          else if (hat > 0.05 && hat < 0.25) buttons[13] = Math.max(buttons[13], 1); // Down
          else if (hat >= 0.25 && hat < 0.85) buttons[14] = Math.max(buttons[14], 1); // Left
        }
      }
    }

    return { buttons, axes, isLikelyUnmappedPs3: false };
  }

  // Non-standard PS3/SIXAXIS Linux/Windows HID fallback mapping into standard layout
  const srcBtn = (idx: number): number => {
    const b = pad.buttons[idx];
    return b ? (b.pressed ? Math.max(1, b.value || 1) : b.value || 0) : 0;
  };
  const srcAxis = (idx: number): number =>
    idx < pad.axes.length && Number.isFinite(pad.axes[idx]) ? pad.axes[idx] : 0;

  // Sticks
  axes[0] = srcAxis(0);
  axes[1] = srcAxis(1);
  axes[2] = srcAxis(2);
  axes[3] = srcAxis(3);

  // Common unmapped DualShock 3 HID indices:
  // Often: 0=Select, 1=L3, 2=R3, 3=Start, 4=Up, 5=Right, 6=Down, 7=Left, 8=L2, 9=R2, 10=L1, 11=R1, 12=Tri, 13=Cir, 14=Cross, 15=Sq, 16=PS
  if (pad.buttons.length >= 17) {
    buttons[0] = srcBtn(14); // Cross -> face_bottom
    buttons[1] = srcBtn(13); // Circle -> face_right
    buttons[2] = srcBtn(15); // Square -> face_left
    buttons[3] = srcBtn(12); // Triangle -> face_top
    buttons[4] = srcBtn(10); // L1
    buttons[5] = srcBtn(11); // R1
    buttons[6] = srcBtn(8); // L2
    buttons[7] = srcBtn(9); // R2
    buttons[8] = srcBtn(0); // Select
    buttons[9] = srcBtn(3); // Start
    buttons[10] = srcBtn(1); // L3
    buttons[11] = srcBtn(2); // R3
    buttons[12] = srcBtn(4); // D-Pad Up
    buttons[13] = srcBtn(6); // D-Pad Down
    buttons[14] = srcBtn(7); // D-Pad Left
    buttons[15] = srcBtn(5); // D-Pad Right
    buttons[16] = srcBtn(16); // PS
  } else {
    for (let i = 0; i < Math.min(18, pad.buttons.length); i++) {
      buttons[i] = srcBtn(i);
    }
  }
  axes[4] = buttons[6];
  axes[5] = buttons[7];

  return { buttons, axes, isLikelyUnmappedPs3: true };
}
