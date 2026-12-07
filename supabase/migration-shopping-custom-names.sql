-- Migration: shopping items that are not in the ingredient catalog
-- (run in the Supabase SQL Editor)

alter table shopping_list_items alter column ingredient_id drop not null;
alter table shopping_list_items add column if not exists custom_name text;

alter table shopping_list_items drop constraint if exists shopping_list_items_has_name;
alter table shopping_list_items add constraint shopping_list_items_has_name
  check (ingredient_id is not null or coalesce(trim(custom_name), '') <> '');
