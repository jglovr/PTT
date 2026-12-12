import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

import { PHRASES, FONT_FAMILY } from './textTextures.js';
import {
  backdropVertexShader,
  backdropFragmentShader,
  JpegArtifactShader,
} from './shaders.js';

const FRUSTUM_HEIGHT = 10;
const PLANE_W = 4.68;
const PLANE_H = 2.34;

// Stepped Windows-popup trail tuning
const STAMP_DISTANCE = 0.11; // twice as frequent discrete spacing
const STAMP_LIFETIME = 17.0; // half as fast fade back to #5e17eb purple
const MAX_STAMPS = 360;

const stampVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Renders each stamped popup cleanly, then slowly blends & fades it back into #5e17eb purple.
 */
const stampFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFade; // 1.0 = freshly stamped, 0.0 = fully faded into purple

  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.01) discard;

    // Exact brand purple #5e17eb = rgb(94, 23, 235)
    vec3 brandPurple = vec3(0.3686, 0.0902, 0.9216);

    // Hold crisp initially, then slowly melt color & alpha back into #5e17eb
    float colorKeep = smoothstep(0.0, 0.85, uFade);
    vec3 col = mix(brandPurple, tex.rgb, colorKeep);
    float alpha = tex.a * smoothstep(0.0, 0.45, uFade);

    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function drawTrackedText(ctx, text, x, y, letterSpacingPx) {
  if (!letterSpacingPx) {
    ctx.fillText(text, x, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((c) => ctx.measureText(c).width);
  const totalWidth =
    widths.reduce((sum, w) => sum + w, 0) + letterSpacingPx * Math.max(0, chars.length - 1);

  let cursorX = x - totalWidth * 0.5;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursorX + widths[i] * 0.5, y);
    cursorX += widths[i] + letterSpacingPx;
  }
}

/**
 * Generates a single crisp composite texture (hard #1b054f drop shadow + white Canva Sans text)
 * so every dragged Windows-popup stamp overlaps cleanly like a frozen window trail.
 */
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

  let maxLineW = 0;
  phrase.lines.forEach((line) => {
    const measured =
      ctx.measureText(line).width + spacingPx * Math.max(0, line.length - 1);
    if (measured > maxLineW) maxLineW = measured;
  });
  const totalTextH = phrase.lines.length * lineStep;

  // Hard dark-violet drop shadow (gives crisp stacked separation on every stamp)
  ctx.fillStyle = '#1b054f';
  phrase.lines.forEach((line, idx) => {
    drawTrackedText(ctx, line, width * 0.5 + 22, startY + idx * lineStep + 22, spacingPx);
  });

  // Crisp pure-white Canva Sans foreground
  ctx.fillStyle = '#ffffff';
  phrase.lines.forEach((line, idx) => {
    drawTrackedText(ctx, line, width * 0.5, startY + idx * lineStep, spacingPx);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  return {
    texture: tex,
    normHalfW: Math.min(0.49, (maxLineW * 0.5) / width + 0.014),
    normHalfH: Math.min(0.49, (totalTextH * 0.44) / height + 0.016),
  };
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

  // --- Renderer (NoToneMapping preserves exact #5e17eb brand hex) ---
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  // --- Scene & Flat 2D Orthographic Camera ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#5e17eb');

  const initialAspect = window.innerWidth / Math.max(window.innerHeight, 1);
  const camera = new THREE.OrthographicCamera(
    (-FRUSTUM_HEIGHT * initialAspect) / 2,
    (FRUSTUM_HEIGHT * initialAspect) / 2,
    FRUSTUM_HEIGHT / 2,
    -FRUSTUM_HEIGHT / 2,
    0.1,
    20
  );
  camera.position.set(0, 0, 10);

  // --- Post-Processing: Real-time JPEG Artifact Filter ---
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const jpegPass = new ShaderPass(JpegArtifactShader);
  jpegPass.uniforms.uResolution.value = new THREE.Vector2(
    window.innerWidth,
    window.innerHeight
  );
  composer.addPass(jpegPass);

  // --- Composite Textures ---
  const phraseAssets = PHRASES.map((p) => createCompositePhraseTexture(p));
  const maxNormHalfW = Math.max(...phraseAssets.map((a) => a.normHalfW));
  const maxNormHalfH = Math.max(...phraseAssets.map((a) => a.normHalfH));

  // --- 1. Minimalist #5e17eb Backdrop ---
  const backdropUniforms = { uTime: { value: 0 } };
  const backdropMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: backdropVertexShader,
      fragmentShader: backdropFragmentShader,
      uniforms: backdropUniforms,
      depthWrite: false,
    })
  );
  backdropMesh.position.z = -5;
  scene.add(backdropMesh);

  // --- 2. Pooled Windows-Popup Trail Stamps ---
  const textGeo = new THREE.PlaneGeometry(PLANE_W, PLANE_H);

  const stampPool = [];
  for (let i = 0; i < MAX_STAMPS; i++) {
    const uniforms = {
      uMap: { value: phraseAssets[0].texture },
      uFade: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: stampVertexShader,
      fragmentShader: stampFragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(textGeo, mat);
    mesh.visible = false;
    scene.add(mesh);

    stampPool.push({
      mesh,
      uniforms,
      age: STAMP_LIFETIME + 1,
      active: false,
    });
  }

  let nextPoolIdx = 0;
  let stampRenderOrder = 1;

  function spawnStamp(x, y, phraseIdx, scale) {
    const slot = stampPool[nextPoolIdx];
    nextPoolIdx = (nextPoolIdx + 1) % MAX_STAMPS;

    // Subtle 1-2px retro glitch step variance so it feels like a frozen Windows popup drag
    const jitterX = (Math.random() - 0.5) * 0.018 * scale;
    const jitterY = (Math.random() - 0.5) * 0.018 * scale;

    slot.uniforms.uMap.value = phraseAssets[phraseIdx].texture;
    slot.uniforms.uFade.value = 1.0;
    slot.mesh.position.set(x + jitterX, y + jitterY, -0.5);
    slot.mesh.scale.setScalar(scale);
    slot.mesh.renderOrder = stampRenderOrder++;
    slot.mesh.visible = true;
    slot.age = 0;
    slot.active = true;
  }

  // --- 3. Active Lead Foreground Text (always rendered cleanly on top) ---
  const leadUniforms = {
    uMap: { value: phraseAssets[0].texture },
    uFade: { value: 1.0 },
  };
  const leadMesh = new THREE.Mesh(
    textGeo,
    new THREE.ShaderMaterial({
      vertexShader: stampVertexShader,
      fragmentShader: stampFragmentShader,
      uniforms: leadUniforms,
      transparent: true,
      depthWrite: false,
    })
  );
  leadMesh.position.z = 0.0;
  leadMesh.renderOrder = 1_000_000_000;
  scene.add(leadMesh);

  // --- Viewport & DVD Physics ---
  let viewWidth = FRUSTUM_HEIGHT * initialAspect;
  let textScale = 1.0;

  const pos = { x: -viewWidth * 0.24, y: FRUSTUM_HEIGHT * 0.18 };
  const vel = { x: 1.085, y: -0.784 };
  let lastStampPos = { x: pos.x, y: pos.y };

  let currentIdx = 0;
  let bounceCooldown = 0;
  let simTime = 0;

  function handleResize() {
    const w = window.innerWidth;
    const h = Math.max(window.innerHeight, 1);
    const a = w / h;
    viewWidth = FRUSTUM_HEIGHT * a;

    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = FRUSTUM_HEIGHT / 2;
    camera.bottom = -FRUSTUM_HEIGHT / 2;
    camera.updateProjectionMatrix();

    backdropMesh.scale.set(viewWidth + 1, FRUSTUM_HEIGHT + 1, 1);
    textScale = Math.min(1.0, viewWidth / 12.5);
    leadMesh.scale.setScalar(textScale);

    renderer.setSize(w, h);
    composer.setSize(w, h);
    jpegPass.uniforms.uResolution.value.set(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // Drop initial stamp right where we begin
  spawnStamp(pos.x, pos.y, currentIdx, textScale);

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.05);
    const speedScale = reducedMotion ? 0.3 : 1.0;
    const dt = rawDt * speedScale;

    simTime += dt;
    bounceCooldown = Math.max(0, bounceCooldown - rawDt);
    backdropUniforms.uTime.value = simTime;

    // Move lead text
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;

    // Consistent visual glyph bounds for exact, single-trigger wall collisions
    const halfW = PLANE_W * textScale * maxNormHalfW;
    const halfH = PLANE_H * textScale * maxNormHalfH;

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
      // Stamp the outgoing phrase right at the corner/edge impact before swapping
      spawnStamp(pos.x, pos.y, currentIdx, textScale);
      lastStampPos = { x: pos.x, y: pos.y };

      bounceCooldown = 0.45;
      currentIdx = (currentIdx + 1) % PHRASES.length;
      leadUniforms.uMap.value = phraseAssets[currentIdx].texture;
    }

    // Distance-based discrete popup stamping along the trajectory
    const dx = pos.x - lastStampPos.x;
    const dy = pos.y - lastStampPos.y;
    const dist = Math.hypot(dx, dy);
    const step = STAMP_DISTANCE * textScale;

    if (dist >= step) {
      spawnStamp(pos.x, pos.y, currentIdx, textScale);
      lastStampPos = { x: pos.x, y: pos.y };
    }

    // Update lead position
    leadMesh.position.x = pos.x;
    leadMesh.position.y = pos.y;

    // Age & slowly fade all active stamps back into #5e17eb purple
    for (let i = 0; i < MAX_STAMPS; i++) {
      const slot = stampPool[i];
      if (!slot.active) continue;
      slot.age += rawDt;
      if (slot.age >= STAMP_LIFETIME) {
        slot.active = false;
        slot.mesh.visible = false;
      } else {
        slot.uniforms.uFade.value = 1.0 - slot.age / STAMP_LIFETIME;
      }
    }

    // Keep renderOrder bounded over multi-hour Twitch streams
    if (stampRenderOrder > 900_000_000) {
      stampRenderOrder = 1;
    }

    composer.render();
  }

  animate();
}

init();
