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

-- Hồ sơ công khai: thêm Tiền riêng và Nợ vào phần Dị năng (khách không thấy)
drop function if exists public.public_characters();
create function public.public_characters()
returns table (id uuid, name text, data jsonb, player text, updated_at timestamptz, mine boolean)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name,
         case when auth.uid() is null
           then c.data - array[
             'stats','thao_chong','ky_nang_thao','ky_nang_doi','thong_thao_khac',
             'mau','mau_ao','mau_them','thien_on_mau','via_mat','via_hau_qua','hon_mat','death_ok',
             'tho','tho_hao','han','phuc','ac_do','di_chuyen','don_danh','linh','linh_them',
             'luc_tinh','phep','tinh_nang','ngo','hanh_trang','phap_bao','tien','no',
             'vi_sao_thay_ma','an_oan','mon_no','nguoi_da_khuat','can_duoc','can_mat',
             'truong','nhanh','cap','kinh_nghiem','chi_so_chinh','duyen','gioi',
             'vu_ma','ghi_chu']
           else c.data - array['vu_ma','ghi_chu']
         end,
         p.display_name, c.updated_at,
         coalesce(c.owner_id = auth.uid(), false)
  from public.characters c
  join public.profiles p on p.id = c.owner_id
  where c.data ->> 'cong_khai' = 'true'
  order by c.updated_at desc
  limit 500
$$;
revoke all on function public.public_characters() from public;
grant execute on function public.public_characters() to anon, authenticated;
