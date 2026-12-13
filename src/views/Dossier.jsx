// Hồ sơ nhân vật gồm hai phần:
//  1. Lý lịch: tờ sơ yếu lý lịch theo mẫu tự khai thông dụng (ai cũng xem được)
//  2. Dị năng: phiếu chỉ số, phép, vía, phúc... (chỉ người đã đăng nhập mới xem)
import { useState } from 'react';
import { STATS, SKILLS, TINH_CAP, derive, fmt } from '../lib/rules.js';
import { normalizeSheet } from '../lib/sheet.js';
import { Img, Gallery } from './Media.jsx';
import { useUi } from '../shell/ui.js';

const canOf = (d) => String(d?.can || d?.Can || '').trim();

const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
export const has = (v) => v !== null && v !== undefined && String(v).trim() !== '' && v !== false;
const ngay = (iso) => {
  const t = iso ? new Date(iso) : new Date();
  return `ngày ${t.getDate()} tháng ${t.getMonth() + 1} năm ${t.getFullYear()}`;
};
const dash = (v) => (has(v) ? v : '');

function Lines({ rows, start = 1 }) {
  const r = rows.filter(([, v]) => has(v));
  if (!r.length) return <p className="cv-empty">(chưa khai)</p>;
  return (
    <ol className="cv-lines" start={start}>
      {r.map(([k, v]) => <li key={k}><span className="cv-k">{k}:</span> <span className="cv-v">{v}</span></li>)}
    </ol>
  );
}

function Prose({ rows, alone }) {
  const r = rows.filter(([, v]) => has(v));
  if (!r.length) return alone ? <p className="cv-empty">(chưa khai)</p> : null;
  return r.map(([k, v]) => (
    <div key={k} className="cv-prose">
      <p className="cv-k">{k}:</p>
      {String(v).split(/\n{2,}/).map((t, i) => <p key={i} className="cv-v">{t}</p>)}
    </div>
  ));
}

// Tờ giấy theo mẫu sơ yếu lý lịch: quốc hiệu, ảnh 4×6 góc trái, tên tờ khai ở giữa
export function Paper({ title, sub, photo, children, sign, date, sealed, badge }) {
  const { docs } = useUi();
  return (
    <article className={'cv ' + (docs === 'text' ? 'doc-text' : 'doc-paper')}>
      <header className="cv-top">
        <div className="cv-photo">{photo || <span>Ảnh 4 × 6<br /><small>(đóng dấu giáp lai)</small></span>}</div>
        <div className="cv-nation">
          <p className="cv-qh">CỘNG HOÀ XÃ HỘI DÂN LẬP ĐẠI TRUNG HOA</p>
          <p className="cv-tn">Độc lập – Tự do – Hạnh phúc</p>
          <h2>SƠ YẾU LÝ LỊCH</h2>
          <p className="cv-sub">{sub}</p>
          {badge}
        </div>
      </header>
      {title && <p className="cv-name">{title}</p>}
      {children}
      <footer className="cv-sign">
        <h3 className="cv-oath-h">LỜI CAM ĐOAN</h3>
        <p className="cv-oath">Tôi xin cam đoan những lời khai trên đây là đúng sự thật, nếu có điều gì sai trái tôi xin chịu hoàn toàn trách nhiệm trước âm phủ và dương gian.</p>
        <div className="cv-sign-row">
          <div className="cv-gm">
            <p>Xác nhận của chính quyền địa phương</p>
            <p className="small">(GM ký, đóng dấu)</p>
            {sealed && <span className="cv-seal" aria-label="Đã đóng dấu">BÁN LỘ<br />TRỪ MA<br /><small>ĐÃ XÁC NHẬN</small></span>}
          </div>
          <div className="cv-me">
            <p className="small">……, {ngay(date)}</p>
            <p>Người khai</p>
            <p className="small">(Ký, ghi rõ họ tên)</p>
            <p className="cv-hand">{sign}</p>
          </div>
        </div>
      </footer>
    </article>
  );
}

export function Sec({ n, title, children }) {
  return (
    <section className="cv-sec">
      <h3><span>{roman[n] || n}.</span> {title}</h3>
      {children}
    </section>
  );
}

// ---------- Phần 1. Lý lịch ----------
export function FamilyTable({ rows }) {
  const r = (rows || []).filter((x) => Object.values(x || {}).some(has));
  if (!r.length) return <p className="cv-empty">(chưa khai)</p>;
  return (
    <table className="cv-grid stack">
      <thead><tr><th>Quan hệ</th><th>Họ và tên</th><th>Năm sinh</th><th>Nghề nghiệp</th><th>Nơi ở</th></tr></thead>
      <tbody>{r.map((x, i) => (
        <tr key={i}><td data-l="Quan hệ">{dash(x.quan_he)}</td><td data-l="Họ và tên">{dash(x.ten)}</td><td data-l="Năm sinh">{dash(x.nam_sinh)}</td><td data-l="Nghề nghiệp">{dash(x.nghe)}</td><td data-l="Nơi ở">{dash(x.noi_o)}</td></tr>
      ))}</tbody>
    </table>
  );
}
export function HistoryTable({ rows }) {
  const r = (rows || []).filter((x) => Object.values(x || {}).some(has));
  if (!r.length) return <p className="cv-empty">(chưa khai)</p>;
  return (
    <table className="cv-grid stack">
      <thead><tr><th>Từ tháng, năm<br />đến tháng, năm</th><th>Làm công tác gì? Ở đâu? Giữ chức vụ gì?</th></tr></thead>
      <tbody>{r.map((x, i) => (
        <tr key={i}><td data-l="Thời gian" className="nowrap">{[x.tu, x.den].filter(has).join(' – ')}</td><td data-l="Công việc">{dash(x.viec)}</td></tr>
      ))}</tbody>
    </table>
  );
}

function LyLich({ d, name }) {
  return (
    <>
      <Sec n={0} title="BẢN THÂN">
        <Lines rows={[
          ['Họ và tên (chữ in hoa)', (d.ten || name || '').toLocaleUpperCase('vi')], ['Tên gọi khác', d.ten_khac], ['Giới tính', d.gioi_tinh],
          ['Sinh ngày', has(d.ngay_sinh) ? d.ngay_sinh : has(d.tuoi) ? d.tuoi + ' tuổi' : ''], ['Nơi sinh', d.noi_sinh],
          ['Nguyên quán', d.que_quan], ['Nơi đăng ký hộ khẩu thường trú', d.ho_khau], ['Chỗ ở hiện nay', d.noi_o],
          ['Dân tộc', d.dan_toc], ['Tôn giáo', d.ton_giao], ['Mệnh', d.menh], ['Trình độ văn hóa', d.trinh_do],
          ['Nghề nghiệp', d.nghe],
          ['Sở trường', d.so_truong], ['Đặc điểm nhận dạng', d.ngoai_hinh],
        ]} />
      </Sec>
      <Sec n={1} title="QUAN HỆ GIA ĐÌNH">
        <FamilyTable rows={d.gia_dinh} />
        <Lines rows={[['Ba người tôi thương', d.ba_nguoi_thuong]]} />
      </Sec>
      <Sec n={2} title="TÓM TẮT QUÁ TRÌNH HỌC TẬP VÀ CÔNG TÁC">
        <HistoryTable rows={d.qua_trinh} />
        <Prose rows={[['Tự thuật', d.tieu_su]]} />
      </Sec>
      <Sec n={3} title="KHEN THƯỞNG VÀ KỶ LUẬT">
        <Lines rows={[['Khen thưởng', d.khen_thuong || 'Không'], ['Kỷ luật', d.ky_luat || 'Không']]} />
      </Sec>
    </>
  );
}

// ---------- Phần 2. Dị năng ----------
const Dots = ({ n, on, lost, label }) => (
  <span className="ds-dots" role="img" aria-label={label}>
    {Array.from({ length: n }, (_, i) => <i key={i} className={(lost ? i < lost : i < on) ? (lost ? 'x' : 'on') : ''} />)}
  </span>
);

export function DiNang({ d, pack, own }) {
  const x = derive(d);
  const byId = new Map((pack?.entries || []).map((e) => [e.id, e]));
  const spells = (d.phep || []).map((p) => ({ ...p, e: byId.get(p.id) })).filter((p) => p.e);
  const skills = SKILLS.filter((s) => (d.ky_nang_thao || []).includes(s.k));
  const honMat = (d.hon_mat || []).filter(Boolean).length;
  const v = (n) => (n == null ? '–' : n);
  return (
    <article className="ds">
      <header className="ds-head">
        <div>
          <p className="ds-kick">Phiếu dị năng</p>
          <h2>{d.ten || 'Chưa đặt tên'}{has(d.ten_khac) ? <small className="muted"> ({d.ten_khac})</small> : null}</h2>
          <p className="ds-line">{[d.truong, d.nhanh, has(d.cap) ? 'Cấp ' + d.cap : ''].filter(has).join(' · ') || 'Chưa chọn Trường'}</p>
        </div>
        {d.can && <div className="ds-can"><b>★ Căn: {d.can}</b>{d.can_duoc && <small>Được: {d.can_duoc}</small>}{d.can_mat && <small>Mất: {d.can_mat}</small>}</div>}
      </header>

      <section className="ds-stats" aria-label="Thất Khiếu">
        {STATS.map((s) => (
          <div key={s.k} className={'ds-stat' + ((d.thao_chong || []).includes(s.k) ? ' th' : '')}>
            <span className="ds-sn">{s.name}</span>
            <b>{fmt(x.mods[s.k]) || '–'}</b>
            <small>{d.stats?.[s.k] ?? '–'} · cứu {fmt(x.saves[s.k]) || '–'}</small>
          </div>
        ))}
      </section>

      <section className="ds-vitals">
        {[['Máu', has(d.mau) ? `${d.mau}/${v(x.hpMax)}` : v(x.hpMax)], ['Giáp', v(x.ac)], ['Linh', has(d.linh) ? `${d.linh}/${v(x.linhMax)}` : v(x.linhMax)],
          ['DC phép', v(x.dc)], ['AR phép', fmt(x.ar) || '–'], ['Thông thạo', '+' + x.pb], ['Di chuyển', (d.di_chuyen || 30) + 'ft']].map(([k, val]) => (
          <div key={k}><small>{k}</small><b>{val}</b></div>
        ))}
      </section>

      <section className="ds-two">
        <div className="ds-box">
          <h3>Hồn vía</h3>
          <p><span className="ds-k">Bảy vía</span> <Dots n={7} lost={x.lost} label={`Mất ${x.lost} trên 7 vía`} /> <small className="muted">{x.lost ? `mất ${x.lost}` : 'đủ'}</small></p>
          <p><span className="ds-k">Ba hồn</span> <Dots n={3} lost={honMat} label={`Mất ${honMat} trên 3 hồn`} /></p>
          {(d.via_hau_qua || []).some(has) && <p className="small muted">Hậu quả: {(d.via_hau_qua || []).filter(has).join('; ')}</p>}
          <p><span className="ds-k">Phúc</span> <Dots n={10} on={d.phuc} label={`Phúc ${d.phuc} trên 10`} /> <small className="muted">{d.phuc}/10{x.tuyetPhuc ? ' · Tuyệt Phúc' : ''}</small></p>
          <p><span className="ds-k">Thọ</span> {has(d.tho) ? `${d.tho} năm` : '–'}{d.tho_hao ? ` · đã hao ${d.tho_hao}` : ''}{has(d.tuoi) ? ` · đang ${d.tuoi} tuổi` : ''}</p>
          {has(d.han) && <p><span className="ds-k">Hạn</span> {d.han}</p>}
        </div>
        <div className="ds-box">
          <h3>Căn cơ</h3>
          <p><span className="ds-k">Mệnh</span> {d.menh || '–'}</p>
          <p><span className="ds-k">Lục Tính</span> {(() => { const ps = TINH_CAP.filter((pr) => pr.some((t) => (d.luc_tinh || []).includes(t))); return ps.length ? ps.map((pr) => <span key={pr[0]} className="ds-chip">{pr.join(' · ')}</span>) : '–'; })()}</p>
          {has(d.duyen) && <p><span className="ds-k">Duyên</span> {d.duyen}</p>}
          {has(d.gioi) && <p><span className="ds-k">Giới</span> {d.gioi}</p>}
          {(has(d.tien) || has(d.no)) && <p><span className="ds-k">Tiền riêng</span> {d.tien || '0'}{has(d.no) ? <> · <span className="muted">nợ</span> {d.no}</> : null}</p>}
          {skills.length > 0 && <p><span className="ds-k">Kỹ năng thạo</span> {skills.map((s) => <span key={s.k} className="ds-chip">{s.name} {fmt(x.skills[s.k])}</span>)}</p>}
        </div>
      </section>

      {(d.don_danh || []).some((a) => has(a.ten)) && (
        <section className="ds-box">
          <h3>Đòn đánh</h3>
          <table className="cv-grid stack"><thead><tr><th>Đòn</th><th>AR</th><th>Sát thương</th><th>Loại</th></tr></thead>
            <tbody>{d.don_danh.filter((a) => has(a.ten)).map((a, i) => <tr key={i}><td data-l="Đòn">{a.ten}</td><td data-l="AR">{a.ar}</td><td data-l="Sát thương">{a.sat_thuong}</td><td data-l="Loại">{a.loai}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="ds-box">
        <h3>Sổ phép <small className="muted">{spells.length} phép · chuẩn bị {spells.filter((p) => p.chuan_bi).length}{x.phepNgay ? '/' + x.phepNgay : ''}</small></h3>
        {spells.length ? (
          <ul className="ds-spells">{spells.map((p) => (
            <li key={p.id} className={p.chuan_bi ? 'on' : ''}><a href={'#tra-cuu/' + p.id}>{p.e.name}</a><small>{p.e.data?.bac} · {[].concat(p.e.data?.tinh || []).join(' + ')} · {p.e.data?.gia ?? 0} linh</small></li>
          ))}</ul>
        ) : <p className="cv-empty">(chưa chép phép nào)</p>}
      </section>

      <section className="ds-box">
        <Prose alone rows={[['Tính năng Trường, Nhánh', d.tinh_nang], ['Ngộ', d.ngo], ['Pháp bảo', d.phap_bao], ['Hành trang', d.hanh_trang]]} />
      </section>
      <section className="ds-box">
        <h3>Chuyện âm dương</h3>
        <Prose alone rows={[['Vì sao thấy được ma', d.vi_sao_thay_ma], ['Một món nợ chưa trả', d.mon_no], ['Người đã khuất chưa buông được', d.nguoi_da_khuat], ['Ân oán với người âm, thần thánh', d.an_oan]]} />
      </section>
      {own && (has(d.vu_ma) || has(d.ghi_chu)) && (
        <section className="ds-box">
          <h3>Ghi chép riêng</h3>
          <Prose rows={[['Vong đang theo vụ', d.vu_ma], ['Ghi chú', d.ghi_chu]]} />
        </section>
      )}
    </article>
  );
}

// ---------- Hồ sơ PC công khai: hai tab ----------
export function PcDossier({ char, user, pack }) {
  const d = normalizeSheet(char.data);
  const [tab, setTab] = useState('ly-lich');
  const photo = d.chan_dung?.path ? <Img path={d.chan_dung.path} alt={'Chân dung ' + (d.ten || char.name)} /> : null;
  const t = user ? tab : 'ly-lich';
  return (
    <div className="dossier">
      {user && char.mine && <p className="dossier-own"><a className="btn pri" href={'#phieu/' + char.id}>✎ Mở phiếu của tôi để điền</a></p>}
      {user && (
        <div className="dtabs" role="tablist" aria-label="Phần hồ sơ">
          <button type="button" role="tab" aria-selected={t === 'ly-lich'} onClick={() => setTab('ly-lich')}>Lý lịch</button>
          <button type="button" role="tab" aria-selected={t === 'di-nang'} onClick={() => setTab('di-nang')}>Dị năng</button>
        </div>
      )}
      {t === 'ly-lich' ? (
        <Paper title={d.ten || char.name} sub="(Tự khai)" photo={photo} sign={d.ten || char.name} date={char.updated_at} sealed
               badge={d.can ? <p className="cv-star">★ Có Căn</p> : null}>
          <LyLich d={d} name={char.name} />
        </Paper>
      ) : <DiNang d={d} pack={pack} />}
      {!user && <p className="muted small center">Đăng nhập để xem phần <b>Dị năng</b> của nhân vật này.</p>}
    </div>
  );
}

// ---------- NPC (mục trong kho, loại npc) ----------
const NPC_SKIP = new Set(['hinh']);
const lab = (k) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function NpcDossier({ e }) {
  const d = e.data || {};
  const pics = Array.isArray(d.hinh) ? d.hinh : [];
  const rows = Object.entries(d).filter(([k, v]) => !NPC_SKIP.has(k) && (typeof v !== 'object' || Array.isArray(v)))
    .map(([k, v]) => [lab(k), Array.isArray(v) ? v.join(', ') : v === true ? 'có' : v]);
  return (
    <Paper title={e.name} sub="(Tự khai)" sign={e.name}
           badge={canOf(d) ? <p className="cv-star">★ Có Căn: {canOf(d)}</p> : null}
           photo={pics[0] ? <Img path={pics[0].path} alt={pics[0].alt || 'Chân dung ' + e.name} /> : null} date={e.updated_at} sealed>
      <Sec n={0} title="BẢN THÂN">
        <Lines rows={[['Họ và tên (chữ in hoa)', e.name.toLocaleUpperCase('vi')], ['Lời ngắn', e.summary], ...rows]} />
      </Sec>
      <Sec n={1} title="TÓM TẮT QUÁ TRÌNH">
        <Prose alone rows={[['Tự thuật', e.body]]} />
      </Sec>
      {pics.length > 1 && (
        <Sec n={2} title="ẢNH KÈM HỒ SƠ">
          <Gallery items={pics.slice(1)} />
        </Sec>
      )}
    </Paper>
  );
}
