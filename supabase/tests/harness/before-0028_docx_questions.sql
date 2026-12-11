-- Schema drift: 0028 inserts item_overrides rows without an id, but no
-- migration gives item_overrides.id a default — the live project must have
-- one added outside migrations. Reproduce it so 0028 replays.
alter table public.item_overrides alter column id set default gen_random_uuid()::text;
