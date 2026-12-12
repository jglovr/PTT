import * as THREE from 'three';

export const FONT_FAMILY = "'Canva Sans', 'Figtree', system-ui, -apple-system, sans-serif";

export const PHRASES = [
  {
    id: 'purple-team',
    label: 'Purple Team',
    lines: ['Purple', 'Team'],
    fontSize: 310,
    lineHeight: 0.812,
    weight: 500,
    letterSpacing: -0.02,
  },
  {
    id: 'coming-soon',
    label: 'Coming Soon',
    lines: ['Coming', 'Soon'],
    fontSize: 285,
    lineHeight: 0.812,
    weight: 500,
    letterSpacing: -0.02,
  },
  {
    id: 'good-to-watch',
    label: 'Good To Watch',
    lines: ['Good To', 'Watch'],
    fontSize: 270,
    lineHeight: 0.821,
    weight: 500,
    letterSpacing: -0.02,
  },
];

function drawTrackedText(ctx, text, x, y, letterSpacingPx, mode = 'fill') {
  if (!letterSpacingPx) {
    if (mode === 'stroke') ctx.strokeText(text, x, y);
    else ctx.fillText(text, x, y);
    return;
  }

  const chars = Array.from(text);
  const widths = chars.map((c) => ctx.measureText(c).width);
  const totalWidth =
    widths.reduce((sum, w) => sum + w, 0) + letterSpacingPx * Math.max(0, chars.length - 1);

  let cursorX = x - totalWidth * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const cx = cursorX + widths[i] * 0.5;
    if (mode === 'stroke') ctx.strokeText(chars[i], cx, y);
    else ctx.fillText(chars[i], cx, y);
    cursorX += widths[i] + letterSpacingPx;
  }
}

function makeCanvasTexture(canvas, repeat = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp fill and holographic outline textures for a hero phrase.
 */
export function createPhraseTextures(phrase) {
  const width = 2048;
  const height = 1024;

  // 1. Crisp white fill texture (matches Canva Sans clean look from reference)
  const fillCanvas = document.createElement('canvas');
  fillCanvas.width = width;
  fillCanvas.height = height;
  const fctx = fillCanvas.getContext('2d');
  fctx.clearRect(0, 0, width, height);
  fctx.font = `${phrase.weight} ${phrase.fontSize}px ${FONT_FAMILY}`;
  fctx.textAlign = 'center';
  fctx.textBaseline = 'middle';
  fctx.fillStyle = '#ffffff';

  const lineStep = phrase.fontSize * phrase.lineHeight;
  const startY = height * 0.5 - ((phrase.lines.length - 1) * lineStep) * 0.5;
  const spacingPx = phrase.fontSize * phrase.letterSpacing;

  let maxLineW = 0;
  phrase.lines.forEach((line, idx) => {
    const measured =
      fctx.measureText(line).width + spacingPx * Math.max(0, line.length - 1);
    if (measured > maxLineW) maxLineW = measured;
    drawTrackedText(fctx, line, width * 0.5, startY + idx * lineStep, spacingPx, 'fill');
  });

  const totalTextH = phrase.lines.length * lineStep;

  // 2. Crisp outline wireframe texture for stylized kinetic echo layer
  const outlineCanvas = document.createElement('canvas');
  outlineCanvas.width = width;
  outlineCanvas.height = height;
  const octx = outlineCanvas.getContext('2d');
  octx.clearRect(0, 0, width, height);
  octx.font = `${phrase.weight} ${phrase.fontSize}px ${FONT_FAMILY}`;
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.strokeStyle = '#ffffff';
  octx.lineWidth = 5;
  octx.lineJoin = 'round';

  phrase.lines.forEach((line, idx) => {
    drawTrackedText(octx, line, width * 0.5, startY + idx * lineStep, spacingPx, 'stroke');
  });

  return {
    fill: makeCanvasTexture(fillCanvas),
    outline: makeCanvasTexture(outlineCanvas),
    // Normalized half-extents of actual glyph ink inside the plane (for exact DVD edge collisions)
    normHalfW: Math.min(0.49, (maxLineW * 0.5) / width + 0.012),
    normHalfH: Math.min(0.49, (totalTextH * 0.44) / height + 0.015),
  };
}

/**
 * Generates the signature staggered brick-offset repeating tile wall texture
 * inspired directly by the user's reference banner, weaving in all four phrases.
 */
export function createStaggeredPatternTexture() {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cols = 4;
  const rows = 6;
  const cellW = size / cols;
  const cellH = size / rows;

  const tileEntries = [
    ['Purple', 'Team'],
    ['Purple', 'Team'],
    ['Cool'],
    ['Purple', 'Team'],
    ['Coming', 'Soon'],
    ['Purple', 'Team'],
    ['Good To', 'Watch'],
    ['Purple', 'Team'],
  ];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let row = 0; row < rows; row++) {
    const xOffset = row % 2 === 1 ? cellW * 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const cx = col * cellW + cellW * 0.5 + xOffset;
      const cy = row * cellH + cellH * 0.5;

      // Wrap-safe index so tile edges match seamlessly
      const wrappedCol = ((col % cols) + cols) % cols;
      const entry = tileEntries[(row * 2 + wrappedCol) % tileEntries.length];

      const isSingle = entry.length === 1;
      const fontSize = isSingle ? 92 : 76;
      const lineGap = fontSize * 0.98;
      const baseY = cy - ((entry.length - 1) * lineGap) * 0.5;

      ctx.font = `500 ${fontSize}px ${FONT_FAMILY}`;

      // Signature hard dark-violet drop shadow (echoing reference images)
      ctx.fillStyle = 'rgba(20, 4, 58, 0.88)';
      entry.forEach((line, i) => {
        ctx.fillText(line, cx + 6, baseY + i * lineGap + 6);
      });

      // Crisp white Canva Sans foreground
      ctx.fillStyle = '#ffffff';
      entry.forEach((line, i) => {
        ctx.fillText(line, cx, baseY + i * lineGap);
      });
    }
  }

  return makeCanvasTexture(canvas, true);
}

/**
 * Generates a high-DPI kinetic marquee ribbon texture for 3D orbiting rings.
 */
export function createRibbonTexture() {
  const height = 160;
  const ribbonText = 'PURPLE TEAM   •   COOL   •   COMING SOON   •   GOOD TO WATCH   •   ';

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  mctx.font = `600 54px ${FONT_FAMILY}`;
  const exactWidth = Math.ceil(mctx.measureText(ribbonText).width);

  const canvas = document.createElement('canvas');
  canvas.width = exactWidth;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, exactWidth, height);

  // Subtle top & bottom hairline rails
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(0, 18, exactWidth, 2);
  ctx.fillRect(0, height - 20, exactWidth, 2);

  ctx.font = `600 54px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = 'rgba(22, 4, 62, 0.72)';
  ctx.fillText(ribbonText, 4, height * 0.5 + 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(ribbonText, 0, height * 0.5);

  return makeCanvasTexture(canvas, true);
}
