export type HudPanelId =
  | 'mente'
  | 'caderno'
  | 'memoria'
  | 'sacola'
  | 'conversar'
  | 'biblioteca'
  | 'opcoes';

export interface HudMenuItem {
  id: HudPanelId;
  label: string;
  title: string;
  icon: string;
  tooltip: string;
  size: 'compact' | 'wide';
}

export const HUD_MENU_ITEMS: readonly HudMenuItem[] = [
  {
    id: 'mente',
    label: 'Mente',
    title: 'Mente e Atividade Cognitiva',
    icon: 'psychology',
    tooltip: 'Pensamentos, atividade cognitiva e diário',
    size: 'compact',
  },
  {
    id: 'caderno',
    label: 'Caderno',
    title: 'Caderno de Pesquisas',
    icon: 'menu_book',
    tooltip: 'Dúvidas, pesquisas e anotações autônomas',
    size: 'wide',
  },
  {
    id: 'memoria',
    label: 'Memória',
    title: 'Grafo de Memória Vivo',
    icon: 'hub',
    tooltip: 'Grafo de memória vivo e evolução',
    size: 'wide',
  },
  {
    id: 'sacola',
    label: 'Sacola',
    title: 'Sacola de Descobertas',
    icon: 'backpack',
    tooltip: 'Descobertas e objetos coletados',
    size: 'compact',
  },
  {
    id: 'conversar',
    label: 'Conversar',
    title: 'Conversar com Coco',
    icon: 'forum',
    tooltip: 'Diálogo direto com Coco',
    size: 'compact',
  },
  {
    id: 'biblioteca',
    label: 'Biblioteca',
    title: 'Biblioteca Silvestre',
    icon: 'local_library',
    tooltip: 'Conhecimentos e espécimes catalogados',
    size: 'compact',
  },
  {
    id: 'opcoes',
    label: 'Opções',
    title: 'Opções e Controles',
    icon: 'tune',
    tooltip: 'Configurações, câmera, velocidade e foto',
    size: 'compact',
  },
] as const;

/** Alterna o painel ativo: clicar no botão ativo fecha; clicar em outro troca diretamente. */
export function resolveNextHudPanel(
  current: HudPanelId | null,
  clicked: HudPanelId,
): HudPanelId | null {
  return current === clicked ? null : clicked;
}
