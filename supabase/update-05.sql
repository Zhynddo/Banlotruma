-- =====================================================================
-- Bán Lộ Trừ Ma · update-05
-- Hồ sơ nhân vật chia hai phần:
--   * Lý lịch: ai cũng xem được (kể cả khách chưa đăng nhập)
--   * Dị năng: chỉ người đã đăng nhập mới nhận được dữ liệu
-- "Vong đang theo vụ" và "Ghi chú" không bao giờ gửi ra ngoài.
-- Chạy một lần trong Supabase → SQL Editor. Chạy lại nhiều lần cũng không sao.
-- =====================================================================

-- Thêm cột "mine" để chủ phiếu thấy nút mở phiếu của mình, nên phải xoá hàm cũ trước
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
