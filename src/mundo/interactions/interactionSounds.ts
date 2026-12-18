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
