import { useMemo, useState } from 'react';
import { useSimulation } from '../../simulacao/SimulationContext';
import { buildMorningBrief } from '../../personagem/vida/cocoVidaPropria';

const LAST_SEEN_STORAGE_KEY = 'coco.local.vida.lastSeenAt.v1';

function readLastSeenAt(): string | null {
  try {
    return window.localStorage.getItem(LAST_SEEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function rememberSeenNow(): void {
  try {
    window.localStorage.setItem(LAST_SEEN_STORAGE_KEY, new Date().toISOString());
  } catch {
    // Best-effort: sem storage, o resumo de retorno só não aparece.
  }
}

/** Desenha o cartão do pensamento do dia num canvas e baixa como PNG. */
function downloadThoughtCard(thought: string, dayNumber: number, avatarUrl: string): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Fundo natural: creme quente com faixa verde-musgo, sem cor gritante.
  ctx.fillStyle = '#f6f1e3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#5c7350';
  ctx.fillRect(0, 0, canvas.width, 190);
  ctx.fillStyle = '#e8dfc8';
  ctx.fillRect(0, canvas.height - 150, canvas.width, 150);

  ctx.fillStyle = '#f6f1e3';
  ctx.font = 'bold 54px Georgia, serif';
  ctx.fillText('Coco, pequeno explorador', 70, 95);
  ctx.font = '36px Georgia, serif';
  ctx.fillText(`Pensamento do dia · Dia ${dayNumber} no bosque`, 70, 150);

  ctx.fillStyle = '#3d4a35';
  ctx.font = 'italic 52px Georgia, serif';
  const words = `“${thought}”`.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > canvas.width - 160 && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 12).forEach((text, index) => {
    ctx.fillText(text, 70, 360 + index * 74);
  });

  ctx.fillStyle = '#7a6a4f';
  ctx.font = '34px Georgia, serif';
  ctx.fillText('🌿 Bosque dos Vagalumes', 70, canvas.height - 60);

  const finish = () => {
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `coco-pensamento-dia-${dayNumber}.png`;
    link.click();
  };

  const avatar = new Image();
  avatar.onload = () => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(canvas.width - 170, 320, 95, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, canvas.width - 265, 225, 190, 190);
    ctx.restore();
    finish();
  };
  avatar.onerror = finish;
  avatar.src = avatarUrl;
}

export function MorningBriefOverlay({
  open,
  onClose,
  onOpenAlbum,
}: {
  open: boolean;
  onClose: () => void;
  onOpenAlbum: () => void;
}) {
  const { state } = useSimulation();
  const { world, explorer, activeGoals, activeInvestigations, openQuestions, recentThoughts } =
    state;
  // Lido uma vez na abertura: é a ausência desde a sessão anterior.
  const [lastSeenAt] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : readLastSeenAt(),
  );

  const brief = useMemo(
    () =>
      buildMorningBrief({
        dayNumber: world.dayNumber,
        clockTime: world.clockTime,
        activeGoals,
        activeInvestigations,
        openQuestions,
        recentThoughts,
        lastSeenAt,
      }),
    [world.dayNumber, world.clockTime, activeGoals, activeInvestigations, openQuestions, recentThoughts, lastSeenAt],
  );

  if (!open) return null;

  const handleClose = () => {
    rememberSeenNow();
    onClose();
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 bg-black/25">
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Abertura do dia do Coco"
        className="w-[min(95vw,520px)] max-h-[88dvh] overflow-y-auto rounded-3xl bg-surface/97 backdrop-blur-md border border-outline-variant/45 shadow-2xl p-5 flex flex-col gap-3"
      >
        <header className="flex items-center gap-3">
          <img
            src={explorer.avatarUrl}
            alt="Avatar de Coco"
            className="w-14 h-14 rounded-2xl object-cover ring-1 ring-primary/30"
          />
          <div className="min-w-0">
            <h2 className="font-title-sm text-[17px] text-on-surface">{brief.greeting}</h2>
            <p className="font-body-sm text-[12px] text-on-surface-variant">
              {explorer.moodLabel} · Curiosidade {explorer.vitals.curiosityPercent}% ·
              Atenção {explorer.vitals.attentionPercent}%
            </p>
          </div>
        </header>

        {brief.awayLine && (
          <p className="font-body-sm text-[13.5px] leading-relaxed text-on-surface bg-surface-container-low rounded-2xl px-3.5 py-2.5">
            {brief.awayLine}
          </p>
        )}

        <p className="font-body-sm text-[14px] leading-relaxed text-on-surface">
          {brief.memoryLine}
        </p>
        <p className="font-body-sm text-[14px] leading-relaxed text-on-surface">
          {brief.planLine}
        </p>
        <p className="font-body-sm text-[13px] italic leading-relaxed text-secondary">
          {brief.flavorLine}
        </p>

        {/* Cartão do pensamento do dia */}
        <article
          aria-label="Cartão do pensamento do dia"
          className="rounded-2xl border border-primary/25 bg-primary-fixed/35 px-4 py-3.5 flex flex-col gap-1.5"
        >
          <span className="font-label-sm text-[11px] uppercase tracking-wide text-primary">
            Pensamento do dia · Dia {world.dayNumber}
          </span>
          <blockquote className="font-title-sm text-[16px] leading-snug text-on-surface">
            “{brief.thoughtOfDay}”
          </blockquote>
          <span className="font-body-sm text-[11.5px] text-on-surface-variant">
            — Coco, pequeno explorador 🌿
          </span>
        </article>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label-md text-[13px] cursor-pointer"
          >
            Começar o dia
          </button>
          <button
            type="button"
            onClick={() =>
              downloadThoughtCard(brief.thoughtOfDay, world.dayNumber, explorer.avatarUrl)
            }
            className="min-h-[44px] px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[13px] cursor-pointer"
          >
            Baixar cartão
          </button>
          <button
            type="button"
            onClick={() => {
              rememberSeenNow();
              onOpenAlbum();
            }}
            className="min-h-[44px] px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-[13px] cursor-pointer"
          >
            Ver meus cartões
          </button>
        </div>
      </section>
    </div>
  );
}
