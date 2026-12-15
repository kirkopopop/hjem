-- Photos whose wish isn't saved (mid-save, or left behind by a lost connection) were readable by the whole household,
-- even when the wish was private. Now a photo follows its wish, and without one only the uploader can use it.
create or replace function public.can_use_wish_photo(household text, wish text, uploader text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.household_members m
    where m.household_id::text = household and m.user_id = (select auth.uid())
  ) and coalesce(
    (select w.household_id::text = household and (not w.is_private or w.created_by is not distinct from (select auth.uid()))
     from public.wishlist_items w where w.id::text = wish),
    uploader = (select auth.uid())::text,
    false
  );
$function$;
revoke execute on function public.can_use_wish_photo(text, text, text) from anon, public;
grant execute on function public.can_use_wish_photo(text, text, text) to authenticated;

drop policy if exists "wish photos: members read" on storage.objects;
create policy "wish photos: members read" on storage.objects for select to authenticated
  using (bucket_id = 'wish-photos' and public.can_use_wish_photo((storage.foldername(name))[1], (storage.foldername(name))[2], owner_id));
drop policy if exists "wish photos: members upload" on storage.objects;
create policy "wish photos: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'wish-photos' and public.can_use_wish_photo((storage.foldername(name))[1], (storage.foldername(name))[2], owner_id));
drop policy if exists "wish photos: members delete" on storage.objects;
create policy "wish photos: members delete" on storage.objects for delete to authenticated
  using (bucket_id = 'wish-photos' and public.can_use_wish_photo((storage.foldername(name))[1], (storage.foldername(name))[2], owner_id));

drop function if exists public.can_use_wish_folder(text, text);
