-- Game Room: room and player foundation
create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby','playing','finished')),
  selected_game text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create table if not exists public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 22),
  is_host boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (room_id, user_id)
);

create index if not exists room_players_room_id_idx on public.room_players(room_id);
create index if not exists rooms_code_idx on public.rooms(code);

alter table public.rooms enable row level security;
alter table public.room_players enable row level security;

-- SECURITY DEFINER helper avoids recursive RLS checks between the two tables.
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.room_players p
    where p.room_id = p_room_id and p.user_id = auth.uid()
  );
$$;

revoke all on function public.is_room_member(uuid) from public;
grant execute on function public.is_room_member(uuid) to authenticated;

drop policy if exists "Room members can view their room" on public.rooms;
create policy "Room members can view their room"
on public.rooms for select to authenticated
using (public.is_room_member(id));

drop policy if exists "Players can view members in their room" on public.room_players;
create policy "Players can view members in their room"
on public.room_players for select to authenticated
using (public.is_room_member(room_id));

-- Clients create/join through these functions so room codes and host roles
-- are assigned on the server, never trusted from browser input.
create or replace function public.create_room(p_display_name text)
returns table(room_id uuid, room_code text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := auth.uid();
  v_code text;
  v_room_id uuid;
  v_attempt integer := 0;
begin
  if v_user is null then raise exception 'Sign in is required'; end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 22 then
    raise exception 'Name must be between 1 and 22 characters';
  end if;
  loop
    v_code := upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 4));
    begin
      insert into public.rooms(code, host_id) values (v_code, v_user) returning id into v_room_id;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt > 10 then raise exception 'Could not generate a room code. Try again.'; end if;
    end;
  end loop;
  insert into public.room_players(room_id, user_id, display_name, is_host)
  values (v_room_id, v_user, trim(p_display_name), true);
  return query select v_room_id, v_code;
end;
$$;

create or replace function public.join_room(p_code text, p_display_name text)
returns table(room_id uuid, room_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_room public.rooms%rowtype;
begin
  if v_user is null then raise exception 'Sign in is required'; end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 22 then
    raise exception 'Name must be between 1 and 22 characters';
  end if;
  select * into v_room from public.rooms r
  where r.code = upper(trim(p_code)) and r.status = 'lobby' and r.expires_at > now();
  if not found then raise exception 'Room not found or no longer accepting players'; end if;
  insert into public.room_players(room_id, user_id, display_name)
  values (v_room.id, v_user, trim(p_display_name))
  on conflict (room_id, user_id) do update set display_name = excluded.display_name;
  return query select v_room.id, v_room.code;
end;
$$;

revoke all on function public.create_room(text) from public;
revoke all on function public.join_room(text, text) from public;
grant execute on function public.create_room(text) to authenticated;
grant execute on function public.join_room(text, text) to authenticated;

-- Enable Realtime updates for lobby room/player changes.
do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.room_players;
exception when duplicate_object then null;
end $$;
