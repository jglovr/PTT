import * as THREE from 'three';

import { PHRASES, FONT_FAMILY, createPhraseTextures } from './textTextures.js';
import { JpegArtifactShader, echoVertexShader, echoFragmentShader } from './shaders.js';

const FRUSTUM_HEIGHT = 10;
const BASE_PLANE_W = 4.68;
const BASE_PLANE_H = 2.34;
const HISTORY_LEN = 90;
const MAX_STAMPS = 360;
const STAMP_LIFETIME = 14.0;

// 7-act seamless uncut director's loop (85s per act, matching music.html)
const ACTS = [
  { id: 'repeatrand', duration: 85.0 },
  { id: 'dvd', duration: 85.0 },
  { id: 'trail', duration: 85.0 },
  { id: 'feedback', duration: 85.0 },
  { id: 'hybrid-repeat-echo', duration: 85.0 },
  { id: 'hybrid-repeat-feedback', duration: 85.0 },
  { id: 'hybrid-dvd-feedback-trail', duration: 85.0 },
];

const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Step-and-repeat layer shader with alpha & tint support (for both solid wall & parallax echo walls)
const repeatLayerFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uRepeat;
  uniform vec2 uOffset;
  uniform vec3 uTint;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;
    vec2 uv = vUv * uRepeat + uOffset;
    vec4 tex = texture2D(uMap, uv);
    float a = tex.a * uOpacity;
    if (a < 0.008) discard;
    gl_FragColor = vec4(tex.rgb * uTint, a);
  }
`;

// Composite stamp shader (melts smoothly back into #5e17eb purple over lifetime)
const stampFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFade;
  uniform float uGlobalOpacity;

  varying vec2 vUv;

  void main() {
    float eff = uFade * uGlobalOpacity;
    if (eff < 0.005) discard;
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

// Ping-pong optical video feedback combiner: blends live stage over receding hazy previous frame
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
    // Accelerate decay as feedbackMix drops so old feedback ghosts vanish cleanly
    float effDecay = mix(0.45, uDecay, uFeedbackMix * uFeedbackMix);
    vec3 fbBg = mix(prev, brandPurple, effDecay);

    // Composite fresh crisp stage graphics over the receding hazy feedback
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
  const cols = 4;
  const rows = 6;
  const cellW = size / cols;
  const cellH = size / rows;

  const entries = [
    { lines: ['Purple', 'Team'], fontSize: 82, lineHeight: 0.812 },
    { lines: ['Coming', 'Soon'], fontSize: 77, lineHeight: 0.812 },
    { lines: ['Purple', 'Team'], fontSize: 82, lineHeight: 0.812 },
    { lines: ['Good To', 'Watch'], fontSize: 73, lineHeight: 0.821 },
  ];

  function build(kind) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let row = 0; row < rows; row++) {
      const xShift = row % 2 === 1 ? cellW * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const cx = col * cellW + cellW * 0.5 + xShift;
        const cy = row * cellH + cellH * 0.5;
        const wrappedCol = ((col % cols) + cols) % cols;
        const entry = entries[(row + wrappedCol) % entries.length];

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
  const dpr = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  function makeTarget(w, h) {
    return new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(w * dpr)),
      Math.max(1, Math.floor(h * dpr)),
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

  // --- Stage Camera (Orthographic, supports smooth optical zoom!) ---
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

  // --- Stage Scene (rendered with transparent alpha over #5e17eb / feedback) ---
  const stageScene = new THREE.Scene();

  const repeatTextures = createStepAndRepeatTextures();
  const phraseTextures = PHRASES.map((p) => createPhraseTextures(p));
  const compositeTextures = PHRASES.map((p) => createCompositePhraseTexture(p));
  const maxNormHalfW = Math.max(...phraseTextures.map((t) => t.normHalfW));
  const maxNormHalfH = Math.max(...phraseTextures.map((t) => t.normHalfH));

  // --- A. Step-and-Repeat Layers (main wall + 3 parallax echo walls for Hybrid #1) ---
  const repeatEchoConfigs = [
    { kind: 'outline', z: -4.6, lag: 0.52, tint: '#ffffff', baseOp: 0.24, isEcho: true },
    { kind: 'fill', z: -4.4, lag: 0.34, tint: '#cbb3ff', baseOp: 0.28, isEcho: true },
    { kind: 'fill', z: -4.2, lag: 0.17, tint: '#2d0880', baseOp: 0.45, isEcho: true },
    { kind: 'full', z: -4.0, lag: 0.0, tint: '#ffffff', baseOp: 1.0, isEcho: false },
  ];

  const repeatGeo = new THREE.PlaneGeometry(1, 1);
  const repeatLayers = repeatEchoConfigs.map((cfg) => {
    const uniforms = {
      uMap: { value: repeatTextures[cfg.kind] },
      uRepeat: { value: new THREE.Vector2(0.65 * initialAspect, 0.65) },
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
    mesh.position.z = cfg.z;
    stageScene.add(mesh);
    return { mesh, uniforms, cfg };
  });

  // --- B. Pooled Windows-Popup Stamps (Acts 3 & 7) ---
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

  let nextPoolIdx = 0;
  let stampRenderOrder = 10;

  function spawnStamp(x, y, phraseIdx, scale) {
    const slot = stampPool[nextPoolIdx];
    nextPoolIdx = (nextPoolIdx + 1) % MAX_STAMPS;

    const jitterX = (Math.random() - 0.5) * 0.018 * scale;
    const jitterY = (Math.random() - 0.5) * 0.018 * scale;

    slot.uniforms.uMap.value = compositeTextures[phraseIdx];
    slot.uniforms.uFade.value = 1.0;
    slot.mesh.position.set(x + jitterX, y + jitterY, -1.6);
    slot.mesh.scale.setScalar(scale);
    slot.mesh.renderOrder = stampRenderOrder++;
    slot.mesh.visible = true;
    slot.age = 0;
    slot.active = true;
  }

  // --- C. Isolated Lead Text + Path-Following Echoes (DVD / Trail / Feedback / Hybrids) ---
  const heroEchoConfigs = [
    { kind: 'outline', z: -0.9, trailSec: 0.115, color: '#ffffff', baseOp: 0.09, isLead: false },
    { kind: 'fill', z: -0.7, trailSec: 0.078, color: '#cbb3ff', baseOp: 0.16, isLead: false },
    { kind: 'fill', z: -0.5, trailSec: 0.048, color: '#2d0880', baseOp: 0.34, isLead: false },
    { kind: 'fill', z: -0.25, trailSec: 0.028, color: '#1b054f', baseOp: 0.88, isLead: false },
    { kind: 'fill', z: 0.0, trailSec: 0.0, color: '#ffffff', baseOp: 1.0, isLead: true },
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
    mesh.position.z = cfg.z;
    mesh.renderOrder = 1_000_000_000 + Math.round((cfg.z + 2) * 10);
    stageScene.add(mesh);
    return { mesh, uniforms, cfg };
  });

  // --- D. Feedback Combine Scene & Final JPEG Output Scene ---
  const fullCam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10);
  fullCam.position.z = 1;

  const fbCombineScene = new THREE.Scene();
  const fbUniforms = {
    uPrevFrame: { value: rtFbRead.texture },
    uStageFrame: { value: rtStage.texture },
    uResolution: { value: new THREE.Vector2(window.innerWidth * dpr, window.innerHeight * dpr) },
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
      // Oversized slightly so camera zoom-out never exposes edges
      layer.mesh.scale.set(viewWidth * 1.4, FRUSTUM_HEIGHT * 1.4, 1);
    }

    renderer.setSize(w, h);
    const rw = Math.max(1, Math.floor(w * dpr));
    const rh = Math.max(1, Math.floor(h * dpr));
    rtStage.setSize(rw, rh);
    rtFbRead.setSize(rw, rh);
    rtFbWrite.setSize(rw, rh);
    clearFeedbackBuffers();

    fbUniforms.uResolution.value.set(rw, rh);
    screenUniforms.uResolution.value.set(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // --- Director & Physics State (starts on a random act & phrase on every load) ---
  let actIdx = Math.floor(Math.random() * ACTS.length);
  let actTime = 0;
  let simTime = 0;
  let currentPhraseIdx = Math.floor(Math.random() * PHRASES.length);
  let bounceCooldown = 0;
  let feedbackPhraseTimer = 0;

  // Wandering step-and-repeat state + offset history for Echo Hybrid
  const repeatOffset = new THREE.Vector2(Math.random(), Math.random());
  const repeatHistory = [];
  let repeatAngle = Math.random() * Math.PI * 2;
  let repeatAngVel = 0;
  let repeatTargetAngVel = (Math.random() - 0.5) * 0.45;
  let repeatTurnTimer = 3.0;

  // DVD / Hero physics state + path history
  const startActId = ACTS[actIdx].id;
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
    x: Math.cos(startDir) * 1.32,
    y: Math.sin(startDir) * 0.96,
  };
  let lastStampPos = { x: pos.x, y: pos.y };
  const heroHistory = [];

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
  let repeatOpacity =
    startActId === 'repeatrand' ||
    startActId === 'hybrid-repeat-echo' ||
    startActId === 'hybrid-repeat-feedback'
      ? 1.0
      : 0.0;
  let repeatEchoMix =
    startActId === 'hybrid-repeat-echo'
      ? 1.0
      : startActId === 'hybrid-repeat-feedback'
        ? 0.4
        : 0.0;
  let repeatZoom = startActId === 'hybrid-repeat-feedback' ? 0.72 : 0.65;
  let heroOpacity = repeatOpacity > 0.5 ? 0.0 : 1.0;
  let heroEchoMix =
    startActId === 'dvd'
      ? 1.0
      : startActId === 'trail'
        ? 0.35
        : startActId === 'hybrid-dvd-feedback-trail'
          ? 0.5
          : 0.0;
  let heroScaleMul =
    startActId === 'feedback'
      ? 3.2
      : startActId === 'hybrid-dvd-feedback-trail'
        ? 1.12
        : 1.0;
  let feedbackMix =
    startActId === 'feedback' || startActId === 'hybrid-repeat-feedback'
      ? 1.0
      : startActId === 'hybrid-dvd-feedback-trail'
        ? 0.92
        : 0.0;
  let stampsOpacity =
    startActId === 'trail' || startActId === 'hybrid-dvd-feedback-trail' ? 1.0 : 0.0;
  let cameraZoom = 1.0;
  let stampingEnabled = stampsOpacity > 0.5;
  if (stampingEnabled) {
    spawnStamp(pos.x, pos.y, currentPhraseIdx, baseTextScale * heroScaleMul);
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

    // Advance seamlessly through the 7 acts
    const currentAct = ACTS[actIdx];
    if (actTime >= currentAct.duration) {
      actTime = 0;
      actIdx = (actIdx + 1) % ACTS.length;
      const entered = ACTS[actIdx].id;

      // When isolating from Step & Repeat into DVD, launch cleanly from center/slight-offset
      if (entered === 'dvd' || entered === 'hybrid-dvd-feedback-trail') {
        pos.x = (Math.random() - 0.5) * viewWidth * 0.16;
        pos.y = (Math.random() - 0.5) * FRUSTUM_HEIGHT * 0.14;
        const dirAngle = (Math.floor(Math.random() * 4) * 0.5 + 0.25) * Math.PI;
        vel.x = Math.cos(dirAngle) * 1.32;
        vel.y = Math.sin(dirAngle) * 0.96;
        seedHeroHistory(pos.x, pos.y);
        lastStampPos = { x: pos.x, y: pos.y };
      }
      if (entered === 'feedback') {
        feedbackPhraseTimer = 0;
      }
    }

    const actId = ACTS[actIdx].id;
    const actProgress = actTime / ACTS[actIdx].duration;
    const lerpSlow = 1 - Math.exp(-rawDt * 1.7);
    const lerpMed = 1 - Math.exp(-rawDt * 2.6);

    // --- Target Director Parameters per Act ---
    let tgtRepeatOp = 0.0;
    let tgtRepeatEcho = 0.0;
    let tgtRepeatZoom = 0.65;
    let tgtHeroOp = 0.0;
    let tgtHeroEcho = 1.0;
    let tgtHeroScale = 1.0;
    let tgtFbMix = 0.0;
    let tgtStampsOp = 0.0;
    let tgtCamZoom = 1.0;
    let isDvdActive = false;
    let isBigFeedbackHero = false;
    stampingEnabled = false;

    const timeRemaining = ACTS[actIdx].duration - actTime;
    const inHandoff = timeRemaining <= 8.0;
    const handoffT = inHandoff ? Math.min(1, Math.max(0, 1.0 - timeRemaining / 8.0)) : 0.0;

    if (actId === 'repeatrand') {
      tgtRepeatOp = 1.0;
      if (inHandoff) {
        tgtCamZoom = 1.0 + handoffT * 0.45;
        tgtRepeatOp = Math.max(0, 1.0 - handoffT * 1.25);
        tgtHeroOp = handoffT;
      }
    } else if (actId === 'dvd') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 1.0;
      tgtHeroScale = 1.0;
      isDvdActive = true;
    } else if (actId === 'trail') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 0.35;
      tgtHeroScale = 1.0;
      tgtStampsOp = inHandoff ? Math.max(0, 1.0 - handoffT * 1.35) : 1.0;
      isDvdActive = !inHandoff;
      stampingEnabled = !inHandoff;
      if (inHandoff) {
        tgtHeroScale = THREE.MathUtils.lerp(1.0, 3.2, handoffT);
        tgtFbMix = handoffT;
        isBigFeedbackHero = true;
      }
    } else if (actId === 'feedback') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 0.0;
      tgtHeroScale = 3.2; // massive bold hero
      tgtFbMix = 1.0;
      isBigFeedbackHero = true;
      if (inHandoff) {
        tgtCamZoom = 1.0 - handoffT * 0.18;
        tgtFbMix = Math.max(0, 1.0 - handoffT * 1.35);
        tgtHeroOp = Math.max(0, 1.0 - handoffT * 1.25);
        tgtRepeatOp = handoffT;
        tgtRepeatEcho = handoffT;
      }
    } else if (actId === 'hybrid-repeat-echo') {
      tgtRepeatOp = 1.0;
      tgtRepeatEcho = 1.0;
      tgtRepeatZoom = 0.65;
    } else if (actId === 'hybrid-repeat-feedback') {
      tgtRepeatOp = 1.0;
      tgtRepeatEcho = 0.4;
      tgtRepeatZoom = 0.72;
      tgtFbMix = 1.0;
      if (inHandoff) {
        tgtCamZoom = 1.0 + handoffT * 0.42;
        tgtRepeatOp = Math.max(0, 1.0 - handoffT * 1.25);
        tgtHeroOp = handoffT;
      }
    } else if (actId === 'hybrid-dvd-feedback-trail') {
      tgtHeroOp = 1.0;
      tgtHeroEcho = 0.5;
      tgtHeroScale = 1.12;
      tgtFbMix = 0.92;
      tgtStampsOp = 1.0;
      isDvdActive = !inHandoff;
      stampingEnabled = !inHandoff;
      if (inHandoff) {
        tgtStampsOp = Math.max(0, 1.0 - handoffT * 1.35);
        tgtFbMix = Math.max(0, 1.0 - handoffT * 1.35) * 0.92;
        tgtHeroOp = Math.max(0, 1.0 - handoffT * 1.25);
        tgtRepeatOp = handoffT;
      }
    }

    // Smoothly interpolate all visual parameters
    repeatOpacity = THREE.MathUtils.lerp(repeatOpacity, tgtRepeatOp, lerpMed);
    repeatEchoMix = THREE.MathUtils.lerp(repeatEchoMix, tgtRepeatEcho, lerpSlow);
    repeatZoom = THREE.MathUtils.lerp(repeatZoom, tgtRepeatZoom, lerpSlow);
    heroOpacity = THREE.MathUtils.lerp(heroOpacity, tgtHeroOp, lerpMed);
    heroEchoMix = THREE.MathUtils.lerp(heroEchoMix, tgtHeroEcho, lerpMed);
    heroScaleMul = THREE.MathUtils.lerp(heroScaleMul, tgtHeroScale, lerpSlow);
    feedbackMix = THREE.MathUtils.lerp(feedbackMix, tgtFbMix, lerpMed);
    stampsOpacity = THREE.MathUtils.lerp(stampsOpacity, tgtStampsOp, lerpMed);
    cameraZoom = THREE.MathUtils.lerp(cameraZoom, tgtCamZoom, lerpSlow);

    stageCamera.zoom = cameraZoom;
    stageCamera.updateProjectionMatrix();

    // --- 1. Update Wandering Step & Repeat Grid ---
    repeatTurnTimer -= rawDt;
    if (repeatTurnTimer <= 0) {
      repeatTurnTimer = 2.8 + Math.random() * 4.2;
      repeatTargetAngVel = (Math.random() - 0.5) * 0.64;
    }
    repeatAngVel = THREE.MathUtils.lerp(repeatAngVel, repeatTargetAngVel, 1 - Math.exp(-rawDt * 0.6));
    repeatAngle += repeatAngVel * dt;

    const repeatSpeed = 0.054;
    repeatOffset.x += Math.cos(repeatAngle) * repeatSpeed * dt;
    repeatOffset.y += Math.sin(repeatAngle) * repeatSpeed * dt;
    repeatHistory.push({ t: simTime, x: repeatOffset.x, y: repeatOffset.y });
    if (repeatHistory.length > HISTORY_LEN) repeatHistory.shift();

    const scaledTilesY = repeatZoom * 1.4; // matches 1.4x oversized plane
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

    // --- 2. Update Hero / DVD / Feedback Lead Motion ---
    const activeScale = baseTextScale * heroScaleMul;

    if (isDvdActive) {
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;

      const halfW = BASE_PLANE_W * activeScale * maxNormHalfW;
      const halfH = BASE_PLANE_H * activeScale * maxNormHalfH;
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
          spawnStamp(pos.x, pos.y, currentPhraseIdx, activeScale);
          lastStampPos = { x: pos.x, y: pos.y };
        }
        bounceCooldown = 0.45;
        setPhrase(currentPhraseIdx + 1);
      }

      if (stampingEnabled) {
        const step = 0.12 * activeScale;
        if (Math.hypot(pos.x - lastStampPos.x, pos.y - lastStampPos.y) >= step) {
          spawnStamp(pos.x, pos.y, currentPhraseIdx, activeScale);
          lastStampPos = { x: pos.x, y: pos.y };
        }
      }
    } else if (isBigFeedbackHero) {
      // Smoothly glide back toward center & perform wide, slow dreamy wobble/wiggle
      const sway = reducedMotion ? 0.25 : 1.0;
      const targetX = (Math.sin(simTime * 0.22) * 0.9 + Math.sin(simTime * 0.41) * 0.25) * sway;
      const targetY = (Math.cos(simTime * 0.17) * 0.55 + Math.cos(simTime * 0.34) * 0.16) * sway;
      pos.x = THREE.MathUtils.lerp(pos.x, targetX, lerpSlow);
      pos.y = THREE.MathUtils.lerp(pos.y, targetY, lerpSlow);

      feedbackPhraseTimer += rawDt;
      if (feedbackPhraseTimer >= 4.4) {
        feedbackPhraseTimer = 0;
        setPhrase(currentPhraseIdx + 1);
      }
    } else {
      pos.x = THREE.MathUtils.lerp(pos.x, 0, lerpSlow);
      pos.y = THREE.MathUtils.lerp(pos.y, 0, lerpSlow);
    }

    heroHistory.push({ t: simTime, x: pos.x, y: pos.y });
    if (heroHistory.length > HISTORY_LEN) heroHistory.shift();

    // Update hero foreground + path-following echo meshes
    const sway = reducedMotion ? 0.25 : 1.0;
    const tiltTarget = isBigFeedbackHero
      ? (Math.sin(simTime * 0.26) * 0.13 + Math.sin(simTime * 0.52) * 0.04) * sway
      : 0.0;
    const wobX = isBigFeedbackHero ? 1.0 + Math.sin(simTime * 0.38) * 0.06 * sway : 1.0;
    const wobY = isBigFeedbackHero ? 1.0 + Math.cos(simTime * 0.31) * 0.06 * sway : 1.0;

    for (const layer of heroLayers) {
      const { mesh, uniforms, cfg } = layer;
      const sample =
        cfg.trailSec > 0 ? sampleHistory(heroHistory, simTime - cfg.trailSec, pos) : pos;

      mesh.position.x = sample.x;
      mesh.position.y = sample.y;
      mesh.rotation.z = THREE.MathUtils.lerp(mesh.rotation.z, tiltTarget, lerpMed);
      mesh.scale.set(activeScale * wobX, activeScale * wobY, 1);

      // Keep drop shadow visible with lead in feedback mode; fade outer echoes cleanly
      const echoWeight = cfg.isLead
        ? 1.0
        : cfg.z > -0.35
          ? 1.0
          : heroEchoMix;
      uniforms.uOpacity.value = cfg.baseOp * heroOpacity * echoWeight;
    }

    // --- 3. Age & Fade Popup Stamps (clear cleanly once global stamp opacity hits 0) ---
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
    if (stampRenderOrder > 900_000_000) stampRenderOrder = 10;

    // --- 4. Render Stage → Ping-Pong Optical Feedback → 30% 8x8 JPEG Output ---
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rtStage);
    renderer.clear();
    renderer.render(stageScene, stageCamera);

    // Update optical feedback uniforms (curls gently in feedback & hybrid acts)
    fbUniforms.uFeedbackMix.value = feedbackMix;
    fbUniforms.uZoom.value = 0.958 + Math.sin(simTime * 0.21) * 0.007 * sway;
    fbUniforms.uAngle.value = Math.sin(simTime * 0.16) * 0.022 * sway;
    fbUniforms.uShift.value.set(
      Math.cos(simTime * 0.19) * 0.0075 * sway,
      Math.sin(simTime * 0.14) * 0.006 * sway
    );

    fbAccum += rawDt;
    const steps = Math.min(3, Math.floor(fbAccum / FB_STEP));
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

    // Present final frame with matching 30% 8x8 JPEG compression filter
    screenUniforms.tDiffuse.value = rtFbRead.texture;
    renderer.setRenderTarget(null);
    renderer.render(screenScene, fullCam);
  }

  animate();
}

init();
