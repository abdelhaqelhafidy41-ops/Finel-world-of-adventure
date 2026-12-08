import React from 'react';
import {
  Apple,
  Backpack,
  BedDouble,
  BookOpen,
  Compass,
  Flame,
  FlaskConical,
  Footprints,
  Hammer,
  Leaf,
  Shield,
  Sparkles,
  Wheat,
} from 'lucide-react';
import { ItemManager } from '../game/inventory/ItemManager';
import type { ItemIconKey } from '../game/inventory/inventoryTypes';

const sharedItemManager = new ItemManager();

export function renderItemIcon(
  icon: ItemIconKey,
  className = 'w-5 h-5',
): React.ReactNode {
  switch (icon) {
    case 'compass':
      return <Compass className={`${className} text-[#f0c264]`} />;
    case 'journal':
      return <BookOpen className={`${className} text-[#a9c8e8]`} />;
    case 'herb':
      return <Leaf className={`${className} text-[#7fd989]`} />;
    case 'loaf':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#eab168]`}
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d="M4 14.5C4 10.6 7.6 8 12 8s8 2.6 8 6.5c0 1.4-1.1 2.5-2.5 2.5h-11C5.1 17 4 15.9 4 14.5Zm4.5-3.9 1.2 2.4M12 10l.5 2.8M15.5 10.6l-.8 2.4"
            stroke="#593514"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'tonic':
      return <FlaskConical className={`${className} text-[#72dfb8]`} />;
    case 'apple':
      return <Apple className={`${className} text-[#ef7261]`} />;
    case 'wheat':
      return <Wheat className={`${className} text-[#f3cc6b]`} />;
    case 'seal':
      return <Sparkles className={`${className} text-[#f5c76b]`} />;
    case 'boots':
      return <Footprints className={`${className} text-[#7cd6b8]`} />;
    case 'cloak':
    case 'armor':
      return <Shield className={`${className} text-[#8cc2f2]`} />;
    case 'bed':
      return <BedDouble className={`${className} text-[#9ed6a9]`} />;
    case 'torch':
      return <Flame className={`${className} text-[#f4a64c]`} />;
    case 'sword':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d9e4ec]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19.5 4.5 9 15" />
          <path d="m14.5 4.5 5 0 0 5" />
          <path d="m6.5 12.5 5 5" />
          <path d="m4.5 19.5 3-3" />
        </svg>
      );
    case 'axe':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#e5a93c]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 19 16 8" />
          <path
            d="M12.5 5.5c2.8-1 5.8.2 6.8 3-.7 2.1-2.5 3.6-4.7 3.9L12.5 5.5Z"
            fill="currentColor"
            fillOpacity="0.22"
          />
          <path d="M4.5 19.5 7 17" />
        </svg>
      );
    case 'bow':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#8fd49c]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 18C13.5 18 18 13.5 18 6" />
          <path d="M6 18 18 6" strokeOpacity="0.65" />
          <path d="M9 15 19.5 4.5" />
          <path d="M15.5 4.5h4v4" />
        </svg>
      );
    case 'spear':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d4dce2]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4.5 19.5 17 7" />
          <path
            d="m14.5 5 4.5-.5-.5 4.5-2.5 1-2.5-2.5 1-2.5Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
        </svg>
      );
    case 'crossbow':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#e0b872]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14" />
          <path d="M14 5c3.2 2.4 3.2 11.6 0 14" />
          <path d="M10 12 14 5m-4 7 4 7" strokeOpacity="0.55" />
          <path d="M3.5 15 6 12" />
        </svg>
      );
    case 'knife':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#cfdbe3]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5.5 18.5 10 14" />
          <path
            d="m10 14 7.5-7.5c.8 1.8.4 4.2-1.2 5.8L12 16.5 10 14Z"
            fill="currentColor"
            fillOpacity="0.22"
          />
        </svg>
      );
    case 'wood':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#c8965c]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect
            x="4"
            y="8"
            width="16"
            height="8"
            rx="3"
            fill="currentColor"
            fillOpacity="0.2"
          />
          <circle cx="7.5" cy="12" r="1.5" />
          <path d="M11 10.5h6M12 13.5h5" />
        </svg>
      );
    case 'stone':
    case 'ore':
    case 'coal':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} ${
            icon === 'ore'
              ? 'text-[#d98e57]'
              : icon === 'coal'
                ? 'text-[#8c96a3]'
                : 'text-[#aeb7b0]'
          }`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polygon points="7,6 15,5 20,11 17,18 8,19 4,13" />
          <path d="M9 11h5m-3 3 3-2" />
        </svg>
      );
    case 'fiber':
      return <Wheat className={`${className} text-[#a9cf6e]`} />;
    case 'hide':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#c98f5b]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 5c2 1.2 8 1.2 10 0l2 3-1.5 3.5L19 16l-3 3c-2-1-6-1-8 0l-3-3 1.5-4.5L5 8l2-3Z" />
        </svg>
      );
    case 'meat':
    case 'cooked_meat':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} ${icon === 'cooked_meat' ? 'text-[#d97e48]' : 'text-[#e3736b]'}`}
          fill="currentColor"
          fillOpacity="0.26"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <path d="M16 5c2.8 0 4.5 2.2 4.5 4.8 0 4.2-4.2 8.7-9.7 8.7-3 0-5.3-1.7-5.3-4.3 0-4.4 5.5-9.2 10.5-9.2Z" />
          <circle cx="15" cy="9.5" r="1.4" />
        </svg>
      );
    case 'arrow':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d9c18c]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 19 19 5" />
          <path d="M14 5h5v5" />
          <path d="M5 15v4h4" />
        </svg>
      );
    case 'mushroom':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#e58462]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 13a7 7 0 0 1 14 0H5Z" />
          <path d="M10 13v5a2 2 0 0 0 4 0v-5" />
        </svg>
      );
    case 'berries':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#b975e8]`}
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="9.5" cy="14" r="3" />
          <circle cx="15" cy="13.5" r="2.8" />
          <circle cx="12" cy="10" r="2.6" />
          <path d="M12 7.5 14 4.5" />
        </svg>
      );
    case 'flower':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#f3cf58]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="9" r="2.2" />
          <circle cx="12" cy="5.5" r="1.8" />
          <circle cx="15.3" cy="8.5" r="1.8" />
          <circle cx="8.7" cy="8.5" r="1.8" />
          <path d="M12 11.2V20" />
        </svg>
      );
    case 'sand':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#e8c67e]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 17c2.5-3.5 5.2-6 8-6s5.5 2.5 8 6H4Z" />
          <path d="M7.5 14.5h2M13 13.5h2" />
        </svg>
      );
    case 'cactus':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#68c77a]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 4v16M8 9v3a2 2 0 0 0 2 2h2M16 8v4a2 2 0 0 1-2 2h-2" />
        </svg>
      );
    case 'shell':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#f2be9f]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 14c0-4.5 3.1-8 7-8s7 3.5 7 8c0 2.5-2.5 4.5-7 4.5S5 16.5 5 14Z" />
          <path d="M12 6v12.5M8.5 7.5 11 18M15.5 7.5 13 18" />
        </svg>
      );
    case 'crystal':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#7ad9f5]`}
          fill="currentColor"
          fillOpacity="0.26"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polygon points="12,3 17,9 15,20 9,20 7,9" />
          <path d="M12 3v17M7 9h10" />
        </svg>
      );
    case 'pickaxe':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#9bc6e8]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4.5 19.5 14 10" />
          <path d="M7.5 6.5c4.5-2 8.5-.5 10.5 4.5" />
          <path d="M14 10l4 4" />
        </svg>
      );
    case 'shovel':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#c8a97e]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18.5 5.5 11 13" />
          <path d="M16.5 4.5 19.5 7.5" />
          <path
            d="M9.5 11.5 12.5 14.5 8 19c-1.5.5-3-.8-2.5-2.3l4-5.2Z"
            fill="currentColor"
            fillOpacity="0.24"
          />
        </svg>
      );
    case 'shirt':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#8fd4c0]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8.5 5 5 8l2 3 2-1.2V19h6V9.8l2 1.2 2-3-3.5-3a3 3 0 0 1-7 0Z" />
        </svg>
      );
    case 'pants':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#b99364]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 5h10l1 14h-4l-2-7-2 7H6L7 5Z" />
        </svg>
      );
    case 'gloves':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d69f66]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 11V7a1.5 1.5 0 0 1 3 0v3m0-3.5a1.5 1.5 0 0 1 3 0v3.5m0-3a1.5 1.5 0 0 1 3 0v4.5l1.5-1a1.4 1.4 0 0 1 1.8 2L16 18H8.5L7 13v-2Z" />
        </svg>
      );
    case 'backpack':
      return <Backpack className={`${className} text-[#e2ab62]`} />;
    case 'ingot':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d8dfe6]`}
          fill="currentColor"
          fillOpacity="0.28"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polygon points="6,10 15,7 19,11 10,16 5,13" />
          <path d="M5 13v3l5 3 9-5v-3" />
        </svg>
      );
    case 'plank':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d4a167]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="6.5" width="16" height="4.5" rx="1" />
          <rect x="4" y="13" width="16" height="4.5" rx="1" />
        </svg>
      );
    case 'gravel':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#9da8a2]`}
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <circle cx="8" cy="14" r="3" />
          <circle cx="14.5" cy="15" r="2.6" />
          <circle cx="12" cy="9.5" r="2.4" />
        </svg>
      );
    case 'station':
      return <Hammer className={`${className} text-[#e5a93c]`} />;
    case 'cloth':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#e8dec3]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 6h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6Z" />
          <path d="M6 10h12M6 14h12" strokeOpacity="0.6" />
        </svg>
      );
    case 'club':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#bfa586]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m5.5 18.5 5.5-5.5" />
          <path d="m10 14 5-7.5c1.5-1.5 4 .8 2.5 2.5L11.5 15 10 14Z" />
        </svg>
      );
    case 'seed':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#c8df76]`}
          fill="currentColor"
          fillOpacity="0.26"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 5c3 2.5 4.5 5.5 4.5 8.5a4.5 4.5 0 1 1-9 0C7.5 10.5 9 7.5 12 5Z" />
          <path d="M12 8v9" strokeOpacity="0.7" />
        </svg>
      );
    case 'corn':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#f3ca4d]`}
          fill="currentColor"
          fillOpacity="0.28"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <ellipse cx="12" cy="11" rx="3.4" ry="6.2" />
          <path
            d="M8.5 14c-1.8 1.5-2.3 3.5-1 5 1.8.2 3.5-.6 4.5-2m3.5-3c1.8 1.5 2.3 3.5 1 5-1.8.2-3.5-.6-4.5-2"
            className="text-[#69c26b]"
          />
        </svg>
      );
    case 'carrot':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#f08b36]`}
          fill="currentColor"
          fillOpacity="0.28"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 18 5.2-10c1.4-2.2 4.6-2.2 6 0 .8 1.2.4 2.8-.6 4L6 18Z" />
          <path
            d="M14.5 6.5 16 4m1.5 4L20 6.5"
            className="text-[#69c26b]"
          />
        </svg>
      );
    case 'potato':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#cfa874]`}
          fill="currentColor"
          fillOpacity="0.28"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6.5 13c0-3.8 3.2-6.8 6.8-6.8 2.8 0 5.2 2 5.2 5 0 4.2-3.6 7-7.8 7-2.6 0-4.2-2.2-4.2-5.2Z" />
          <circle cx="10.5" cy="11" r="0.8" />
          <circle cx="14.5" cy="13.5" r="0.8" />
        </svg>
      );
    case 'tomato':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#ea5a4f]`}
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="13.5" r="6" />
          <path
            d="M12 7.5c-1.5-2-3.2-2-4.5-1.2M12 7.5c1.5-2 3.2-2 4.5-1.2M12 5v2.5"
            className="text-[#69c26b]"
          />
        </svg>
      );
    case 'egg':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#f5ecd9]`}
          fill="currentColor"
          fillOpacity="0.28"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <path d="M12 4.5c3.5 0 6 5.5 6 9.5a6 6 0 1 1-12 0c0-4 2.5-9.5 6-9.5Z" />
        </svg>
      );
    case 'milk':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#e8f4fa]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 4h6l.8 3.5L17 10v9a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19v-9l1.2-2.5L9 4Z" />
          <path d="M7.5 12h9" />
        </svg>
      );
    case 'cheese':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#f3ca52]`}
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 11.5 17.5 6.5c1.6 1.5 2.5 3.3 2.5 5v6.5H4v-6.5Z" />
          <circle cx="10" cy="14.5" r="1.2" />
          <circle cx="15" cy="13.5" r="1" />
        </svg>
      );
    case 'watering_can':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#64c5eb]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 11h9v7.5a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 7 18.5V11Z" />
          <path d="M7 13 3.5 9.5m12.5 1.5c2.2 0 3.5 1.3 3.5 3.2S18.2 17 16 17" />
          <path d="M9 11V8.5a2.5 2.5 0 0 1 5 0V11" />
        </svg>
      );
    case 'hoe':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#c8a97e]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 19 16 8" />
          <path d="M13.5 5.5 19 8l-2 3.5" />
        </svg>
      );
    case 'rope_lead':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d8b77e]`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="9" r="3.5" />
          <path d="M11 10.5c3 1 5.5 3.8 5.5 6.5a2.5 2.5 0 0 1-5 0c0-1.6 1.5-2.5 3.5-2.5h4" />
        </svg>
      );
    case 'saddle':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#c8824c]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12c2-3.5 4.2-4.5 7-4.5s5 1 7 4.5l-2 5.5h-3l-2-2.2-2 2.2H7L5 12Z" />
          <path d="M9 13.5v4m6-4v4" />
        </svg>
      );
    case 'saddlebags':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#c9955e]`}
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="9" width="6.5" height="9" rx="1.5" />
          <rect x="13.5" y="9" width="6.5" height="9" rx="1.5" />
          <path d="M10.5 11.5h3M5.5 12.5h3.5M15 12.5h3.5" />
        </svg>
      );
    case 'cart':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#d6a364]`}
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="6" y="7" width="12" height="7" rx="1" />
          <path d="M6 12.5H2.8M10 7v7M14 7v7" />
          <circle cx="9.5" cy="17" r="2.3" />
          <circle cx="16.5" cy="17" r="2.3" />
        </svg>
      );
    case 'nametag':
      return (
        <svg
          viewBox="0 0 24 24"
          className={`${className} text-[#e5a93c]`}
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5.5 7.5A2.5 2.5 0 0 1 8 5h4.2c.6 0 1.2.25 1.6.7l5.3 5.3a2 2 0 0 1 0 2.8l-4.9 4.9a2 2 0 0 1-2.8 0L6.1 13.4A2 2 0 0 1 5.5 12V7.5Z" />
          <circle cx="9.2" cy="9.2" r="1.2" fill="currentColor" />
          <path d="M3.5 4.5 7.5 8.5" strokeWidth="1.5" />
          <path d="m11.5 14.5 3-3" strokeOpacity="0.85" />
        </svg>
      );
    default:
      return <Backpack className={`${className} text-[#d6e3d8]`} />;
  }
}

export interface ModAwareItemIconProps {
  icon?: ItemIconKey;
  itemId?: string;
  className?: string;
  fallback?: React.ReactNode;
}

export const ModAwareItemIcon: React.FC<ModAwareItemIconProps> = ({
  icon,
  itemId,
  className = 'w-5 h-5',
  fallback,
}) => {
  const itemDef = !icon && itemId ? sharedItemManager.getItem(itemId) : undefined;
  const resolvedIcon: ItemIconKey = icon ?? itemDef?.icon ?? 'journal';

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }
  return <>{renderItemIcon(resolvedIcon, className)}</>;
};
