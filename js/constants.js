// Constants, Color Families, Paper Sizes/Layouts/Types, 2D Monochrome Silhouettes, and Sample Data

export const STORAGE_KEY = 'ink_ledger_v1';
export const BACKUP_VERSION = 7;
export const COOLDOWN_DAYS = 30;
export const COOLDOWN_MS = COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export const COLOR_FAMILIES = [
  { id: 'blue-black', dot: '#283A4E' },
  { id: 'blue',       dot: '#3D6A96' },
  { id: 'green',      dot: '#3B6353' },
  { id: 'red',        dot: '#9A4850' },
  { id: 'purple',     dot: '#5F466B' },
  { id: 'brown',      dot: '#7B533E' },
  { id: 'yellow',     dot: '#B38C40' },
  { id: 'black',      dot: '#343330' },
  { id: 'other',      dot: '#7D7870' }
];

export const DEFAULT_INK_COLORS = COLOR_FAMILIES.map((f) => ({
  id: f.id,
  name: null,
  hex: f.dot
}));

export const INK_TRAITS = ['sheen_chroma', 'waterproof'];
export const DEFAULT_INK_TRAITS = INK_TRAITS.map((id) => ({ id, name: null }));

export const ACHIEVEMENT_DIFFICULTIES = ['easy', 'normal', 'long'];

export const ACHIEVEMENT_METRICS = [
  'ink_ml',
  'paper_sheets',
  'finished_inks',
  'finished_papers',
  'extinguished'
];

export const PAPER_SIZES = ['A4', 'A5', 'A6', 'A7', 'B5', 'B6', 'postcard', 'custom'];
export const PAPER_LAYOUTS = ['lined', 'grid', 'blank', 'patterned'];
export const PAPER_TYPES = ['daily', 'specialty'];

export const DEFAULT_PAPER_LAYOUTS = PAPER_LAYOUTS.map((id) => ({ id, name: null }));
export const DEFAULT_PAPER_MATERIALS = PAPER_TYPES.map((id) => ({ id, name: null }));
export const DEFAULT_PAPER_SIZES = PAPER_SIZES.map((id) => ({ id, name: null }));

// 2D Flat Monochrome SVG Silhouettes (minimalist black-and-white stationery ledger aesthetic)
export const ICONS = {
  // Flat 2D silhouette of a fountain pen nib
  nib: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path fill-rule="evenodd" clip-rule="evenodd" d="M12 2.2L6.2 13.6l3.1 2.9V21h5.4v-4.5l3.1-2.9L12 2.2zm-.65 3.1v6.4a1.65 1.65 0 1 0 1.3 0V5.3h-1.3z"/>
  </svg>`,

  // Flat 2D silhouette of an ink bottle
  bottle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <path d="M9 3h6v3H9z"/>
    <path d="M10 6v2.2L6 11v9.5h12V11l-4-2.8V6"/>
    <path d="M6.5 14.5h11"/>
  </svg>`,

  // Flat 2D silhouette of a tear-off writing pad / stacked paper sheets
  paper: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <path d="M5.5 3.5h11v15.5h-11z"/>
    <path d="M5.5 6.8h11"/>
    <path d="M8.5 10.5h5M8.5 14h5"/>
    <path d="M18.5 6.5v14h-10"/>
  </svg>`,

  // Flat 2D silhouette of an hourglass (30-day hold timer)
  hourglass: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <path d="M6 3h12M6 21h12"/>
    <path d="M7.5 3v4.2L12 12l4.5-4.8V3"/>
    <path d="M7.5 21v-4.2L12 12l4.5 4.8V21"/>
  </svg>`,

  // Flat 2D silhouette of a ribbon seal / milestone stamp (Achievements tab)
  medal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <circle cx="12" cy="9.5" r="5.5"/>
    <path d="M9.5 14.5L8 21l4-2.2L16 21l-1.5-6.5"/>
    <path d="M9.8 9.5l1.5 1.5 3-3"/>
  </svg>`,

  // Flat 2D silhouette of an archive box (JSON data backup)
  archive: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <path d="M3.5 4.5h17v4h-17z"/>
    <path d="M5 8.5v11h14v-11"/>
    <path d="M9.5 13h5"/>
  </svg>`,

  // Flat 2D silhouette of an ink drop
  drop: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 3.2C9.1 7.3 6.5 10.6 6.5 14a5.5 5.5 0 0 0 11 0c0-3.4-2.6-6.7-5.5-10.8z"/>
  </svg>`,

  // Flat 2D silhouette of a seal stamp (for milestone badges)
  seal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16"/>
    <path d="M8.5 12.2l2.3 2.3 4.8-5"/>
  </svg>`,

  // Flat 2D silhouette of calendar / monthly rhythm
  calendar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15"/>
    <path d="M3.5 9.5h17M8 3v3.5M16 3v3.5"/>
    <path d="M8 14h2.5M13.5 14H16"/>
  </svg>`,

  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true">
    <path d="M12 5v14M5 12h14"/>
  </svg>`,

  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18"/>
  </svg>`,

  image: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <rect x="3.5" y="4.5" width="17" height="15"/>
    <circle cx="9" cy="9.5" r="1.4" fill="currentColor" stroke="none"/>
    <path d="M4.5 17.5l4.8-4.8 3.2 3.2 3-3 4 4.6"/>
  </svg>`,

  lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true">
    <rect x="5" y="11" width="14" height="9.5"/>
    <path d="M8.5 11V7.8a3.5 3.5 0 0 1 7 0V11"/>
  </svg>`,

  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true">
    <path d="M12 4v11.5M7.5 11.5L12 16l4.5-4.5M4.5 19.5h15"/>
  </svg>`,

  upload: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true">
    <path d="M12 16V4.5M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"/>
  </svg>`,

  sliders: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true">
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8"/>
    <circle cx="16" cy="7" r="2"/>
    <circle cx="10" cy="17" r="2"/>
  </svg>`
};

export function createSampleData() {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  return {
    inks: [
      {
        id: 'sample-ink-1',
        brand: 'Pilot 色彩雫',
        name: '月夜 Tsuki-yo',
        family: 'blue-black',
        traits: ['sheen_chroma'],
        hex: '#22495A',
        capacityMl: 50,
        remainingMl: 36,
        remainingPct: 72,
        isInked: true,
        note: '巴川紙上會有微紅 Sheen，搭配 M 尖寫感極佳。',
        createdAt: now - 90 * day,
        updatedAt: now - 2 * day
      },
      {
        id: 'sample-ink-2',
        brand: 'Sailor 四季織',
        name: '山鳥 Yamadori',
        family: 'blue-black',
        hex: '#1F535C',
        capacityMl: 20,
        remainingMl: 17,
        remainingPct: 85,
        isInked: false,
        note: '偏綠調的深孔雀藍，流動性高。',
        createdAt: now - 60 * day,
        updatedAt: now - 10 * day
      },
      {
        id: 'sample-ink-3',
        brand: 'J. Herbin',
        name: '長春藤綠 Lierre Sauvage',
        family: 'green',
        hex: '#315C41',
        capacityMl: 30,
        remainingMl: 13.5,
        remainingPct: 45,
        isInked: true,
        note: '沉穩耐看的森林綠，適合日常筆記。',
        createdAt: now - 120 * day,
        updatedAt: now - 5 * day
      },
      {
        id: 'sample-ink-4',
        brand: 'Taccia 浮世繪',
        name: '寫樂紅 Sharaku Aka',
        family: 'red',
        hex: '#8C3B3A',
        capacityMl: 40,
        remainingMl: 36,
        remainingPct: 90,
        isInked: false,
        note: '低飽和復古磚紅，適合批註與節氣抄寫。',
        createdAt: now - 40 * day,
        updatedAt: now - 40 * day
      }
    ],
    pens: [
      {
        id: 'sample-pen-1',
        brand: 'Pilot',
        name: 'Custom 823 琥珀',
        nib: 'M',
        fillCapacityMl: 1.5,
        currentInkId: 'sample-ink-1',
        note: '負壓上墨，儲墨量高，適合長篇書寫。',
        lastInkedAt: now - 2 * day,
        createdAt: now - 100 * day,
        updatedAt: now - 2 * day
      },
      {
        id: 'sample-pen-2',
        brand: 'Sailor',
        name: 'Pro Gear Slim 四季織',
        nib: 'MF',
        fillCapacityMl: 0.6,
        currentInkId: 'sample-ink-3',
        note: '吸墨器上墨，寫感帶微阻尼。',
        lastInkedAt: now - 5 * day,
        createdAt: now - 80 * day,
        updatedAt: now - 5 * day
      },
      {
        id: 'sample-pen-3',
        brand: 'Lamy',
        name: 'Safari 霧黑',
        nib: 'F',
        fillCapacityMl: 0.8,
        currentInkId: null,
        note: 'Z28 吸墨器，日常隨身備用。',
        lastInkedAt: null,
        createdAt: now - 150 * day,
        updatedAt: now - 30 * day
      }
    ],
    inkingLogs: [
      {
        id: 'sample-log-1',
        inkId: 'sample-ink-1',
        penId: 'sample-pen-1',
        penLabel: 'Pilot Custom 823 琥珀 (M)',
        inkLabel: 'Pilot 色彩雫 · 月夜 Tsuki-yo',
        inkHex: '#22495A',
        amountMl: 1.5,
        deducted: true,
        timestamp: now - 2 * day
      },
      {
        id: 'sample-log-2',
        inkId: 'sample-ink-3',
        penId: 'sample-pen-2',
        penLabel: 'Sailor Pro Gear Slim 四季織 (MF)',
        inkLabel: 'J. Herbin · 長春藤綠 Lierre Sauvage',
        inkHex: '#315C41',
        amountMl: 0.6,
        deducted: true,
        timestamp: now - 5 * day
      }
    ],
    papers: [
      {
        id: 'sample-paper-1',
        name: '橫線拍紙本',
        size: 'A5',
        customSize: '',
        layout: 'lined',
        paperType: 'daily',
        totalSheets: 50,
        remainingSheets: 38,
        createdAt: now - 35 * day,
        updatedAt: now - 1 * day
      },
      {
        id: 'sample-paper-2',
        name: '5mm 方格筆記本',
        size: 'B6',
        customSize: '',
        layout: 'grid',
        paperType: 'daily',
        totalSheets: 80,
        remainingSheets: 64,
        createdAt: now - 50 * day,
        updatedAt: now - 3 * day
      },
      {
        id: 'sample-paper-3',
        name: '巴川紙便簽本',
        size: 'postcard',
        customSize: '',
        layout: 'blank',
        paperType: 'specialty',
        totalSheets: 50,
        remainingSheets: 42,
        createdAt: now - 20 * day,
        updatedAt: now - 4 * day
      }
    ],
    wishlist: [
      {
        id: 'sample-wish-1',
        brand: 'Sailor 寫樂',
        name: '蒼墨 Souboku',
        family: 'blue-black',
        traits: ['waterproof'],
        hex: '#284C5E',
        note: '防水顏料墨水，先留待 30 天後再決定。',
        createdAt: now - 8 * day,
        cooldownEndsAt: now + 22 * day
      },
      {
        id: 'sample-wish-2',
        brand: 'Diamine',
        name: 'Oxblood',
        family: 'red',
        hex: '#6B2428',
        note: '深暗酒紅，已滿 30 天暫緩期。',
        createdAt: now - 32 * day,
        cooldownEndsAt: now - 2 * day
      }
    ],
    consumptionLogs: [
      {
        id: 'sample-clog-1',
        timestamp: new Date(now - 1 * day).toISOString(),
        category: 'paper',
        itemId: 'sample-paper-1',
        itemName: '橫線拍紙本',
        delta: 3,
        meta: { size: 'A5', customSize: '', layout: 'lined', paperType: 'daily' }
      },
      {
        id: 'sample-clog-2',
        timestamp: new Date(now - 2 * day).toISOString(),
        category: 'ink',
        itemId: 'sample-ink-1',
        itemName: 'Pilot 色彩雫 · 月夜 Tsuki-yo',
        delta: 1.5,
        meta: { pen: 'Pilot Custom 823 琥珀 (M)', hex: '#22495A', family: 'blue-black' }
      },
      {
        id: 'sample-clog-3',
        timestamp: new Date(now - 4 * day).toISOString(),
        category: 'paper',
        itemId: 'sample-paper-3',
        itemName: '巴川紙便簽本',
        delta: 2,
        meta: { size: 'postcard', customSize: '', layout: 'blank', paperType: 'specialty' }
      },
      {
        id: 'sample-clog-4',
        timestamp: new Date(now - 5 * day).toISOString(),
        category: 'ink',
        itemId: 'sample-ink-3',
        itemName: 'J. Herbin · 長春藤綠 Lierre Sauvage',
        delta: 0.6,
        meta: { pen: 'Sailor Pro Gear Slim 四季織 (MF)', hex: '#315C41', family: 'green' }
      },
      {
        id: 'sample-clog-5',
        timestamp: new Date(now - 14 * day).toISOString(),
        category: 'ink',
        itemId: 'sample-arch-ink-1',
        itemName: 'Sailor 寫樂 · 極黑 Kiwaguro',
        delta: 1.5,
        meta: { pen: 'Pilot Custom 823 琥珀 (M)', hex: '#232528', family: 'black' }
      },
      {
        id: 'sample-clog-6',
        timestamp: new Date(now - 18 * day).toISOString(),
        category: 'paper',
        itemId: 'sample-arch-paper-1',
        itemName: 'MD Paper 空白便簽本',
        delta: 5,
        meta: { size: 'A6', customSize: '', layout: 'blank', paperType: 'daily' }
      }
    ],
    archivedItems: [
      {
        id: 'sample-arch-ink-1',
        category: 'ink',
        brand: 'Sailor 寫樂',
        name: '極黑 Kiwaguro',
        family: 'black',
        traits: ['waterproof'],
        hex: '#232528',
        capacityMl: 50,
        archivedAt: new Date(now - 12 * day).toISOString()
      },
      {
        id: 'sample-arch-paper-1',
        category: 'paper',
        name: 'MD Paper 空白便簽本',
        size: 'A6',
        customSize: '',
        layout: 'blank',
        paperType: 'daily',
        totalSheets: 50,
        archivedAt: new Date(now - 16 * day).toISOString()
      }
    ],
    digestAck: {},
    stats: {
      extinguishedCount: 3
    }
  };
}
