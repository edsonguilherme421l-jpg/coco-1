/**
 * Sons curtinhos e baixinhos dos interativos, sintetizados na hora
 * (sem baixar arquivo de áudio). Respeitam o botão de áudio do jogo:
 * quem chama passa `enabled` a partir do estado da simulação.
 */

let audioCtx: AudioContext | null = null;
let lastPlayedAt = 0;

function getContext(enabled: boolean): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null;
  // Evita spam de som em toques repetidos.
  const now = performance.now();
  if (now - lastPlayedAt < 140) return null;
  lastPlayedAt = now;
  try {
    if (!audioCtx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function tone(
  ctx: AudioContext,
  freqFrom: number,
  freqTo: number,
  durationSec: number,
  volume: number,
  type: OscillatorType,
  startOffsetSec = 0,
): void {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(freqTo, 1), start + durationSec);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.05);
}

/** Folha balançando: ruído filtrado bem baixinho. */
export function playLeafRustle(enabled: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  try {
    const duration = 0.35;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  } catch {
    /* som é enfeite: nunca quebra o jogo */
  }
}

/** Gotinha no riacho. */
export function playWaterDrop(enabled: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  tone(ctx, 880, 420, 0.22, 0.045, 'sine');
  tone(ctx, 1320, 660, 0.16, 0.02, 'sine', 0.07);
}

/** Clique suave da lanterna. */
export function playLanternClick(enabled: boolean, turningOn: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  tone(ctx, turningOn ? 620 : 440, turningOn ? 920 : 300, 0.12, 0.035, 'triangle');
}

/** Assobiozinho de chamado pro Coco. */
export function playCocoCall(enabled: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  tone(ctx, 1046, 1318, 0.16, 0.04, 'sine');
  tone(ctx, 1318, 1568, 0.2, 0.04, 'sine', 0.15);
}

/** Bipzinhos curtos e variados do Robô da Clareira. */
export function playRobotBeeps(enabled: boolean, variant = 0): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  const patterns: Array<Array<[number, number]>> = [
    [
      [880, 0],
      [1174, 0.13],
      [880, 0.26],
    ],
    [
      [659, 0],
      [880, 0.12],
      [1046, 0.24],
      [1318, 0.38],
    ],
    [
      [1046, 0],
      [784, 0.14],
      [1046, 0.28],
    ],
  ];
  const pattern = patterns[Math.abs(variant) % patterns.length];
  for (const [freq, offset] of pattern) {
    tone(ctx, freq, freq * 1.02, 0.11, 0.028, 'square', offset);
  }
}

/** Somzinho suave de convite aceito (apontar um lugar). */
export function playInviteChime(enabled: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  tone(ctx, 784, 988, 0.18, 0.032, 'sine');
  tone(ctx, 988, 1175, 0.24, 0.028, 'sine', 0.13);
}

/** Brilhinho de coleta de item escondido: arpejo curtinho e baixinho. */
export function playCollectSparkle(enabled: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  tone(ctx, 1046, 1046, 0.14, 0.035, 'sine');
  tone(ctx, 1318, 1318, 0.16, 0.035, 'sine', 0.09);
  tone(ctx, 1568, 1568, 0.22, 0.03, 'sine', 0.18);
}

/** Risquinho de lápis no papel: ruído filtrado bem baixinho. */
export function playPencilScribble(enabled: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  try {
    const duration = 0.5;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const gate = Math.sin(i / 900) > 0 ? 1 : 0.25;
      data[i] = (Math.random() * 2 - 1) * gate;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 3400;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.018, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  } catch {
    /* som é enfeite: nunca quebra o jogo */
  }
}

/** Bip sonolento do robô à noite: lento, grave e baixinho. */
export function playSleepyRobotBeep(enabled: boolean): void {
  const ctx = getContext(enabled);
  if (!ctx) return;
  tone(ctx, 523, 392, 0.42, 0.022, 'sine');
  tone(ctx, 392, 330, 0.5, 0.018, 'sine', 0.55);
}
