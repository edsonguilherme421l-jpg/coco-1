import type { MemoryEdge, MemoryNode } from '../../memoria/types';
import type { MemoryEvolutionEvent } from '../../personagem/cognitive/types';
import type { KnowledgeDomainId, SemanticCategoryDefinition } from './liveGraphLayout';

export interface MemoryRealStats {
  connectionCount: number;
  avgWeightPercent: number | null;
  domainCount: number;
  importancePercent: number;
  evolutionTouchCount: number;
  createdAtLabel: string;
}

export interface CocoMemoryCommentary {
  stats: MemoryRealStats;
  quip: string;
  moodLabel: string;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatCreatedAt(iso: string, fallbackLabel: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return fallbackLabel || 'Registro da sessão';
  }
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} às ${hh}:${min}`;
}

export function buildCocoMemoryCommentary(params: {
  node: MemoryNode;
  connectedEdges: MemoryEdge[];
  domains: KnowledgeDomainId[];
  semanticCategory: SemanticCategoryDefinition;
  evolutionEvents: MemoryEvolutionEvent[];
  isRecalled: boolean;
}): CocoMemoryCommentary {
  const { node, connectedEdges, domains, semanticCategory, evolutionEvents, isRecalled } = params;

  const connectionCount = connectedEdges.length;
  const avgWeightPercent =
    connectionCount > 0
      ? Math.round(
          (connectedEdges.reduce((acc, edge) => acc + edge.weight, 0) / connectionCount) * 100,
        )
      : null;

  const evolutionTouchCount = evolutionEvents.filter(
    (ev) => ev.nodeId === node.id || (ev.relatedNodeIds?.includes(node.id) ?? false),
  ).length;

  const importancePercent = Math.round(node.importance * 100);
  const createdAtLabel = formatCreatedAt(node.createdAt, node.timestampLabel);

  const stats: MemoryRealStats = {
    connectionCount,
    avgWeightPercent,
    domainCount: domains.length,
    importancePercent,
    evolutionTouchCount,
    createdAtLabel,
  };

  const titleLower = `${node.title} ${node.summary} ${node.tags.join(' ')}`.toLowerCase();
  const variant = stableHash(node.id);

  // Casos reais específicos e bem-humorados baseados nos dados verdadeiros do nó
  if (isRecalled) {
    return {
      stats,
      moodLabel: 'Recém-lembrado',
      quip: `Acabei de puxar "${node.title}" lá do fundo da cachola — ainda tá quentinha na ponta da patinha (${importancePercent}% de destaque)!`,
    };
  }

  if (semanticCategory.id === 'duvida') {
    if (connectionCount === 0) {
      return {
        stats,
        moodLabel: 'Pulga atrás da orelha',
        quip: `Zero conexões ligadas a essa dúvida até agora. Tô oficialmente olhando pro teto do bosque esperando uma pista cair no meu focinho!`,
      };
    }
    return {
      stats,
      moodLabel: 'Investigação aberta',
      quip: `Já tenho ${connectionCount} ${connectionCount === 1 ? 'pista ligada' : 'pistas ligadas'} aqui, mas ainda falta o "ahá!" final. Palpites no chat são bem-vindos.`,
    };
  }

  if (semanticCategory.id === 'hipotese') {
    const options = [
      `Teoria em teste (${importancePercent}% de aposta): se eu estiver certo sobre isso, mereço pelo menos duas sementes de faia extras.`,
      `Chame de hipótese, eu chamo de palpite muito bem informado — já conectada a ${connectionCount} ${connectionCount === 1 ? 'ideia' : 'ideias'} reais do bosque.`,
    ];
    return {
      stats,
      moodLabel: 'Modo cientista',
      quip: options[variant % options.length],
    };
  }

  if (semanticCategory.id === 'conhecimento') {
    return {
      stats,
      moodLabel: 'Saber carimbado',
      quip: `Carimbado e confirmado (${importancePercent}% de confiança)! Esse aqui já não sai mais da minha mochila mental nem com vento forte.`,
    };
  }

  if (connectionCount >= 3 && avgWeightPercent !== null) {
    return {
      stats,
      moodLabel: 'Estrela central',
      quip: `Cuidado onde clica! Essa estrela segura ${connectionCount} conexões com força média de ${avgWeightPercent}% — se puxar um fio aqui, metade do bosque balança.`,
    };
  }

  if (domains.length >= 3) {
    return {
      stats,
      moodLabel: 'Multidomínio',
      quip: `Lembrança metida essa: aparece em ${domains.length} domínios diferentes ao mesmo tempo, tipo figurinha rara que todo mundo disputa.`,
    };
  }

  if (titleLower.includes('vagalume') || titleLower.includes('luz')) {
    return {
      stats,
      moodLabel: 'Brilho noturno',
      quip: `Importância ${importancePercent}%! Se eu esquecer disso, os vagalumes são bem capazes de apagar a lanterna bem na minha frente.`,
    };
  }

  if (titleLower.includes('cristal') || node.type === 'item') {
    return {
      stats,
      moodLabel: 'Tesouro guardado',
      quip: `Brilha mais que minha curiosidade depois de um bom passeio (${importancePercent}% de valor). Guardo como relíquia oficial de explorador.`,
    };
  }

  if (titleLower.includes('musgo') || titleLower.includes('cogumelo') || titleLower.includes('esporo')) {
    return {
      stats,
      moodLabel: 'Botânico curioso',
      quip: `Nota de campo real (${createdAtLabel}): nunca subestime um cogumelo ou musgo fofinho — eles guardam mais segredos que a cabana inteira.`,
    };
  }

  if (connectionCount === 0) {
    return {
      stats,
      moodLabel: 'Estrela solitária',
      quip: `Memória quietinha com 0 conexões diretas ainda — tá esperando outra descoberta parecida pra puxar assunto na constelação.`,
    };
  }

  const fallbacks = [
    `Registro real de ${createdAtLabel} com ${importancePercent}% de importância e ${connectionCount} ${connectionCount === 1 ? 'ligação' : 'ligações'} na constelação.`,
    `Anotado com carinho (${importancePercent}% de relevância): cada voltinha pelo bosque rende uma estrela nova pra conectar aqui.`,
  ];

  return {
    stats,
    moodLabel: semanticCategory.label,
    quip: fallbacks[variant % fallbacks.length],
  };
}

export function buildCoreCommentary(params: {
  totalNodes: number;
  totalEdges: number;
  activityLabel: string;
}): string {
  const { totalNodes, totalEdges, activityLabel } = params;
  if (totalNodes <= 15) {
    return `Minha constelação ainda tá aquecendo os motores: ${totalNodes} estrelas acesas e ${totalEdges} fios ligados enquanto sigo em "${activityLabel}".`;
  }
  return `Olha o tamanho dessa cachola: ${totalNodes} memórias reais tecidas por ${totalEdges} conexões ativas! E eu aqui firme em "${activityLabel}".`;
}
