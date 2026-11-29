import React from 'react';
import {
  findActionForButton,
  getButtonMeta,
  getSupportedDiagramButtons,
} from '../../game/input/ControllerProfiles';
import type {
  ControllerButtonId,
  ControllerFamily,
  ControllerLogicalAction,
  ControllerProfileMappings,
} from '../../game/input/ControllerTypes';
import type { UiStrings } from '../../game/i18n/translations';

interface ControllerDiagramProps {
  profile: ControllerFamily;
  mappings: ControllerProfileMappings;
  selectedButton: ControllerButtonId | null;
  pressedButtons?: ControllerButtonId[];
  remappedButtons?: Set<ControllerButtonId>;
  actionLabels: UiStrings['controllerActionLabels'];
  onSelectButton: (buttonId: ControllerButtonId) => void;
}

interface HotspotSpec {
  id: ControllerButtonId;
  x: number;
  y: number;
  kind: 'circle' | 'pill' | 'bumper' | 'trigger' | 'dpad' | 'stick' | 'touchpad';
  w?: number;
  h?: number;
  colorHint?: string;
}

function getHotspotsForProfile(profile: ControllerFamily): HotspotSpec[] {
  const isXbox = profile === 'xbox';
  const hasTouchpad = profile === 'ps4';

  const hotspots: HotspotSpec[] = [
    // Triggers & Bumpers (top)
    { id: 'l2', x: 162, y: 34, kind: 'trigger', w: 72, h: 24 },
    { id: 'r2', x: 478, y: 34, kind: 'trigger', w: 72, h: 24 },
    { id: 'l1', x: 162, y: 74, kind: 'bumper', w: 80, h: 22 },
    { id: 'r1', x: 478, y: 74, kind: 'bumper', w: 80, h: 22 },

    // Left cluster: Xbox puts Left Stick top-left and D-pad lower-left; PS/Generic puts D-pad top-left and Left Stick lower-center-left
    ...(isXbox
      ? ([
          { id: 'l3', x: 158, y: 158, kind: 'stick', w: 56, h: 56 },
          { id: 'dpad_up', x: 224, y: 210, kind: 'dpad', w: 24, h: 22 },
          { id: 'dpad_down', x: 224, y: 256, kind: 'dpad', w: 24, h: 22 },
          { id: 'dpad_left', x: 200, y: 233, kind: 'dpad', w: 22, h: 24 },
          { id: 'dpad_right', x: 248, y: 233, kind: 'dpad', w: 22, h: 24 },
        ] as HotspotSpec[])
      : ([
          { id: 'dpad_up', x: 158, y: 132, kind: 'dpad', w: 24, h: 22 },
          { id: 'dpad_down', x: 158, y: 178, kind: 'dpad', w: 24, h: 22 },
          { id: 'dpad_left', x: 134, y: 155, kind: 'dpad', w: 22, h: 24 },
          { id: 'dpad_right', x: 182, y: 155, kind: 'dpad', w: 22, h: 24 },
          { id: 'l3', x: 234, y: 240, kind: 'stick', w: 56, h: 56 },
        ] as HotspotSpec[])),

    // Right Stick
    {
      id: 'r3',
      x: isXbox ? 406 : 406,
      y: 240,
      kind: 'stick',
      w: 56,
      h: 56,
    },

    // Face Buttons (Right cluster)
    {
      id: 'face_top',
      x: 482,
      y: 122,
      kind: 'circle',
      colorHint: isXbox ? '#eab308' : '#34d399',
    },
    {
      id: 'face_right',
      x: 522,
      y: 160,
      kind: 'circle',
      colorHint: isXbox ? '#ef4444' : '#fb7185',
    },
    {
      id: 'face_bottom',
      x: 482,
      y: 198,
      kind: 'circle',
      colorHint: isXbox ? '#22c55e' : '#60a5fa',
    },
    {
      id: 'face_left',
      x: 442,
      y: 160,
      kind: 'circle',
      colorHint: isXbox ? '#3b82f6' : '#f472b6',
    },

    // Center Controls
    {
      id: 'select_share',
      x: hasTouchpad ? 246 : 272,
      y: hasTouchpad ? 124 : 158,
      kind: 'pill',
      w: 44,
      h: 18,
    },
    {
      id: 'start_options',
      x: hasTouchpad ? 394 : 368,
      y: hasTouchpad ? 124 : 158,
      kind: 'pill',
      w: 44,
      h: 18,
    },
    {
      id: 'home',
      x: 320,
      y: hasTouchpad ? 202 : 196,
      kind: 'circle',
    },
  ];

  if (hasTouchpad) {
    hotspots.push({
      id: 'touchpad',
      x: 320,
      y: 136,
      kind: 'touchpad',
      w: 108,
      h: 56,
    });
  }

  return hotspots;
}

export const ControllerDiagram: React.FC<ControllerDiagramProps> = ({
  profile,
  mappings,
  selectedButton,
  pressedButtons = [],
  remappedButtons,
  actionLabels,
  onSelectButton,
}) => {
  const supported = new Set(getSupportedDiagramButtons(profile));
  const hotspots = getHotspotsForProfile(profile).filter((h) =>
    supported.has(h.id),
  );
  const pressedSet = new Set(pressedButtons);

  const selectedAction: ControllerLogicalAction | null = selectedButton
    ? findActionForButton(mappings, selectedButton)
    : null;
  const selectedMeta = selectedButton
    ? getButtonMeta(profile, selectedButton)
    : null;

  const isPlayStation = profile === 'ps3' || profile === 'ps4';

  return (
    <div
      data-testid={`controller-diagram-${profile}`}
      className="rounded-xl bg-[#08100c] border border-white/10 p-3 sm:p-4"
    >
      <div className="w-full max-w-[540px] mx-auto select-none">
        <svg
          viewBox="0 0 640 360"
          className="w-full h-auto block overflow-visible"
          role="img"
          aria-label={`${profile.toUpperCase()} controller diagram`}
        >
          <defs>
            <linearGradient id="woa-ctrl-body" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e2d25" />
              <stop offset="100%" stopColor="#101914" />
            </linearGradient>
            <linearGradient id="woa-ctrl-grip" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#17241d" />
              <stop offset="100%" stopColor="#0c1410" />
            </linearGradient>
          </defs>

          {/* Subtle center chassis silhouette */}
          <path
            d={
              profile === 'xbox'
                ? 'M165 88 C210 74, 430 74, 475 88 C525 104, 566 156, 578 232 C586 286, 558 326, 514 316 C474 307, 456 268, 424 252 C386 234, 254 234, 216 252 C184 268, 166 307, 126 316 C82 326, 54 286, 62 232 C74 156, 115 104, 165 88 Z'
                : 'M158 92 C215 80, 425 80, 482 92 C532 104, 564 152, 572 246 C578 296, 552 332, 510 318 C472 304, 456 252, 426 244 C382 232, 258 232, 214 244 C184 252, 168 304, 130 318 C88 332, 62 296, 68 246 C76 152, 108 104, 158 92 Z'
            }
            fill="url(#woa-ctrl-body)"
            stroke="rgba(229,169,60,0.32)"
            strokeWidth="2.4"
          />

          {/* Subtle grip contours */}
          <path
            d="M116 196 C100 228, 92 268, 104 300"
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M524 196 C540 228, 548 268, 536 300"
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* D-Pad cross base */}
          <rect
            x={profile === 'xbox' ? 211 : 145}
            y={profile === 'xbox' ? 204 : 126}
            width="26"
            height="58"
            rx="6"
            fill="#0b130e"
            stroke="rgba(255,255,255,0.1)"
          />
          <rect
            x={profile === 'xbox' ? 195 : 129}
            y={profile === 'xbox' ? 220 : 142}
            width="58"
            height="26"
            rx="6"
            fill="#0b130e"
            stroke="rgba(255,255,255,0.1)"
          />

          {/* Interactive Hotspots */}
          {hotspots.map((spot) => {
            const meta = getButtonMeta(profile, spot.id);
            const isSelected = selectedButton === spot.id;
            const isPressed = pressedSet.has(spot.id);
            const isRemapped = remappedButtons?.has(spot.id) ?? false;
            const assignedAction = findActionForButton(mappings, spot.id);

            const stroke = isPressed
              ? '#7fe094'
              : isSelected
                ? '#e5a93c'
                : isRemapped
                  ? 'rgba(229,169,60,0.72)'
                  : 'rgba(255,255,255,0.22)';
            const fill = isPressed
              ? 'rgba(127,224,148,0.26)'
              : isSelected
                ? 'rgba(229,169,60,0.24)'
                : assignedAction
                  ? 'rgba(22,38,29,0.95)'
                  : 'rgba(12,20,16,0.9)';

            const w = spot.w ?? 32;
            const h = spot.h ?? 32;

            return (
              <g
                key={spot.id}
                role="button"
                tabIndex={0}
                aria-label={`${meta.nameEn}${assignedAction ? ` (${actionLabels[assignedAction]})` : ''}`}
                data-testid={`diagram-btn-${spot.id}`}
                onClick={() => onSelectButton(spot.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectButton(spot.id);
                  }
                }}
                style={{ cursor: 'pointer' }}
              >
                {spot.kind === 'circle' && (
                  <>
                    <circle
                      cx={spot.x}
                      cy={spot.y}
                      r={spot.id === 'home' ? 15 : 17}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isPressed ? 2.6 : 1.6}
                    />
                    <text
                      x={spot.x}
                      y={spot.y + (isPlayStation && spot.id !== 'home' ? 5 : 4.5)}
                      textAnchor="middle"
                      fontSize={spot.id === 'home' ? '10' : '14'}
                      fontWeight="700"
                      fill={
                        isSelected
                          ? '#f7d581'
                          : spot.colorHint ?? '#eef5ec'
                      }
                    >
                      {spot.id === 'home'
                        ? profile === 'xbox'
                          ? 'X'
                          : isPlayStation
                            ? 'PS'
                            : 'H'
                        : meta.shortLabel}
                    </text>
                  </>
                )}

                {spot.kind === 'stick' && (
                  <>
                    <circle
                      cx={spot.x}
                      cy={spot.y}
                      r={27}
                      fill="#0b120e"
                      stroke="rgba(255,255,255,0.14)"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={spot.x}
                      cy={spot.y}
                      r={20}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isPressed ? 2.6 : 1.7}
                    />
                    <text
                      x={spot.x}
                      y={spot.y + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill={isSelected ? '#f7d581' : '#dce6da'}
                    >
                      {meta.shortLabel}
                    </text>
                  </>
                )}

                {(spot.kind === 'bumper' ||
                  spot.kind === 'trigger' ||
                  spot.kind === 'pill' ||
                  spot.kind === 'touchpad') && (
                  <>
                    <rect
                      x={spot.x - w / 2}
                      y={spot.y - h / 2}
                      width={w}
                      height={h}
                      rx={spot.kind === 'touchpad' ? 10 : 8}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isPressed ? 2.4 : 1.5}
                    />
                    <text
                      x={spot.x}
                      y={spot.y + 4}
                      textAnchor="middle"
                      fontSize={spot.kind === 'pill' ? '9.5' : '11'}
                      fontWeight="700"
                      fill={isSelected ? '#f7d581' : '#e4ede2'}
                    >
                      {meta.shortLabel}
                    </text>
                  </>
                )}

                {spot.kind === 'dpad' && (
                  <>
                    <rect
                      x={spot.x - w / 2}
                      y={spot.y - h / 2}
                      width={w}
                      height={h}
                      rx="5"
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isPressed ? 2.2 : 1.3}
                    />
                    <text
                      x={spot.x}
                      y={spot.y + 3.5}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill={isSelected ? '#f7d581' : '#d5e0d4'}
                    >
                      {spot.id === 'dpad_up'
                        ? '▲'
                        : spot.id === 'dpad_down'
                          ? '▼'
                          : spot.id === 'dpad_left'
                            ? '◀'
                            : '▶'}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected / Highlighted Button Role Bar */}
      <div className="mt-2.5 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
        {selectedMeta ? (
          <>
            <div className="inline-flex items-center gap-2 text-[#eef5ec]">
              <span className="px-2 py-0.5 rounded-md bg-[#21382b] border border-[#e5a93c]/70 font-mono-num font-bold text-[#f6d37a]">
                {selectedMeta.shortLabel}
              </span>
              <span className="font-semibold">{selectedMeta.nameEn}</span>
            </div>
            <div className="text-[#9eb5a3]">
              {selectedAction ? actionLabels[selectedAction] : '—'}
            </div>
          </>
        ) : (
          <div className="text-[#8ea493] text-[11px]">
            {profile === 'ps3'
              ? 'PlayStation 3 · × ○ □ △'
              : profile === 'ps4'
                ? 'PlayStation 4 · × ○ □ △'
                : profile === 'xbox'
                  ? 'Xbox / XInput · A B X Y'
                  : 'Generic Gamepad · B1 B2 B3 B4'}
          </div>
        )}
      </div>
    </div>
  );
};
