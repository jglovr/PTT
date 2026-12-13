import * as THREE from 'three';

import { PHRASES, FONT_FAMILY, createPhraseTextures } from './textTextures.js';
import { JpegArtifactShader, echoVertexShader, echoFragmentShader } from './shaders.js';
import { startJazzMusic } from './jazzMusic.js';

const FRUSTUM_HEIGHT = 10;
const BASE_PLANE_W = 4.68;
const BASE_PLANE_H = 2.34;
const REPEAT_PLANE_SCALE = 1.4;
const HISTORY_LEN = 90;
const MAX_STAMPS = 360;
const STAMP_LIFETIME = 14.0;

// Slow, buttery 8-second transitions & a full 85 seconds per version (~9m 55s full loop)
const TRANSITION_SEC = 8.0;
const ACTS = [
  { id: 'repeatrand', duration: 85.0, mode: 'repeat' },
  { id: 'dvd', duration: 85.0, mode: 'hero' },
  { id: 'trail', duration: 85.0, mode: 'hero' },
  { id: 'feedback', duration: 85.0, mode: 'hero' },
  { id: 'hybrid-repeat-echo', duration: 85.0, mode: 'repeat' },
  { id: 'hybrid-repeat-feedback', duration: 85.0, mode: 'repeat' },
  { id: 'hybrid-dvd-feedback-trail', duration: 85.0, mode: 'hero' },
];

// Step-and-repeat tile layout constants (used for exact subpixel tile-to-hero alignment)
const TILE_COLS = 4;
const TILE_ROWS = 6;
const REPEAT_ENTRIES = [
  { phraseIdx: 0, lines: ['Purple', 'Team'], fontSize: 82, lineHeight: 0.812 },
  { phraseIdx: 1, lines: ['Coming', 'Soon'], fontSize: 77, lineHeight: 0.812 },
  { phraseIdx: 0, lines: ['Purple', 'Team'], fontSize: 82, lineHeight: 0.812 },
  { phraseIdx: 2, lines: ['Good To', 'Watch'], fontSize: 73, lineHeight: 0.821 },
];

function smoothstep01(x) {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const repeatLayerFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uRepeat;
  uniform vec2 uOffset;
  uniform vec3 uTint;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.004) discard;
    vec2 uv = vUv * uRepeat + uOffset;
    vec4 tex = texture2D(uMap, uv);
    float a = tex.a * uOpacity;
    if (a < 0.008) discard;
    gl_FragColor = vec4(tex.rgb * uTint, a);
  }
`;

const stampFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFade;
  uniform float uGlobalOpacity;

  varying vec2 vUv;

  void main() {
    float eff = uFade * uGlobalOpacity;
    if (eff < 0.004) discard;
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.01) discard;
    vec3 brandPurple = vec3(0.3686, 0.0902, 0.9216);
    float colorKeep = smoothstep(0.0, 0.85, uFade);
    vec3 col = mix(brandPurple, tex.rgb, colorKeep);
    float alpha = tex.a * smoothstep(0.0, 0.45, uFade) * uGlobalOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const feedbackCombineFrag = /* glsl */ `
  uniform sampler2D uPrevFrame;
  uniform sampler2D uStageFrame;
  uniform vec2 uResolution;
  uniform float uZoom;
  uniform float uAngle;
  uniform vec2 uShift;
  uniform float uDecay;
  uniform float uFeedbackMix;

  varying vec2 vUv;

  vec2 transformUv(vec2 uv, float zoom, float angle, vec2 shift) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = uv - 0.5;
    p.x *= aspect;
    float c = cos(angle);
    float s = sin(angle);
    p = mat2(c, -s, s, c) * p;
    p /= zoom;
    p.x /= aspect;
    return p + 0.5 + shift;
  }

  vec3 sampleHazy(vec2 uv, vec2 texel) {
    vec2 chromaOff = vec2(texel.x * 1.15, texel.y * 0.45);
    vec2 o1 = texel * 1.65;
    vec2 o2 = texel * 2.85;
    vec3 acc = vec3(0.0);

    vec3 c0 = vec3(
      texture2D(uPrevFrame, uv + chromaOff).r,
      texture2D(uPrevFrame, uv).g,
      texture2D(uPrevFrame, uv - chromaOff).b
    );
    acc += c0 * 0.34;
    acc += texture2D(uPrevFrame, uv + vec2(o1.x, 0.0)).rgb * 0.11;
    acc += texture2D(uPrevFrame, uv - vec2(o1.x, 0.0)).rgb * 0.11;
    acc += texture2D(uPrevFrame, uv + vec2(0.0, o1.y)).rgb * 0.11;
    acc += texture2D(uPrevFrame, uv - vec2(0.0, o1.y)).rgb * 0.11;
    acc += texture2D(uPrevFrame, uv + vec2(o2.x, o2.y)).rgb * 0.055;
    acc += texture2D(uPrevFrame, uv + vec2(-o2.x, o2.y)).rgb * 0.055;
    acc += texture2D(uPrevFrame, uv + vec2(o2.x, -o2.y)).rgb * 0.055;
    acc += texture2D(uPrevFrame, uv + vec2(-o2.x, -o2.y)).rgb * 0.055;
    return acc;
  }

  void main() {
    vec3 brandPurple = vec3(0.3686, 0.0902, 0.9216);
    vec4 stage = texture2D(uStageFrame, vUv);

    if (uFeedbackMix < 0.002) {
      vec3 flatCol = mix(brandPurple, stage.rgb, stage.a);
      gl_FragColor = vec4(flatCol, 1.0);
      return;
    }

    vec2 fbUv = transformUv(vUv, uZoom, uAngle, uShift);
    vec2 texel = 1.0 / max(uResolution, vec2(1.0));
    float inBounds =
      step(0.0, fbUv.x) * step(fbUv.x, 1.0) *
      step(0.0, fbUv.y) * step(fbUv.y, 1.0);

    vec3 prev = mix(brandPurple, sampleHazy(clamp(fbUv, 0.0, 1.0), texel), inBounds);
    // Accelerate feedback decay as feedbackMix drops so old ghosts never linger into the next act
    float effDecay = mix(0.45, uDecay, uFeedbackMix * uFeedbackMix);
    vec3 fbBg = mix(prev, brandPurple, effDecay);

    vec3 outCol = mix(fbBg, stage.rgb, stage.a);
    gl_FragColor = vec4(outCol, 1.0);
  }
`;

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

function createStepAndRepeatTextures() {
  const size = 2048;
  const cellW = size / TILE_COLS;
  const cellH = size / TILE_ROWS;

  function build(kind) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let row = 0; row < TILE_ROWS; row++) {
      const xShift = row % 2 === 1 ? cellW * 0.5 : 0;
      for (let col = -1; col <= TILE_COLS; col++) {
        const cx = col * cellW + cellW * 0.5 + xShift;
        const cy = row * cellH + cellH * 0.5;
        const wrappedCol = ((col % TILE_COLS) + TILE_COLS) % TILE_COLS;
        const entry = REPEAT_ENTRIES[(row + wrappedCol) % REPEAT_ENTRIES.length];

        const fontSize = entry.fontSize;
        const lineStep = fontSize * entry.lineHeight;
        const startY = cy - ((entry.lines.length - 1) * lineStep) * 0.5;
        const spacingPx = fontSize * -0.02;
        ctx.font = `500 ${fontSize}px ${FONT_FAMILY}`;

        if (kind === 'full') {
          ctx.fillStyle = '#1b054f';
          entry.lines.forEach((line, i) => {
            drawTrackedText(ctx, line, cx + 6, startY + i * lineStep + 6, spacingPx, 'fill');
          });
          ctx.fillStyle = '#ffffff';
          entry.lines.forEach((line, i) => {
            drawTrackedText(ctx, line, cx, startY + i * lineStep, spacingPx, 'fill');
          });
        } else if (kind === 'fill') {
          ctx.fillStyle = '#ffffff';
          entry.lines.forEach((line, i) => {
            drawTrackedText(ctx, line, cx, startY + i * lineStep, spacingPx, 'fill');
          });
        } else {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.lineJoin = 'round';
          entry.lines.forEach((line, i) => {
            drawTrackedText(ctx, line, cx, startY + i * lineStep, spacingPx, 'stroke');
          });
        }
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  return {
    full: build('full'),
    fill: build('fill'),
    outline: build('outline'),
  };
}

function createCompositePhraseTexture(phrase) {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  ctx.font = `${phrase.weight} ${phrase.fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lineStep = phrase.fontSize * phrase.lineHeight;
  const startY = height * 0.5 - ((phrase.lines.length - 1) * lineStep) * 0.5;
  const spacingPx = phrase.fontSize * phrase.letterSpacing;

  ctx.fillStyle = '#1b054f';
  phrase.lines.forEach((line, idx) => {
    drawTrackedText(ctx, line, width * 0.5 + 20, startY + idx * lineStep + 20, spacingPx, 'fill');
  });
  ctx.fillStyle = '#ffffff';
  phrase.lines.forEach((line, idx) => {
    drawTrackedText(ctx, line, width * 0.5, startY + idx * lineStep, spacingPx, 'fill');
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Exact scale multiplier so a hero plane matches a step-and-repeat tile's glyph size 1:1.
 */
function getTileMatchScale(phraseIdx, rZoom) {
  const repeatEntry = REPEAT_ENTRIES.find((e) => e.phraseIdx === phraseIdx) || REPEAT_ENTRIES[0];
  const heroPhrase = PHRASES[phraseIdx] || PHRASES[0];
  const repeatFontWorld = (repeatEntry.fontSize / 2048) * (FRUSTUM_HEIGHT / rZoom);
  const heroFontPerUnit = (heroPhrase.fontSize / 1024) * BASE_PLANE_H;
  return repeatFontWorld / heroFontPerUnit;
}

async function init() {
  try {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load('500 96px Figtree'),
      document.fonts.load('600 96px Figtree'),
    ]);
  } catch {
    // Continue gracefully
  }

  const canvas = document.getElementById('visualizer-canvas');
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;
  reducedMotionQuery.addEventListener('change', (e) => {
    reducedMotion = e.matches;
  });

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  // Cap offscreen render targets at 1x CSS pixels (JPEG filter masks subpixel detail anyway)
  // so WebGL stays super light and never starves the Web Audio engine
  const dpr = Math.min(window.devicePixelRatio, 1.5);
  const rtScale = 1.0;
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  function makeTarget(w, h) {
    return new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(w * rtScale)),
      Math.max(1, Math.floor(h * rtScale)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
      }
    );
  }

  let rtStage = makeTarget(window.innerWidth, window.innerHeight);
  let rtFbRead = makeTarget(window.innerWidth, window.innerHeight);
  let rtFbWrite = makeTarget(window.innerWidth, window.innerHeight);

  const brandColor = new THREE.Color('#5e17eb');
  function clearFeedbackBuffers() {
    renderer.setClearColor(brandColor, 1);
    renderer.setRenderTarget(rtFbRead);
    renderer.clear();
    renderer.setRenderTarget(rtFbWrite);
    renderer.clear();
    renderer.setRenderTarget(null);
  }
  clearFeedbackBuffers();

  const initialAspect = window.innerWidth / Math.max(window.innerHeight, 1);
  const stageCamera = new THREE.OrthographicCamera(
    (-FRUSTUM_HEIGHT * initialAspect) / 2,
    (FRUSTUM_HEIGHT * initialAspect) / 2,
    FRUSTUM_HEIGHT / 2,
    -FRUSTUM_HEIGHT / 2,
    0.1,
    20
  );
  stageCamera.position.set(0, 0, 10);

  const stageScene = new THREE.Scene();

  const repeatTextures = createStepAndRepeatTextures();
  const phraseTextures = PHRASES.map((p) => createPhraseTextures(p));
  const compositeTextures = PHRASES.map((p) => createCompositePhraseTexture(p));
  const maxNormHalfW = Math.max(...phraseTextures.map((t) => t.normHalfW));
  const maxNormHalfH = Math.max(...phraseTextures.map((t) => t.normHalfH));

  // --- A. Step-and-Repeat Layers ---
  const repeatEchoConfigs = [
    { kind: 'outline', orderOffset: 0, lag: 0.52, tint: '#ffffff', baseOp: 0.24, isEcho: true },
    { kind: 'fill', orderOffset: 1, lag: 0.34, tint: '#cbb3ff', baseOp: 0.28, isEcho: true },
    { kind: 'fill', orderOffset: 2, lag: 0.17, tint: '#2d0880', baseOp: 0.45, isEcho: true },
    { kind: 'full', orderOffset: 3, lag: 0.0, tint: '#ffffff', baseOp: 1.0, isEcho: false },
  ];

  const repeatGeo = new THREE.PlaneGeometry(1, 1);
  const repeatLayers = repeatEchoConfigs.map((cfg) => {
    const uniforms = {
      uMap: { value: repeatTextures[cfg.kind] },
      uRepeat: { value: new THREE.Vector2(0.65 * REPEAT_PLANE_SCALE * initialAspect, 0.65 * REPEAT_PLANE_SCALE) },
      uOffset: { value: new THREE.Vector2(0, 0) },
      uTint: { value: new THREE.Color(cfg.tint) },
      uOpacity: { value: 0 },
    };
    const mesh = new THREE.Mesh(
      repeatGeo,
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: repeatLayerFrag,
        uniforms,
        transparent: true,
        depthWrite: false,
      })
    );
    mesh.position.z = -4.0;
    stageScene.add(mesh);
    return { mesh, uniforms, cfg };
  });

  // --- B. Pooled Windows-Popup Stamps ---
  const textGeo = new THREE.PlaneGeometry(BASE_PLANE_W, BASE_PLANE_H);
  const stampPool = [];
  for (let i = 0; i < MAX_STAMPS; i++) {
    const uniforms = {
      uMap: { value: compositeTextures[0] },
      uFade: { value: 0 },
      uGlobalOpacity: { value: 1 },
    };
    const mesh = new THREE.Mesh(
      textGeo,
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: stampFrag,
        uniforms,
        transparent: true,
        depthWrite: false,
      })
    );
    mesh.visible = false;
    stageScene.add(mesh);
    stampPool.push({ mesh, uniforms, age: STAMP_LIFETIME + 1, active: false });
  }

  // Dynamic layer stacking: incoming layer ALWAYS renders overtop of outgoing layer!
  let repeatOrderBase = 100;
  let heroOrderBase = 200;
  let stampBaseOrder = 150;
  let stampSeq = 0;

  function applyStackOrder(topMode) {
    if (topMode === 'repeat') {
      heroOrderBase = 100;
      stampBaseOrder = 200;
      repeatOrderBase = 10_000_000;
    } else {
      repeatOrderBase = 100;
      stampBaseOrder = 200;
      heroOrderBase = 10_000_000;
    }

    for (const layer of repeatLayers) {
      layer.mesh.renderOrder = repeatOrderBase + layer.cfg.orderOffset;
    }
    for (const layer of heroLayers) {
      layer.mesh.renderOrder = heroOrderBase + layer.cfg.orderOffset;
    }
  }

  let nextPoolIdx = 0;
  function spawnStamp(x, y, phraseIdx, scale) {
    const slot = stampPool[nextPoolIdx];
    nextPoolIdx = (nextPoolIdx + 1) % MAX_STAMPS;

    const jitterX = (Math.random() - 0.5) * 0.018 * scale;
    const jitterY = (Math.random() - 0.5) * 0.018 * scale;

    slot.uniforms.uMap.value = compositeTextures[phraseIdx];
    slot.uniforms.uFade.value = 1.0;
    slot.mesh.position.set(x + jitterX, y + jitterY, -1.6);
    slot.mesh.scale.setScalar(scale);
    slot.mesh.renderOrder = stampBaseOrder + (++stampSeq);
    slot.mesh.visible = true;
    slot.age = 0;
    slot.active = true;
  }

  // --- C. Isolated Lead Text + Path-Following Echoes ---
  const heroEchoConfigs = [
    { kind: 'outline', orderOffset: 0, trailSec: 0.115, color: '#ffffff', baseOp: 0.09, isLead: false, isShadow: false },
    { kind: 'fill', orderOffset: 1, trailSec: 0.078, color: '#cbb3ff', baseOp: 0.16, isLead: false, isShadow: false },
    { kind: 'fill', orderOffset: 2, trailSec: 0.048, color: '#2d0880', baseOp: 0.34, isLead: false, isShadow: false },
    { kind: 'fill', orderOffset: 3, trailSec: 0.028, color: '#1b054f', baseOp: 0.88, isLead: false, isShadow: true },
    { kind: 'fill', orderOffset: 4, trailSec: 0.0, color: '#ffffff', baseOp: 1.0, isLead: true, isShadow: false },
  ];

  const heroLayers = heroEchoConfigs.map((cfg) => {
    const uniforms = {
      uMap: { value: cfg.kind === 'outline' ? phraseTextures[0].outline : phraseTextures[0].fill },
      uColor: { value: new THREE.Color(cfg.color) },
      uOpacity: { value: 0 },
    };
    const mesh = new THREE.Mesh(
      textGeo,
      new THREE.ShaderMaterial({
        vertexShader: echoVertexShader,
        fragmentShader: echoFragmentShader,
        uniforms,
        transparent: true,
        depthWrite: false,
      })
    );
    mesh.position.z = 0;
    stageScene.add(mesh);
    return { mesh, uniforms, cfg };
  });

  // Start with repeat on top (Act 0 = repeatrand)
  applyStackOrder('repeat');

  // --- D. Feedback Combine & Final 30% 8x8 JPEG Output ---
  const fullCam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10);
  fullCam.position.z = 1;

  const fbCombineScene = new THREE.Scene();
  const fbUniforms = {
    uPrevFrame: { value: rtFbRead.texture },
    uStageFrame: { value: rtStage.texture },
    uResolution: { value: new THREE.Vector2(window.innerWidth * rtScale, window.innerHeight * rtScale) },
    uZoom: { value: 0.958 },
    uAngle: { value: 0.0 },
    uShift: { value: new THREE.Vector2(0, 0) },
    uDecay: { value: 0.022 },
    uFeedbackMix: { value: 0.0 },
  };
  fbCombineScene.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: feedbackCombineFrag,
        uniforms: fbUniforms,
        depthWrite: false,
      })
    )
  );

  const screenScene = new THREE.Scene();
  const screenUniforms = THREE.UniformsUtils.clone(JpegArtifactShader.uniforms);
  screenUniforms.tDiffuse.value = rtFbRead.texture;
  screenUniforms.uResolution.value = new THREE.Vector2(window.innerWidth, window.innerHeight);
  screenScene.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        vertexShader: JpegArtifactShader.vertexShader,
        fragmentShader: JpegArtifactShader.fragmentShader,
        uniforms: screenUniforms,
        depthWrite: false,
      })
    )
  );

  // --- Viewport Resize ---
  let viewWidth = FRUSTUM_HEIGHT * initialAspect;
  let aspect = initialAspect;
  let baseTextScale = 1.0;

  function handleResize() {
    const w = window.innerWidth;
    const h = Math.max(window.innerHeight, 1);
    aspect = w / h;
    viewWidth = FRUSTUM_HEIGHT * aspect;
    baseTextScale = Math.min(1.0, viewWidth / 12.5);

    stageCamera.left = -viewWidth / 2;
    stageCamera.right = viewWidth / 2;
    stageCamera.top = FRUSTUM_HEIGHT / 2;
    stageCamera.bottom = -FRUSTUM_HEIGHT / 2;
    stageCamera.updateProjectionMatrix();

    for (const layer of repeatLayers) {
      layer.mesh.scale.set(viewWidth * REPEAT_PLANE_SCALE, FRUSTUM_HEIGHT * REPEAT_PLANE_SCALE, 1);
    }

    renderer.setSize(w, h);
    const rw = Math.max(1, Math.floor(w * rtScale));
    const rh = Math.max(1, Math.floor(h * rtScale));
    rtStage.setSize(rw, rh);
    rtFbRead.setSize(rw, rh);
    rtFbWrite.setSize(rw, rh);
    clearFeedbackBuffers();

    fbUniforms.uResolution.value.set(rw, rh);
    screenUniforms.uResolution.value.set(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // Start jazz audio AFTER all heavy 2048px textures & WebGL buffers are built (prevents startup stutter)
  startJazzMusic();

  // --- Exact Tile-to-Hero Alignment Math ---
  /**
   * Finds the exact world position & phrase of the step-and-repeat tile closest to (targetX, targetY)
   * given the current repeatOffset and repeatZoom.
   */
  function findClosestRepeatTile(targetX, targetY, rOffset, rZoom) {
    const planeW = viewWidth * REPEAT_PLANE_SCALE;
    const planeH = FRUSTUM_HEIGHT * REPEAT_PLANE_SCALE;
    const repX = rZoom * REPEAT_PLANE_SCALE * aspect;
    const repY = rZoom * REPEAT_PLANE_SCALE;

    // Texture coordinates at (targetX, targetY)
    const targetTexU = (targetX / planeW + 0.5) * repX + rOffset.x;
    const targetTexV = (targetY / planeH + 0.5) * repY + rOffset.y;

    const baseTileU = Math.floor(targetTexU);
    const baseTileV = Math.floor(targetTexV);

    let best = null;
    let bestDistSq = Infinity;

    for (let du = -1; du <= 1; du++) {
      for (let dv = -1; dv <= 1; dv++) {
        for (let row = 0; row < TILE_ROWS; row++) {
          const vLocal = 1.0 - (row + 0.5) / TILE_ROWS;
          const xShift = row % 2 === 1 ? 0.5 : 0.0;
          for (let col = 0; col < TILE_COLS; col++) {
            const uLocal = ((col + 0.5 + xShift) / TILE_COLS) % 1.0;
            const texU = baseTileU + du + uLocal;
            const texV = baseTileV + dv + vLocal;

            const planeU = (texU - rOffset.x) / repX;
            const planeV = (texV - rOffset.y) / repY;
            const wx = (planeU - 0.5) * planeW;
            const wy = (planeV - 0.5) * planeH;

            const dx = wx - targetX;
            const dy = wy - targetY;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDistSq) {
              bestDistSq = d2;
              const entry = REPEAT_ENTRIES[(row + col) % REPEAT_ENTRIES.length];
              best = {
                worldX: wx,
                worldY: wy,
                phraseIdx: entry.phraseIdx,
                matchScale: getTileMatchScale(entry.phraseIdx, rZoom),
              };
            }
          }
        }
      }
    }
    return best;
  }

  /**
   * Shifts repeatOffset so that a step-and-repeat tile with the exact matching `phraseIdx`
   * sits dead-center on top of (heroX, heroY) before the incoming repeat layer fades in overtop.
   */
  function alignRepeatGridToHero(heroX, heroY, phraseIdx, rZoom) {
    const planeW = viewWidth * REPEAT_PLANE_SCALE;
    const planeH = FRUSTUM_HEIGHT * REPEAT_PLANE_SCALE;
    const repX = rZoom * REPEAT_PLANE_SCALE * aspect;
    const repY = rZoom * REPEAT_PLANE_SCALE;

    const planeU = heroX / planeW + 0.5;
    const planeV = heroY / planeH + 0.5;

    // Pick a canonical tile in the repeat texture that displays `phraseIdx`
    let chosenRow = 0;
    let chosenCol = 0;
    for (let r = 0; r < TILE_ROWS; r++) {
      let found = false;
      for (let c = 0; c < TILE_COLS; c++) {
        if (REPEAT_ENTRIES[(r + c) % REPEAT_ENTRIES.length].phraseIdx === phraseIdx) {
          chosenRow = r;
          chosenCol = c;
          found = true;
          break;
        }
      }
      if (found) break;
    }

    const xShift = chosenRow % 2 === 1 ? 0.5 : 0.0;
    const uLocal = ((chosenCol + 0.5 + xShift) / TILE_COLS) % 1.0;
    const vLocal = 1.0 - (chosenRow + 0.5) / TILE_ROWS;

    // Solve: planeU * repX + offsetX = uLocal (mod 1)
    repeatOffset.x = uLocal - planeU * repX;
    repeatOffset.y = vLocal - planeV * repY;

    // Re-seed repeat history cleanly so parallax echo layers start aligned with zero jump
    repeatHistory.length = 0;
    for (let i = 0; i < HISTORY_LEN; i++) {
      repeatHistory.push({
        t: simTime - (HISTORY_LEN - 1 - i) * 0.016,
        x: repeatOffset.x,
        y: repeatOffset.y,
      });
    }
  }

  // --- Director & Physics State (starts on a random act & phrase on every load) ---
  let actIdx = Math.floor(Math.random() * ACTS.length);
  let actTime = 0;
  let simTime = 0;
  let currentPhraseIdx = Math.floor(Math.random() * PHRASES.length);
  let bounceCooldown = 0;
  let feedbackPhraseTimer = 0;

  const startAct = ACTS[actIdx];
  const startActId = startAct.id;
  applyStackOrder(startAct.mode);

  const repeatOffset = new THREE.Vector2(Math.random(), Math.random());
  const repeatHistory = [];
  let repeatAngle = Math.random() * Math.PI * 2;
  let repeatAngVel = 0;
  let repeatTargetAngVel = (Math.random() - 0.5) * 0.42;
  let repeatTurnTimer = 3.5;

  const startIsDvd =
    startActId === 'dvd' ||
    startActId === 'trail' ||
    startActId === 'hybrid-dvd-feedback-trail';
  const pos = {
    x: startIsDvd ? (Math.random() - 0.5) * viewWidth * 0.36 : 0,
    y: startIsDvd ? (Math.random() - 0.5) * FRUSTUM_HEIGHT * 0.3 : 0,
  };
  const startDir = (Math.floor(Math.random() * 4) * 0.5 + 0.25) * Math.PI;
  const vel = {
    x: Math.cos(startDir) * 1.085,
    y: Math.sin(startDir) * 0.784,
  };
  let lastStampPos = { x: pos.x, y: pos.y };
  const heroHistory = [];

  // Track handoff lock so each transition aligns once and glides smoothly
  let handoffInitializedForAct = -1;
  let lockedTileWorldVel = { x: 0, y: 0 };

  function seedHeroHistory(x, y) {
    heroHistory.length = 0;
    for (let i = 0; i < HISTORY_LEN; i++) {
      heroHistory.push({ t: simTime - (HISTORY_LEN - 1 - i) * 0.016, x, y });
    }
  }
  seedHeroHistory(pos.x, pos.y);

  function sampleHistory(list, targetT, fallback) {
    if (list.length === 0) return fallback;
    if (targetT <= list[0].t) return list[0];
    const last = list[list.length - 1];
    if (targetT >= last.t) return last;
    for (let i = list.length - 2; i >= 0; i--) {
      const a = list[i];
      const b = list[i + 1];
      if (targetT >= a.t && targetT <= b.t) {
        const f = (targetT - a.t) / Math.max(b.t - a.t, 0.00001);
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      }
    }
    return last;
  }

  function setPhrase(idx) {
    currentPhraseIdx = ((idx % PHRASES.length) + PHRASES.length) % PHRASES.length;
    const pair = phraseTextures[currentPhraseIdx];
    for (const layer of heroLayers) {
      layer.uniforms.uMap.value =
        layer.cfg.kind === 'outline' ? pair.outline : pair.fill;
    }
  }
  setPhrase(currentPhraseIdx);

  // Initialize visual parameters cleanly to match the randomly chosen starting act
  let repeatOpacity = startAct.mode === 'repeat' ? 1.0 : 0.0;
  let repeatEchoMix =
    startActId === 'hybrid-repeat-echo'
      ? 1.0
      : startActId === 'hybrid-repeat-feedback'
        ? 0.4
        : 0.0;
  let repeatZoom = startActId === 'hybrid-repeat-feedback' ? 0.72 : 0.65;
  let heroOpacity = startAct.mode === 'hero' ? 1.0 : 0.0;
  let heroEchoMix =
    startActId === 'dvd'
      ? 1.0
      : startActId === 'trail'
        ? 0.35
        : startActId === 'hybrid-dvd-feedback-trail'
          ? 0.5
          : 0.0;
  let heroScale =
    startActId === 'feedback'
      ? baseTextScale * 3.15
      : startActId === 'hybrid-dvd-feedback-trail'
        ? baseTextScale * 1.12
        : baseTextScale;
  let heroTilt = 0.0;
  let feedbackMix =
    startActId === 'feedback' || startActId === 'hybrid-repeat-feedback'
      ? 1.0
      : startActId === 'hybrid-dvd-feedback-trail'
        ? 0.92
        : 0.0;
  let stampsOpacity =
    startActId === 'trail' || startActId === 'hybrid-dvd-feedback-trail' ? 1.0 : 0.0;
  let cameraZoom = 1.0;
  if (stampsOpacity > 0.5) {
    spawnStamp(pos.x, pos.y, currentPhraseIdx, heroScale);
  }

  let fbAccum = 0;
  const FB_STEP = 1 / 60;

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.05);
    const speedScale = reducedMotion ? 0.3 : 1.0;
    const dt = rawDt * speedScale;

    simTime += dt;
    actTime += rawDt;
    bounceCooldown = Math.max(0, bounceCooldown - rawDt);

    // Advance cleanly to next 85s act
    if (actTime >= ACTS[actIdx].duration) {
      actTime = 0;
      actIdx = (actIdx + 1) % ACTS.length;
      handoffInitializedForAct = -1;

      const entered = ACTS[actIdx];
      applyStackOrder(entered.mode);
      if (entered.id === 'feedback') {
        feedbackPhraseTimer = 0;
      }
      if (entered.id === 'trail' || entered.id === 'hybrid-dvd-feedback-trail') {
        lastStampPos = { x: pos.x, y: pos.y };
      }
    }

    const act = ACTS[actIdx];
    const nextAct = ACTS[(actIdx + 1) % ACTS.length];
    const timeRemaining = act.duration - actTime;
    const inHandoff = timeRemaining <= TRANSITION_SEC;
    const handoffT = inHandoff ? smoothstep01(1.0 - timeRemaining / TRANSITION_SEC) : 0.0;

    // Gentle exponential smoothing for organic motion
    const lerpSlow = 1 - Math.exp(-rawDt * 0.95);
    const lerpMed = 1 - Math.exp(-rawDt * 1.65);

    // --- 1. Update Wandering Step & Repeat Grid Velocity ---
    repeatTurnTimer -= rawDt;
    if (repeatTurnTimer <= 0) {
      repeatTurnTimer = 3.2 + Math.random() * 4.5;
      repeatTargetAngVel = (Math.random() - 0.5) * 0.56;
    }
    repeatAngVel = THREE.MathUtils.lerp(repeatAngVel, repeatTargetAngVel, 1 - Math.exp(-rawDt * 0.5));
    repeatAngle += repeatAngVel * dt;

    const repeatSpeed = 0.054;
    const dOffX = Math.cos(repeatAngle) * repeatSpeed * dt;
    const dOffY = Math.sin(repeatAngle) * repeatSpeed * dt;

    // World velocity of a tile on the repeat grid (note: increasing uOffset moves texture LEFT/DOWN)
    const worldPerTexUnit = FRUSTUM_HEIGHT / repeatZoom;
    const tileVelX = -Math.cos(repeatAngle) * repeatSpeed * worldPerTexUnit;
    const tileVelY = -Math.sin(repeatAngle) * repeatSpeed * worldPerTexUnit;

    // --- 2. One-Time Pixel-Exact Alignment When Entering Handoff Window ---
    if (inHandoff && handoffInitializedForAct !== actIdx) {
      handoffInitializedForAct = actIdx;

      if (act.mode === 'repeat' && nextAct.mode === 'hero') {
        // Incoming Hero goes OVERTOP of outgoing Step-and-Repeat, locked to the closest tile!
        applyStackOrder('hero');
        const tile = findClosestRepeatTile(0, 0, repeatOffset, repeatZoom);
        if (tile) {
          setPhrase(tile.phraseIdx);
          pos.x = tile.worldX;
          pos.y = tile.worldY;
          heroScale = tile.matchScale;
          heroTilt = 0;
          seedHeroHistory(pos.x, pos.y);
          lastStampPos = { x: pos.x, y: pos.y };
          // Launch DVD along the same gentle direction the tile was moving
          const spd = Math.hypot(tileVelX, tileVelY);
          if (spd > 0.1) {
            vel.x = (tileVelX / spd) * 1.085;
            vel.y = (tileVelY / spd) * 0.784;
          } else {
            vel.x = 1.085;
            vel.y = -0.784;
          }
          lockedTileWorldVel = { x: tileVelX, y: tileVelY };
        }
      } else if (act.mode === 'hero' && nextAct.mode === 'repeat') {
        // Incoming Step-and-Repeat goes OVERTOP of outgoing Hero, aligned to Hero's exact block!
        applyStackOrder('repeat');
        const nextRepeatZoom = 0.65;
        repeatZoom = nextRepeatZoom;
        alignRepeatGridToHero(pos.x, pos.y, currentPhraseIdx, nextRepeatZoom);
      }
    }

    // Advance repeat offset (if Hero->Repeat handoff is active, keep aligned smoothly with hero's drift)
    if (inHandoff && act.mode === 'hero' && nextAct.mode === 'repeat') {
      // Keep the matched tile pinned directly over the hero as hero settles & repeat fades in on top
      alignRepeatGridToHero(pos.x, pos.y, currentPhraseIdx, repeatZoom);
    } else {
      repeatOffset.x += dOffX;
      repeatOffset.y += dOffY;
      repeatHistory.push({ t: simTime, x: repeatOffset.x, y: repeatOffset.y });
      if (repeatHistory.length > HISTORY_LEN) repeatHistory.shift();
    }

    // --- 3. Director Target Parameters & Seamless Aligned Handoffs ---
    let tgtRepeatOp = 0.0;
    let tgtRepeatEcho = 0.0;
    let tgtRepeatZoom = 0.65;
    let tgtHeroOp = 0.0;
    let tgtHeroEcho = 1.0;
    let tgtHeroScale = baseTextScale;
    let tgtFbMix = 0.0;
    let tgtStampsOp = 0.0;
    let tgtCamZoom = 1.0;
    let isDvdActive = false;
    let isBigFeedbackHero = false;
    let stampingEnabled = false;

    if (act.id === 'repeatrand') {
      tgtRepeatOp = 1.0;
      if (inHandoff) {
        // Incoming Hero fades in overtop of the exact matched tile, old repeat fades cleanly to 0
        tgtHeroOp = smoothstep01(handoffT * 1.8);
        tgtRepeatOp = 1.0 - smoothstep01((handoffT - 0.15) / 0.72);
        tgtHeroScale = THREE.MathUtils.lerp(
          getTileMatchScale(currentPhraseIdx, repeatZoom),
          baseTextScale,
          smoothstep01((handoffT - 0.35) / 0.65)
        );
        tgtCamZoom = 1.0 + Math.sin(handoffT * Math.PI) * 0.14;
      }
    } else if (act.id === 'dvd') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 1.0;
      tgtHeroScale = baseTextScale;
      isDvdActive = true;
      if (inHandoff) {
        tgtHeroEcho = THREE.MathUtils.lerp(1.0, 0.35, handoffT);
        if (handoffT > 0.5) {
          stampingEnabled = true;
          tgtStampsOp = smoothstep01((handoffT - 0.5) / 0.5);
        }
      }
    } else if (act.id === 'trail') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 0.35;
      tgtHeroScale = baseTextScale;
      tgtStampsOp = 1.0;
      isDvdActive = !inHandoff;
      stampingEnabled = !inHandoff;
      if (inHandoff) {
        // Fade out all old popup stamps cleanly during transition into Feedback
        tgtStampsOp = 1.0 - smoothstep01(handoffT * 1.35);
        tgtHeroScale = THREE.MathUtils.lerp(baseTextScale, baseTextScale * 3.15, handoffT);
        tgtHeroEcho = (1.0 - handoffT) * 0.35;
        tgtFbMix = smoothstep01(handoffT);
        isBigFeedbackHero = true;
      }
    } else if (act.id === 'feedback') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 0.0;
      tgtHeroScale = baseTextScale * 3.15;
      tgtFbMix = 1.0;
      isBigFeedbackHero = true;
      if (inHandoff) {
        const matchScale = getTileMatchScale(currentPhraseIdx, 0.65);
        tgtHeroScale = THREE.MathUtils.lerp(baseTextScale * 3.15, matchScale, smoothstep01(handoffT * 1.15));
        tgtFbMix = 1.0 - smoothstep01(handoffT * 1.35);
        tgtRepeatOp = smoothstep01((handoffT - 0.25) / 0.65);
        tgtRepeatEcho = smoothstep01((handoffT - 0.35) / 0.55);
        tgtHeroOp = 1.0 - smoothstep01((handoffT - 0.45) / 0.45);
      }
    } else if (act.id === 'hybrid-repeat-echo') {
      tgtRepeatOp = 1.0;
      tgtRepeatEcho = 1.0;
      tgtRepeatZoom = 0.65;
      if (inHandoff) {
        tgtRepeatEcho = THREE.MathUtils.lerp(1.0, 0.4, handoffT);
        tgtRepeatZoom = THREE.MathUtils.lerp(0.65, 0.72, handoffT);
        tgtFbMix = smoothstep01(handoffT);
      }
    } else if (act.id === 'hybrid-repeat-feedback') {
      tgtRepeatOp = 1.0;
      tgtRepeatEcho = 0.4;
      tgtRepeatZoom = 0.72;
      tgtFbMix = 1.0;
      if (inHandoff) {
        tgtHeroOp = smoothstep01(handoffT * 1.8);
        tgtRepeatOp = 1.0 - smoothstep01((handoffT - 0.15) / 0.72);
        tgtHeroScale = THREE.MathUtils.lerp(
          getTileMatchScale(currentPhraseIdx, repeatZoom),
          baseTextScale * 1.12,
          smoothstep01((handoffT - 0.35) / 0.65)
        );
        tgtFbMix = THREE.MathUtils.lerp(1.0, 0.92, handoffT);
      }
    } else if (act.id === 'hybrid-dvd-feedback-trail') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 0.5;
      tgtHeroScale = baseTextScale * 1.12;
      tgtFbMix = 0.92;
      tgtStampsOp = 1.0;
      isDvdActive = !inHandoff;
      stampingEnabled = !inHandoff;
      if (inHandoff) {
        const matchScale = getTileMatchScale(currentPhraseIdx, 0.65);
        tgtHeroScale = THREE.MathUtils.lerp(baseTextScale * 1.12, matchScale, smoothstep01(handoffT * 1.2));
        tgtStampsOp = 1.0 - smoothstep01(handoffT * 1.35);
        tgtFbMix = (1.0 - smoothstep01(handoffT * 1.35)) * 0.92;
        tgtRepeatOp = smoothstep01((handoffT - 0.25) / 0.65);
        tgtHeroOp = 1.0 - smoothstep01((handoffT - 0.45) / 0.45);
      }
    }

    // Smoothly interpolate visual parameters (fade-outs resolve cleanly to 0)
    repeatOpacity = THREE.MathUtils.lerp(repeatOpacity, tgtRepeatOp, lerpMed);
    repeatEchoMix = THREE.MathUtils.lerp(repeatEchoMix, tgtRepeatEcho, lerpSlow);
    repeatZoom = THREE.MathUtils.lerp(repeatZoom, tgtRepeatZoom, lerpSlow);
    heroOpacity = THREE.MathUtils.lerp(heroOpacity, tgtHeroOp, lerpMed);
    heroEchoMix = THREE.MathUtils.lerp(heroEchoMix, tgtHeroEcho, lerpSlow);
    heroScale = THREE.MathUtils.lerp(heroScale, tgtHeroScale, lerpSlow);
    feedbackMix = THREE.MathUtils.lerp(feedbackMix, tgtFbMix, lerpMed);
    stampsOpacity = THREE.MathUtils.lerp(stampsOpacity, tgtStampsOp, lerpMed);
    cameraZoom = THREE.MathUtils.lerp(cameraZoom, tgtCamZoom, lerpSlow);

    stageCamera.zoom = cameraZoom;
    stageCamera.updateProjectionMatrix();

    // Update Repeat Layers
    const scaledTilesY = repeatZoom * REPEAT_PLANE_SCALE;
    for (const layer of repeatLayers) {
      const { uniforms, cfg } = layer;
      const sample =
        cfg.lag > 0 ? sampleHistory(repeatHistory, simTime - cfg.lag, repeatOffset) : repeatOffset;
      uniforms.uRepeat.value.set(scaledTilesY * aspect, scaledTilesY);
      uniforms.uOffset.value.set(
        ((sample.x % 1.0) + 1.0) % 1.0,
        ((sample.y % 1.0) + 1.0) % 1.0
      );
      uniforms.uOpacity.value = cfg.isEcho
        ? cfg.baseOp * repeatOpacity * repeatEchoMix
        : cfg.baseOp * repeatOpacity;
    }

    // --- 4. Update Hero / DVD / Feedback Motion ---
    if (inHandoff && act.mode === 'repeat' && nextAct.mode === 'hero') {
      // Ride in lockstep with the exact step-and-repeat tile while detaching, then glide smoothly into DVD
      const blendToDvd = smoothstep01((handoffT - 0.35) / 0.65);
      const vx = THREE.MathUtils.lerp(tileVelX, vel.x, blendToDvd);
      const vy = THREE.MathUtils.lerp(tileVelY, vel.y, blendToDvd);
      pos.x += vx * dt;
      pos.y += vy * dt;
      lockedTileWorldVel = { x: tileVelX, y: tileVelY };
    } else if (isDvdActive) {
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;

      const halfW = BASE_PLANE_W * heroScale * maxNormHalfW;
      const halfH = BASE_PLANE_H * heroScale * maxNormHalfH;
      const minX = -viewWidth * 0.5 + halfW;
      const maxX = viewWidth * 0.5 - halfW;
      const minY = -FRUSTUM_HEIGHT * 0.5 + halfH;
      const maxY = FRUSTUM_HEIGHT * 0.5 - halfH;

      let bounced = false;
      if (pos.x <= minX && vel.x < 0) {
        pos.x = minX;
        vel.x = Math.abs(vel.x);
        bounced = true;
      } else if (pos.x >= maxX && vel.x > 0) {
        pos.x = maxX;
        vel.x = -Math.abs(vel.x);
        bounced = true;
      }
      if (pos.y <= minY && vel.y < 0) {
        pos.y = minY;
        vel.y = Math.abs(vel.y);
        bounced = true;
      } else if (pos.y >= maxY && vel.y > 0) {
        pos.y = maxY;
        vel.y = -Math.abs(vel.y);
        bounced = true;
      }

      if (bounced && bounceCooldown <= 0) {
        if (stampingEnabled) {
          spawnStamp(pos.x, pos.y, currentPhraseIdx, heroScale);
          lastStampPos = { x: pos.x, y: pos.y };
        }
        bounceCooldown = 0.45;
        setPhrase(currentPhraseIdx + 1);
      }

      if (stampingEnabled) {
        const step = 0.12 * heroScale;
        if (Math.hypot(pos.x - lastStampPos.x, pos.y - lastStampPos.y) >= step) {
          spawnStamp(pos.x, pos.y, currentPhraseIdx, heroScale);
          lastStampPos = { x: pos.x, y: pos.y };
        }
      }
    } else if (isBigFeedbackHero) {
      const sway = reducedMotion ? 0.25 : 1.0;
      const settle = inHandoff && nextAct.mode === 'repeat' ? 1.0 - handoffT : 1.0;
      const targetX = (Math.sin(simTime * 0.22) * 0.9 + Math.sin(simTime * 0.41) * 0.25) * sway * settle;
      const targetY = (Math.cos(simTime * 0.17) * 0.55 + Math.cos(simTime * 0.34) * 0.16) * sway * settle;
      pos.x = THREE.MathUtils.lerp(pos.x, targetX, lerpSlow);
      pos.y = THREE.MathUtils.lerp(pos.y, targetY, lerpSlow);

      if (!inHandoff) {
        feedbackPhraseTimer += rawDt;
        if (feedbackPhraseTimer >= 6.5) {
          feedbackPhraseTimer = 0;
          setPhrase(currentPhraseIdx + 1);
        }
      }
    }

    heroHistory.push({ t: simTime, x: pos.x, y: pos.y });
    if (heroHistory.length > HISTORY_LEN) heroHistory.shift();

    const sway = reducedMotion ? 0.25 : 1.0;
    const tiltFactor = isBigFeedbackHero && !(inHandoff && nextAct.mode === 'repeat') ? 1.0 : 0.0;
    const tiltTarget =
      tiltFactor * (Math.sin(simTime * 0.26) * 0.13 + Math.sin(simTime * 0.52) * 0.04) * sway;
    heroTilt = THREE.MathUtils.lerp(heroTilt, tiltTarget, lerpSlow);

    const wobX = 1.0 + tiltFactor * Math.sin(simTime * 0.38) * 0.06 * sway;
    const wobY = 1.0 + tiltFactor * Math.cos(simTime * 0.31) * 0.06 * sway;

    for (const layer of heroLayers) {
      const { mesh, uniforms, cfg } = layer;
      const sample =
        cfg.trailSec > 0 ? sampleHistory(heroHistory, simTime - cfg.trailSec, pos) : pos;

      // In static/aligned states keep drop shadow crisp at exact tile offset
      const shadowPad = cfg.isShadow && !isDvdActive ? 0.045 * heroScale : 0;
      mesh.position.x = sample.x + shadowPad;
      mesh.position.y = sample.y - shadowPad;
      mesh.rotation.z = heroTilt;
      mesh.scale.set(heroScale * wobX, heroScale * wobY, 1);

      const echoWeight = cfg.isLead || cfg.isShadow ? 1.0 : heroEchoMix;
      uniforms.uOpacity.value = cfg.baseOp * heroOpacity * echoWeight;
    }

    // --- 5. Age & Fade Popup Stamps (clear cleanly once global stamp opacity hits 0) ---
    for (let i = 0; i < MAX_STAMPS; i++) {
      const slot = stampPool[i];
      if (!slot.active) continue;
      slot.age += rawDt;
      if (slot.age >= STAMP_LIFETIME || stampsOpacity < 0.008) {
        slot.active = false;
        slot.mesh.visible = false;
      } else {
        slot.uniforms.uFade.value = 1.0 - slot.age / STAMP_LIFETIME;
        slot.uniforms.uGlobalOpacity.value = stampsOpacity;
      }
    }
    if (stampSeq > 9_000_000) stampSeq = 0;

    // --- 6. Render Stage → Optical Feedback → 30% 8x8 JPEG Output ---
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rtStage);
    renderer.clear();
    renderer.render(stageScene, stageCamera);

    fbUniforms.uFeedbackMix.value = feedbackMix;
    fbUniforms.uZoom.value = 0.958 + Math.sin(simTime * 0.21) * 0.007 * sway;
    fbUniforms.uAngle.value = Math.sin(simTime * 0.16) * 0.022 * sway;
    fbUniforms.uShift.value.set(
      Math.cos(simTime * 0.19) * 0.0075 * sway,
      Math.sin(simTime * 0.14) * 0.006 * sway
    );

    // Only run multi-step ping-pong feedback when feedbackMix is active; otherwise single cheap pass
    if (feedbackMix < 0.002) {
      fbAccum = 0;
      fbUniforms.uPrevFrame.value = rtFbRead.texture;
      fbUniforms.uStageFrame.value = rtStage.texture;
      renderer.setRenderTarget(rtFbWrite);
      renderer.render(fbCombineScene, fullCam);
      const tmp = rtFbRead;
      rtFbRead = rtFbWrite;
      rtFbWrite = tmp;
    } else {
      fbAccum += rawDt;
      const steps = Math.min(2, Math.floor(fbAccum / FB_STEP));
      if (steps > 0) {
        fbAccum -= steps * FB_STEP;
        for (let s = 0; s < steps; s++) {
          fbUniforms.uPrevFrame.value = rtFbRead.texture;
          fbUniforms.uStageFrame.value = rtStage.texture;
          renderer.setRenderTarget(rtFbWrite);
          renderer.render(fbCombineScene, fullCam);

          const tmp = rtFbRead;
          rtFbRead = rtFbWrite;
          rtFbWrite = tmp;
        }
      }
    }

    screenUniforms.tDiffuse.value = rtFbRead.texture;
    renderer.setRenderTarget(null);
    renderer.render(screenScene, fullCam);
  }

  animate();
}

init();
