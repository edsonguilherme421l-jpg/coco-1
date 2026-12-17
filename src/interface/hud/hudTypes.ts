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
  /** Sprite Kenney (CC0) exibido no dock e no cabeçalho do painel. */
  sprite: string;
  tooltip: string;
  size: 'compact' | 'wide';
}

export const HUD_MENU_ITEMS: readonly HudMenuItem[] = [
  {
    id: 'mente',
    label: 'Mente',
    title: 'Mente e Atividade Cognitiva',
    icon: 'psychology',
    sprite: '/assets/kenney/icon-target.svg',
    tooltip: 'Pensamentos, atividade cognitiva e diário',
    size: 'compact',
  },
  {
    id: 'caderno',
    label: 'Caderno',
    title: 'Caderno de Pesquisas',
    icon: 'menu_book',
    sprite: '/assets/kenney/icon-menu-list.svg',
    tooltip: 'Dúvidas, pesquisas e anotações autônomas',
    size: 'wide',
  },
  {
    id: 'memoria',
    label: 'Memória',
    title: 'Grafo de Memória Vivo',
    icon: 'hub',
    sprite: '/assets/kenney/icon-star.svg',
    tooltip: 'Grafo de memória vivo e evolução',
    size: 'wide',
  },
  {
    id: 'sacola',
    label: 'Sacola',
    title: 'Sacola de Descobertas',
    icon: 'backpack',
    sprite: '/assets/kenney/icon-basket.svg',
    tooltip: 'Descobertas e objetos coletados',
    size: 'compact',
  },
  {
    id: 'conversar',
    label: 'Conversar',
    title: 'Conversar com Coco',
    icon: 'forum',
    sprite: '/assets/kenney/icon-information.svg',
    tooltip: 'Diálogo direto com Coco',
    size: 'compact',
  },
  {
    id: 'biblioteca',
    label: 'Biblioteca',
    title: 'Biblioteca Silvestre',
    icon: 'local_library',
    sprite: '/assets/kenney/icon-trophy.svg',
    tooltip: 'Conhecimentos e espécimes catalogados',
    size: 'compact',
  },
  {
    id: 'opcoes',
    label: 'Opções',
    title: 'Opções e Controles',
    icon: 'tune',
    sprite: '/assets/kenney/icon-gear.svg',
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
