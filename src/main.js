import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

import { PHRASES, createPhraseTextures } from './textTextures.js';
import {
  backdropVertexShader,
  backdropFragmentShader,
  echoVertexShader,
  echoFragmentShader,
  JpegArtifactShader,
} from './shaders.js';

const FRUSTUM_HEIGHT = 10;
const PLANE_W = 4.68;
const PLANE_H = 2.34;
const HISTORY_LEN = 90; // ~1.5s of path history at 60fps for echo trail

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

  // --- Generate Crisp Canva Sans Phrase Textures ---
  const phraseTextures = PHRASES.map((p) => createPhraseTextures(p));

  // --- 1. Minimalist #5e17eb Backdrop ---
  const backdropUniforms = {
    uTime: { value: 0 },
  };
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

  // --- 2. DVD Screensaver Text & Path-Following Parallax Echoes ---
  const textGeo = new THREE.PlaneGeometry(PLANE_W, PLANE_H);

  // Echo layers sample the DVD's actual position history (`trailSeconds` behind)
  const echoConfigs = [
    // Furthest whisper outline echo
    {
      kind: 'outline',
      z: -1.4,
      trailSeconds: 0.115,
      staticOffsetX: 0.0,
      staticOffsetY: 0.0,
      color: '#ffffff',
      opacity: 0.09,
      fadeDelay: 0.16,
    },
    // Second soft translucent lavender echo
    {
      kind: 'fill',
      z: -1.1,
      trailSeconds: 0.078,
      staticOffsetX: 0.0,
      staticOffsetY: 0.0,
      color: '#cbb3ff',
      opacity: 0.16,
      fadeDelay: 0.1,
    },
    // Closest deep violet echo
    {
      kind: 'fill',
      z: -0.8,
      trailSeconds: 0.048,
      staticOffsetX: 0.0,
      staticOffsetY: 0.0,
      color: '#2d0880',
      opacity: 0.34,
      fadeDelay: 0.05,
    },
    // Signature crisp dark-violet drop shadow trailing along the same motion path
    {
      kind: 'fill',
      z: -0.4,
      trailSeconds: 0.028,
      staticOffsetX: 0.0,
      staticOffsetY: 0.0,
      color: '#1b054f',
      opacity: 0.88,
      fadeDelay: 0.02,
    },
    // Crisp pure white foreground text
    {
      kind: 'fill',
      z: 0.0,
      trailSeconds: 0.0,
      staticOffsetX: 0.0,
      staticOffsetY: 0.0,
      color: '#ffffff',
      opacity: 1.0,
      fadeDelay: 0.0,
    },
  ];

  const echoLayers = echoConfigs.map((cfg) => {
    const startTex = cfg.kind === 'outline' ? phraseTextures[0].outline : phraseTextures[0].fill;
    const uniforms = {
      uMap: { value: startTex },
      uColor: { value: new THREE.Color(cfg.color) },
      uOpacity: { value: cfg.opacity },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: echoVertexShader,
      fragmentShader: echoFragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(textGeo, mat);
    mesh.position.z = cfg.z;
    scene.add(mesh);

    return { mesh, uniforms, cfg };
  });

  // --- Viewport & DVD Physics State ---
  let viewWidth = FRUSTUM_HEIGHT * initialAspect;
  let textScale = 1.0;

  // Start off-center in the upper-left quadrant, gliding diagonally
  const pos = { x: -viewWidth * 0.24, y: FRUSTUM_HEIGHT * 0.18 };
  const vel = { x: 1.085, y: -0.784 }; // calm, steady diagonal DVD speed (30% slower)

  // Path history for smooth time-indexed echo sampling
  const history = [];
  let simTime = 0;

  function seedHistory(x, y) {
    history.length = 0;
    for (let i = 0; i < HISTORY_LEN; i++) {
      history.push({ t: simTime - (HISTORY_LEN - 1 - i) * 0.016, x, y });
    }
  }
  seedHistory(pos.x, pos.y);

  function sampleHistoryAt(targetTime) {
    if (history.length === 0) return pos;
    if (targetTime <= history[0].t) return history[0];
    const last = history[history.length - 1];
    if (targetTime >= last.t) return last;

    // Linear scan from newest (fast for <= 90 entries)
    for (let i = history.length - 2; i >= 0; i--) {
      const a = history[i];
      const b = history[i + 1];
      if (targetTime >= a.t && targetTime <= b.t) {
        const span = Math.max(b.t - a.t, 0.00001);
        const f = (targetTime - a.t) / span;
        return {
          x: a.x + (b.x - a.x) * f,
          y: a.y + (b.y - a.y) * f,
        };
      }
    }
    return last;
  }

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

    for (const layer of echoLayers) {
      layer.mesh.scale.setScalar(textScale);
    }

    renderer.setSize(w, h);
    composer.setSize(w, h);
    jpegPass.uniforms.uResolution.value.set(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // --- Phrase Transition State (instant swap, strictly once per wall impact) ---
  let currentIdx = 0;
  let bounceCooldown = 0;

  // Use consistent max glyph bounds across all phrases so swapping text never re-triggers an edge hit
  const maxNormHalfW = Math.max(...phraseTextures.map((t) => t.normHalfW));
  const maxNormHalfH = Math.max(...phraseTextures.map((t) => t.normHalfH));

  function triggerNextPhrase() {
    if (bounceCooldown > 0) return;
    bounceCooldown = 0.45;
    currentIdx = (currentIdx + 1) % PHRASES.length;

    const nextPair = phraseTextures[currentIdx];
    for (const layer of echoLayers) {
      layer.uniforms.uMap.value =
        layer.cfg.kind === 'outline' ? nextPair.outline : nextPair.fill;
    }
  }

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.05);
    const speedScale = reducedMotion ? 0.3 : 1.0;
    const dt = rawDt * speedScale;

    simTime += dt;
    bounceCooldown = Math.max(0, bounceCooldown - rawDt);
    backdropUniforms.uTime.value = simTime;

    // Move DVD position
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

    if (bounced) {
      triggerNextPhrase();
    }

    // Record path sample
    history.push({ t: simTime, x: pos.x, y: pos.y });
    if (history.length > HISTORY_LEN) {
      history.shift();
    }

    // Position foreground, drop shadow, and path-following echoes
    for (const layer of echoLayers) {
      const { mesh, cfg } = layer;
      const sample =
        cfg.trailSeconds > 0 ? sampleHistoryAt(simTime - cfg.trailSeconds) : pos;
      mesh.position.x = sample.x + cfg.staticOffsetX * textScale;
      mesh.position.y = sample.y + cfg.staticOffsetY * textScale;
    }

    composer.render();
  }

  animate();
}

init();
