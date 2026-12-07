-- RAGzilla schema: apply in Supabase SQL Editor or via the Supabase CLI.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  page_count integer not null default 0 check (page_count >= 0),
  created_at timestamptz not null default now()
);
create table if not exists public.document_chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  page integer not null check (page > 0),
  content text not null,
  embedding extensions.vector(384) not null,
  created_at timestamptz not null default now()
);
create index if not exists document_chunks_embedding_idx
  on public.document_chunks using ivfflat (embedding extensions.vector_cosine_ops) with (lists = 100);
create index if not exists document_chunks_owner_document_idx on public.document_chunks(user_id, document_id);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New research chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('checklist', 'compliance', 'action_plan')),
  title text not null,
  criteria text,
  result jsonb not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists analysis_runs_user_created_idx on public.analysis_runs(user_id, created_at desc);
create index if not exists conversations_user_updated_idx on public.conversations(user_id, updated_at desc);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at);

alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.analysis_runs enable row level security;

drop policy if exists "Users manage their own documents" on public.documents;
create policy "Users manage their own documents" on public.documents
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage their own chunks" on public.document_chunks;
create policy "Users manage their own chunks" on public.document_chunks
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage their own conversations" on public.conversations;
create policy "Users manage their own conversations" on public.conversations
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage their own analysis runs" on public.analysis_runs;
create policy "Users manage their own analysis runs" on public.analysis_runs
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage their own messages" on public.messages;
create policy "Users manage their own messages" on public.messages
  for all to authenticated using (
    (select auth.uid()) = user_id and exists (
      select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid())
    )
  ) with check (
    (select auth.uid()) = user_id and exists (
      select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid())
    )
  );

create or replace function public.match_document_chunks(
  query_embedding extensions.vector(384),
  filter_document_ids uuid[] default null,
  match_count integer default 6
)
returns table(document_id uuid, title text, page integer, content text, similarity real)
language sql stable security invoker set search_path = ''
as $$
  select dc.document_id, dc.title, dc.page, dc.content,
         (1 - (dc.embedding OPERATOR(extensions.<=>) query_embedding))::real as similarity
  from public.document_chunks dc
  where dc.user_id = (select auth.uid())
    and (filter_document_ids is null or dc.document_id = any(filter_document_ids))
  order by dc.embedding OPERATOR(extensions.<=>) query_embedding
  limit greatest(1, least(match_count, 12));
$$;
revoke all on function public.match_document_chunks(extensions.vector, uuid[], integer) from public, anon;
grant execute on function public.match_document_chunks(extensions.vector, uuid[], integer) to authenticated;
grant select, insert, update, delete on public.documents, public.document_chunks, public.conversations, public.messages, public.analysis_runs to authenticated;

create or replace function public.touch_conversation_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;
drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation after insert on public.messages
for each row execute function public.touch_conversation_updated_at();
