import * as THREE from 'three';

import { PHRASES, FONT_FAMILY } from './textTextures.js';
import { JpegArtifactShader } from './shaders.js';

const FRUSTUM_HEIGHT = 10;
// Massive bold hero typography (2x size) for the infinite video-feedback tunnel
const PLANE_W = 16.8;
const PLANE_H = 8.4;
const PHRASE_DURATION = 5.4;

const feedbackVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Real optical video-feedback pass:
 * Samples the previous frame slightly zoomed into infinity with soft multi-tap haze,
 * tiny organic camera tilt/drift, subtle analog chroma smear, and smooth decay back to #5e17eb.
 */
const feedbackFragmentShader = /* glsl */ `
  uniform sampler2D uPrevFrame;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uZoom;
  uniform float uAngle;
  uniform vec2 uShift;
  uniform float uDecay;

  varying vec2 vUv;

  vec2 transformUv(vec2 uv, float zoom, float angle, vec2 shift) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = uv - 0.5;
    p.x *= aspect;

    // Slight rotation & zoom-in/out like a camera pointed at its own display
    float c = cos(angle);
    float s = sin(angle);
    p = mat2(c, -s, s, c) * p;
    p /= zoom;

    p.x /= aspect;
    return p + 0.5 + shift;
  }

  vec3 sampleHazy(vec2 uv, vec2 texel) {
    // 9-tap soft optical haze blur + subtle analog R/B chromatic spread
    vec2 chromaOff = vec2(texel.x * 1.15, texel.y * 0.45);
    vec3 acc = vec3(0.0);

    vec2 o1 = texel * 1.65;
    vec2 o2 = texel * 2.85;

    // Center weighted
    vec3 c0 = vec3(
      texture2D(uPrevFrame, uv + chromaOff).r,
      texture2D(uPrevFrame, uv).g,
      texture2D(uPrevFrame, uv - chromaOff).b
    );
    acc += c0 * 0.34;

    // Cardinal taps
    acc += texture2D(uPrevFrame, uv + vec2(o1.x, 0.0)).rgb * 0.11;
    acc += texture2D(uPrevFrame, uv - vec2(o1.x, 0.0)).rgb * 0.11;
    acc += texture2D(uPrevFrame, uv + vec2(0.0, o1.y)).rgb * 0.11;
    acc += texture2D(uPrevFrame, uv - vec2(0.0, o1.y)).rgb * 0.11;

    // Diagonal outer haze taps
    acc += texture2D(uPrevFrame, uv + vec2(o2.x, o2.y)).rgb * 0.055;
    acc += texture2D(uPrevFrame, uv + vec2(-o2.x, o2.y)).rgb * 0.055;
    acc += texture2D(uPrevFrame, uv + vec2(o2.x, -o2.y)).rgb * 0.055;
    acc += texture2D(uPrevFrame, uv + vec2(-o2.x, -o2.y)).rgb * 0.055;

    return acc;
  }

  void main() {
    // Exact brand purple #5e17eb = rgb(94, 23, 235)
    vec3 brandPurple = vec3(0.3686, 0.0902, 0.9216);

    vec2 fbUv = transformUv(vUv, uZoom, uAngle, uShift);
    vec2 texel = 1.0 / max(uResolution, vec2(1.0));

    // Stay clean #5e17eb outside screen edges
    float inBounds =
      step(0.0, fbUv.x) * step(fbUv.x, 1.0) *
      step(0.0, fbUv.y) * step(fbUv.y, 1.0);

    vec3 prev = mix(brandPurple, sampleHazy(clamp(fbUv, 0.0, 1.0), texel), inBounds);

    // Gentle analog lavender tint lift on bright trails as they recede into infinity
    vec3 col = mix(prev, brandPurple, uDecay);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const fgVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fgFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.01) discard;
    gl_FragColor = tex;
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

  // Signature dark-violet hard drop shadow
  ctx.fillStyle = '#1b054f';
  phrase.lines.forEach((line, idx) => {
    drawTrackedText(ctx, line, width * 0.5 + 18, startY + idx * lineStep + 18, spacingPx);
  });

  // Crisp pure white Canva Sans foreground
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

  // --- Ping-Pong Render Targets for True Optical Video Feedback ---
  function makeTarget(w, h) {
    const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
    });
    return rt;
  }

  let rtRead = makeTarget(window.innerWidth, window.innerHeight);
  let rtWrite = makeTarget(window.innerWidth, window.innerHeight);

  // Clear both targets to exact #5e17eb on startup
  const brandColor = new THREE.Color('#5e17eb');
  renderer.setClearColor(brandColor, 1);
  renderer.setRenderTarget(rtRead);
  renderer.clear();
  renderer.setRenderTarget(rtWrite);
  renderer.clear();
  renderer.setRenderTarget(null);

  // --- Orthographic Camera for Feedback Composition ---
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

  // --- Feedback Scene (previous frame + fresh crisp hero text) ---
  const fbScene = new THREE.Scene();

  const feedbackUniforms = {
    uPrevFrame: { value: rtRead.texture },
    uResolution: { value: new THREE.Vector2(window.innerWidth * dpr, window.innerHeight * dpr) },
    uTime: { value: 0 },
    uZoom: { value: 0.958 },
    uAngle: { value: 0.008 },
    uShift: { value: new THREE.Vector2(0.0, 0.0) },
    uDecay: { value: 0.022 },
  };

  const feedbackQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: feedbackVertexShader,
      fragmentShader: feedbackFragmentShader,
      uniforms: feedbackUniforms,
      depthWrite: false,
    })
  );
  feedbackQuad.position.z = -2;
  fbScene.add(feedbackQuad);

  const phraseTextures = PHRASES.map((p) => createCompositePhraseTexture(p));

  const fgUniforms = {
    uMap: { value: phraseTextures[0] },
  };
  const fgMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PLANE_W, PLANE_H),
    new THREE.ShaderMaterial({
      vertexShader: fgVertexShader,
      fragmentShader: fgFragmentShader,
      uniforms: fgUniforms,
      transparent: true,
      depthWrite: false,
    })
  );
  fgMesh.position.z = 0;
  fbScene.add(fgMesh);

  // --- Screen Output Scene (applies the 30% 8x8 JPEG artifact filter on top) ---
  const screenScene = new THREE.Scene();
  const screenCamera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10);
  screenCamera.position.z = 1;

  const screenUniforms = THREE.UniformsUtils.clone(JpegArtifactShader.uniforms);
  screenUniforms.tDiffuse.value = rtWrite.texture;
  screenUniforms.uResolution.value = new THREE.Vector2(window.innerWidth, window.innerHeight);

  const screenQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      vertexShader: JpegArtifactShader.vertexShader,
      fragmentShader: JpegArtifactShader.fragmentShader,
      uniforms: screenUniforms,
      depthWrite: false,
    })
  );
  screenScene.add(screenQuad);

  // --- Resize Handling ---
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

    feedbackQuad.scale.set(viewWidth, FRUSTUM_HEIGHT, 1);
    const fit = Math.min(1.05, viewWidth / 11.4);
    fgMesh.scale.setScalar(fit);

    renderer.setSize(w, h);

    const rw = Math.max(1, Math.floor(w * dpr));
    const rh = Math.max(1, Math.floor(h * dpr));
    rtRead.setSize(rw, rh);
    rtWrite.setSize(rw, rh);

    // Re-seed clean purple after resize
    renderer.setClearColor(brandColor, 1);
    renderer.setRenderTarget(rtRead);
    renderer.clear();
    renderer.setRenderTarget(rtWrite);
    renderer.clear();
    renderer.setRenderTarget(null);

    feedbackUniforms.uResolution.value.set(rw, rh);
    screenUniforms.uResolution.value.set(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // --- Autonomous Infinite Video Feedback Loop ---
  let currentIdx = 0;
  let phraseTimer = 0;
  let animTime = 0;
  let feedbackAccum = 0;
  const FEEDBACK_STEP = 1 / 60; // framerate-independent recursion speed

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.05);
    const motionScale = reducedMotion ? 0.35 : 1.0;

    animTime += rawDt * motionScale;
    phraseTimer += rawDt;

    if (phraseTimer >= PHRASE_DURATION) {
      phraseTimer = 0;
      currentIdx = (currentIdx + 1) % PHRASES.length;
      fgUniforms.uMap.value = phraseTextures[currentIdx];
    }

    // Slow, sweeping optical camera-tripod drift so the infinite tunnel curls lazily
    const sway = reducedMotion ? 0.25 : 1.0;
    feedbackUniforms.uTime.value = animTime;
    // Zoom < 1.0 pulls previous frames inward toward infinity; gentle breathe keeps it hypnotic
    feedbackUniforms.uZoom.value = 0.956 + Math.sin(animTime * 0.21) * 0.008 * sway;
    feedbackUniforms.uAngle.value = Math.sin(animTime * 0.16) * 0.024 * sway;
    feedbackUniforms.uShift.value.set(
      Math.cos(animTime * 0.19) * 0.0085 * sway,
      Math.sin(animTime * 0.14) * 0.0068 * sway
    );

    // Wide, slow, dreamy floating wiggle, tilt & elastic wobble on the foreground text
    fgMesh.position.x =
      (Math.sin(animTime * 0.22) * 0.95 + Math.sin(animTime * 0.41) * 0.28) * sway;
    fgMesh.position.y =
      (Math.cos(animTime * 0.17) * 0.58 + Math.cos(animTime * 0.34) * 0.18) * sway;
    fgMesh.rotation.z =
      (Math.sin(animTime * 0.26) * 0.135 + Math.sin(animTime * 0.52) * 0.042) * sway;

    const baseFit = Math.min(
      1.05,
      (FRUSTUM_HEIGHT * (window.innerWidth / Math.max(window.innerHeight, 1))) / 11.4
    );
    const wobbleX = 1.0 + Math.sin(animTime * 0.38) * 0.065 * sway;
    const wobbleY = 1.0 + Math.cos(animTime * 0.31) * 0.065 * sway;
    fgMesh.scale.set(baseFit * wobbleX, baseFit * wobbleY, 1);

    // Step ping-pong feedback at a steady 60Hz cadence so tunnel depth stays identical on 60Hz/144Hz monitors
    feedbackAccum += rawDt;
    const steps = Math.min(3, Math.floor(feedbackAccum / FEEDBACK_STEP));
    if (steps > 0) {
      feedbackAccum -= steps * FEEDBACK_STEP;
      for (let s = 0; s < steps; s++) {
        feedbackUniforms.uPrevFrame.value = rtRead.texture;
        renderer.setRenderTarget(rtWrite);
        renderer.render(fbScene, camera);

        const tmp = rtRead;
        rtRead = rtWrite;
        rtWrite = tmp;
      }
    }

    // Present latest feedback frame to screen with the 30% 8x8 JPEG filter
    screenUniforms.tDiffuse.value = rtRead.texture;
    renderer.setRenderTarget(null);
    renderer.render(screenScene, screenCamera);
  }

  animate();
}

init();
