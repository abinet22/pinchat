-- PinChat schema. Run in the Supabase SQL editor (or `supabase db push`).
-- All timestamps are epoch milliseconds (bigint) to match the app.
-- Row-level security is ON with no policies: only the server (service-role key)
-- can read or write. Browsers, Telegram and mobile clients go through the API.

create table if not exists sessions (
  id          text primary key,
  handle      text not null,
  color       text not null,
  secret_hash text not null,
  tg_hash     text,
  created_at  bigint not null,
  expires_at  bigint not null
);
create index if not exists sessions_tg_idx on sessions (tg_hash, created_at);
create index if not exists sessions_exp_idx on sessions (expires_at);

create table if not exists pins (
  id             text primary key,
  title          text not null check (char_length(title) between 3 and 60),
  lat            double precision not null,
  lng            double precision not null,
  creator_id     text not null,
  creator_handle text not null,
  creator_color  text not null,
  seeded         boolean not null default false,
  created_at     bigint not null,
  expires_at     bigint not null
);
create index if not exists pins_geo_idx on pins (lat, lng);
create index if not exists pins_exp_idx on pins (expires_at);
create index if not exists pins_creator_idx on pins (creator_id, created_at);

create table if not exists conversations (
  id         text primary key,
  kind       text not null check (kind in ('direct', 'group')),
  title      text not null,
  owner_id   text not null,
  created_at bigint not null,
  expires_at bigint not null
);
create index if not exists conversations_exp_idx on conversations (expires_at);

create table if not exists conversation_members (
  conversation_id text not null references conversations (id) on delete cascade,
  session_id      text not null,
  handle          text not null,
  color           text not null,
  status          text not null check (status in ('pending', 'accepted')),
  invited_by      text,
  created_at      bigint not null,
  primary key (conversation_id, session_id)
);
create index if not exists members_session_idx on conversation_members (session_id);

-- channel_id is a pin id (p_…) or a conversation id (c_…).
create table if not exists messages (
  id            text primary key,
  channel_id    text not null,
  author_id     text not null,
  author_handle text not null,
  author_color  text not null,
  text          text not null default '' check (char_length(text) <= 500),
  image         text,
  created_at    bigint not null,
  expires_at    bigint not null
);
create index if not exists messages_channel_idx on messages (channel_id, created_at);
create index if not exists messages_author_idx on messages (author_id, created_at);
create index if not exists messages_exp_idx on messages (expires_at);

create table if not exists reports (
  message_id  text not null references messages (id) on delete cascade,
  reporter_id text not null,
  created_at  bigint not null,
  primary key (message_id, reporter_id)
);

alter table sessions             enable row level security;
alter table pins                 enable row level security;
alter table conversations        enable row level security;
alter table conversation_members enable row level security;
alter table messages             enable row level security;
alter table reports              enable row level security;

-- Activity numbers for the map (message count, last-15-min velocity, last activity).
create or replace function pin_stats(pin_ids text[], recent_since bigint, now_ms bigint)
returns table (channel_id text, message_count bigint, recent_count bigint, last_message_at bigint)
language sql stable as $$
  select m.channel_id,
         count(*),
         count(*) filter (where m.created_at >= recent_since),
         max(m.created_at)
  from messages m
  where m.channel_id = any (pin_ids) and m.expires_at > now_ms
  group by m.channel_id;
$$;

-- Latest message per conversation, for the chat list.
create or replace function last_messages(channel_ids text[], now_ms bigint)
returns setof messages
language sql stable as $$
  select distinct on (m.channel_id) m.*
  from messages m
  where m.channel_id = any (channel_ids) and m.expires_at > now_ms
  order by m.channel_id, m.created_at desc;
$$;

-- Hard 24-hour TTL.
create or replace function purge_expired(now_ms bigint)
returns void
language sql as $$
  delete from messages      where expires_at <= now_ms;
  delete from pins          where expires_at <= now_ms;
  delete from conversations where expires_at <= now_ms;
  delete from sessions      where expires_at <= now_ms;
$$;

revoke all on function pin_stats(text[], bigint, bigint)     from public, anon, authenticated;
revoke all on function last_messages(text[], bigint)         from public, anon, authenticated;
revoke all on function purge_expired(bigint)                 from public, anon, authenticated;

-- Run the purge every 5 minutes inside the database (enable pg_cron under
-- Database → Extensions first if this line errors).
create extension if not exists pg_cron;
select cron.schedule(
  'pinchat-ttl',
  '*/5 * * * *',
  $$ select purge_expired((extract(epoch from now()) * 1000)::bigint); $$
);
