/**
 * Jazz baixinho sintetizado na hora (nenhuma música protegida):
 * progressão ii–V–I–vi em Dó, baixo andando, acordes suaves e
 * vassourinha de ruído, tudo em volume de conversa no bosque.
 * Respeita o botão de áudio: quem chama passa `enabled` e para
 * o player quando o áudio é desligado.
 */

export interface JazzPlayer {
  start: (enabled: boolean) => boolean;
  stop: () => void;
  isPlaying: () => boolean;
  dispose: () => void;
}

// Acordes (frequências Hz): Dm7, G7, Cmaj7, Am7 — um compasso cada.
const CHORDS: ReadonlyArray<{
  bass: number[];
  chord: number[];
}> = [
  { bass: [73.42, 87.31, 110.0, 130.81], chord: [293.66, 349.23, 440.0] }, // Dm7
  { bass: [98.0, 123.47, 146.83, 174.61], chord: [246.94, 293.66, 349.23] }, // G7
  { bass: [65.41, 82.41, 98.0, 123.47], chord: [261.63, 329.63, 493.88] }, // Cmaj7
  { bass: [55.0, 65.41, 82.41, 98.0], chord: [220.0, 261.63, 392.0] }, // Am7
];

const BEAT_SEC = 0.62; // ~97 bpm, preguiçoso como fim de tarde
const AUTO_STOP_SEC = 150;

export function createJazzPlayer(onAutoStop?: () => void): JazzPlayer {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let timer: number | null = null;
  let nextBarAt = 0;
  let barIndex = 0;
  let startedAt = 0;
  let playing = false;

  const ensureContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    try {
      if (!ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = 0;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') void ctx.resume();
      return ctx;
    } catch {
      return null;
    }
  };

  const note = (
    freq: number,
    startAt: number,
    duration: number,
    volume: number,
    type: OscillatorType,
  ) => {
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain).connect(master);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.05);
  };

  const brush = (startAt: number, volume: number) => {
    if (!ctx || !master) return;
    const duration = 0.16;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 5200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    source.connect(filter).connect(gain).connect(master);
    source.start(startAt);
  };

  const scheduleBar = (barStart: number, index: number) => {
    const chord = CHORDS[index % CHORDS.length];
    // Baixo andando: uma nota por tempo.
    chord.bass.forEach((freq, beat) => {
      note(freq, barStart + beat * BEAT_SEC, BEAT_SEC * 0.92, 0.055, 'sine');
      note(freq * 2, barStart + beat * BEAT_SEC, BEAT_SEC * 0.5, 0.012, 'triangle');
    });
    // Acordes suaves no contratempo (swing leve).
    [0.5, 2.5].forEach((beat) => {
      chord.chord.forEach((freq) => {
        note(freq, barStart + beat * BEAT_SEC + 0.06, 0.5, 0.016, 'triangle');
      });
    });
    // Melodiazinha preguiçosa de vez em quando.
    if (index % 2 === 1) {
      const melody = chord.chord[2] * 2;
      note(melody, barStart + 1.5 * BEAT_SEC + 0.06, 0.42, 0.02, 'sine');
      note(melody * 0.89, barStart + 3 * BEAT_SEC, 0.55, 0.017, 'sine');
    }
    // Vassourinha nos tempos 2 e 4.
    brush(barStart + 1 * BEAT_SEC, 0.012);
    brush(barStart + 3 * BEAT_SEC, 0.012);
  };

  const schedulerTick = () => {
    if (!playing || !ctx) return;
    if (ctx.currentTime - startedAt > AUTO_STOP_SEC) {
      stop();
      onAutoStop?.();
      return;
    }
    while (nextBarAt < ctx.currentTime + BEAT_SEC * 4 * 1.5) {
      scheduleBar(nextBarAt, barIndex);
      barIndex += 1;
      nextBarAt += BEAT_SEC * 4;
    }
  };

  const stop = () => {
    if (!playing) return;
    playing = false;
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.4);
    }
  };

  return {
    start: (enabled: boolean) => {
      if (!enabled) return false;
      const audio = ensureContext();
      if (!audio || !master) return false;
      if (playing) return true;
      playing = true;
      startedAt = audio.currentTime;
      barIndex = 0;
      nextBarAt = audio.currentTime + 0.08;
      master.gain.cancelScheduledValues(audio.currentTime);
      master.gain.setValueAtTime(0, audio.currentTime);
      master.gain.linearRampToValueAtTime(0.9, audio.currentTime + 0.8);
      schedulerTick();
      timer = window.setInterval(schedulerTick, 400);
      return true;
    },
    stop,
    isPlaying: () => playing,
    dispose: () => {
      stop();
      if (ctx) void ctx.close().catch(() => undefined);
      ctx = null;
      master = null;
    },
  };
}
