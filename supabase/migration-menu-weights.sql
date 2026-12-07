-- Migration: weights for menu generation (run in the Supabase SQL Editor)

create table if not exists menu_weights (
  id integer primary key default 1 check (id = 1),
  cooked_weight numeric not null default 1,
  rating_weight numeric not null default 1
);

insert into menu_weights (id) values (1) on conflict (id) do nothing;

alter table menu_weights enable row level security;

drop policy if exists "Public access menu_weights" on menu_weights;
create policy "Public access menu_weights" on menu_weights for all using (true) with check (true);
