-- Migration: recipe rating and times cooked (run in the Supabase SQL Editor)

alter table recipes add column if not exists rating smallint check (rating between 1 and 5);
alter table recipes add column if not exists times_cooked integer not null default 0 check (times_cooked >= 0);
