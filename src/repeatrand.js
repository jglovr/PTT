import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

import { FONT_FAMILY } from './textTextures.js';
import { JpegArtifactShader } from './shaders.js';

const FRUSTUM_HEIGHT = 10;

const repeatVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Crisp infinite scrolling step-and-repeat shader over exact #5e17eb purple.
 */
const repeatFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uRepeat;
  uniform vec2 uOffset;

  varying vec2 vUv;

  void main() {
    // Exact signature brand purple #5e17eb = rgb(94, 23, 235)
    vec3 brandPurple = vec3(0.3686, 0.0902, 0.9216);

    vec2 uv = vUv * uRepeat + uOffset;
    vec4 tex = texture2D(uMap, uv);

    vec3 col = mix(brandPurple, tex.rgb, tex.a);
    gl_FragColor = vec4(col, 1.0);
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
 * Generates a high-DPI seamless tileable brick-offset step-and-repeat texture
 * matching repeat.html (+40% larger text & +20% wider spacing).
 */
function createStepAndRepeatTexture() {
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

  const entries = [
    { lines: ['Purple', 'Team'], fontSize: 82, lineHeight: 0.812 },
    { lines: ['Coming', 'Soon'], fontSize: 77, lineHeight: 0.812 },
    { lines: ['Purple', 'Team'], fontSize: 82, lineHeight: 0.812 },
    { lines: ['Good To', 'Watch'], fontSize: 73, lineHeight: 0.821 },
  ];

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

      // Signature hard dark-violet drop shadow
      ctx.fillStyle = '#1b054f';
      entry.lines.forEach((line, i) => {
        drawTrackedText(ctx, line, cx + 6, startY + i * lineStep + 6, spacingPx);
      });

      // Crisp pure-white Canva Sans foreground
      ctx.fillStyle = '#ffffff';
      entry.lines.forEach((line, i) => {
        drawTrackedText(ctx, line, cx, startY + i * lineStep, spacingPx);
      });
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

  // --- Renderer ---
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
    10
  );
  camera.position.set(0, 0, 5);

  // --- Post-Processing: Matching 30% 8x8 JPEG Artifact Filter ---
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const jpegPass = new ShaderPass(JpegArtifactShader);
  jpegPass.uniforms.uResolution.value = new THREE.Vector2(
    window.innerWidth,
    window.innerHeight
  );
  composer.addPass(jpegPass);

  // --- Full-Bleed Step & Repeat Plane ---
  const patternTex = createStepAndRepeatTexture();

  const repeatUniforms = {
    uMap: { value: patternTex },
    uRepeat: { value: new THREE.Vector2(0.65 * initialAspect, 0.65) },
    uOffset: { value: new THREE.Vector2(0, 0) },
  };

  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: repeatVertexShader,
      fragmentShader: repeatFragmentShader,
      uniforms: repeatUniforms,
      depthWrite: false,
    })
  );
  scene.add(quad);

  function handleResize() {
    const w = window.innerWidth;
    const h = Math.max(window.innerHeight, 1);
    const a = w / h;
    const viewWidth = FRUSTUM_HEIGHT * a;

    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = FRUSTUM_HEIGHT / 2;
    camera.bottom = -FRUSTUM_HEIGHT / 2;
    camera.updateProjectionMatrix();

    quad.scale.set(viewWidth, FRUSTUM_HEIGHT, 1);

    const tilesY = 0.65;
    repeatUniforms.uRepeat.value.set(tilesY * a, tilesY);

    renderer.setSize(w, h);
    composer.setSize(w, h);
    jpegPass.uniforms.uResolution.value.set(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // --- Gradually Wandering Random Scroll Direction ---
  const SCROLL_SPEED = 0.054; // calm steady speed matching repeat.html
  const scrollOffset = new THREE.Vector2(0, 0);

  // Start at a random heading and smoothly steer toward random turn rates over time
  let angle = Math.random() * Math.PI * 2;
  let angularVel = 0;
  let targetAngularVel = (Math.random() - 0.5) * 0.36;
  let nextTurnTimer = 2.5 + Math.random() * 4.0;

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.05);
    const speedScale = reducedMotion ? 0.25 : 1.0;
    const dt = rawDt * speedScale;

    // Periodically pick a new gentle random curve rate (clockwise, counter-clockwise, or straighter)
    nextTurnTimer -= rawDt;
    if (nextTurnTimer <= 0) {
      nextTurnTimer = 3.0 + Math.random() * 5.0;
      // Pick a smooth random turn rate in [-0.32, +0.32] rad/s
      targetAngularVel = (Math.random() - 0.5) * 0.64;
    }

    // Critically smooth angular inertia so direction shifts feel completely gradual & fluid
    const steerLerp = 1 - Math.exp(-rawDt * 0.55);
    angularVel = THREE.MathUtils.lerp(angularVel, targetAngularVel, steerLerp);
    angle += angularVel * dt;

    const vx = Math.cos(angle) * SCROLL_SPEED;
    const vy = Math.sin(angle) * SCROLL_SPEED;

    scrollOffset.x = (((scrollOffset.x + vx * dt) % 1.0) + 1.0) % 1.0;
    scrollOffset.y = (((scrollOffset.y + vy * dt) % 1.0) + 1.0) % 1.0;
    repeatUniforms.uOffset.value.copy(scrollOffset);

    composer.render();
  }

  animate();
}

init();
