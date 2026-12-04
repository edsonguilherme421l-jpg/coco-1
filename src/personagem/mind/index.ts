export { CocoMind, INITIAL_COCO_PERSONALITY, INITIAL_COCO_EMOTIONAL } from './CocoMind';
export type { CocoMindOptions } from './CocoMind';
export * from './types';
export * from './ports';
// ETAPA 2B.2 — persistência Supabase
export { SupabaseCocoMindRepository, createSupabaseCocoMindRepository } from './supabaseMemoryRepository';
export type { SupabaseCocoMindRepositoryOptions, CreateSupabaseCocoMindRepositoryOptions } from './supabaseMemoryRepository';
export { CocoMindPersistence, PersistentCocoMind, createPersistentCocoMind } from './cocoMindPersistence';
export type { CocoMindPersistenceOptions } from './cocoMindPersistence';
