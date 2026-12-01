export type AppTabId =
  | 'mundo'
  | 'diario'
  | 'memoria'
  | 'descobertas'
  | 'biblioteca'
  | 'conversar';

export interface AppTabDefinition {
  id: AppTabId;
  label: string;
  mobileIcon: string;
  desktopDescription: string;
  availableInMobilePrimaryBar: boolean;
}

export const APP_TABS: AppTabDefinition[] = [
  {
    id: 'mundo',
    label: 'Mundo',
    mobileIcon: 'forest',
    desktopDescription: 'Viewport 3D & Observação',
    availableInMobilePrimaryBar: true,
  },
  {
    id: 'diario',
    label: 'Diário',
    mobileIcon: 'menu_book',
    desktopDescription: 'Diário de Bordo',
    availableInMobilePrimaryBar: true,
  },
  {
    id: 'memoria',
    label: 'Memória',
    mobileIcon: 'photo_camera',
    desktopDescription: 'Grafo & Registros',
    availableInMobilePrimaryBar: true,
  },
  {
    id: 'descobertas',
    label: 'Descobertas',
    mobileIcon: 'psychology',
    desktopDescription: 'Sacola & Curiosidades',
    availableInMobilePrimaryBar: true,
  },
  {
    id: 'biblioteca',
    label: 'Biblioteca',
    mobileIcon: 'local_library',
    desktopDescription: 'Herbário & Guias 3D',
    availableInMobilePrimaryBar: false,
  },
  {
    id: 'conversar',
    label: 'Conversar',
    mobileIcon: 'forum',
    desktopDescription: 'Conversar & Ensinar',
    availableInMobilePrimaryBar: false,
  },
];
