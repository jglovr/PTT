// Standalone Web Audio FM-Synth Sitcom Jazz Jukebox extracted from jazz.html
// Flattened to jazz.html's exact default values (zero UI, auto-cycles 8 songs every 60s).

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const SONG_DURATION_SEC = 60;

// Exact default settings from jazz.html
const DEFAULTS = {
  tempo: 90,
  reverb: 1.00,
  warmTone: 0.80,
  master: 0.40,
  mix: { clarinet: 0.85, piano: 0.85, drums: 0.84 },
};

const DEGREE_LIBRARY = {
  I69:         { off: 0,  pcs: [4, 7, 9, 2],   scale: [0, 2, 4, 6, 7, 9, 11], tones: [0, 4, 7, 9, 2] },
  Imaj9:       { off: 0,  pcs: [4, 7, 11, 2],  scale: [0, 2, 4, 6, 7, 9, 11], tones: [0, 4, 7, 11, 2] },
  I7:          { off: 0,  pcs: [4, 9, 10, 2],  scale: [0, 2, 4, 5, 7, 9, 10], tones: [0, 4, 7, 10, 2] },
  sharpIdim:   { off: 1,  pcs: [3, 6, 9, 0],   scale: [0, 2, 3, 5, 6, 8, 9, 11], tones: [0, 3, 6, 9] },
  ii9:         { off: 2,  pcs: [3, 7, 10, 2],  scale: [0, 2, 3, 5, 7, 9, 10], tones: [0, 3, 7, 10, 2] },
  II13:        { off: 2,  pcs: [4, 9, 10, 2],  scale: [0, 2, 4, 6, 7, 9, 10], tones: [0, 4, 9, 10, 2] },
  iii9:        { off: 4,  pcs: [3, 7, 10, 2],  scale: [0, 2, 3, 5, 7, 9, 10], tones: [0, 3, 7, 10, 2] },
  III7b9:      { off: 4,  pcs: [4, 7, 10, 1],  scale: [0, 1, 4, 5, 7, 8, 10], tones: [0, 4, 7, 10, 1] },
  IVmaj9:      { off: 5,  pcs: [4, 7, 11, 2],  scale: [0, 2, 4, 6, 7, 9, 11], tones: [0, 4, 7, 11, 2] },
  ivm6:        { off: 5,  pcs: [3, 7, 9, 2],   scale: [0, 2, 3, 5, 7, 9, 10], tones: [0, 3, 7, 9, 2] },
  sharpIVm7b5: { off: 6,  pcs: [3, 6, 10, 2],  scale: [0, 2, 3, 5, 6, 8, 10], tones: [0, 3, 6, 10] },
  V13sus:      { off: 7,  pcs: [5, 7, 9, 10],  scale: [0, 2, 4, 5, 7, 9, 10], tones: [0, 5, 7, 9, 2] },
  V13:         { off: 7,  pcs: [4, 9, 10, 2],  scale: [0, 2, 4, 5, 7, 9, 10], tones: [0, 4, 9, 10, 2] },
  V7b13:       { off: 7,  pcs: [4, 8, 10, 2],  scale: [0, 2, 4, 5, 7, 8, 10], tones: [0, 4, 8, 10, 2] },
  vi9:         { off: 9,  pcs: [3, 7, 10, 2],  scale: [0, 2, 3, 5, 7, 9, 10], tones: [0, 3, 7, 10, 2] },
  VI7b13:      { off: 9,  pcs: [4, 8, 10, 2],  scale: [0, 2, 4, 5, 7, 8, 10], tones: [0, 4, 8, 10, 2] },
  bII13:       { off: 1,  pcs: [4, 6, 10, 2],  scale: [0, 2, 4, 6, 7, 9, 10], tones: [0, 4, 6, 10, 2] },
  bIIImaj9:    { off: 3,  pcs: [4, 7, 11, 2],  scale: [0, 2, 4, 6, 7, 9, 11], tones: [0, 4, 7, 11, 2] },
  bVImaj9:     { off: 8,  pcs: [4, 7, 11, 2],  scale: [0, 2, 4, 6, 7, 9, 11], tones: [0, 4, 7, 11, 2] },
  bVII13:      { off: 10, pcs: [4, 9, 10, 2],  scale: [0, 2, 4, 6, 7, 9, 10], tones: [0, 4, 9, 10, 2] },
};

const SONGBOOK = [
  {
    keyPC: 9, mod1: 3, bridgeMod: 5, climaxMod: 2,
    swing: 42, drumGroove: 'pineapple', bassGroove: 'bounce', anchorIdx: 5,
    chartA: ['I69', 'VI7b13', 'ii9', 'V13'],
    chartB: ['IVmaj9', 'ivm6', 'iii9', 'VI7b13'],
    themeA: [
      { s: 0, d: 2, deg: 0, acc: true, stac: true },
      { s: 2, d: 1, deg: 1, acc: false, stac: true },
      { s: 3, d: 3, deg: 3, acc: true, stac: false },
      { s: 6, d: 2, deg: 2, acc: false, stac: true },
      { s: 8, d: 2, deg: 4, acc: true, stac: true },
      { s: 11, d: 4, deg: 2, acc: true, stac: false },
    ],
    themeB: [
      { s: 0, d: 4, deg: 4, acc: true, stac: false },
      { s: 4, d: 2, deg: 3, acc: false, stac: true },
      { s: 6, d: 4, deg: 5, acc: true, stac: false },
      { s: 10, d: 2, deg: 4, acc: false, stac: true },
      { s: 12, d: 3, deg: 2, acc: true, stac: false },
    ],
  },
  {
    keyPC: 0, mod1: 3, bridgeMod: 8, climaxMod: 2,
    swing: 26, drumGroove: 'fusion', bassGroove: 'bounce', anchorIdx: 6,
    chartA: ['Imaj9', 'bIIImaj9', 'bVImaj9', 'V13sus'],
    chartB: ['iii9', 'VI7b13', 'ii9', 'V13'],
    themeA: [
      { s: 0, d: 1, deg: 0, acc: true, stac: false },
      { s: 1, d: 1, deg: 1, acc: false, stac: false },
      { s: 2, d: 2, deg: 2, acc: true, stac: true },
      { s: 4, d: 2, deg: 4, acc: true, stac: true },
      { s: 6, d: 5, deg: 5, acc: true, stac: false },
      { s: 12, d: 2, deg: 4, acc: false, stac: true },
      { s: 14, d: 2, deg: 2, acc: false, stac: false },
    ],
    themeB: [
      { s: 0, d: 3, deg: 3, acc: true, stac: false },
      { s: 3, d: 3, deg: 2, acc: true, stac: false },
      { s: 6, d: 2, deg: 0, acc: false, stac: true },
      { s: 8, d: 6, deg: 4, acc: true, stac: false },
    ],
  },
  {
    keyPC: 5, mod1: 2, bridgeMod: 5, climaxMod: 1,
    swing: 48, drumGroove: 'sitcom', bassGroove: 'walk', anchorIdx: 5,
    chartA: ['I69', 'sharpIdim', 'ii9', 'V13'],
    chartB: ['iii9', 'VI7b13', 'II13', 'V13'],
    themeA: [
      { s: 0, d: 2, deg: 2, acc: true, stac: true },
      { s: 3, d: 2, deg: 2, acc: true, stac: true },
      { s: 6, d: 2, deg: 4, acc: true, stac: true },
      { s: 8, d: 2, deg: 5, acc: false, stac: false },
      { s: 10, d: 5, deg: 3, acc: true, stac: false },
    ],
    themeB: [
      { s: 0, d: 3, deg: 5, acc: true, stac: false },
      { s: 4, d: 2, deg: 4, acc: false, stac: true },
      { s: 6, d: 3, deg: 3, acc: true, stac: false },
      { s: 10, d: 2, deg: 2, acc: false, stac: true },
      { s: 12, d: 3, deg: 4, acc: true, stac: false },
    ],
  },
  {
    keyPC: 3, mod1: 4, bridgeMod: 5, climaxMod: 2,
    swing: 16, drumGroove: 'bossa', bassGroove: 'bossa', anchorIdx: 5,
    chartA: ['Imaj9', 'vi9', 'ii9', 'V13sus'],
    chartB: ['IVmaj9', 'bVII13', 'iii9', 'VI7b13'],
    themeA: [
      { s: 0, d: 3, deg: 2, acc: true, stac: false },
      { s: 3, d: 3, deg: 4, acc: true, stac: false },
      { s: 6, d: 2, deg: 3, acc: false, stac: true },
      { s: 8, d: 2, deg: 2, acc: false, stac: false },
      { s: 10, d: 5, deg: 1, acc: true, stac: false },
    ],
    themeB: [
      { s: 2, d: 2, deg: 3, acc: false, stac: false },
      { s: 4, d: 2, deg: 4, acc: true, stac: false },
      { s: 6, d: 4, deg: 6, acc: true, stac: false },
      { s: 11, d: 4, deg: 4, acc: true, stac: false },
    ],
  },
  {
    keyPC: 10, mod1: 3, bridgeMod: 5, climaxMod: 2,
    swing: 45, drumGroove: 'sitcom', bassGroove: 'walk', anchorIdx: 5,
    chartA: ['I69', 'VI7b13', 'ii9', 'V13'],
    chartB: ['sharpIVm7b5', 'ivm6', 'iii9', 'VI7b13'],
    themeA: [
      { s: 0, d: 2, deg: 0, acc: true, stac: true },
      { s: 2, d: 2, deg: 2, acc: false, stac: true },
      { s: 4, d: 2, deg: 4, acc: true, stac: true },
      { s: 6, d: 3, deg: 5, acc: true, stac: false },
      { s: 10, d: 2, deg: 4, acc: false, stac: true },
      { s: 12, d: 3, deg: 2, acc: true, stac: false },
    ],
    themeB: [
      { s: 0, d: 2, deg: 5, acc: true, stac: true },
      { s: 3, d: 2, deg: 4, acc: true, stac: true },
      { s: 6, d: 2, deg: 3, acc: true, stac: true },
      { s: 8, d: 6, deg: 2, acc: true, stac: false },
    ],
  },
  {
    keyPC: 2, mod1: 3, bridgeMod: 7, climaxMod: 1,
    swing: 38, drumGroove: 'funk', bassGroove: 'bounce', anchorIdx: 4,
    chartA: ['vi9', 'II13', 'Imaj9', 'VI7b13'],
    chartB: ['IVmaj9', 'III7b9', 'vi9', 'II13'],
    themeA: [
      { s: 0, d: 3, deg: 1, acc: true, stac: false },
      { s: 4, d: 1, deg: 2, acc: false, stac: false },
      { s: 5, d: 1, deg: 3, acc: false, stac: false },
      { s: 6, d: 3, deg: 4, acc: true, stac: false },
      { s: 10, d: 2, deg: 2, acc: true, stac: true },
      { s: 13, d: 2, deg: 1, acc: false, stac: true },
    ],
    themeB: [
      { s: 0, d: 4, deg: 4, acc: true, stac: false },
      { s: 6, d: 2, deg: 5, acc: true, stac: true },
      { s: 8, d: 2, deg: 4, acc: false, stac: true },
      { s: 10, d: 5, deg: 3, acc: true, stac: false },
    ],
  },
  {
    keyPC: 7, mod1: 5, bridgeMod: 3, climaxMod: 2,
    swing: 44, drumGroove: 'sitcom', bassGroove: 'walk', anchorIdx: 5,
    chartA: ['Imaj9', 'I7', 'IVmaj9', 'ivm6'],
    chartB: ['iii9', 'VI7b13', 'ii9', 'V13'],
    themeA: [
      { s: 0, d: 4, deg: 2, acc: true, stac: false },
      { s: 4, d: 2, deg: 3, acc: false, stac: false },
      { s: 6, d: 4, deg: 4, acc: true, stac: false },
      { s: 11, d: 2, deg: 2, acc: false, stac: true },
      { s: 13, d: 3, deg: 1, acc: true, stac: false },
    ],
    themeB: [
      { s: 0, d: 2, deg: 4, acc: true, stac: true },
      { s: 2, d: 2, deg: 5, acc: false, stac: true },
      { s: 4, d: 4, deg: 6, acc: true, stac: false },
      { s: 10, d: 5, deg: 4, acc: true, stac: false },
    ],
  },
  {
    keyPC: 8, mod1: 4, bridgeMod: 5, climaxMod: 2,
    swing: 24, drumGroove: 'fusion', bassGroove: 'bossa', anchorIdx: 5,
    chartA: ['Imaj9', 'vi9', 'ii9', 'V13'],
    chartB: ['iii9', 'VI7b13', 'ii9', 'bII13'],
    themeA: [
      { s: 0, d: 2, deg: 4, acc: true, stac: false },
      { s: 2, d: 2, deg: 2, acc: false, stac: true },
      { s: 4, d: 2, deg: 3, acc: false, stac: false },
      { s: 6, d: 4, deg: 5, acc: true, stac: false },
      { s: 11, d: 2, deg: 4, acc: true, stac: true },
      { s: 13, d: 3, deg: 2, acc: false, stac: false },
    ],
    themeB: [
      { s: 0, d: 3, deg: 5, acc: true, stac: false },
      { s: 3, d: 3, deg: 6, acc: true, stac: false },
      { s: 6, d: 6, deg: 4, acc: true, stac: false },
      { s: 13, d: 2, deg: 3, acc: false, stac: true },
    ],
  },
];

export function startJazzMusic() {
  let audioCtx = null;
  let noiseBuffer = null;
  let clarinetBus = null;
  let pianoBus = null;
  let drumsBus = null;
  let activeOpenHatGain = null;
  let activePianoVoices = [];

  const startSongIndex = Math.floor(Math.random() * SONGBOOK.length);

  const state = {
    isPlaying: false,
    songIndex: startSongIndex,
    songStartAudioTime: 0,
    cyclePass: 0,
    swing: SONGBOOK[startSongIndex].swing / 100,
    step: 0,
    barsInCurrentSong: 0,
    nextStepTime: 0,
    schedulerId: null,
    lastSoloDeg: 3,
  };

  function createNoiseBuffer(ctx) {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function createWarmVintageReverbIR(ctx) {
    const seconds = 1.75;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    const earlyTaps = [0.011, 0.018, 0.026, 0.035, 0.047];

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lpState = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const raw = Math.random() * 2 - 1;
        const damp = 0.35 - t * 0.26;
        lpState += damp * (raw - lpState);
        data[i] = lpState * Math.pow(1 - t, 2.55) * 0.62;
      }
      earlyTaps.forEach((sec, idx) => {
        const sampleIdx = Math.min(len - 1, Math.floor((sec + ch * 0.0029) * rate));
        data[sampleIdx] += (idx % 2 === 0 ? 0.30 : -0.26) * Math.pow(0.8, idx);
      });
    }
    return buf;
  }

  function initAudio() {
    if (audioCtx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    // 'playback' latencyHint uses a larger, glitch-free hardware audio buffer alongside WebGL
    audioCtx = new AudioCtx({ latencyHint: 'playback' });
    noiseBuffer = createNoiseBuffer(audioCtx);

    const mixBus = audioCtx.createGain();
    mixBus.gain.value = 1.0;

    const w = DEFAULTS.warmTone;
    const warmBodyEQ = audioCtx.createBiquadFilter();
    warmBodyEQ.type = 'peaking';
    warmBodyEQ.frequency.value = 240;
    warmBodyEQ.Q.value = 0.85;
    warmBodyEQ.gain.value = 0.8 + w * 2.6;

    const warmToneLP = audioCtx.createBiquadFilter();
    warmToneLP.type = 'lowpass';
    warmToneLP.frequency.value = 16500 * Math.pow(3500 / 16500, Math.pow(w, 0.85));
    warmToneLP.Q.value = 0.62;

    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.value = -13;
    compressor.knee.value = 15;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.14;

    const masterGain = audioCtx.createGain();
    // 30% quieter output gain for comfortable stream background level
    masterGain.gain.value = Math.pow(DEFAULTS.master, 1.5) * 1.05 * 0.70;

    const warmConvolver = audioCtx.createConvolver();
    warmConvolver.buffer = createWarmVintageReverbIR(audioCtx);

    const revHP = audioCtx.createBiquadFilter();
    revHP.type = 'highpass';
    revHP.frequency.value = 145;

    const revWarm = audioCtx.createBiquadFilter();
    revWarm.type = 'peaking';
    revWarm.frequency.value = 310;
    revWarm.Q.value = 0.9;
    revWarm.gain.value = 3.4;

    const revLP = audioCtx.createBiquadFilter();
    revLP.type = 'lowpass';
    revLP.frequency.value = 2450;

    const reverbSend = audioCtx.createGain();
    reverbSend.gain.value = DEFAULTS.reverb * 0.92;

    reverbSend.connect(warmConvolver);
    warmConvolver.connect(revHP).connect(revWarm).connect(revLP).connect(mixBus);

    clarinetBus = audioCtx.createGain();
    clarinetBus.gain.value = DEFAULTS.mix.clarinet * 0.92;
    pianoBus = audioCtx.createGain();
    pianoBus.gain.value = DEFAULTS.mix.piano * 0.92;
    drumsBus = audioCtx.createGain();
    drumsBus.gain.value = DEFAULTS.mix.drums * 0.94;

    const cRev = audioCtx.createGain();
    cRev.gain.value = 0.72;
    const pRev = audioCtx.createGain();
    pRev.gain.value = 0.64;
    const dRev = audioCtx.createGain();
    dRev.gain.value = 0.42;

    clarinetBus.connect(mixBus);
    clarinetBus.connect(cRev).connect(reverbSend);

    pianoBus.connect(mixBus);
    pianoBus.connect(pRev).connect(reverbSend);

    drumsBus.connect(mixBus);
    drumsBus.connect(dRev).connect(reverbSend);

    mixBus
      .connect(warmBodyEQ)
      .connect(warmToneLP)
      .connect(compressor)
      .connect(masterGain)
      .connect(audioCtx.destination);
  }

  function playFMClarinet(midi, rawTime, duration, velocity = 0.78, staccato = false) {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime, rawTime);
    const dur = Math.max(0.06, duration);
    const rel = staccato ? 0.045 : 0.075;
    const end = t + dur + rel;
    const f0 = midiToFreq(midi);
    const fMod = f0 * 2.0;

    const carrier = audioCtx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(f0, t);

    const modulator = audioCtx.createOscillator();
    modulator.type = 'sine';
    modulator.frequency.setValueAtTime(fMod, t);

    let vib = null;
    if (dur >= 0.30) {
      vib = audioCtx.createOscillator();
      const vibGain = audioCtx.createGain();
      vib.type = 'sine';
      vib.frequency.value = 5.2;
      vibGain.gain.setValueAtTime(0.0001, t);
      vibGain.gain.setValueAtTime(0.0001, t + 0.14);
      vibGain.gain.linearRampToValueAtTime(f0 * 0.0026, t + Math.min(dur * 0.75, 0.36));
      vib.connect(vibGain);
      vibGain.connect(carrier.frequency);
      const vibModGain = audioCtx.createGain();
      vibModGain.gain.value = 2.0;
      vibGain.connect(vibModGain).connect(modulator.frequency);
    }

    const modGain = audioCtx.createGain();
    const peakBeta = 0.92 + velocity * 0.52;
    const sustainBeta = peakBeta * 0.80;
    modGain.gain.setValueAtTime(0.15 * fMod, t);
    modGain.gain.linearRampToValueAtTime(peakBeta * fMod, t + 0.018);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, sustainBeta * fMod), t + 0.09);
    modGain.gain.setValueAtTime(Math.max(1, sustainBeta * fMod), t + dur);
    modGain.gain.exponentialRampToValueAtTime(0.05 * fMod, end);

    modulator.connect(modGain);
    modGain.connect(carrier.frequency);

    const chiff = audioCtx.createBufferSource();
    chiff.buffer = noiseBuffer;
    const chiffBP = audioCtx.createBiquadFilter();
    chiffBP.type = 'bandpass';
    chiffBP.frequency.value = clamp(f0 * 3.5, 1100, 3200);
    chiffBP.Q.value = 2.4;
    const chiffAmp = audioCtx.createGain();
    chiffAmp.gain.setValueAtTime(0.0001, t);
    chiffAmp.gain.linearRampToValueAtTime(0.028 * velocity, t + 0.005);
    chiffAmp.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);

    const bodyEQ = audioCtx.createBiquadFilter();
    bodyEQ.type = 'peaking';
    bodyEQ.frequency.value = 1150;
    bodyEQ.Q.value = 1.2;
    bodyEQ.gain.value = 2.8;

    const lpf = audioCtx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.Q.value = 0.75;
    const cutoff = clamp(1850 + velocity * 2100 + (midi - 60) * 48, 1700, 4800);
    lpf.frequency.setValueAtTime(cutoff * 0.75, t);
    lpf.frequency.linearRampToValueAtTime(cutoff, t + 0.022);
    lpf.frequency.setValueAtTime(cutoff * 0.92, t + dur);

    const vca = audioCtx.createGain();
    const peakAmp = 0.25 * velocity;
    vca.gain.setValueAtTime(0.0001, t);
    vca.gain.linearRampToValueAtTime(peakAmp, t + (staccato ? 0.012 : 0.018));
    vca.gain.setValueAtTime(peakAmp * 0.92, t + Math.max(0.022, dur - 0.01));
    vca.gain.exponentialRampToValueAtTime(0.0001, end);

    const pan = audioCtx.createStereoPanner();
    pan.pan.value = -0.06;

    carrier.connect(bodyEQ);
    chiff.connect(chiffBP).connect(chiffAmp).connect(bodyEQ);
    bodyEQ.connect(lpf).connect(vca).connect(pan).connect(clarinetBus);

    modulator.start(t);
    carrier.start(t);
    chiff.start(t, rand(0, 1.2));
    if (vib) vib.start(t);

    const stopAt = end + 0.02;
    modulator.stop(stopAt);
    carrier.stop(stopAt);
    chiff.stop(t + 0.03);
    if (vib) vib.stop(stopAt);

    // Explicitly disconnect voice subgraph on end to prevent Web Audio node leaks over long streams
    carrier.onended = () => {
      try {
        carrier.disconnect();
        modulator.disconnect();
        modGain.disconnect();
        chiff.disconnect();
        chiffBP.disconnect();
        chiffAmp.disconnect();
        bodyEQ.disconnect();
        lpf.disconnect();
        vca.disconnect();
        pan.disconnect();
        if (vib) vib.disconnect();
      } catch {
        // ignore
      }
    };
  }

  function releaseSustainedPianoVoices(rawTime) {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime, rawTime);
    for (const v of activePianoVoices) {
      if (v.end > t + 0.09) {
        try {
          v.vca.gain.cancelScheduledValues(t);
          v.vca.gain.setTargetAtTime(0.0001, t, 0.025);
        } catch {
          // ignore
        }
      }
    }
    activePianoVoices = [];
  }

  function playFMPiano(midi, rawTime, duration, velocity = 0.68, staccato = false) {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime, rawTime);
    const isBass = midi < 53;
    const dur = staccato ? Math.min(duration, 0.15) : clamp(duration, 0.16, 2.2);
    const rel = staccato ? 0.07 : isBass ? 0.14 : 0.22;
    const end = t + dur + rel;
    const f0 = midiToFreq(midi);

    const carA = audioCtx.createOscillator();
    const carB = audioCtx.createOscillator();
    carA.type = 'sine';
    carB.type = isBass ? 'triangle' : 'sine';
    carA.frequency.setValueAtTime(f0 * 0.9991, t);
    carB.frequency.setValueAtTime(f0 * 1.0009, t);

    const modBody = audioCtx.createOscillator();
    modBody.type = 'sine';
    modBody.frequency.setValueAtTime(f0, t);

    const modBodyGain = audioCtx.createGain();
    const bodyIndex = (isBass ? 1.85 : 1.45) * velocity;
    modBodyGain.gain.setValueAtTime(bodyIndex * f0, t);
    modBodyGain.gain.exponentialRampToValueAtTime(
      Math.max(1, bodyIndex * 0.24 * f0),
      t + (isBass ? 0.55 : 0.42)
    );

    const modHammer = audioCtx.createOscillator();
    modHammer.type = 'sine';
    const hRatio = isBass ? 2.0 : 4.0;
    modHammer.frequency.setValueAtTime(f0 * hRatio, t);

    const modHammerGain = audioCtx.createGain();
    const hammerDev = (isBass ? 0.85 : 0.72) * Math.pow(velocity, 1.3) * (f0 * hRatio);
    modHammerGain.gain.setValueAtTime(Math.max(1, hammerDev), t);
    modHammerGain.gain.exponentialRampToValueAtTime(0.5, t + 0.095);

    modBody.connect(modBodyGain);
    modBodyGain.connect(carA.frequency);
    modBodyGain.connect(carB.frequency);

    modHammer.connect(modHammerGain);
    modHammerGain.connect(carA.frequency);

    const lpf = audioCtx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = isBass
      ? clamp(1500 + velocity * 2200, 1300, 3800)
      : clamp(2400 + velocity * 4600, 2200, 7600);

    const vca = audioCtx.createGain();
    const peak = (isBass ? 0.22 : 0.12) * velocity;
    vca.gain.setValueAtTime(0.0001, t);
    vca.gain.linearRampToValueAtTime(peak, t + 0.005);
    vca.gain.exponentialRampToValueAtTime(peak * (isBass ? 0.55 : 0.46), t + Math.min(0.24, dur));
    vca.gain.exponentialRampToValueAtTime(0.0001, end);

    const pan = audioCtx.createStereoPanner();
    pan.pan.value = isBass ? -0.14 : clamp(((midi - 60) / 26) * 0.44, -0.34, 0.46);

    const carBMix = audioCtx.createGain();
    carBMix.gain.value = isBass ? 0.55 : 0.85;

    carA.connect(lpf);
    carB.connect(carBMix).connect(lpf);
    lpf.connect(vca).connect(pan).connect(pianoBus);

    modBody.start(t);
    modHammer.start(t);
    carA.start(t);
    carB.start(t);

    const stopAt = end + 0.02;
    modBody.stop(stopAt);
    modHammer.stop(t + 0.12);
    carA.stop(stopAt);
    carB.stop(stopAt);

    carA.onended = () => {
      try {
        carA.disconnect();
        carB.disconnect();
        carBMix.disconnect();
        modBody.disconnect();
        modBodyGain.disconnect();
        modHammer.disconnect();
        modHammerGain.disconnect();
        lpf.disconnect();
        vca.disconnect();
        pan.disconnect();
      } catch {
        // ignore
      }
    };

    if (!staccato) {
      activePianoVoices.push({ vca, end: stopAt });
      if (activePianoVoices.length > 26) activePianoVoices.shift();
    }
  }

  function playPianoChord(notes, rawTime, duration, velocity = 0.62, staccato = false, rollSec = 0.012) {
    notes.forEach((m, idx) => {
      playFMPiano(m, rawTime + idx * rollSec, duration, velocity * rand(0.93, 1.05), staccato);
    });
  }

  function playKick(rawTime, velocity = 0.84) {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime, rawTime);

    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.062);
    osc.frequency.exponentialRampToValueAtTime(43, t + 0.22);

    const amp = audioCtx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(0.56 * velocity, t + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    const click = audioCtx.createBufferSource();
    click.buffer = noiseBuffer;
    const clickLP = audioCtx.createBiquadFilter();
    clickLP.type = 'lowpass';
    clickLP.frequency.value = 1150;
    const clickGain = audioCtx.createGain();
    clickGain.gain.setValueAtTime(0.0001, t);
    clickGain.gain.linearRampToValueAtTime(0.16 * velocity, t + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);

    osc.connect(amp).connect(drumsBus);
    click.connect(clickLP).connect(clickGain).connect(drumsBus);

    osc.start(t);
    click.start(t, rand(0, 1));
    osc.stop(t + 0.26);
    click.stop(t + 0.022);

    osc.onended = () => {
      try {
        osc.disconnect();
        amp.disconnect();
        click.disconnect();
        clickLP.disconnect();
        clickGain.disconnect();
      } catch {
        // ignore
      }
    };
  }

  function playSnare(rawTime, velocity = 0.76, mode = 'full') {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime, rawTime);
    const isRim = mode === 'xstick';
    const isGhost = mode === 'ghost';

    if (isRim) {
      const o1 = audioCtx.createOscillator();
      const o2 = audioCtx.createOscillator();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(760, t);
      o2.frequency.setValueAtTime(1540, t);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.25 * velocity, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      const pan = audioCtx.createStereoPanner();
      pan.pan.value = -0.08;
      o1.connect(g);
      o2.connect(g);
      g.connect(pan).connect(drumsBus);
      o1.start(t);
      o2.start(t);
      o1.stop(t + 0.055);
      o2.stop(t + 0.055);
      o1.onended = () => {
        try {
          o1.disconnect();
          o2.disconnect();
          g.disconnect();
          pan.disconnect();
        } catch {
          // ignore
        }
      };
      return;
    }

    const body1 = audioCtx.createOscillator();
    const body2 = audioCtx.createOscillator();
    body1.type = 'triangle';
    body2.type = 'sine';
    body1.frequency.setValueAtTime(212, t);
    body1.frequency.exponentialRampToValueAtTime(162, t + 0.055);
    body2.frequency.setValueAtTime(335, t);
    body2.frequency.exponentialRampToValueAtTime(248, t + 0.045);

    const bodyAmp = audioCtx.createGain();
    bodyAmp.gain.setValueAtTime(0.0001, t);
    bodyAmp.gain.linearRampToValueAtTime((isGhost ? 0.10 : 0.24) * velocity, t + 0.003);
    bodyAmp.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);

    const noise = audioCtx.createBufferSource();
    noise.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1650;
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7800;

    const wireDecay = isGhost ? 0.085 : 0.155;
    const wireAmp = audioCtx.createGain();
    wireAmp.gain.setValueAtTime(0.0001, t);
    wireAmp.gain.linearRampToValueAtTime((isGhost ? 0.18 : 0.34) * velocity, t + 0.003);
    wireAmp.gain.exponentialRampToValueAtTime(0.0001, t + wireDecay);

    const pan = audioCtx.createStereoPanner();
    pan.pan.value = -0.07;

    body1.connect(bodyAmp);
    body2.connect(bodyAmp);
    bodyAmp.connect(pan);
    noise.connect(hp).connect(lp).connect(wireAmp).connect(pan);
    pan.connect(drumsBus);

    body1.start(t);
    body2.start(t);
    noise.start(t, rand(0, 1));
    body1.stop(t + 0.095);
    body2.stop(t + 0.095);
    noise.stop(t + wireDecay + 0.02);

    noise.onended = () => {
      try {
        body1.disconnect();
        body2.disconnect();
        bodyAmp.disconnect();
        noise.disconnect();
        hp.disconnect();
        lp.disconnect();
        wireAmp.disconnect();
        pan.disconnect();
      } catch {
        // ignore
      }
    };
  }

  function playTom(rawTime, baseHz = 135, velocity = 0.74) {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime, rawTime);
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz * 1.38, t);
    osc.frequency.exponentialRampToValueAtTime(baseHz, t + 0.055);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.82, t + 0.19);

    const amp = audioCtx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(0.42 * velocity, t + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);

    const pan = audioCtx.createStereoPanner();
    pan.pan.value = clamp((135 - baseHz) / 130, -0.3, 0.3);

    osc.connect(amp).connect(pan).connect(drumsBus);
    osc.start(t);
    osc.stop(t + 0.23);

    osc.onended = () => {
      try {
        osc.disconnect();
        amp.disconnect();
        pan.disconnect();
      } catch {
        // ignore
      }
    };
  }

  function playCymbal(rawTime, velocity = 0.5, kind = 'closed') {
    if (!audioCtx) return;
    const t = Math.max(audioCtx.currentTime, rawTime);

    if ((kind === 'closed' || kind === 'chick') && activeOpenHatGain) {
      try {
        activeOpenHatGain.gain.cancelScheduledValues(t);
        activeOpenHatGain.gain.setTargetAtTime(0.0001, t, 0.012);
      } catch {
        // ignore
      }
      activeOpenHatGain = null;
    }

    const dur =
      kind === 'crash' ? 0.72 :
      kind === 'ride'  ? 0.28 :
      kind === 'open'  ? 0.21 : 0.048;

    const pan = audioCtx.createStereoPanner();
    pan.pan.value = kind === 'ride' ? 0.30 : kind === 'crash' ? 0.20 : -0.25;

    const outGain = audioCtx.createGain();
    outGain.gain.setValueAtTime(1.0, t);
    if (kind === 'open') activeOpenHatGain = outGain;

    const noise = audioCtx.createBufferSource();
    noise.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = kind === 'ride' ? 'bandpass' : 'highpass';
    hp.frequency.value = kind === 'crash' ? 4800 : kind === 'ride' ? 6800 : 8000;
    hp.Q.value = kind === 'ride' ? 1.5 : 0.75;

    const nAmp = audioCtx.createGain();
    const peak = (kind === 'crash' ? 0.20 : kind === 'open' ? 0.16 : 0.14) * velocity;
    nAmp.gain.setValueAtTime(0.0001, t);
    nAmp.gain.linearRampToValueAtTime(peak, t + 0.002);
    nAmp.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const ratios = kind === 'ride'
      ? [341, 518, 545, 614, 761, 1095]
      : [263, 400, 421, 474, 587, 845];
    const metalHP = audioCtx.createBiquadFilter();
    metalHP.type = 'highpass';
    metalHP.frequency.value = kind === 'ride' ? 4200 : 6200;

    const metalAmp = audioCtx.createGain();
    const mPeak = (kind === 'ride' ? 0.045 : 0.028) * velocity;
    metalAmp.gain.setValueAtTime(0.0001, t);
    metalAmp.gain.linearRampToValueAtTime(mPeak, t + 0.002);
    metalAmp.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.78);

    const metalOscs = ratios.map((f) => {
      const o = audioCtx.createOscillator();
      o.type = 'square';
      o.frequency.value = f * 4;
      o.connect(metalHP);
      o.start(t);
      o.stop(t + dur);
      return o;
    });

    metalHP.connect(metalAmp).connect(outGain);
    noise.connect(hp).connect(nAmp).connect(outGain);
    outGain.connect(pan).connect(drumsBus);

    noise.start(t, rand(0, 1));
    noise.stop(t + dur + 0.02);

    noise.onended = () => {
      if (activeOpenHatGain === outGain) activeOpenHatGain = null;
      try {
        for (const o of metalOscs) o.disconnect();
        metalHP.disconnect();
        metalAmp.disconnect();
        noise.disconnect();
        hp.disconnect();
        nAmp.disconnect();
        outGain.disconnect();
        pan.disconnect();
      } catch {
        // ignore
      }
    };
  }

  function buildPianoVoicing(rootPC, pcs) {
    const raw = pcs.map((iv) => {
      const pc = (rootPC + iv) % 12;
      let m = 48 + pc;
      while (m < 53) m += 12;
      while (m > 69) m -= 12;
      return m;
    }).sort((a, b) => a - b);

    for (let i = 1; i < raw.length; i++) {
      if (raw[i] - raw[i - 1] < 2) raw[i] += 12;
    }
    return raw.sort((a, b) => a - b);
  }

  function resolveChord(degName, keyPC, melodyLift = 0) {
    const def = DEGREE_LIBRARY[degName] || DEGREE_LIBRARY.Imaj9;
    const rootPC = ((keyPC + def.off) % 12 + 12) % 12;
    let bassMidi = 36 + rootPC;
    if (bassMidi > 47) bassMidi -= 12;
    const voicing = buildPianoVoicing(rootPC, def.pcs);
    const lowM = 55 + clamp(melodyLift, 0, 4);
    const highM = 76 + clamp(melodyLift, 0, 4);
    const scaleNotes = [];
    for (let m = lowM; m <= highM; m++) {
      const rel = ((m - rootPC) % 12 + 12) % 12;
      if (def.scale.includes(rel)) scaleNotes.push(m);
    }
    const chordTonePCs = def.tones.map((t) => (rootPC + t) % 12);
    return { rootPC, bassMidi, voicing, scaleNotes, chordTonePCs };
  }

  function getSongBarPlan(song, barIdx) {
    const chapter = Math.floor(barIdx / 4);
    const slotInChart = ((barIdx % 4) + 4) % 4;
    const phase = chapter >= 4 ? 4 : (chapter % 5);

    let semis = 0;
    let activeChart = song.chartA;
    let mode = 'themeA';
    let melodyLift = 0;

    if (phase === 1) {
      semis = song.mod1;
      activeChart = song.chartA;
      mode = 'themeA';
      melodyLift = Math.min(3, semis);
    } else if (phase === 2) {
      semis = song.bridgeMod;
      activeChart = song.chartB;
      mode = 'themeB';
      melodyLift = 1;
    } else if (phase === 3) {
      semis = 0;
      activeChart = song.chartA;
      mode = 'solo';
      melodyLift = 0;
    } else if (phase === 4) {
      semis = song.climaxMod;
      activeChart = song.chartA;
      mode = 'themeA';
      melodyLift = clamp(semis, 1, 3);
    }

    const keyPC = ((song.keyPC + semis) % 12 + 12) % 12;
    return { keyPC, activeChart, slotInChart, mode, melodyLift };
  }

  function mapDegreeToClarinet(song, chord, degOffset, snapToChordTone) {
    const pool = chord.scaleNotes;
    const shift = state.cyclePass % 2 === 1 ? 1 : 0;
    const idx = clamp(song.anchorIdx + degOffset + shift, 0, pool.length - 1);
    let chosen = pool[idx];
    if (snapToChordTone) {
      let best = chosen;
      let bestDist = 99;
      for (const n of pool) {
        if (chord.chordTonePCs.includes(n % 12)) {
          const d = Math.abs(n - chosen);
          if (d < bestDist) {
            bestDist = d;
            best = n;
          }
        }
      }
      chosen = best;
    }
    return chosen;
  }

  function loadSong(index, scheduledTime) {
    const len = SONGBOOK.length;
    const nextIdx = ((index % len) + len) % len;
    if (index >= len) state.cyclePass++;
    state.songIndex = nextIdx;
    state.swing = SONGBOOK[nextIdx].swing / 100;
    state.barsInCurrentSong = 0;
    state.songStartAudioTime = scheduledTime;
  }

  function scheduleStep(globalStep, time) {
    const stepInBar = globalStep % 16;

    if (stepInBar === 0) {
      if (time - state.songStartAudioTime >= SONG_DURATION_SEC) {
        loadSong(state.songIndex + 1, time);
      }
      releaseSustainedPianoVoices(time - 0.015);
      state.barsInCurrentSong++;
    }

    const song = SONGBOOK[state.songIndex];
    const secPer16th = 60 / DEFAULTS.tempo / 4;
    const barZeroIdx = Math.max(0, state.barsInCurrentSong - 1);
    const plan = getSongBarPlan(song, barZeroIdx);
    const nextPlan = getSongBarPlan(song, barZeroIdx + 1);
    const slotInChart = plan.slotInChart;
    const isModulatingNextBar = nextPlan.keyPC !== plan.keyPC;
    const isBridge = plan.mode === 'themeB';
    const isSolo = plan.mode === 'solo';

    const inPivotWindow = isModulatingNextBar && stepInBar >= 8;
    const chord = inPivotWindow
      ? resolveChord('V13', nextPlan.keyPC, nextPlan.melodyLift)
      : resolveChord(plan.activeChart[slotInChart], plan.keyPC, plan.melodyLift);
    const nextChord = isModulatingNextBar && stepInBar < 8
      ? resolveChord('V13', nextPlan.keyPC, nextPlan.melodyLift)
      : resolveChord(nextPlan.activeChart[nextPlan.slotInChart], nextPlan.keyPC, nextPlan.melodyLift);

    // Key-Change Pivot Setup & Turnaround Fill (every 4-bar key modulation)
    if (inPivotWindow) {
      if (stepInBar === 8) {
        releaseSustainedPianoVoices(time - 0.012);
        playKick(time, 0.90);
        playSnare(time, 0.84, 'full');
        playCymbal(time, 0.68, 'open');
        playFMPiano(chord.bassMidi, time, secPer16th * 4.5, 0.90, false);
        playPianoChord(chord.voicing, time + 0.005, secPer16th * 4.5, 0.82, false, 0.008);
        playFMClarinet(mapDegreeToClarinet(song, chord, 2, true), time, secPer16th * 3.5, 0.85, false);
      }
      if (stepInBar === 11) playSnare(time, 0.56, 'full');
      if (stepInBar === 12) {
        playTom(time, 162, 0.74);
        playFMClarinet(mapDegreeToClarinet(song, chord, 3, false), time, secPer16th * 1.8, 0.78, false);
      }
      if (stepInBar === 13) playTom(time, 126, 0.78);
      if (stepInBar === 14) {
        playTom(time, 94, 0.82);
        playFMClarinet(mapDegreeToClarinet(song, chord, 4, true), time, secPer16th * 1.8, 0.84, false);
      }
      if (stepInBar === 15) {
        playKick(time, 0.82);
        playSnare(time, 0.88, 'full');
      }
      return;
    }

    // Drums
    if (slotInChart === 0 && stepInBar === 0) playCymbal(time, 0.65, 'crash');

    if (song.drumGroove === 'bossa') {
      if (stepInBar % 2 === 0) playCymbal(time, stepInBar % 4 === 0 ? 0.46 : 0.32, 'closed');
      if (stepInBar === 0 || stepInBar === 6 || stepInBar === 8 || stepInBar === 14) {
        playKick(time, stepInBar % 8 === 0 ? 0.78 : 0.62);
      }
      const bossaRimSteps = slotInChart % 2 === 0 ? [0, 3, 6, 10, 12] : [2, 6, 8, 12];
      if (bossaRimSteps.includes(stepInBar)) playSnare(time, 0.72, 'xstick');
    } else if (song.drumGroove === 'fusion') {
      if (stepInBar % 2 === 0) playCymbal(time, stepInBar % 4 === 0 ? 0.54 : 0.34, 'ride');
      else if ((stepInBar === 3 || stepInBar === 11) && Math.random() < 0.7) playCymbal(time, 0.32, 'ride');
      if (stepInBar === 4 || stepInBar === 12) playCymbal(time, 0.44, 'chick');
      if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) playKick(time, stepInBar === 0 ? 0.84 : 0.70);
      if (stepInBar === 4 || stepInBar === 12) playSnare(time, 0.78, 'full');
      else if ((stepInBar === 7 || stepInBar === 15) && Math.random() < 0.5) playSnare(time, 0.30, 'ghost');
    } else if (song.drumGroove === 'funk') {
      if (stepInBar === 14 && slotInChart % 2 === 1) playCymbal(time, 0.54, 'open');
      else if (stepInBar % 2 === 0) playCymbal(time, stepInBar % 4 === 0 ? 0.52 : 0.34, 'closed');
      if (stepInBar === 0 || stepInBar === 7 || stepInBar === 10) playKick(time, stepInBar === 0 ? 0.86 : 0.74);
      if (stepInBar === 4 || stepInBar === 12) playSnare(time, 0.82, 'full');
      else if (stepInBar === 9 || stepInBar === 15) playSnare(time, 0.32, 'ghost');
    } else if (song.drumGroove === 'sitcom') {
      if (stepInBar === 14 && slotInChart === 3) playCymbal(time, 0.55, 'open');
      else if (stepInBar % 2 === 0) playCymbal(time, stepInBar % 4 === 0 ? 0.52 : 0.35, 'closed');
      else if ((stepInBar === 3 || stepInBar === 11) && Math.random() < 0.6) playCymbal(time, 0.28, 'closed');
      if (stepInBar === 0 || stepInBar === 8) playKick(time, 0.82);
      else if (stepInBar === 14 && Math.random() < 0.45) playKick(time, 0.58);
      if (stepInBar === 4 || stepInBar === 12) playSnare(time, 0.80, 'full');
      else if (stepInBar === 7 && Math.random() < 0.45) playSnare(time, 0.28, 'ghost');
    } else {
      if (stepInBar === 14 && slotInChart % 2 === 1) playCymbal(time, 0.56, 'open');
      else if (stepInBar % 2 === 0) playCymbal(time, stepInBar % 4 === 0 ? 0.54 : 0.36, 'closed');
      if (stepInBar === 0) playKick(time, 0.88);
      if (stepInBar === 3 && Math.random() < 0.45) playKick(time, 0.60);
      if (stepInBar === 6 && Math.random() < 0.72) playKick(time, 0.72);
      if (stepInBar === 10) playKick(time, 0.82);
      if (stepInBar === 4 || stepInBar === 12) playSnare(time, 0.84, 'full');
      else if ((stepInBar === 7 || stepInBar === 9 || stepInBar === 15) && Math.random() < 0.55) {
        playSnare(time, 0.28, 'ghost');
      }
    }

    // Piano Bass + Comping
    const root = chord.bassMidi;
    const fifth = root + 7 <= 50 ? root + 7 : root - 5;
    const approach = nextChord.bassMidi + (nextChord.bassMidi >= root ? -1 : 1);

    if (song.bassGroove === 'walk') {
      if (stepInBar === 0) playFMPiano(root, time, secPer16th * 3.5, 0.84, false);
      if (stepInBar === 4) playFMPiano(root + (chord.chordTonePCs.includes((chord.rootPC + 4) % 12) ? 4 : 3), time, secPer16th * 3.4, 0.74, false);
      if (stepInBar === 8) playFMPiano(fifth, time, secPer16th * 3.4, 0.78, false);
      if (stepInBar === 12) playFMPiano(clamp(approach, 35, 50), time, secPer16th * 3.4, 0.80, false);
    } else if (song.bassGroove === 'bossa') {
      if (stepInBar === 0) playFMPiano(root, time, secPer16th * 5.5, 0.82, false);
      if (stepInBar === 6) playFMPiano(fifth, time, secPer16th * 1.8, 0.68, true);
      if (stepInBar === 8) playFMPiano(fifth, time, secPer16th * 5.2, 0.76, false);
      if (stepInBar === 14) playFMPiano(clamp(approach, 35, 50), time, secPer16th * 1.8, 0.72, true);
    } else {
      if (stepInBar === 0) playFMPiano(root, time, secPer16th * 4.8, 0.86, false);
      if (stepInBar === 6) playFMPiano(fifth, time, secPer16th * 1.8, 0.72, true);
      if (stepInBar === 10) playFMPiano(root, time, secPer16th * 3.4, 0.80, false);
      if (stepInBar === 14) playFMPiano(clamp(approach, 35, 50), time, secPer16th * 1.8, 0.74, true);
    }

    if (stepInBar === 0 && (slotInChart % 2 === 0 || song.drumGroove === 'bossa')) {
      playPianoChord(chord.voicing, time + 0.006, secPer16th * 5.0, 0.64, false, 0.014);
    } else if (stepInBar === 3 && song.drumGroove === 'pineapple' && Math.random() < 0.65) {
      playPianoChord(chord.voicing, time, secPer16th * 1.4, 0.66, true, 0.006);
    } else if (stepInBar === 6) {
      playPianoChord(chord.voicing, time, secPer16th * 2.5, 0.62, true, 0.009);
    } else if (stepInBar === 11 && Math.random() < 0.5) {
      playPianoChord(chord.voicing, time, secPer16th * 2.2, 0.56, false, 0.010);
    } else if (stepInBar === 14 && Math.random() < 0.48) {
      playPianoChord(nextChord.voicing, time, secPer16th * 3.0, 0.60, false, 0.012);
    }

    if (stepInBar === 12 && slotInChart % 2 === 1 && Math.random() < 0.72) {
      const bells = chord.voicing.map((n) => n + 12);
      for (let i = 0; i < bells.length; i++) {
        playFMPiano(bells[i], time + i * secPer16th * 0.85, secPer16th * 3.2, 0.54 + i * 0.04, false);
      }
    }

    // FM Clarinet Lead
    if (!isSolo) {
      const activeTheme = isBridge ? song.themeB : song.themeA;
      const contourShift = slotInChart === 1 ? 1 : slotInChart === 2 ? 2 : 0;

      if (slotInChart < 3) {
        const evt = activeTheme.find((e) => e.s === stepInBar);
        if (evt) {
          const snap = evt.acc || stepInBar % 4 === 0;
          const midi = mapDegreeToClarinet(song, chord, evt.deg + contourShift, snap);
          playFMClarinet(
            midi,
            time,
            evt.d * secPer16th * (evt.stac ? 0.65 : 0.92),
            evt.acc ? rand(0.80, 0.90) : rand(0.65, 0.76),
            evt.stac
          );
        }
      } else {
        if (stepInBar === 0) {
          playFMClarinet(mapDegreeToClarinet(song, chord, 3, true), time, secPer16th * 2.0, 0.82, true);
        } else if (stepInBar === 2) {
          playFMClarinet(mapDegreeToClarinet(song, chord, 2, false), time, secPer16th * 1.8, 0.74, false);
        } else if (stepInBar === 4) {
          playFMClarinet(mapDegreeToClarinet(song, chord, 1, false), time, secPer16th * 1.8, 0.74, false);
        } else if (stepInBar === 6) {
          playFMClarinet(mapDegreeToClarinet(song, chord, 3, true), time, secPer16th * 4.8, 0.86, false);
        }
      }
    } else {
      const soloGrid = slotInChart === 3 ? [0, 3, 6] : [0, 2, 4, 6, 8, 11, 14];
      if (soloGrid.includes(stepInBar) && Math.random() < (stepInBar === 0 ? 0.92 : 0.68)) {
        const stepMove = pick([-2, -1, -1, 1, 1, 2, 3]);
        state.lastSoloDeg = clamp(state.lastSoloDeg + stepMove, -2, 6);
        const strong = stepInBar % 4 === 0 || stepInBar === 6;
        const durSteps = slotInChart === 3 && stepInBar === 6 ? 5 : pick([2, 2, 3, 4]);
        const midi = mapDegreeToClarinet(song, chord, state.lastSoloDeg, strong);
        playFMClarinet(
          midi,
          time,
          durSteps * secPer16th * 0.88,
          strong ? 0.84 : 0.70,
          durSteps <= 2 && Math.random() < 0.45
        );
      }
    }
  }

  function advanceStep() {
    const secPer16th = 60 / DEFAULTS.tempo / 4;
    const isOdd16th = state.step % 2 === 1;
    const swingOffset = state.swing * 0.36;
    const mult = isOdd16th ? 1 - swingOffset : 1 + swingOffset;
    state.nextStepTime += secPer16th * mult;
    state.step++;
  }

  function schedulerTick() {
    if (!state.isPlaying || !audioCtx) return;
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
      return;
    }
    if (audioCtx.state !== 'running') return;

    // Generous 260ms lookahead prevents timing jitter or hiccups under WebGL load
    const lookahead = 0.26;
    if (state.nextStepTime < audioCtx.currentTime - 0.15) {
      state.nextStepTime = audioCtx.currentTime + 0.06;
    }
    while (state.nextStepTime < audioCtx.currentTime + lookahead) {
      try {
        scheduleStep(state.step, state.nextStepTime);
      } catch {
        // Keep scheduler alive even if a single voice throws
      }
      advanceStep();
    }
  }

  function startSchedulerClock() {
    if (!audioCtx || state.isPlaying) return;
    state.isPlaying = true;
    state.songStartAudioTime = audioCtx.currentTime;
    state.nextStepTime = audioCtx.currentTime + 0.08;
    state.schedulerId = window.setInterval(schedulerTick, 25);
  }

  function beginIfReady() {
    initAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'running') {
      startSchedulerClock();
    } else if (audioCtx.state === 'suspended') {
      audioCtx.resume().then(() => {
        if (audioCtx && audioCtx.state === 'running') {
          startSchedulerClock();
        }
      }).catch(() => {});
    }
  }

  // Auto-start immediately (works directly in OBS Browser Source), plus unlock on first gesture in standard browsers
  beginIfReady();
  const unlock = () => {
    beginIfReady();
    if (audioCtx && audioCtx.state === 'running') {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}
