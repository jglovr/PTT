export const backdropVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Pure minimalist #5e17eb purple backdrop with ultra-subtle tonal depth
 * and fine anti-banding dither for clean Twitch / OBS encoding.
 */
export const backdropFragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    // Exact signature brand purple #5e17eb = rgb(94, 23, 235)
    vec3 basePurple = vec3(0.3686, 0.0902, 0.9216);
    vec3 subtleDeep = vec3(0.325, 0.072, 0.855);

    // Very gentle, barely-there diagonal tonal gradient
    float grad = smoothstep(0.0, 1.25, length(vUv - vec2(0.28, 0.72)));
    vec3 col = mix(basePurple, subtleDeep, grad * 0.22);

    // Whisper-fine dither to avoid gradient banding in stream compression
    float dither = (hash(gl_FragCoord.xy + fract(uTime * 0.1)) - 0.5) * 0.008;
    col += dither;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const echoVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Clean, razor-sharp 2D typography & minimalist parallax echo shader.
 */
export const echoFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    float alpha = texture2D(uMap, vUv).a * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/**
 * Real-time JPEG compression artifact filter:
 * Prominent 8x8 DCT-style square macroblocks, 8x8 chroma block subsampling,
 * per-block quantization error, and crunchy mosquito ringing around high-contrast edges.
 */
export const JpegArtifactShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: null },
    uStrength: { value: 0.92 },
    uMix: { value: 0.30 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uStrength;
    uniform float uMix;
    varying vec2 vUv;

    vec3 rgb2ycbcr(vec3 c) {
      float y  =  0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
      float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b + 0.5;
      float cr =  0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b + 0.5;
      return vec3(y, cb, cr);
    }

    vec3 ycbcr2rgb(vec3 ycc) {
      float cb = ycc.y - 0.5;
      float cr = ycc.z - 0.5;
      float r = ycc.x + 1.402 * cr;
      float g = ycc.x - 0.344136 * cb - 0.714136 * cr;
      float b = ycc.x + 1.772 * cb;
      return clamp(vec3(r, g, b), 0.0, 1.0);
    }

    float hash21(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec2 res = max(uResolution, vec2(1.0));
      vec2 px = vUv * res;

      // 8x8 JPEG macroblock coordinates
      float blockSize = 8.0;
      vec2 blockId = floor(px / blockSize);
      vec2 inBlock = fract(px / blockSize);
      vec2 blockOrigin = blockId * blockSize;

      // Sample 4 quadrants inside the 8x8 block for authentic DCT DC-term & block activity
      vec3 b00 = texture2D(tDiffuse, (blockOrigin + vec2(2.0, 2.0)) / res).rgb;
      vec3 b10 = texture2D(tDiffuse, (blockOrigin + vec2(6.0, 2.0)) / res).rgb;
      vec3 b01 = texture2D(tDiffuse, (blockOrigin + vec2(2.0, 6.0)) / res).rgb;
      vec3 b11 = texture2D(tDiffuse, (blockOrigin + vec2(6.0, 6.0)) / res).rgb;
      vec3 colBlockAvg = (b00 + b10 + b01 + b11) * 0.25;

      // Also sample neighbor 8x8 blocks to detect edges bleeding across macroblock boundaries
      vec3 colNeighborX = texture2D(tDiffuse, (blockOrigin + vec2(12.0, 4.0)) / res).rgb;
      vec3 colNeighborY = texture2D(tDiffuse, (blockOrigin + vec2(4.0, 12.0)) / res).rgb;

      vec3 colFull = texture2D(tDiffuse, vUv).rgb;

      // Block contrast & edge energy (strongest around text, drop shadows, and fading trail)
      float intraVar =
        length(b00 - colBlockAvg) + length(b10 - colBlockAvg) +
        length(b01 - colBlockAvg) + length(b11 - colBlockAvg);
      float interVar =
        length(colNeighborX - colBlockAvg) + length(colNeighborY - colBlockAvg);
      float blockActivity = clamp(intraVar * 0.95 + interVar * 0.85, 0.0, 1.0);

      vec3 yccFull = rgb2ycbcr(colFull);
      vec3 yccBlock = rgb2ycbcr(colBlockAvg);

      // Quantize luminance & chroma heavily into chunky 8x8 square blocks
      float ySteps = mix(44.0, 16.0, uStrength);
      float cSteps = mix(22.0, 8.0, uStrength);

      // Pull low/mid-contrast pixels (like the fading trail) strongly toward their 8x8 square average
      float blockFlatten = mix(0.48, 0.22, smoothstep(0.15, 0.85, length(colFull - colBlockAvg))) * uStrength;
      float y = mix(yccFull.x, yccBlock.x, blockFlatten);
      y = floor(y * ySteps + 0.5) / ySteps;

      // Full 8x8 square chroma blocks (creates crisp little colored square artifacts around edges)
      vec2 cbcr = mix(yccFull.yz, yccBlock.yz, 0.88 * uStrength);
      cbcr = floor(cbcr * cSteps + 0.5) / cSteps;

      // Per-block quantization jitter + DCT square artifact patterns inside active 8x8 blocks
      float rndA = hash21(blockId) - 0.5;
      float rndB = hash21(blockId + vec2(37.2, 19.8)) - 0.5;
      float dctBasis =
        cos(inBlock.x * 3.14159265 * 2.0) * cos(inBlock.y * 3.14159265 * 2.0) * 0.55 +
        cos(inBlock.x * 3.14159265 * 4.0) * cos(inBlock.y * 3.14159265 * 3.0) * 0.45;

      // Add subtle occasional artifact squares even in gentle gradients, stronger around text/trail
      float squareNoise = (0.018 + blockActivity * 0.085) * uStrength;
      y += (rndA * 0.72 + dctBasis * 0.55) * squareNoise;
      cbcr += vec2(rndA, rndB) * (0.014 + blockActivity * 0.055) * uStrength;

      // Crisp 8x8 macroblock grid edge step (visible little square outlines around active areas)
      float borderX = step(0.875, inBlock.x) + step(inBlock.x, 0.125) * 0.4;
      float borderY = step(0.875, inBlock.y) + step(inBlock.y, 0.125) * 0.4;
      float blockEdge = clamp(borderX + borderY, 0.0, 1.0);
      y += (rndB > 0.0 ? 1.0 : -1.0) * blockEdge * (0.01 + blockActivity * 0.038) * uStrength;

      vec3 outRgb = ycbcr2rgb(vec3(clamp(y, 0.0, 1.0), clamp(cbcr, 0.0, 1.0)));
      gl_FragColor = vec4(mix(colFull, outRgb, uMix), 1.0);
    }
  `,
};
