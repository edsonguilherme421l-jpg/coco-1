/**
 * Desenho rabiscado do Coco — procedural em SVG, sem IA de imagem.
 * Porta do estilo aprovado nos exemplos: papel creme, traço tremido de
 * lápis, cores do bosque, assinatura com folhinha, número e dia.
 * A semente decide as variações: mesmo cartão, mesmo desenho pra sempre;
 * cartões diferentes, nunca gêmeos. Gerado uma vez por render do cartão,
 * leve pro celular.
 */
import { useMemo, type ReactElement } from 'react';
import {
  seededRng,
  sketchVariantForSeed,
  type SketchTheme,
} from '../../personagem/vida/cocoPesquisa';
import {
  DISCOVERY_CARD_RARITY_LABELS,
  type DiscoveryCardRarity,
} from '../../personagem/vida/cocoVidaPropria';

const PAPER = '#f6ecd8';
const PENCIL = '#5a4632';
const MOSS = '#6b7f4e';
const LEAF = '#54703e';
const BARK = '#7a5a3c';
const AMBER = '#d9a441';
const GOLD = '#c9912c';
const STREAM = '#6fa8b8';
const DEEP = '#4a7484';
const TERRA = '#b86e4e';
const DUSK = '#465860';
const COCO = '#926c4a';
const ROBOT = '#9ca49e';
const ROBOT_D = '#6e7a74';

interface SketchProps {
  theme: SketchTheme;
  seed: number;
  title: string;
  rarity: DiscoveryCardRarity;
  cardNumber?: number;
  dayLabel?: string;
  /** Revela traço a traço (mesa de desenho). */
  animate?: boolean;
  className?: string;
}

type Rng = () => number;

function wobblyLine(
  rng: Rng,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  wobble = 1.6,
): string {
  const steps = Math.max(3, Math.round(Math.hypot(x2 - x1, y2 - y1) / 22));
  const points: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const edge = i === 0 || i === steps ? 0.4 : 1;
    points.push(
      `${(x1 + (x2 - x1) * t + (rng() - 0.5) * 2 * wobble * edge).toFixed(1)},${(
        y1 +
        (y2 - y1) * t +
        (rng() - 0.5) * 2 * wobble * edge
      ).toFixed(1)}`,
    );
  }
  return `M${points.join(' L')}`;
}

function wobblyCircle(
  rng: Rng,
  cx: number,
  cy: number,
  r: number,
  ry = r,
): string {
  const points: string[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const jitter = 1 + (rng() - 0.5) * 0.09;
    points.push(
      `${(cx + Math.cos(angle) * r * jitter).toFixed(1)},${(
        cy +
        Math.sin(angle) * ry * jitter
      ).toFixed(1)}`,
    );
  }
  return `M${points.join(' L')} Z`;
}

function hatch(
  rng: Rng,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  lines = 5,
): ReactElement[] {
  return Array.from({ length: lines }, (_, i) => {
    const yy = y + (h / (lines + 1)) * (i + 1);
    return (
      <path
        key={`h${i}`}
        d={wobblyLine(rng, x + 3, yy, x + w - 3, yy - h * 0.16, 1)}
        stroke={color}
        strokeWidth={1.1}
        fill="none"
        opacity={0.35}
        strokeLinecap="round"
      />
    );
  });
}

function grass(rng: Rng, y = 318): ReactElement[] {
  const tufts: ReactElement[] = [];
  for (let x = 34; x < 370; x += 26 + rng() * 18) {
    for (let blade = -1; blade <= 1; blade++) {
      tufts.push(
        <path
          key={`g${x}-${blade}`}
          d={wobblyLine(rng, x + blade * 4, y, x + blade * 7, y - 11 - rng() * 7, 1)}
          stroke={LEAF}
          strokeWidth={1.8}
          fill="none"
          strokeLinecap="round"
        />,
      );
    }
  }
  return tufts;
}

function sparkles(rng: Rng, count: number, color = AMBER): ReactElement[] {
  return Array.from({ length: count }, (_, i) => {
    const x = 50 + rng() * 300;
    const y = 90 + rng() * 190;
    const s = 4 + rng() * 5;
    return (
      <path
        key={`s${i}`}
        d={`M${x - s},${y} L${x + s},${y} M${x},${y - s} L${x},${y + s}`}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        opacity={0.85}
      />
    );
  });
}

function cocoBack(rng: Rng, cx: number, cy: number, scale = 1): ReactElement {
  return (
    <g>
      <path d={wobblyCircle(rng, cx - 26 * scale, cy - 26 * scale, 13 * scale)} fill={COCO} fillOpacity={0.55} stroke={PENCIL} strokeWidth={2.4} />
      <path d={wobblyCircle(rng, cx + 26 * scale, cy - 26 * scale, 13 * scale)} fill={COCO} fillOpacity={0.55} stroke={PENCIL} strokeWidth={2.4} />
      <path d={wobblyCircle(rng, cx, cy, 38 * scale, 34 * scale)} fill={COCO} fillOpacity={0.45} stroke={PENCIL} strokeWidth={2.6} />
      {hatch(rng, cx - 30 * scale, cy - 22 * scale, 60 * scale, 42 * scale, BARK, 4)}
      <path d={wobblyLine(rng, cx + 36 * scale, cy + 22 * scale, cx + 62 * scale, cy + 6 * scale)} stroke={BARK} strokeWidth={7 * scale} fill="none" strokeLinecap="round" />
      <path d={wobblyLine(rng, cx, cy - 34 * scale, cx + 4 * scale, cy - 46 * scale)} stroke={LEAF} strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <ellipse cx={cx + 10 * scale} cy={cy - 47 * scale} rx={8 * scale} ry={4.5 * scale} fill={MOSS} opacity={0.8} transform={`rotate(-24 ${cx + 10 * scale} ${cy - 47 * scale})`} />
    </g>
  );
}

function themeArt(theme: SketchTheme, rng: Rng, rarity: DiscoveryCardRarity): ReactElement {
  const rich = rarity === 'raro' || rarity === 'tesouro';
  switch (theme) {
    case 'robo': {
      const wave = rng() > 0.5;
      const fireflyOnHead = rng() > 0.55;
      return (
        <g>
          {sparkles(rng, rich ? 5 : 3)}
          <path d={`M${92 + rng() * 14},${118 + rng() * 10} q6,-8 12,0 q6,-8 12,0 q-2,12 -12,18 q-10,-6 -12,-18`} fill="none" stroke={TERRA} strokeWidth={2.4} />
          {/* antena */}
          <path d={wobblyLine(rng, 200, 108, 218 + rng() * 10, 66)} stroke={ROBOT_D} strokeWidth={3.4} fill="none" strokeLinecap="round" />
          <circle cx={222} cy={62} r={8} fill={AMBER} fillOpacity={0.75} stroke={PENCIL} strokeWidth={2} />
          {fireflyOnHead && <circle cx={168} cy={96} r={5} fill={AMBER} opacity={0.95} />}
          {/* cabeça */}
          <rect x={138} y={106} width={124} height={86} rx={7} fill={ROBOT} fillOpacity={0.5} stroke={PENCIL} strokeWidth={2.8} />
          {hatch(rng, 142, 110, 116, 78, ROBOT_D, 5)}
          <circle cx={172} cy={142} r={13} fill="#fcf7e8" stroke={PENCIL} strokeWidth={2.4} />
          <circle cx={228} cy={142} r={13} fill="#fcf7e8" stroke={PENCIL} strokeWidth={2.4} />
          <circle cx={174} cy={144} r={5.5} fill={PENCIL} />
          <circle cx={226} cy={144} r={5.5} fill={PENCIL} />
          <rect x={182} y={166} width={36} height={13} rx={3} fill="none" stroke={PENCIL} strokeWidth={2.2} />
          <path d={wobblyLine(rng, 194, 166, 194, 179, 0.6)} stroke={PENCIL} strokeWidth={1.8} />
          <path d={wobblyLine(rng, 206, 166, 206, 179, 0.6)} stroke={PENCIL} strokeWidth={1.8} />
          {/* corpo */}
          <rect x={146} y={198} width={108} height={82} rx={7} fill={ROBOT} fillOpacity={0.42} stroke={PENCIL} strokeWidth={2.8} />
          {hatch(rng, 150, 202, 100, 74, ROBOT_D, 5)}
          <rect x={178} y={218} width={44} height={40} rx={4} fill="none" stroke={PENCIL} strokeWidth={2} />
          <path d="M188,232 q6,-9 12,0 q6,-9 12,0 q-2,13 -12,19 q-10,-6 -12,-19" fill="none" stroke={TERRA} strokeWidth={2.6} />
          {/* braços */}
          <path d={wobblyLine(rng, 146, 216, 104, 258)} stroke={ROBOT_D} strokeWidth={8} fill="none" strokeLinecap="round" />
          <circle cx={100} cy={264} r={10} fill="none" stroke={PENCIL} strokeWidth={2.4} />
          {wave ? (
            <>
              <path d={wobblyLine(rng, 254, 214, 298, 168)} stroke={ROBOT_D} strokeWidth={8} fill="none" strokeLinecap="round" />
              <circle cx={302} cy={160} r={10} fill="none" stroke={PENCIL} strokeWidth={2.4} />
            </>
          ) : (
            <>
              <path d={wobblyLine(rng, 254, 216, 298, 246)} stroke={ROBOT_D} strokeWidth={8} fill="none" strokeLinecap="round" />
              <circle cx={302} cy={250} r={10} fill="none" stroke={PENCIL} strokeWidth={2.4} />
            </>
          )}
          {/* pernas e musgo */}
          <path d={wobblyLine(rng, 178, 280, 174, 312)} stroke={ROBOT_D} strokeWidth={7} strokeLinecap="round" />
          <path d={wobblyLine(rng, 222, 280, 228, 312)} stroke={ROBOT_D} strokeWidth={7} strokeLinecap="round" />
          <ellipse cx={172} cy={316} rx={17} ry={6} fill={MOSS} fillOpacity={0.55} stroke={PENCIL} strokeWidth={2} />
          <ellipse cx={230} cy={316} rx={17} ry={6} fill={MOSS} fillOpacity={0.55} stroke={PENCIL} strokeWidth={2} />
          <path d={wobblyLine(rng, 36, 322, 364, 318)} stroke={LEAF} strokeWidth={2.2} />
          {grass(rng, 322)}
        </g>
      );
    }
    case 'cristal': {
      const cx = 185 + rng() * 30;
      return (
        <g>
          {sparkles(rng, rich ? 6 : 4)}
          {[150, 178, 238, 268, 296].map((y, i) => (
            <path key={y} d={wobblyLine(rng, 40, y, 360, y - 6 + rng() * 12, 3)} stroke={i % 2 ? STREAM : DEEP} strokeWidth={2.6} fill="none" strokeLinecap="round" opacity={0.8} />
          ))}
          <ellipse cx={96} cy={196} rx={42} ry={17} fill={ROBOT} fillOpacity={0.35} stroke={PENCIL} strokeWidth={2.2} />
          <ellipse cx={312} cy={206} rx={38} ry={15} fill={ROBOT} fillOpacity={0.35} stroke={PENCIL} strokeWidth={2.2} />
          <ellipse cx={110} cy={282} rx={46} ry={18} fill={ROBOT} fillOpacity={0.35} stroke={PENCIL} strokeWidth={2.2} />
          <ellipse cx={306} cy={288} rx={40} ry={16} fill={ROBOT} fillOpacity={0.35} stroke={PENCIL} strokeWidth={2.2} />
          <path d={`M${cx - 38},262 L${cx - 8},${150 + rng() * 14} L${cx + 16},176 L${cx + 40},262 Z`} fill={STREAM} fillOpacity={0.4} stroke={DEEP} strokeWidth={3} strokeLinejoin="round" />
          <path d={`M${cx - 8},158 L${cx + 2},262 M${cx + 16},176 L${cx + 2},262`} stroke={DEEP} strokeWidth={2} fill="none" opacity={0.7} />
          <path d={`M${cx - 66},262 L${cx - 50},206 L${cx - 34},262 Z`} fill={STREAM} fillOpacity={0.32} stroke={DEEP} strokeWidth={2.4} strokeLinejoin="round" />
          <path d={`M${cx + 48},262 L${cx + 62},216 L${cx + 76},262 Z`} fill={STREAM} fillOpacity={0.32} stroke={DEEP} strokeWidth={2.4} strokeLinejoin="round" />
          {grass(rng, 132)}
        </g>
      );
    }
    case 'vagalumes': {
      const flies = 14 + Math.round(rng() * 10);
      return (
        <g>
          <rect x={34} y={84} width={332} height={180} fill={DUSK} fillOpacity={0.16} />
          {hatch(rng, 38, 88, 324, 168, DUSK, 9)}
          <circle cx={306 + rng() * 16} cy={122} r={21} fill={AMBER} fillOpacity={0.5} stroke={GOLD} strokeWidth={2.4} />
          <circle cx={298} cy={116} r={4} fill="none" stroke={GOLD} strokeWidth={1.6} opacity={0.7} />
          {[86, 322].map((x) => (
            <g key={x}>
              <path d={wobblyLine(rng, x, 264, x, 196)} stroke={BARK} strokeWidth={7} strokeLinecap="round" />
              <path d={wobblyCircle(rng, x - 18, 172, 30)} fill={MOSS} fillOpacity={0.4} stroke={LEAF} strokeWidth={2.4} />
              <path d={wobblyCircle(rng, x + 20, 160, 34)} fill={MOSS} fillOpacity={0.36} stroke={LEAF} strokeWidth={2.4} />
              <path d={wobblyCircle(rng, x, 140, 28)} fill={MOSS} fillOpacity={0.42} stroke={LEAF} strokeWidth={2.4} />
            </g>
          ))}
          {Array.from({ length: flies }, (_, i) => {
            const x = 60 + rng() * 280;
            const y = 104 + rng() * 140;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={8 + rng() * 6} fill={AMBER} opacity={0.22} />
                <circle cx={x} cy={y} r={2.6} fill={GOLD} />
              </g>
            );
          })}
          <path d={wobblyLine(rng, 36, 268, 364, 264)} stroke={LEAF} strokeWidth={2.2} />
          {cocoBack(rng, 198 + rng() * 16, 296, 0.92)}
          {grass(rng, 330)}
        </g>
      );
    }
    case 'ponte': {
      return (
        <g>
          <circle cx={200 + rng() * 24} cy={112} r={20} fill={AMBER} fillOpacity={0.55} stroke={GOLD} strokeWidth={2.6} />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <path key={i} d={wobblyLine(rng, 212 + Math.cos(a) * 27, 112 + Math.sin(a) * 27, 212 + Math.cos(a) * 38, 112 + Math.sin(a) * 38, 1)} stroke={GOLD} strokeWidth={2.6} strokeLinecap="round" />;
          })}
          {[74, 326].map((x) => (
            <g key={x}>
              <path d={wobblyLine(rng, x, 216, x, 168)} stroke={BARK} strokeWidth={6} strokeLinecap="round" />
              <path d={wobblyCircle(rng, x, 146, 30)} fill={MOSS} fillOpacity={0.4} stroke={LEAF} strokeWidth={2.4} />
              <path d={wobblyCircle(rng, x - 20, 160, 20)} fill={MOSS} fillOpacity={0.36} stroke={LEAF} strokeWidth={2.2} />
            </g>
          ))}
          <path d="M52,232 Q200,150 348,228" fill="none" stroke={BARK} strokeWidth={5} strokeLinecap="round" />
          <path d="M52,258 Q200,182 348,254" fill="none" stroke={BARK} strokeWidth={5} strokeLinecap="round" />
          {Array.from({ length: 9 }, (_, i) => {
            const t = i / 8;
            const x = 62 + t * 276;
            const yTop = 228 - Math.sin(t * Math.PI) * 52;
            return (
              <g key={i}>
                <path d={wobblyLine(rng, x, yTop, x + (rng() - 0.5) * 6, yTop + 34)} stroke={BARK} strokeWidth={4.4} strokeLinecap="round" />
                <ellipse cx={x + 8} cy={yTop + 22} rx={5} ry={3.4} fill={PENCIL} opacity={0.55} transform={`rotate(${rng() * 40 - 20} ${x + 8} ${yTop + 22})`} />
              </g>
            );
          })}
          {/* passarinho no corrimão */}
          <ellipse cx={292} cy={176} rx={13} ry={10} fill={STREAM} fillOpacity={0.65} stroke={DEEP} strokeWidth={2.2} />
          <circle cx={304} cy={168} r={7.5} fill={STREAM} fillOpacity={0.65} stroke={DEEP} strokeWidth={2.2} />
          <path d="M311,168 L320,171 L311,174 Z" fill={AMBER} stroke={PENCIL} strokeWidth={1.6} />
          <circle cx={306} cy={166} r={1.8} fill={PENCIL} />
          {[292, 318].map((y) => (
            <path key={y} d={wobblyLine(rng, 44, y, 356, y - 5 + rng() * 10, 3)} stroke={STREAM} strokeWidth={2.8} fill="none" strokeLinecap="round" opacity={0.85} />
          ))}
          <ellipse cx={104} cy={306} rx={36} ry={13} fill={ROBOT} fillOpacity={0.35} stroke={PENCIL} strokeWidth={2.2} />
          <ellipse cx={304} cy={310} rx={32} ry={12} fill={ROBOT} fillOpacity={0.35} stroke={PENCIL} strokeWidth={2.2} />
        </g>
      );
    }
    case 'castanha': {
      const treasure = rarity === 'tesouro';
      return (
        <g>
          {treasure && <circle cx={200} cy={212} r={104} fill={AMBER} fillOpacity={0.16} />}
          {sparkles(rng, treasure ? 7 : rich ? 4 : 2, GOLD)}
          <path d={wobblyLine(rng, 206, 122, 228 + rng() * 12, 92)} stroke={BARK} strokeWidth={5} fill="none" strokeLinecap="round" />
          <ellipse cx={244} cy={90} rx={13} ry={6} fill={MOSS} opacity={0.85} transform="rotate(-28 244 90)" />
          <path d="M118,168 Q200,104 282,168 Q276,196 200,198 Q124,196 118,168 Z" fill={MOSS} fillOpacity={0.55} stroke={LEAF} strokeWidth={3} strokeLinejoin="round" />
          {hatch(rng, 132, 126, 136, 58, LEAF, 4)}
          <path d="M126,182 Q122,286 200,318 Q278,286 274,182 Q200,204 126,182 Z" fill={treasure ? AMBER : COCO} fillOpacity={treasure ? 0.42 : 0.38} stroke={PENCIL} strokeWidth={3} strokeLinejoin="round" />
          {hatch(rng, 140, 196, 120, 104, BARK, 6)}
          <path d="M156,214 Q200,198 244,214 Q240,282 200,296 Q160,282 156,214 Z" fill="#fcf7e8" fillOpacity={0.5} stroke={BARK} strokeWidth={2.2} />
          <circle cx={182} cy={248} r={4.4} fill={PENCIL} />
          <circle cx={218} cy={248} r={4.4} fill={PENCIL} />
          <path d="M190,262 Q200,270 210,262" fill="none" stroke={PENCIL} strokeWidth={2.6} strokeLinecap="round" />
          <circle cx={166} cy={260} r={6} fill={TERRA} opacity={0.4} />
          <circle cx={234} cy={260} r={6} fill={TERRA} opacity={0.4} />
          {Array.from({ length: treasure ? 7 : 3 }, (_, i) => {
            const x = 66 + rng() * 268;
            const y = 150 + rng() * 150;
            return <ellipse key={i} cx={x} cy={y} rx={9} ry={4.6} fill={MOSS} opacity={0.75} transform={`rotate(${rng() * 90 - 45} ${x} ${y})`} />;
          })}
          <path d={wobblyLine(rng, 36, 330, 364, 326)} stroke={LEAF} strokeWidth={2.2} />
          {grass(rng, 330)}
        </g>
      );
    }
    case 'gramofone': {
      return (
        <g>
          {['♪', '♫', '♪', '♩', '♪'].map((note, i) => (
            <text
              key={i}
              x={66 + i * 62 + rng() * 22}
              y={118 + (i % 3) * 34 + rng() * 14}
              fontSize={30 + rng() * 10}
              fill={[MOSS, DEEP, TERRA, GOLD, LEAF][i]}
              opacity={0.9}
              transform={`rotate(${rng() * 24 - 12} ${90 + i * 60} 130)`}
            >
              {note}
            </text>
          ))}
          <path d={`M238,262 L${196 + rng() * 14},128 Q268,84 322,118 Q352,176 306,224 Q268,258 238,262 Z`} fill={AMBER} fillOpacity={0.5} stroke={GOLD} strokeWidth={3.2} strokeLinejoin="round" />
          <path d={wobblyCircle(rng, 272, 158, 42)} fill="none" stroke={GOLD} strokeWidth={2.4} opacity={0.75} />
          <path d={wobblyCircle(rng, 272, 158, 24)} fill="none" stroke={GOLD} strokeWidth={2.2} opacity={0.75} />
          <circle cx={272} cy={158} r={8} fill={BARK} opacity={0.8} />
          <rect x={150} y={262} width={150} height={58} rx={6} fill={BARK} fillOpacity={0.42} stroke={PENCIL} strokeWidth={2.8} />
          {hatch(rng, 154, 266, 142, 50, BARK, 4)}
          <ellipse cx={224} cy={262} rx={62} ry={10} fill={DUSK} fillOpacity={0.55} stroke={PENCIL} strokeWidth={2.2} />
          <circle cx={224} cy={262} r={4} fill={AMBER} />
          <path d={wobblyLine(rng, 300, 292, 330, 292)} stroke={PENCIL} strokeWidth={3.4} strokeLinecap="round" />
          <path d={wobblyLine(rng, 330, 292, 330, 314)} stroke={PENCIL} strokeWidth={3.4} strokeLinecap="round" />
          <circle cx={330} cy={320} r={7} fill="none" stroke={PENCIL} strokeWidth={2.4} />
          {cocoBack(rng, 104, 292, 0.72)}
          <path d="M84,282 Q90,288 96,282 M112,282 Q118,288 124,282" fill="none" stroke={PENCIL} strokeWidth={2.4} strokeLinecap="round" />
          <path d={wobblyLine(rng, 36, 332, 364, 328)} stroke={LEAF} strokeWidth={2.2} />
          {grass(rng, 332)}
        </g>
      );
    }
    default: {
      return (
        <g>
          {sparkles(rng, rich ? 5 : 3)}
          <circle cx={316} cy={116} r={22} fill={AMBER} fillOpacity={0.5} stroke={GOLD} strokeWidth={2.6} />
          {[84, 200, 322].map((x, i) => (
            <g key={x}>
              <path d={wobblyLine(rng, x, 300, x, 208 - i * 14)} stroke={BARK} strokeWidth={8} strokeLinecap="round" />
              <path d={wobblyCircle(rng, x, 168 - i * 14, 44)} fill={MOSS} fillOpacity={0.42} stroke={LEAF} strokeWidth={2.6} />
              <path d={wobblyCircle(rng, x - 30, 190 - i * 14, 28)} fill={MOSS} fillOpacity={0.36} stroke={LEAF} strokeWidth={2.4} />
              <path d={wobblyCircle(rng, x + 30, 188 - i * 14, 28)} fill={MOSS} fillOpacity={0.36} stroke={LEAF} strokeWidth={2.4} />
            </g>
          ))}
          {cocoBack(rng, 200 + rng() * 18, 300, 0.85)}
          <path d={wobblyLine(rng, 36, 334, 364, 330)} stroke={LEAF} strokeWidth={2.2} />
          {grass(rng, 334)}
        </g>
      );
    }
  }
}

/**
 * Composições do mesmo tema (prévia aprovada pelo Edson): 0 clássica de
 * frente, 1 espelhada com o Coco espiando no canto, 2 noite com lua,
 * vagalumes e lanterna, 3 pertinho (close) deslocado. A semente guardada
 * decide — mesmo cartão, mesma composição pra sempre.
 */
function variantScene(
  variant: 0 | 1 | 2 | 3,
  rng: Rng,
  art: ReactElement,
): ReactElement {
  if (variant === 0) return art;
  if (variant === 1) {
    return (
      <g>
        <circle cx={76} cy={112} r={20} fill={AMBER} fillOpacity={0.5} stroke={GOLD} strokeWidth={2.6} />
        <g transform="translate(400 18) scale(-0.92 0.92)">{art}</g>
        {cocoBack(rng, 78, 300, 0.85)}
      </g>
    );
  }
  if (variant === 2) {
    return (
      <g>
        <rect x={20} y={76} width={360} height={268} fill={DUSK} fillOpacity={0.28} />
        {hatch(rng, 24, 80, 352, 258, DUSK, 10)}
        <circle cx={322} cy={116} r={21} fill={AMBER} fillOpacity={0.65} stroke={GOLD} strokeWidth={2.4} />
        <circle cx={314} cy={110} r={4} fill="none" stroke={GOLD} strokeWidth={1.6} opacity={0.7} />
        <g transform="translate(0 14) scale(0.97)">{art}</g>
        {Array.from({ length: 16 }, (_, i) => {
          const x = 52 + rng() * 296;
          const y = 96 + rng() * 220;
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={8 + rng() * 6} fill={AMBER} opacity={0.24} />
              <circle cx={x} cy={y} r={2.6} fill={GOLD} />
            </g>
          );
        })}
        {/* lanterninha no canto */}
        <path d={wobblyLine(rng, 58, 330, 58, 282)} stroke={BARK} strokeWidth={5} strokeLinecap="round" />
        <circle cx={58} cy={272} r={17} fill={AMBER} fillOpacity={0.35} />
        <rect x={48} y={260} width={20} height={24} rx={3} fill={AMBER} fillOpacity={0.75} stroke={PENCIL} strokeWidth={2.2} />
      </g>
    );
  }
  return (
    <g>
      <circle cx={330} cy={104} r={17} fill={AMBER} fillOpacity={0.5} stroke={GOLD} strokeWidth={2.4} />
      <g transform="translate(-58 34) scale(1.28)">{art}</g>
      {grass(rng, 338)}
    </g>
  );
}

export function CocoSketch({
  theme,
  seed,
  title,
  rarity,
  cardNumber,
  dayLabel,
  animate = false,
  className,
}: SketchProps) {
  const art = useMemo(() => {
    const rng = seededRng(seed);
    const base = themeArt(theme, rng, rarity);
    return variantScene(sketchVariantForSeed(seed), rng, base);
  }, [theme, seed, rarity]);

  return (
    <svg
      viewBox="0 0 400 400"
      role="img"
      aria-label={`Desenho do Coco: ${title}`}
      className={className}
      style={
        animate
          ? { animation: 'coco-sketch-reveal 3.2s ease-out both' }
          : undefined
      }
    >
      <style>
        {`@keyframes coco-sketch-reveal { from { clip-path: inset(0 100% 0 0); opacity: .35; } to { clip-path: inset(0 0 0 0); opacity: 1; } }`}
      </style>
      <rect x={2} y={2} width={396} height={396} rx={10} fill={PAPER} />
      <rect
        x={12}
        y={12}
        width={376}
        height={376}
        rx={8}
        fill="none"
        stroke={rarity === 'tesouro' ? GOLD : BARK}
        strokeWidth={rarity === 'tesouro' ? 3.4 : 2.2}
        opacity={0.75}
      />
      {rarity === 'tesouro' &&
        Array.from({ length: 14 }, (_, i) => {
          const t = i / 14;
          const x = 24 + t * 352;
          return (
            <g key={i}>
              <ellipse cx={x} cy={18} rx={7} ry={3.6} fill={MOSS} opacity={0.8} transform={`rotate(-24 ${x} 18)`} />
              <ellipse cx={x} cy={382} rx={7} ry={3.6} fill={MOSS} opacity={0.8} transform={`rotate(24 ${x} 382)`} />
            </g>
          );
        })}
      <text
        x={200}
        y={44}
        textAnchor="middle"
        fontSize={title.length > 26 ? 18 : 23}
        fontStyle="italic"
        fontWeight={700}
        fill={PENCIL}
        fontFamily="Georgia, 'Times New Roman', serif"
      >
        {title.length > 34 ? `${title.slice(0, 33)}…` : title}
      </text>
      <text
        x={200}
        y={66}
        textAnchor="middle"
        fontSize={15}
        fontStyle="italic"
        fill={rarity === 'tesouro' ? GOLD : MOSS}
        fontFamily="Georgia, 'Times New Roman', serif"
      >
        {DISCOVERY_CARD_RARITY_LABELS[rarity]}
      </text>
      {art}
      {cardNumber !== undefined && (
        <text x={26} y={362} fontSize={14} fontStyle="italic" fill={PENCIL} fontFamily="Georgia, serif">
          Nº {cardNumber}
        </text>
      )}
      {dayLabel && (
        <text x={26} y={380} fontSize={13} fontStyle="italic" fill={PENCIL} fontFamily="Georgia, serif">
          {dayLabel}
        </text>
      )}
      <text
        x={318}
        y={378}
        fontSize={30}
        fill={PENCIL}
        fontFamily="'Segoe Script', 'Brush Script MT', cursive"
        transform="rotate(-3 318 378)"
      >
        Coco
      </text>
      <ellipse cx={376} cy={366} rx={8} ry={4.4} fill={MOSS} opacity={0.9} transform="rotate(-28 376 366)" />
    </svg>
  );
}
