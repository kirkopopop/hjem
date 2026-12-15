-- Photos on wishlist items, shown on the card instead of the drawing. The first one is the cover.
alter table public.wishlist_items
  add column if not exists photos text[] not null default '{}' check (cardinality(photos) <= 6);

-- Private bucket; objects live under "<household_id>/<wish_id>/<file>".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wish-photos', 'wish-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- Household members, except for photos of someone else's private wish (a gift idea must stay a surprise).
-- True when the wish doesn't exist: photos are uploaded just before it is saved, and cleaned up just after it is deleted.
create or replace function public.can_use_wish_folder(household text, wish text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.household_members m
    where m.household_id::text = household and m.user_id = (select auth.uid())
  ) and not exists (
    select 1 from public.wishlist_items w
    where w.id::text = wish and w.is_private and w.created_by is distinct from (select auth.uid())
  );
$function$;
revoke execute on function public.can_use_wish_folder(text, text) from anon, public;
grant execute on function public.can_use_wish_folder(text, text) to authenticated;

drop policy if exists "wish photos: members read" on storage.objects;
create policy "wish photos: members read" on storage.objects for select to authenticated
  using (bucket_id = 'wish-photos' and public.can_use_wish_folder((storage.foldername(name))[1], (storage.foldername(name))[2]));
drop policy if exists "wish photos: members upload" on storage.objects;
create policy "wish photos: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'wish-photos' and public.can_use_wish_folder((storage.foldername(name))[1], (storage.foldername(name))[2]));
drop policy if exists "wish photos: members delete" on storage.objects;
create policy "wish photos: members delete" on storage.objects for delete to authenticated
  using (bucket_id = 'wish-photos' and public.can_use_wish_folder((storage.foldername(name))[1], (storage.foldername(name))[2]));
