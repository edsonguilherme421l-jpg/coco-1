import type { CocoResearchNote } from '../mind/types';

const PORTUGUESE_STOPWORDS = new Set([
  'a', 'ao', 'aos', 'as', 'ate', 'com', 'como', 'da', 'das', 'de', 'dela', 'dele',
  'deles', 'delas', 'do', 'dos', 'e', 'ela', 'ele', 'eles', 'elas', 'em', 'entre',
  'era', 'essa', 'esse', 'esta', 'este', 'estao', 'esta', 'estava', 'estou', 'eu',
  'fala', 'fale', 'faz', 'fazer', 'foi', 'for', 'ha', 'aqui', 'isso', 'isto',
  'ja', 'la', 'lhe', 'mais', 'mas', 'me', 'mesmo', 'meu', 'minha', 'muito', 'na',
  'nao', 'nas', 'nem', 'no', 'nos', 'nossa', 'nosso', 'num', 'numa', 'o', 'oi',
  'ola', 'onde', 'os', 'ou', 'para', 'pela', 'pelas', 'pelo', 'pelos', 'perto',
  'pode', 'podem', 'por', 'porque', 'pra', 'qual', 'quais', 'quando', 'quanto',
  'que', 'quem', 'quer', 'queria', 'sabe', 'sabem', 'sao', 'se', 'sem', 'ser',
  'sera', 'seu', 'seus', 'sobre', 'sou', 'sua', 'suas', 'ta', 'tambem', 'tem',
  'tenho', 'ter', 'teu', 'ti', 'toda', 'todas', 'todo', 'todos', 'tudo', 'um',
  'uma', 'umas', 'uns', 'vai', 'vao', 'vem', 'ver', 'voce', 'voces', 'coco',
  'diga', 'explique', 'explica', 'conte', 'conta', 'bosque', 'floresta', 'aqui',
  'coisa', 'coisas', 'algo', 'alguma', 'algum', 'alguns', 'algumas', 'existe',
  'existem', 'acontece', 'acontecem', 'servem', 'serve', 'vivem', 'vive',
]);

const SEMANTIC_QUERY_EXPANSIONS: ReadonlyArray<{
  triggers: readonly string[];
  expandsTo: readonly string[];
}> = [
  {
    triggers: ['planta', 'plantas', 'vegetal', 'vegetais', 'flora', 'folha', 'folhas', 'raiz', 'raizes'],
    expandsTo: ['botanica', 'semente', 'sementes', 'flor', 'arbusto', 'musgo', 'esporo', 'esporos', 'cogumelo', 'cogumelos', 'pinheiro', 'arvore', 'brotar'],
  },
  {
    triggers: ['semente', 'sementes', 'flor', 'flores', 'arbusto', 'musgo', 'cogumelo', 'cogumelos'],
    expandsTo: ['botanica', 'planta', 'plantas', 'esporos', 'raiz', 'folha'],
  },
  {
    triggers: ['animal', 'animais', 'fauna', 'bicho', 'bichos', 'criatura', 'criaturas'],
    expandsTo: ['fauna', 'inseto', 'insetos', 'vagalume', 'vagalumes', 'ave', 'aves', 'passaro', 'passaros', 'mamifero', 'mamiferos', 'voo'],
  },
  {
    triggers: ['inseto', 'insetos', 'vagalume', 'vagalumes', 'abelha', 'abelhas'],
    expandsTo: ['fauna', 'vagalumes', 'insetos', 'luminosa', 'voo', 'brilho'],
  },
  {
    triggers: ['agua', 'rio', 'riacho', 'correnteza', 'chuva', 'orvalho', 'umidade'],
    expandsTo: ['riacho', 'agua', 'correnteza', 'margem', 'umidade', 'umidas', 'orvalho', 'reflexo'],
  },
  {
    triggers: ['ponte', 'travessia', 'tabua', 'tabuas'],
    expandsTo: ['ponte', 'madeira', 'travessia', 'riacho', 'correnteza'],
  },
  {
    triggers: ['cabana', 'lanterna', 'abrigo', 'lenha', 'tronco', 'troncos'],
    expandsTo: ['cabana', 'troncos', 'lanterna', 'abrigo', 'pinheiro', 'resina'],
  },
  {
    triggers: ['robo', 'companheiro', 'maquina', 'zumbido'],
    expandsTo: ['robo', 'companheiro', 'clareira'],
  },
  {
    triggers: ['luz', 'luzes', 'brilho', 'brilham', 'luminoso', 'luminosa', 'esporo', 'esporos'],
    expandsTo: ['vagalumes', 'luminosa', 'esporos', 'cristal', 'lanterna', 'reflexo'],
  },
  {
    triggers: ['pedra', 'pedras', 'rocha', 'rochas', 'cristal', 'mineral'],
    expandsTo: ['cristal', 'mineral', 'pedra', 'rocha', 'reliquia', 'musgo'],
  },
  {
    triggers: ['vento', 'ventos', 'clima', 'tempo', 'ceu'],
    expandsTo: ['vento', 'meteorologia', 'colina', 'chuva'],
  },
];

export function normalizeCognitiveText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stemPortugueseWord(word: string): string {
  const clean = normalizeCognitiveText(word);
  if (clean.length <= 3) return clean;
  if (clean.endsWith('es') && clean.length > 5) {
    return clean.slice(0, -2);
  }
  if (clean.endsWith('s') && clean.length > 4) {
    return clean.slice(0, -1);
  }
  return clean;
}

export function extractQueryTokens(text: string): string[] {
  const norm = normalizeCognitiveText(text);
  if (!norm) return [];
  const words = norm.split(/\s+/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    if (w.length < 3) continue;
    if (PORTUGUESE_STOPWORDS.has(w)) continue;
    if (!seen.has(w)) {
      seen.add(w);
      out.push(w);
    }
  }
  return out;
}

export function expandSemanticQueryTokens(tokens: readonly string[]): string[] {
  const expanded = new Set<string>();
  for (const tok of tokens) {
    expanded.add(tok);
    const stem = stemPortugueseWord(tok);
    if (stem.length >= 3) expanded.add(stem);

    for (const entry of SEMANTIC_QUERY_EXPANSIONS) {
      if (entry.triggers.includes(tok) || entry.triggers.includes(stem)) {
        for (const extra of entry.expandsTo) {
          expanded.add(extra);
        }
      }
    }
  }
  return Array.from(expanded);
}

export function scoreTextMatch(
  haystackRaw: string,
  directTokens: readonly string[],
  expandedTokens: readonly string[],
): { score: number; directHits: number; semanticHits: number } {
  const haystack = normalizeCognitiveText(haystackRaw);
  if (!haystack) return { score: 0, directHits: 0, semanticHits: 0 };

  const hayWords = haystack.split(/\s+/);
  const hayStems = new Set(hayWords.map(stemPortugueseWord));
  let directHits = 0;
  let semanticHits = 0;

  for (const tok of directTokens) {
    const stem = stemPortugueseWord(tok);
    if (
      hayWords.includes(tok) ||
      hayStems.has(stem) ||
      (tok.length >= 4 && haystack.includes(tok))
    ) {
      directHits += 1;
    }
  }

  for (const tok of expandedTokens) {
    if (directTokens.includes(tok)) continue;
    const stem = stemPortugueseWord(tok);
    if (
      hayWords.includes(tok) ||
      hayStems.has(stem) ||
      (tok.length >= 4 && haystack.includes(tok))
    ) {
      semanticHits += 1;
    }
  }

  return {
    score: directHits * 3.5 + semanticHits * 1.6,
    directHits,
    semanticHits,
  };
}

export function extractConversationTopicFromMessage(message: string): string {
  const raw = message.trim();
  if (!raw) return 'conversa';
  const norm = normalizeCognitiveText(raw);
  const rawWords = raw
    .replace(/[?!.,;:()[\]"'“”]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const kept: string[] = [];
  for (const w of rawWords) {
    const nw = normalizeCognitiveText(w);
    if (nw.length < 3 || PORTUGUESE_STOPWORDS.has(nw)) continue;
    kept.push(w);
    if (kept.length >= 4) break;
  }
  if (kept.length > 0) {
    return kept.join(' ');
  }
  const fallbackWords = norm.split(/\s+/).filter((w) => w.length >= 3);
  if (fallbackWords.length > 0) {
    return fallbackWords.slice(0, 3).join(' ');
  }
  return raw.slice(0, 60);
}

export function isMessageRelevantToNote(
  message: string,
  note: Pick<CocoResearchNote, 'topic' | 'title' | 'mainQuestion'> | null | undefined,
): boolean {
  if (!note) return false;
  const msgTokens = extractQueryTokens(message);
  if (msgTokens.length === 0) return false;
  const noteText = `${note.topic} ${note.title} ${note.mainQuestion}`;
  const noteTokens = new Set(extractQueryTokens(noteText).map(stemPortugueseWord));
  for (const tok of msgTokens) {
    if (noteTokens.has(tok) || noteTokens.has(stemPortugueseWord(tok))) {
      return true;
    }
  }
  return false;
}

export function isQuestionMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.includes('?')) return true;
  const norm = normalizeCognitiveText(trimmed);
  return /^(de onde|o que|por que|porque|como|qual|quais|quem|quando|onde|sera que|voce sabe|me diga|me explica|explica)\b/.test(
    norm,
  );
}

export function hasExplicitResearchIntent(text: string): boolean {
  const norm = normalizeCognitiveText(text);
  return /\b(anote|anotar|anota|caderno|investigue|investigar|pesquise|pesquisar|registre|registrar)\b/.test(
    norm,
  );
}
