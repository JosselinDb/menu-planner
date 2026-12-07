-- Migration: ingredient sections (run in the Supabase SQL Editor)

alter table recipe_ingredients add column if not exists section text not null default '';
