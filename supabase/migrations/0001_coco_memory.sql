-- =============================================================================
-- COCO — Pequeno Explorador
-- ETAPA 2B.1 — MEMÓRIA PERSISTENTE (SQL PROPOSTO — NÃO APLICADO, NÃO INTEGRADO)
-- =============================================================================
-- Revisado na ETAPA 2B.1. Postgres / Supabase. RLS ativo. Multi-jogador futuro.
-- NADA é executado por este arquivo; nenhum cliente conecta; nada foi alterado
-- no app. Revisar e aplicar MANUALMENTE (supabase db push / SQL editor).
--
-- Compatível com:
--   memoria/types.ts : MemoryNode / MemoryEdge / DiaryEntry / MemoryGraphState
--   mind/types.ts    : CocoMindState / CocoExperience / CocoPersonality /
--                      CocoEmotionalState / CocoInterest / CocoCuriosity /
--                      CocoOpenQuestion / CocoInvestigation / CocoGoal
--   memoria/memoryRepository.ts : MemoryGraphRepository
--   mind/ports.ts    : CocoMindMemoryRepository
--
-- ESCALAS (preservadas; conversão é responsabilidade do futuro adaptador):
--   * grafo (MemoryNode.importance / MemoryEdge.weight) -> 0..1
--   * mente CocoMind (traços/emoções/objetivos/interesses) -> 0..100 (tabelas mind_*)
--   NÃO há colunas duplicadas equivalentes.
--
-- ISOLAMENTO:
--   owner_id (uuid -> auth.users, NOT NULL, default auth.uid()) + RLS.
--   memory_edges NÃO pode conectar nós de proprietários diferentes:
--   FKs COMPOSTAS (owner_id, source_id)/(owner_id, target_id) -> memory_nodes(owner_id, id).
--
-- Postgres 15+ (Supabase). gen_random_uuid() built-in; pgcrypto por segurança.
-- =============================================================================

create extension if not exists pgcrypto;

create or replace function public.coco_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ===========================================================================
-- NÓS DE MEMÓRIA  (MemoryNode + tipos extras; sem campos duplicados)
-- ===========================================================================
create table if not exists public.memory_nodes (
  id                 uuid primary key default gen_random_uuid(),

  owner_id           uuid not null default auth.uid()
                       references auth.users (id) on delete cascade,
  explorer_id        text not null default 'coco-explorer-01',

  -- id estável da aplicação (ex.: 'node-place-riacho', 'coco-mind-experience-1')
  app_id             text,
  schema_version     integer not null default 1,

  -- TIPO. atuais do grafo + novos exigidos + tipos da mente.
  type               text not null check (type in (
                       'place','observation','behavior','collection','thought','item','moment',
                       'experience','object','question','discovery','knowledge','hypothesis',
                       'conversation','drawing','notebook',
                       'interest','curiosity','goal','investigation'
                     )),

  title              text not null,
  summary            text not null default '',
  content            text,
  timestamp_label    text not null default '',

  -- IMPORTÂNCIA 0..1 (escala atual do grafo). NÃO há coluna 0..100 paralela.
  importance         numeric(6,4) not null default 0.5 check (importance >= 0 and importance <= 1),

  tags               text[] not null default '{}',
  metadata           jsonb  not null default '{}'::jsonb,

  location           jsonb,                         -- ex.: {"label":..,"x":..,"y":..,"z":..}; NÃO salvar cada frame
  involved_object    text,
  involved_character text,

  occurred_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- integridade p/ FKs compostas + id estável por dono
create unique index if not exists memory_nodes_owner_id_key
  on public.memory_nodes (owner_id, id);
create unique index if not exists memory_nodes_owner_app_id_key
  on public.memory_nodes (owner_id, app_id) where app_id is not null;

create index if not exists memory_nodes_owner_idx          on public.memory_nodes (owner_id);
create index if not exists memory_nodes_owner_type_idx     on public.memory_nodes (owner_id, type);
create index if not exists memory_nodes_owner_created_idx  on public.memory_nodes (owner_id, created_at desc);
create index if not exists memory_nodes_owner_occurred_idx on public.memory_nodes (owner_id, occurred_at desc nulls last);
create index if not exists memory_nodes_explorer_idx       on public.memory_nodes (owner_id, explorer_id);
create index if not exists memory_nodes_tags_idx           on public.memory_nodes using gin (tags);
create index if not exists memory_nodes_metadata_idx       on public.memory_nodes using gin (metadata);

drop trigger if exists memory_nodes_set_updated_at on public.memory_nodes;
create trigger memory_nodes_set_updated_at
  before update on public.memory_nodes
  for each row execute function public.coco_set_updated_at();

-- ===========================================================================
-- EXPERÊNCIAS MENTAIS  (CocoExperience) — append-only; links ao grafo
-- ===========================================================================
create table if not exists public.mind_experiences (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null default auth.uid()
                       references auth.users (id) on delete cascade,
  explorer_id        text not null default 'coco-explorer-01',

  app_experience_id  text,                              -- id estável da aplicação (CocoExperience.id)
  schema_version     integer not null default 1,

  type               text not null default 'other',
  description        text not null default '',
  location           text,
  involved_object    text,
  involved_character text,

  -- escala da mente 0..100 (separado da escala 0..1 do grafo)
  intensity          numeric(6,3) not null default 50 check (intensity >= 0 and intensity <= 100),
  importance         numeric(6,3) not null default 50 check (importance >= 0 and importance <= 100),
  occurred_at        timestamptz not null default now(),

  effect_on_mental_state jsonb,                          -- CocoMentalEffect

  -- ligação ao nó de memória correspondente (single-FK; não duplica conteúdo)
  memory_node_id     uuid references public.memory_nodes (id) on delete set null,

  -- CocoMemorySyncState
  memory_sync        text not null default 'local' check (memory_sync in ('local','pending','synced','error')),

  created_at         timestamptz not null default now()
);

create unique index if not exists mind_experiences_owner_id_key
  on public.mind_experiences (owner_id, id);
create unique index if not exists mind_experiences_owner_app_key
  on public.mind_experiences (owner_id, app_experience_id) where app_experience_id is not null;
create index if not exists mind_experiences_owner_idx      on public.mind_experiences (owner_id);
create index if not exists mind_experiences_owner_type_idx on public.mind_experiences (owner_id, type);
create index if not exists mind_experiences_owner_date_idx on public.mind_experiences (owner_id, occurred_at desc);
create index if not exists mind_experiences_memory_node_idx on public.mind_experiences (memory_node_id);
create index if not exists mind_experiences_sync_idx       on public.mind_experiences (owner_id, memory_sync);

-- ===========================================================================
-- CONEXÕES / ARESTAS  (MemoryEdge + novos tipos; integridade + cross-owner)
-- ===========================================================================
create table if not exists public.memory_edges (
  id             uuid primary key default gen_random_uuid(),

  owner_id       uuid not null default auth.uid()
                   references auth.users (id) on delete cascade,
  explorer_id    text not null default 'coco-explorer-01',
  app_edge_id    text,                                  -- id estável da aplicação

  -- ORIGEM/DESTINO. FKs COMPOSTAS com owner_id => não pode ligar proprietários diferentes.
  source_id      uuid not null,
  target_id      uuid not null,

  -- TIPO DE RELAÇÃO. atuais + novos.
  relation       text not null check (relation in (
                   'OBSERVED_AT','TRIGGERED_THOUGHT','COLLECTED_AT','INSPIRED_BY','ASSOCIATED_WITH',
                   'FOUND','LEARNED','ASKED','INVESTIGATED','RELATED','DISCOVERED_FROM','SOURCE'
                 )),

  -- PESO 0..1 (escala atual). NÃO há duplicata 0..100.
  weight         numeric(6,4) not null default 0.5 check (weight >= 0 and weight <= 1),
  metadata       jsonb not null default '{}'::jsonb,

  -- aresta criada por determinada experiência (opcional); FK composta c/ owner
  experience_id  uuid,

  created_at     timestamptz not null default now(),

  constraint memory_edges_no_self check (source_id <> target_id),

  -- INTEGRIDADE + ISOLAMENTO POR DONO
  constraint memory_edges_source_fk
    foreign key (owner_id, source_id)
    references public.memory_nodes (owner_id, id) on delete cascade,
  constraint memory_edges_target_fk
    foreign key (owner_id, target_id)
    references public.memory_nodes (owner_id, id) on delete cascade,
  constraint memory_edges_experience_fk
    foreign key (owner_id, experience_id)
    references public.mind_experiences (owner_id, id) on delete cascade
);

create unique index if not exists memory_edges_owner_app_edge_key
  on public.memory_edges (owner_id, app_edge_id) where app_edge_id is not null;
create unique index if not exists memory_edges_unique_triplet
  on public.memory_edges (owner_id, source_id, target_id, relation);
create index if not exists memory_edges_owner_idx      on public.memory_edges (owner_id);
create index if not exists memory_edges_owner_rel_idx  on public.memory_edges (owner_id, relation);
create index if not exists memory_edges_source_idx     on public.memory_edges (source_id);
create index if not exists memory_edges_target_idx     on public.memory_edges (target_id);
create index if not exists memory_edges_source_rel_idx on public.memory_edges (source_id, relation);
create index if not exists memory_edges_target_rel_idx on public.memory_edges (target_id, relation);
create index if not exists memory_edges_created_idx    on public.memory_edges (owner_id, created_at desc);
create index if not exists memory_edges_explorer_idx   on public.memory_edges (owner_id, explorer_id);
create index if not exists memory_edges_experience_idx on public.memory_edges (owner_id, experience_id);

-- `memoryEdgeIds` (CocoExperience) é DERIVADO: SELECT id FROM memory_edges WHERE experience_id = ...;
-- `memoryNodeId` (CocoExperience) = mind_experiences.memory_node_id. Sem array duplicado.

-- ===========================================================================
-- HISTÓRICO DE PERSONALIDADE (opcional) — auditoria gradual
-- ===========================================================================
create table if not exists public.mind_personality_history (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid()
                   references auth.users (id) on delete cascade,
  trait          text not null check (trait in (
                   'curiosity','courage','caution','playfulness','persistence','sociability','creativity'
                 )),
  old_value      numeric(6,3) not null check (old_value >= 0 and old_value <= 100),
  new_value      numeric(6,3) not null check (new_value >= 0 and new_value <= 100),
  delta          numeric(6,3) not null,
  cause          text,
  experience_id  uuid references public.mind_experiences (id) on delete set null,
  created_at     timestamptz not null default now()
);
create index if not exists mind_personality_history_owner_idx on public.mind_personality_history (owner_id, created_at desc);
create index if not exists mind_personality_history_trait_idx on public.mind_personality_history (owner_id, trait);

-- ===========================================================================
-- DIÁRIO  (DiaryEntry)
-- ===========================================================================
create table if not exists public.diary_entries (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid()
                   references auth.users (id) on delete cascade,
  explorer_id    text not null default 'coco-explorer-01',
  app_id         text,

  time_label     text not null default '',
  category       text not null default '',
  badge_label    text not null default '',
  badge_tone     text not null default 'primary' check (badge_tone in ('primary','secondary','tertiary')),
  icon           text not null default '',
  description    text not null default '',

  linked_node_id uuid references public.memory_nodes (id) on delete set null,

  occurred_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists diary_entries_owner_app_key
  on public.diary_entries (owner_id, app_id) where app_id is not null;
create index if not exists diary_entries_owner_idx      on public.diary_entries (owner_id);
create index if not exists diary_entries_owner_date_idx on public.diary_entries (owner_id, occurred_at desc nulls last, created_at desc);
create index if not exists diary_entries_linked_idx     on public.diary_entries (linked_node_id);

drop trigger if exists diary_entries_set_updated_at on public.diary_entries;
create trigger diary_entries_set_updated_at
  before update on public.diary_entries
  for each row execute function public.coco_set_updated_at();

-- ===========================================================================
-- CADERNINHO (futuro CocoNotebookPort) — pensamentos, perguntas, descobertas, desenhos
-- ===========================================================================
create table if not exists public.notebook_entries (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null default auth.uid()
                       references auth.users (id) on delete cascade,
  explorer_id        text not null default 'coco-explorer-01',
  app_id             text,

  kind               text not null check (kind in ('thought','question','discovery','drawing','note')),
  text               text not null default '',
  context            text,
  related_interest_id text,
  linked_node_id     uuid references public.memory_nodes (id) on delete set null,

  drawing_data       jsonb,
  drawing_url        text,

  at                 timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index if not exists notebook_entries_owner_app_key
  on public.notebook_entries (owner_id, app_id) where app_id is not null;
create index if not exists notebook_entries_owner_idx      on public.notebook_entries (owner_id);
create index if not exists notebook_entries_owner_kind_idx on public.notebook_entries (owner_id, kind);
create index if not exists notebook_entries_owner_at_idx   on public.notebook_entries (owner_id, at desc);

drop trigger if exists notebook_entries_set_updated_at on public.notebook_entries;
create trigger notebook_entries_set_updated_at
  before update on public.notebook_entries
  for each row execute function public.coco_set_updated_at();

-- ===========================================================================
-- ESTADO MENTAL  (CocoMindState) — snapshot durável por jogador (NÃO por frame)
-- ===========================================================================
create table if not exists public.mind_state (
  owner_id                 uuid primary key default auth.uid()
                             references auth.users (id) on delete cascade,
  explorer_id              text not null default 'coco-explorer-01',
  schema_version           integer not null default 1,

  personality              jsonb not null default jsonb_build_object(
                             'curiosity',58,'courage',48,'caution',52,'playfulness',55,
                             'persistence',52,'sociability',55,'creativity',54),
  emotional                jsonb not null default jsonb_build_object(
                             'energy',70,'currentInterest',50,'confidence',55,'fear',15,
                             'desireToPlay',45,'restNeed',25,'socialNeed',35),

  interests                jsonb not null default jsonb_build_object(
                             'current','[]'::jsonb,'curiosities','[]'::jsonb,
                             'openQuestions','[]'::jsonb,'investigations','[]'::jsonb,
                             'pastInterests','[]'::jsonb),
  active_interest_id       text,

  goals                    jsonb not null default '[]'::jsonb,

  -- contadores (CocoMindState.totalExperiences / experienceCountsByType) são DERIVADOS
  -- de mind_experiences: SELECT count(*) ... ; SELECT type, count(*) ... GROUP BY type.
  -- Não há colunas cache duplicadas aqui para evitar inconsistência.

  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  version                  integer not null default 0
);
drop trigger if exists mind_state_set_updated_at on public.mind_state;
create trigger mind_state_set_updated_at
  before update on public.mind_state
  for each row execute function public.coco_set_updated_at();

-- ===========================================================================
-- ROW LEVEL SECURITY  (cada jogador só vê/edita os PRÓPRIOS dados)
-- ===========================================================================
alter table public.memory_nodes             enable row level security;
alter table public.memory_edges             enable row level security;
alter table public.diary_entries            enable row level security;
alter table public.mind_state               enable row level security;
alter table public.mind_experiences         enable row level security;
alter table public.mind_personality_history enable row level security;
alter table public.notebook_entries         enable row level security;

alter table public.memory_nodes             force row level security;
alter table public.memory_edges             force row level security;
alter table public.diary_entries            force row level security;
alter table public.mind_state               force row level security;
alter table public.mind_experiences         force row level security;
alter table public.mind_personality_history force row level security;
alter table public.notebook_entries         force row level security;

-- revoga tudo de anon; só authenticated + RLS
revoke all on public.memory_nodes             from anon;
revoke all on public.memory_edges             from anon;
revoke all on public.diary_entries            from anon;
revoke all on public.mind_state               from anon;
revoke all on public.mind_experiences         from anon;
revoke all on public.mind_personality_history from anon;
revoke all on public.notebook_entries         from anon;

grant select, insert, update, delete on public.memory_nodes             to authenticated;
grant select, insert, update, delete on public.memory_edges             to authenticated;
grant select, insert, update, delete on public.diary_entries            to authenticated;
grant select, insert, update, delete on public.mind_state               to authenticated;
grant select, insert, update, delete on public.mind_experiences         to authenticated;
grant select, insert, update, delete on public.mind_personality_history to authenticated;
grant select, insert, update, delete on public.notebook_entries         to authenticated;

-- NOTA: service_role IGNORA RLS. Só backend/edge functions seguras; NUNCA no navegador.
-- Frontend usa apenas anon key (VITE_SUPABASE_ANON_KEY) + auth de usuário.

-- ---- memory_nodes
create policy "memory_nodes_select_own" on public.memory_nodes
  for select to authenticated using (auth.uid() = owner_id);
create policy "memory_nodes_insert_own" on public.memory_nodes
  for insert to authenticated with check (auth.uid() = owner_id);
create policy "memory_nodes_update_own" on public.memory_nodes
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "memory_nodes_delete_own" on public.memory_nodes
  for delete to authenticated using (auth.uid() = owner_id);

-- ---- memory_edges (FK composta já impede cross-owner; policy reforça owner + origem/destino próprios)
create policy "memory_edges_select_own" on public.memory_edges
  for select to authenticated using (auth.uid() = owner_id);
create policy "memory_edges_insert_own" on public.memory_edges
  for insert to authenticated with check (
    auth.uid() = owner_id
    and exists (select 1 from public.memory_nodes n where n.id = source_id and n.owner_id = auth.uid())
    and exists (select 1 from public.memory_nodes n where n.id = target_id and n.owner_id = auth.uid())
  );
create policy "memory_edges_update_own" on public.memory_edges
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "memory_edges_delete_own" on public.memory_edges
  for delete to authenticated using (auth.uid() = owner_id);

-- ---- diary_entries
create policy "diary_entries_select_own" on public.diary_entries
  for select to authenticated using (auth.uid() = owner_id);
create policy "diary_entries_insert_own" on public.diary_entries
  for insert to authenticated with check (auth.uid() = owner_id);
create policy "diary_entries_update_own" on public.diary_entries
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "diary_entries_delete_own" on public.diary_entries
  for delete to authenticated using (auth.uid() = owner_id);

-- ---- mind_state
create policy "mind_state_select_own" on public.mind_state
  for select to authenticated using (auth.uid() = owner_id);
create policy "mind_state_insert_own" on public.mind_state
  for insert to authenticated with check (auth.uid() = owner_id);
create policy "mind_state_update_own" on public.mind_state
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "mind_state_delete_own" on public.mind_state
  for delete to authenticated using (auth.uid() = owner_id);

-- ---- mind_experiences
create policy "mind_experiences_select_own" on public.mind_experiences
  for select to authenticated using (auth.uid() = owner_id);
create policy "mind_experiences_insert_own" on public.mind_experiences
  for insert to authenticated with check (auth.uid() = owner_id);
create policy "mind_experiences_update_own" on public.mind_experiences
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "mind_experiences_delete_own" on public.mind_experiences
  for delete to authenticated using (auth.uid() = owner_id);

-- ---- mind_personality_history
create policy "mind_personality_history_select_own" on public.mind_personality_history
  for select to authenticated using (auth.uid() = owner_id);
create policy "mind_personality_history_insert_own" on public.mind_personality_history
  for insert to authenticated with check (auth.uid() = owner_id);
create policy "mind_personality_history_update_own" on public.mind_personality_history
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "mind_personality_history_delete_own" on public.mind_personality_history
  for delete to authenticated using (auth.uid() = owner_id);

-- ---- notebook_entries
create policy "notebook_entries_select_own" on public.notebook_entries
  for select to authenticated using (auth.uid() = owner_id);
create policy "notebook_entries_insert_own" on public.notebook_entries
  for insert to authenticated with check (auth.uid() = owner_id);
create policy "notebook_entries_update_own" on public.notebook_entries
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "notebook_entries_delete_own" on public.notebook_entries
  for delete to authenticated using (auth.uid() = owner_id);

-- ===========================================================================
-- FIM. Proposto. Revisar antes de aplicar manualmente. Não aplicado por este arquivo.
-- ===========================================================================
