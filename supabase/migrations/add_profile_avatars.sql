-- Apply once after schema.sql. Fail and roll back if a bucket with this ID already exists.
begin;

alter table public.profiles add column avatar_path text
  constraint profile_avatar_owner check (
    avatar_path is null or
    avatar_path ~ ('^' || user_id::text || '/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[.]jpg$')
  );
-- Existing profiles.edit policy restricts updates to the current user.
grant update (avatar_path) on public.profiles to authenticated;
create index profiles_avatar_path_idx on public.profiles(avatar_path) where avatar_path is not null;

-- All selected formats are decoded, cropped and exported as JPEG.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('avatars','avatars',false,5000000,array['image/jpeg']);

-- Immutable objects. Replacing a picture inserts a fresh object, never upserts.
create policy avatar_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars' and
  name ~ ('^' || auth.uid()::text || '/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[.]jpg$')
);

-- Owners also need to read unlinked objects to delete old or failed uploads.
-- The subquery runs under the caller's existing profiles.peers policy.
create policy avatar_read on storage.objects for select to authenticated
using (bucket_id = 'avatars' and (
  split_part(name,'/',1) = auth.uid()::text or
  exists (select 1 from public.profiles p where p.avatar_path = storage.objects.name)
));

create policy avatar_delete on storage.objects for delete to authenticated
using (bucket_id = 'avatars' and split_part(name,'/',1) = auth.uid()::text);

commit;
