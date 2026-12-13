-- =====================================================================
-- Bán Lộ Trừ Ma · update-06
-- GM làm sẵn phiếu cho người chơi CHƯA có tài khoản:
--   GM ghi email của người chơi lên phiếu ("để sẵn cho email").
--   Khi người đó đăng ký / đăng nhập bằng đúng email ấy, phiếu tự về tài khoản của họ.
-- Chạy một lần trong Supabase → SQL Editor. Chạy lại nhiều lần cũng không sao.
-- =====================================================================

alter table public.characters add column if not exists invite_email text;
create index if not exists characters_invite_idx on public.characters (lower(invite_email)) where invite_email is not null;

-- Chỉ GM được ghi email để sẵn và được đổi chủ phiếu,
-- trừ đúng một trường hợp: người có email trùng tự nhận phiếu về mình.
create or replace function public.characters_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  me_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  claiming boolean := old.invite_email is not null
                      and lower(old.invite_email) = me_email and me_email <> ''
                      and new.owner_id = auth.uid() and new.invite_email is null;
begin
  new.rev := old.rev + 1;
  new.updated_at := now();
  if new.owner_id is distinct from old.owner_id and not public.is_gm() and not claiming then
    raise exception 'Chỉ GM mới chuyển được chủ của phiếu';
  end if;
  if new.invite_email is distinct from old.invite_email and not public.is_gm() and not claiming then
    raise exception 'Chỉ GM mới để sẵn phiếu cho email khác';
  end if;
  new.invite_email := nullif(lower(trim(new.invite_email)), '');
  return new;
end $$;

-- App gọi hàm này mỗi khi người chơi mở "Phiếu của tôi". Trả về số phiếu vừa nhận.
create or replace function public.claim_my_characters()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  me_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  n integer;
begin
  if me is null or me_email = '' then return 0; end if;
  update public.characters
     set owner_id = me, invite_email = null
   where invite_email = me_email and owner_id <> me;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.claim_my_characters() from public, anon;
grant execute on function public.claim_my_characters() to authenticated;
