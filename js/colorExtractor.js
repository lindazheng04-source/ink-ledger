// Client-side Dominant Ink Color Extractor (Paper-aware Canvas Histogram + Clustering)
import { t } from './i18n.js';

export function normalizeHex(input) {
  if (typeof input !== 'string') return null;
  let cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    cleaned = cleaned.split('').map((c) => c + c).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  return `#${cleaned.toUpperCase()}`;
}

export function hexToRgb(hex) {
  const norm = normalizeHex(hex);
  if (!norm) return { r: 47, g: 62, b: 78 };
  const intVal = parseInt(norm.slice(1), 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255
  };
}

export function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s, l };
}

/**
 * Automatically maps a Hex color to one of the 8 fountain pen ink color families.
 */
export function suggestColorFamily(hex) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);

  // Near-achromatic blacks and grays
  if (s < 0.13 || l < 0.10) {
    // Very dark cool navy should still be blue-black if it has visible blue tint
    if (s >= 0.08 && h >= 185 && h <= 245 && l >= 0.07) {
      return 'blue-black';
    }
    return 'black';
  }

  // Blue-black: deep/muted blues and dark blue-teals
  if (h >= 182 && h <= 242 && (l < 0.34 || (l < 0.44 && s < 0.52))) {
    return 'blue-black';
  }

  // Pure / bright / medium blues
  if (h > 185 && h <= 252) {
    return 'blue';
  }

  // Greens & teals
  if (h >= 72 && h <= 185) {
    return 'green';
  }

  // Yellows & golds (low lightness warm hues become brown)
  if (h >= 40 && h < 72) {
    return l < 0.38 ? 'brown' : 'yellow';
  }

  // Oranges & browns
  if (h >= 14 && h < 40) {
    return 'brown';
  }

  // Purples & violets
  if (h > 252 && h <= 318) {
    return 'purple';
  }

  // Deep dark reddish-brown
  if ((h < 14 || h >= 345) && l < 0.24 && s < 0.45) {
    return 'brown';
  }

  // Reds, crimsons, pinks, corals, burgundies
  return 'red';
}

/**
 * Redmean perceptual RGB color distance (0 to ~765).
 */
export function colorDistance(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
    4 * dg * dg +
    (2 + (255 - rMean) / 256) * db * db
  );
}

export function getSimilarityLabel(distance) {
  if (distance < 65) return '色調極為接近';
  if (distance < 120) return '色調相近';
  return '';
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(t('err.imageRead')));
    };
    img.src = url;
  });
}

function clusterBins(binMap, mergeThreshold = 30) {
  const bins = Array.from(binMap.values())
    .map((b) => ({
      r: b.sumR / b.count,
      g: b.sumG / b.count,
      b: b.sumB / b.count,
      sumR: b.sumR,
      sumG: b.sumG,
      sumB: b.sumB,
      count: b.count
    }))
    .sort((a, b) => b.count - a.count);

  const clusters = [];
  for (const bin of bins) {
    let matched = null;
    for (const c of clusters) {
      const dr = bin.r - c.r;
      const dg = bin.g - c.g;
      const db = bin.b - c.b;
      if (Math.sqrt(dr * dr + dg * dg + db * db) < mergeThreshold) {
        matched = c;
        break;
      }
    }
    if (matched) {
      matched.sumR += bin.sumR;
      matched.sumG += bin.sumG;
      matched.sumB += bin.sumB;
      matched.count += bin.count;
      matched.r = matched.sumR / matched.count;
      matched.g = matched.sumG / matched.count;
      matched.b = matched.sumB / matched.count;
    } else {
      clusters.push({ ...bin });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  return clusters;
}

/**
 * Extracts dominant ink color and top palette from an uploaded File.
 * Filters out bright white/cream paper background pixels unless the entire image is pale.
 */
export async function extractColorsFromFile(file, previewCanvas = null) {
  const img = await loadImageFromFile(file);

  // Draw crisp preview if a visible canvas element is supplied
  if (previewCanvas) {
    const maxPrev = 420;
    const scale = Math.min(1, maxPrev / Math.max(img.width, img.height));
    previewCanvas.width = Math.max(1, Math.round(img.width * scale));
    previewCanvas.height = Math.max(1, Math.round(img.height * scale));
    const pCtx = previewCanvas.getContext('2d', { willReadFrequently: true });
    pCtx.drawImage(img, 0, 0, previewCanvas.width, previewCanvas.height);
  }

  // Downsample for fast pixel histogram analysis
  const maxDim = 150;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const offscreen = document.createElement('canvas');
  offscreen.width = w;
  offscreen.height = h;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const { data } = ctx.getImageData(0, 0, w, h);
  const inkBins = new Map();
  const allBins = new Map();

  let totalPixels = 0;
  let inkPixels = 0;

  // Quantize RGB into 16-step bins (0..15) while retaining exact RGB sums
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 200) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    totalPixels++;

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let allEntry = allBins.get(key);
    if (!allEntry) {
      allEntry = { sumR: 0, sumG: 0, sumB: 0, count: 0 };
      allBins.set(key, allEntry);
    }
    allEntry.sumR += r;
    allEntry.sumG += g;
    allEntry.sumB += b;
    allEntry.count++;

    // Detect typical bright white / cream paper background pixels
    const { s, l } = rgbToHsl(r, g, b);
    const isPaperBackground = (l > 0.85 && s < 0.22) || l > 0.93;
    if (!isPaperBackground) {
      inkPixels++;
      let inkEntry = inkBins.get(key);
      if (!inkEntry) {
        inkEntry = { sumR: 0, sumG: 0, sumB: 0, count: 0 };
        inkBins.set(key, inkEntry);
      }
      inkEntry.sumR += r;
      inkEntry.sumG += g;
      inkEntry.sumB += b;
      inkEntry.count++;
    }
  }

  const useInkOnly = totalPixels > 0 && inkPixels / totalPixels >= 0.035;
  const activeBins = useInkOnly ? inkBins : allBins;
  const activeTotal = useInkOnly ? inkPixels : totalPixels;

  const clusters = clusterBins(activeBins, 30);
  if (!clusters.length) {
    throw new Error(t('err.noColorDetected'));
  }

  const topClusters = clusters.slice(0, 5);
  const palette = topClusters.map((c) => ({
    hex: rgbToHex(c.r, c.g, c.b),
    share: Math.max(1, Math.round((c.count / activeTotal) * 100))
  }));

  const dominantHex = palette[0].hex;
  return {
    dominantHex,
    palette,
    suggestedFamily: suggestColorFamily(dominantHex),
    ignoredPaper: useInkOnly && totalPixels > inkPixels
  };
}

/**
 * Samples a single pixel's average 3x3 neighborhood Hex from the preview canvas on click/tap.
 */
export function sampleHexFromCanvas(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = Math.floor(((clientX - rect.left) / rect.width) * canvas.width);
  const y = Math.floor(((clientY - rect.top) / rect.height) * canvas.height);

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const x0 = Math.max(0, x - 1);
  const y0 = Math.max(0, y - 1);
  const sw = Math.min(3, canvas.width - x0);
  const sh = Math.min(3, canvas.height - y0);
  const { data } = ctx.getImageData(x0, y0, sw, sh);

  let r = 0, g = 0, b = 0, count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    count++;
  }
  if (!count) return null;
  const hex = rgbToHex(r / count, g / count, b / count);
  return {
    hex,
    suggestedFamily: suggestColorFamily(hex)
  };
}
