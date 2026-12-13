import { useEffect, useMemo, useRef, useState } from 'react';
import { STATS, SKILLS, TRUONG, NHANH, TINH_CAP, MENH, derive, fmt } from '../lib/rules.js';
import { local, cloud, drafts, isLocal } from '../lib/characters.js';
import { searchLocal } from '../lib/search.js';
import { EntryView } from './Folio.jsx';
import { Paper, Sec } from './Dossier.jsx';
import { Img } from './Media.jsx';
import { media, currentUser } from '../lib/api.js';
import { prepareImage, newKey } from '../lib/image.js';

const toNum = (v) => (v === '' ? null : Number(v));

function Field({ label, children, wide }) {
  return <label className={wide ? 'wide' : ''}>{label}{children}</label>;
}
function Num({ value, onChange, min, max, ...rest }) {
  return <input type="number" inputMode="numeric" value={value ?? ''} min={min} max={max} onChange={(e) => onChange(toNum(e.target.value))} {...rest} />;
}
function Dots({ n, filled, onToggle, label, lostStyle }) {
  return (
    <div className="dots" role="group" aria-label={label}>
      {Array.from({ length: n }, (_, i) => (
        <button key={i} type="button" className={lostStyle ? 'lost' : ''} aria-pressed={!!filled[i]} aria-label={`${label} ${i + 1}`} onClick={() => onToggle(i)} />
      ))}
    </div>
  );
}
// Ô có nhãn kiểu character sheet: nhãn nhỏ phía trên, ô nhập to phía dưới
function B({ label, children, big }) {
  return <label className={'cs-b' + (big ? ' big' : '')}><span>{label}</span>{children}</label>;
}
function Out({ label, value, hint }) {
  return <div className="out"><span>{label}</span><b>{value ?? '–'}</b>{hint && <small>{hint}</small>}</div>;
}

// Bảng nhiều dòng (quan hệ gia đình, quá trình công tác): mỗi dòng là một nhóm ô, trên điện thoại xếp dọc
function RowsEdit({ rows, cols, onChange, add }) {
  const list = rows || [];
  const blank = Object.fromEntries(cols.map(([k]) => [k, '']));
  return (
    <div className="rows-edit">
      {list.map((r, i) => (
        <div key={i} className="rows-edit-row">
          {cols.map(([k, ph]) => (
            <input key={k} value={r[k] ?? ''} placeholder={ph} aria-label={ph}
                   onChange={(e) => onChange(list.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)))} />
          ))}
          <button type="button" className="ghost" aria-label="Xoá dòng" onClick={() => onChange(list.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...list, blank])}>{add}</button>
    </div>
  );
}

export default function Sheet({ char, onClose, onUpload, online, pack, index, say, players, onGive, onInvite }) {
  const [c, setC] = useState(char);
  const [status, setStatus] = useState(char._fresh ? 'Phiếu mới · bấm Lưu khi điền xong' : isLocal(char) ? 'Lưu trên máy này' : 'Đã đồng bộ');
  // Hồ sơ khoá sẵn, bấm "Sửa hồ sơ" mới điền được; sửa xong bấm "Lưu" (hoặc "Huỷ" để bỏ)
  const [editing, setEditing] = useState(!!char._fresh);
  const [dirty, setDirty] = useState(!!char._fresh);
  const [leaveArm, setLeaveArm] = useState(false);
  const snap = useRef(char);
  const [conflict, setConflict] = useState(false);
  const [spellQ, setSpellQ] = useState('');
  const [peek, setPeek] = useState(null);
  const [delArm, setDelArm] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [tab, setTab] = useState('ly-lich');
  const [giveTo, setGiveTo] = useState('');
  const [inviteMail, setInviteMail] = useState(char.invite_email || '');
  const latest = useRef(char);
  const timer = useRef(null);
  const saving = useRef(false);
  const again = useRef(false);

  const d = c.data;
  const x = useMemo(() => derive(d), [d]);
  const byId = useMemo(() => new Map(pack.entries.map((e) => [e.id, e])), [pack]);
  const cans = useMemo(() => pack.entries.filter((e) => e.type === 'can').sort((a, b) => (a.data?.d20 || 0) - (b.data?.d20 || 0)), [pack]);

  // Trả về true nếu đã lưu (lên mạng, trên máy, hoặc thành nháp chờ mạng)
  const persist = async () => {
    if (saving.current) { again.current = true; return false; }
    saving.current = true;
    const { _fresh, ...cur } = latest.current; // eslint-disable-line no-unused-vars
    try {
      if (isLocal(cur)) {
        const s = await local.save(cur); latest.current = { ...latest.current, rev: s.rev }; setStatus('Đã lưu trên máy này');
      } else if (!online) {
        await drafts.set(cur); setStatus('Nháp trên máy · chờ có mạng để đồng bộ');
      } else {
        const s = await cloud.save(cur); latest.current = { ...latest.current, rev: s.rev };
        setC((p) => ({ ...p, rev: s.rev })); setStatus('Đã lưu lên mạng');
      }
      return true;
    } catch (e) {
      if (e.code === '40001') { await drafts.set(cur); setConflict(true); setStatus('Xung đột: phiếu vừa được sửa ở nơi khác'); return false; }
      if (e.offline) { await drafts.set(cur); setStatus('Nháp trên máy · chờ có mạng để đồng bộ'); return true; }
      await drafts.set(cur); setStatus('Chưa lưu được: ' + e.message); return false;
    } finally {
      saving.current = false;
      if (again.current) { again.current = false; persist(); }
    }
  };

  const update = (patch) => {
    setC((p) => {
      const data = { ...p.data, ...patch };
      const next = { ...p, data, name: (data.ten || '').trim() || 'Nhân vật mới' };
      latest.current = { ...next, rev: latest.current.rev };
      return next;
    });
    setDirty(true); setLeaveArm(false);
    setStatus('Có thay đổi chưa lưu');
  };

  const startEdit = () => { snap.current = latest.current; setEditing(true); setStatus('Đang sửa · bấm Lưu khi xong'); };
  const save = async () => {
    setStatus('Đang lưu...');
    if (await persist()) {
      latest.current = { ...latest.current, _fresh: false }; setC((p) => ({ ...p, _fresh: false }));
      snap.current = latest.current; setDirty(false); setEditing(false);
    }
  };
  const cancel = () => {
    const back = { ...snap.current, rev: latest.current.rev };
    latest.current = back; setC(back); setDirty(false); setEditing(false); setLeaveArm(false);
    setStatus('Đã huỷ thay đổi');
  };
  const leave = () => {
    if (dirty && !leaveArm) { setLeaveArm(true); setTimeout(() => setLeaveArm(false), 4000); return; }
    onClose();
  };
  const set = (k) => (v) => update({ [k]: v });
  const setStat = (k, v) => update({ stats: { ...d.stats, [k]: v } });
  const toggleIn = (k, val) => update({ [k]: d[k].includes(val) ? d[k].filter((y) => y !== val) : [...d[k], val] });
  const flip = (k, i) => update({ [k]: d[k].map((v, j) => (j === i ? !v : v)) });


  const resolve = async (keepMine) => {
    try {
      const remote = await cloud.fetchOne(c.id);
      if (!remote) { setConflict(false); return; }
      if (keepMine) {
        latest.current = { ...latest.current, rev: remote.rev };
        if (!(await persist())) return;
      } else {
        await drafts.del(c.id);
        const next = { ...remote, data: { ...d, ...remote.data } };
        latest.current = next; setC(next); setStatus('Đã lấy bản trên mạng');
      }
      setConflict(false);
      snap.current = latest.current; setDirty(false); setEditing(false); setLeaveArm(false);
    } catch (e) { say('Chưa xử lý được: ' + e.message, 'bad'); }
  };

  const remove = async () => {
    if (!delArm) { setDelArm(true); setTimeout(() => setDelArm(false), 4000); return; }
    clearTimeout(timer.current); timer.current = null;
    try {
      if (isLocal(c)) await local.remove(c.id); else await cloud.remove(c.id);
      say('Đã xoá phiếu.'); onClose();
    } catch (e) { say('Không xoá được: ' + e.message, 'bad'); }
  };

  const spellsKnown = d.phep.map((p) => ({ ...p, e: byId.get(p.id) })).filter((p) => p.e);
  const prepared = d.phep.filter((p) => p.chuan_bi).length;
  const spellHits = useMemo(() => (spellQ.trim() ? searchLocal(index, spellQ, 'spell').slice(0, 12) : []), [index, spellQ]);
  const hpRatio = x.hpMax && d.mau != null ? d.mau / x.hpMax : null;
  const tinhTrang = hpRatio == null ? '' : d.mau <= 0 ? 'Hấp Hối' : hpRatio <= 1 / 3 ? 'Trọng Thương' : hpRatio <= 1 / 2 ? 'Chấn Thương' : 'Bình thường';
  const canEntry = cans.find((e) => e.name === d.can);

  const photoPath = d.chan_dung?.path;
  const canPublish = !isLocal(c);
  const pickPhoto = async (file) => {
    if (!file) return;
    if (!online) { say('Cần có mạng để tải ảnh lên.', 'warn'); return; }
    setPhotoBusy(true);
    try {
      const { big, small, ext } = await prepareImage(file, 900);
      const key = `chan-dung/${c.owner_id || currentUser()?.id}/${newKey()}`;
      const h = { path: `${key}.${ext}`, thumb: `${key}-nho.${ext}` };
      await media.upload(h.path, big.blob);
      await media.upload(h.thumb, small.blob);
      const old = d.chan_dung;
      update({ chan_dung: h });
      // ảnh cũ bị xoá ngay, nên Huỷ vẫn giữ ảnh mới
      snap.current = { ...snap.current, data: { ...snap.current.data, chan_dung: h } };
      if (old) media.remove([old.path, old.thumb].filter(Boolean));
      say('Đã dán ảnh vào hồ sơ.');
    } catch (e) { say('Chưa tải ảnh được: ' + e.message, 'bad'); }
    setPhotoBusy(false);
  };
  const photo = (
    <div className="cv-photo-edit">
      {photoPath ? <Img path={photoPath} alt={'Chân dung ' + (d.ten || c.name)} lazy={false} /> : <span>Ảnh<br />3 × 4</span>}
      {canPublish ? (
        <label className={'photo-btn' + (photoBusy || !online ? ' off' : '')}>
          <input type="file" accept="image/*" disabled={photoBusy || !online} onChange={(e) => { pickPhoto(e.target.files[0]); e.target.value = ''; }} />
          {photoBusy ? 'Đang dán...' : photoPath ? 'Đổi ảnh' : 'Dán ảnh'}
        </label>
      ) : null}
    </div>
  );
  const badge = (
    <div className="cv-public">
      {canPublish ? (
        <label className="check">
          <input type="checkbox" checked={!!d.cong_khai} onChange={(e) => set('cong_khai')(e.target.checked)} />
          Công khai hồ sơ trong mục Nhân vật
        </label>
      ) : <p className="muted small">Phiếu đang nằm trên máy. Đưa lên mạng thì mới dán ảnh và công khai được.</p>}
      {d.cong_khai && canPublish && <a className="small" href={'#nhan-vat/pc/' + c.id}>Xem hồ sơ như người khác thấy →</a>}
    </div>
  );
  // Hàm thường (không phải component) để ô nhập không bị dựng lại, mất con trỏ khi gõ
  const L = (label, child) => <li key={label}><label><span className="cv-k">{label}:</span>{child}</label></li>;
  const T = (k, ph) => <input value={d[k] ?? ''} placeholder={ph || '…'} onChange={(e) => set(k)(e.target.value)} />;
  const A = (k, ph) => <textarea value={d[k] ?? ''} placeholder={ph || ''} onChange={(e) => set(k)(e.target.value)} />;

  return (
    <section className="sheet">
      <div className="row between sheet-top">
        <button type="button" className={leaveArm ? 'danger' : ''} onClick={leave}>{leaveArm ? 'Chưa lưu! Bấm lần nữa để bỏ' : '← Danh sách'}</button>
        <span className={'save ' + (conflict ? 'bad' : dirty || status.startsWith('Nháp') || status.startsWith('Chưa') ? 'warn' : '')} role="status">{status}</span>
        <div className="row sheet-actions">
          {editing ? (
            <>
              {!c._fresh && <button type="button" onClick={cancel}>Huỷ</button>}
              <button type="button" className="pri" onClick={save}>Lưu</button>
            </>
          ) : <button type="button" className="pri" onClick={startEdit}>✎ Sửa hồ sơ</button>}
        </div>
      </div>

      {conflict && (
        <div className="panel warnbox">
          <p>Phiếu này vừa được sửa ở nơi khác (máy khác, hoặc GM). Giữ bản nào?</p>
          <div className="row">
            <button type="button" className="pri" onClick={() => resolve(true)}>Giữ bản trên máy này</button>
            <button type="button" onClick={() => resolve(false)}>Lấy bản trên mạng</button>
          </div>
        </div>
      )}

      <div className="dtabs" role="tablist" aria-label="Phần hồ sơ">
        <button type="button" role="tab" aria-selected={tab === 'ly-lich'} onClick={() => setTab('ly-lich')}>Lý lịch</button>
        <button type="button" role="tab" aria-selected={tab === 'di-nang'} onClick={() => setTab('di-nang')}>Dị năng</button>
      </div>

      <fieldset className="lock" disabled={!editing}>
      {tab === 'ly-lich' ? (
      <Paper title={c.name} sub="(Tự khai)" photo={photo} badge={badge}
             sign={d.ten} date={c.updated_at} sealed={!!d.cong_khai}>
        <Sec n={0} title="BẢN THÂN">
          <ol className="cv-lines edit">
            {L('Họ và tên', T('ten', 'tên nhân vật'))}
            {L('Tên gọi khác', T('ten_khac', 'pháp danh, biệt danh...'))}
            {L('Giới tính', T('gioi_tinh'))}
            {L('Sinh ngày', T('ngay_sinh', 'ví dụ: giờ Tý, mùng 5 tháng Chạp năm Giáp Ngọ'))}
            {L('Tuổi', <Num value={d.tuoi} min={8} onChange={set('tuoi')} />)}
            {L('Nơi sinh', T('noi_sinh'))}
            {L('Nguyên quán', T('que_quan'))}
            {L('Hộ khẩu thường trú', T('ho_khau'))}
            {L('Chỗ ở hiện nay', T('noi_o'))}
            {L('Dân tộc', T('dan_toc'))}
            {L('Tôn giáo', T('ton_giao'))}
            {L('Mệnh', <select value={d.menh} onChange={(e) => set('menh')(e.target.value)}>
                <option value="">chưa chọn</option>{MENH.map((t) => <option key={t}>{t}</option>)}
              </select>)}
            {L('Trình độ văn hóa', T('trinh_do'))}
            {L('Nghề nghiệp', T('nghe'))}
            {L('Sở trường', T('so_truong'))}
          </ol>
          <label className="cv-area"><span className="cv-k">Đặc điểm nhận dạng:</span>{A('ngoai_hinh')}</label>
        </Sec>

        <Sec n={1} title="QUAN HỆ GIA ĐÌNH">
          <RowsEdit rows={d.gia_dinh} onChange={set('gia_dinh')} add="+ Thêm người thân"
                    cols={[['quan_he', 'Quan hệ (bố, mẹ...)'], ['ten', 'Họ và tên'], ['nam_sinh', 'Năm sinh'], ['nghe', 'Nghề nghiệp'], ['noi_o', 'Nơi ở']]} />
          <ol className="cv-lines edit">{L('Ba người tôi thương', T('ba_nguoi_thuong'))}</ol>
        </Sec>

        <Sec n={2} title="TÓM TẮT QUÁ TRÌNH HỌC TẬP VÀ CÔNG TÁC">
          <RowsEdit rows={d.qua_trinh} onChange={set('qua_trinh')} add="+ Thêm mốc"
                    cols={[['tu', 'Từ tháng, năm'], ['den', 'Đến tháng, năm'], ['viec', 'Làm gì? Ở đâu? Chức vụ gì?']]} />
          <label className="cv-area"><span className="cv-k">Tự thuật (từ nhỏ tới nay):</span>{A('tieu_su')}</label>
        </Sec>

        <Sec n={3} title="KHEN THƯỞNG VÀ KỶ LUẬT">
          <ol className="cv-lines edit">
            {L('Khen thưởng', T('khen_thuong', 'Không'))}
            {L('Kỷ luật', T('ky_luat', 'Không'))}
          </ol>
        </Sec>
      </Paper>
      ) : (
      <article className="ds ds-edit csheet">
        {/* ---- Đầu phiếu: tên và các ô căn cơ ---- */}
        <header className="cs-head">
          <div className="cs-name">
            <p className="ds-kick">Phiếu dị năng</p>
            <h2>{d.ten || c.name || 'Chưa đặt tên'}</h2>
            <small className="muted">Tên sửa ở tab Lý lịch</small>
          </div>
          <div className="cs-boxes">
            <B label="Trường (4.3)"><select value={d.truong} onChange={(e) => update({ truong: e.target.value, nhanh: '' })}>
              <option value="">chưa chọn</option>{TRUONG.map((t) => <option key={t}>{t}</option>)}
            </select></B>
            <B label="Nhánh (từ cấp 3)"><select value={d.nhanh} onChange={(e) => set('nhanh')(e.target.value)} disabled={!d.truong}>
              <option value="">chưa chọn</option>{(NHANH[d.truong] || []).map((t) => <option key={t}>{t}</option>)}
            </select></B>
            <B label="Cấp bậc"><Num value={d.cap} min={1} max={20} onChange={set('cap')} /></B>
            <B label="Kinh nghiệm"><Num value={d.kinh_nghiem} min={0} onChange={set('kinh_nghiem')} /></B>
            <B label="Căn (d20, 2.7)"><select value={d.can} onChange={(e) => { const en = cans.find((y) => y.name === e.target.value); update({ can: e.target.value, can_duoc: en?.data?.duoc || '', can_mat: en?.data?.mat || '' }); }}>
              <option value="">chưa tung</option>{cans.map((e) => <option key={e.id} value={e.name}>{e.data?.d20}. {e.name}</option>)}
            </select></B>
            <B label="Người chơi"><input value={d.nguoi_choi ?? ''} onChange={(e) => set('nguoi_choi')(e.target.value)} /></B>
          </div>
        </header>
        {d.can && <p className="cs-can"><b>★ {d.can}</b> · Được: {d.can_duoc || canEntry?.data?.duoc || '–'} · Mất: {d.can_mat || canEntry?.data?.mat || '–'}</p>}

        <div className="cs-cols">
          {/* ---- Cột 1: Thất Khiếu, cứu, kỹ năng ---- */}
          <div className="cs-col">
            <div className="cs-row2">
              <Out label="Thông thạo" value={'+' + x.pb} />
              <B label="Chỉ số chính"><select value={d.chi_so_chinh} onChange={(e) => set('chi_so_chinh')(e.target.value)}>
                <option value="">chưa chọn</option>{STATS.filter((s) => s.k !== 'via').map((s) => <option key={s.k} value={s.k}>{s.name}</option>)}
              </select></B>
            </div>
            <section className="cs-stats" aria-label="Thất Khiếu">
              {STATS.map((s) => (
                <div key={s.k} className={'cs-stat' + (d.chi_so_chinh === s.k ? ' main' : '')}>
                  <div className="cs-stat-top">
                    <span className="cs-sn">{s.name}</span>
                    <b className="cs-mod">{fmt(x.mods[s.k])}</b>
                    <Num value={d.stats[s.k]} min={1} max={30} onChange={(v) => setStat(s.k, v)} aria-label={'Điểm ' + s.name} />
                  </div>
                  {s.k === 'via' && x.lost ? <small className="cs-note">vía mất {x.lost} · gốc {fmt(x.viaGoc)}</small> : null}
                  <ul className="cs-list">
                    <li className="cs-save"><input type="checkbox" checked={d.thao_chong.includes(s.k)} onChange={() => toggleIn('thao_chong', s.k)} aria-label={'Thạo chống ' + s.name} />
                      <span className="cs-gap" /><span className="cs-num">{fmt(x.saves[s.k])}</span> Cứu</li>
                    {SKILLS.filter((k) => k.stat === s.k).map((k) => (
                      <li key={k.k}>
                        <input type="checkbox" checked={d.ky_nang_thao.includes(k.k)} onChange={() => toggleIn('ky_nang_thao', k.k)} aria-label={'Thạo ' + k.name} />
                        <input type="checkbox" checked={d.ky_nang_doi.includes(k.k)} disabled={!d.ky_nang_thao.includes(k.k)} onChange={() => toggleIn('ky_nang_doi', k.k)} aria-label={'Gấp đôi ' + k.name} />
                        <span className="cs-num">{fmt(x.skills[k.k])}</span> {k.name}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <p className="muted small cs-legend">Ô 1: thạo · ô 2: gấp đôi. Thể không có kỹ năng.</p>
            </section>
            <section className="cs-box">
              <h3>Thông thạo khác, ngôn ngữ</h3>
              <textarea aria-label="Thông thạo khác, ngôn ngữ" value={d.thong_thao_khac ?? ''} onChange={(e) => set('thong_thao_khac')(e.target.value)} />
            </section>
          </div>

          {/* ---- Cột 2: giao tranh, máu, hồn vía ---- */}
          <div className="cs-col">
            <section className="cs-trio">
              <Out label="AC" value={x.ac} hint="10 + Mẫn + đồ" />
              <Out label="Initiative" value={fmt(x.mods.man)} />
              <B label="Di chuyển (ft)"><Num value={d.di_chuyen} onChange={set('di_chuyen')} /></B>
            </section>
            <section className="cs-box cs-hp">
              <h3>Máu</h3>
              <div className="cs-row2">
                <Out label="Máu tối đa" value={x.hpMax} hint={x.hpBase != null ? `gốc ${x.hpBase} + mod Thể` : 'cần Tuổi và Thể'} />
                <B label="Máu hiện tại" big><Num value={d.mau} onChange={set('mau')} /></B>
                <B label="Máu ảo"><Num value={d.mau_ao} min={0} onChange={set('mau_ao')} /></B>
                <B label="Máu cộng thêm"><Num value={d.mau_them} onChange={set('mau_them')} /></B>
              </div>
              <p className="small">Tình trạng: <b>{tinhTrang || '–'}</b></p>
              <label className="check small"><input type="checkbox" checked={d.thien_on_mau} onChange={(e) => set('thien_on_mau')(e.target.checked)} /> Trường thọ: cộng mod Thể thêm lần nữa</label>
              <B label="Đồ hộ thân (+AC)"><Num value={d.ac_do} onChange={set('ac_do')} /></B>
            </section>
            <section className="cs-box">
              <h3>Hồn vía</h3>
              <p className="cs-k">Bảy vía <small className="muted">(bấm vía đã mất)</small></p>
              <Dots n={7} filled={d.via_mat} onToggle={(i) => flip('via_mat', i)} label="Vía đã mất" lostStyle />
              {d.via_mat.map((m, i) => m && (
                <B key={i} label={`Hậu quả vía ${i + 1}`}><input value={d.via_hau_qua[i]} onChange={(e) => update({ via_hau_qua: d.via_hau_qua.map((v, j) => (j === i ? e.target.value : v)) })} /></B>
              ))}
              {x.lost >= 7 && <p className="msg bad">Mất vía thứ 7: còn 49 ngày để làm lễ gọi vía (2.2).</p>}
              <div className="cs-row2">
                <div><p className="cs-k">Ba hồn</p><Dots n={3} filled={d.hon_mat} onToggle={(i) => flip('hon_mat', i)} label="Hồn đã mất" lostStyle /></div>
                <div><p className="cs-k">Death save đạt</p><Dots n={3} filled={[0, 1, 2].map((i) => i < d.death_ok)} onToggle={(i) => set('death_ok')(d.death_ok === i + 1 ? i : i + 1)} label="Death save thành công" /></div>
              </div>
              <div className="cs-row2">
                <Out label="Trấn Vía" value={fmt(x.tranVia)} hint="d20 + Tuệ" />
                <Out label="Át Vía" value={fmt(x.skills['at-via'])} hint="d20 + Mị" />
              </div>
            </section>
            <section className="cs-box">
              <h3>Phúc <small className="muted">{d.phuc}/10</small></h3>
              <Dots n={10} filled={Array.from({ length: 10 }, (_, i) => i < d.phuc)} onToggle={(i) => set('phuc')(d.phuc === i + 1 ? i : i + 1)} label="Phúc" />
              {x.tuyetPhuc && <p className="msg bad">Tuyệt Phúc: xin keo không bao giờ ra Thánh (2.6).</p>}
              <div className="cs-row2">
                <B label="Thọ (10 + 10 × 1d8)"><Num value={d.tho} min={20} max={90} onChange={set('tho')} /></B>
                <B label="Năm thọ đã hao"><Num value={d.tho_hao} min={0} onChange={set('tho_hao')} /></B>
              </div>
              <B label="Hạn sắp tới"><input value={d.han ?? ''} onChange={(e) => set('han')(e.target.value)} /></B>
              {d.tuoi != null && d.tho != null && d.tuoi >= d.tho && <p className="msg bad">Tuổi đã chạm Thọ (2.5).</p>}
            </section>
          </div>

          {/* ---- Cột 3: linh pháp, Lục Tính, tính năng ---- */}
          <div className="cs-col">
            <section className="cs-box">
              <h3>Linh pháp</h3>
              <div className="cs-row2">
                <Out label="Linh tối đa" value={x.linhMax} hint={x.linhMax == null ? 'cần chỉ số chính' : '4.1'} />
                <B label="Linh hiện tại" big><Num value={d.linh} onChange={set('linh')} /></B>
                <B label="Linh cộng thêm"><Num value={d.linh_them} onChange={set('linh_them')} /></B>
                <Out label="AR linh thuật" value={fmt(x.ar)} />
                <Out label="DC" value={x.dc} />
                <Out label="Phép chuẩn bị" value={x.phepNgay != null ? `${prepared}/${x.phepNgay}` : prepared} />
              </div>
            </section>
            <section className="cs-box">
              <h3>Lục Tính <small className="muted">chọn theo cặp</small></h3>
              <div className="chips">
                {TINH_CAP.map((pair) => {
                  const on = pair.every((t) => d.luc_tinh.includes(t));
                  return <button key={pair[0]} type="button" aria-pressed={on}
                                 onClick={() => update({ luc_tinh: on ? d.luc_tinh.filter((t) => !pair.includes(t)) : [...new Set([...d.luc_tinh, ...pair])] })}>{pair.join(' · ')}</button>;
                })}
              </div>
            </section>
            <section className="cs-box">
              <h3>Duyên, Giới</h3>
              <B label="Duyên vào nghề"><input value={d.duyen ?? ''} placeholder="ai dẫn vào nghề" onChange={(e) => set('duyen')(e.target.value)} /></B>
              <B label="Giới (điều kiêng)"><input value={d.gioi ?? ''} onChange={(e) => set('gioi')(e.target.value)} /></B>
            </section>
            <section className="cs-box">
              <h3>Tính năng Trường, Nhánh</h3>
              <textarea aria-label="Tính năng Trường và Nhánh" placeholder="ghi cả số lần dùng" value={d.tinh_nang ?? ''} onChange={(e) => set('tinh_nang')(e.target.value)} />
            </section>
            <section className="cs-box">
              <h3>Ngộ, ASI</h3>
              <textarea aria-label="Ngộ, ASI" value={d.ngo ?? ''} onChange={(e) => set('ngo')(e.target.value)} />
            </section>
          </div>
        </div>

        {/* ---- Đòn đánh ---- */}
        <section className="cs-box">
          <h3>Đòn đánh</h3>
          <div className="attacks">
            {d.don_danh.map((a, i) => (
              <div key={i} className="attack">
                {['ten', 'ar', 'sat_thuong', 'loai'].map((k) => (
                  <input key={k} value={a[k]} placeholder={{ ten: 'Tên', ar: 'AR', sat_thuong: 'Sát thương', loai: 'Loại (Dương, Âm...)' }[k]} aria-label={k}
                         onChange={(e) => update({ don_danh: d.don_danh.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)) })} />
                ))}
                <button type="button" className="ghost" aria-label="Xoá đòn" onClick={() => update({ don_danh: d.don_danh.filter((_, j) => j !== i) })}>✕</button>
              </div>
            ))}
            <button type="button" onClick={() => update({ don_danh: [...d.don_danh, { ten: '', ar: '', sat_thuong: '', loai: '' }] })}>+ Thêm đòn</button>
          </div>
        </section>

        {/* ---- Sổ phép ---- */}
        <section className="cs-box">
          <h3>Sổ phép <small className="muted">{spellsKnown.length} phép · chuẩn bị {prepared}{x.phepNgay != null ? '/' + x.phepNgay : ''}</small></h3>
          <div className="searchbar">
            <label htmlFor="sq" className="sr">Thêm phép</label>
            <input id="sq" type="search" value={spellQ} onChange={(e) => setSpellQ(e.target.value)} placeholder="tìm phép để chép thêm..." autoComplete="off" />
          </div>
          {spellHits.length > 0 && (
            <div className="list short">
              {spellHits.map((e) => {
                const has = d.phep.some((p) => p.id === e.id);
                return (
                  <button key={e.id} type="button" className="item" disabled={has}
                          onClick={() => { update({ phep: [...d.phep, { id: e.id, chuan_bi: false }] }); setSpellQ(''); }}>
                    <b>{has ? '✓ ' : '+ '}{e.name}</b><small>{e.data?.bac} · {[].concat(e.data?.tinh || []).join(' + ')} · {e.data?.gia} linh</small>
                  </button>
                );
              })}
            </div>
          )}
          <table className="grid">
            <thead><tr><th>Chuẩn bị</th><th>Phép</th><th>Bậc</th><th>Giá</th><th></th></tr></thead>
            <tbody>
              {spellsKnown.length === 0 && <tr><td colSpan={5} className="muted">Chưa chép phép nào.</td></tr>}
              {spellsKnown.map((p) => {
                const miss = [].concat(p.e.data?.tinh || []).filter((t) => !d.luc_tinh.includes(t));
                return (
                  <tr key={p.id}>
                    <td><input type="checkbox" checked={!!p.chuan_bi} aria-label={'Chuẩn bị ' + p.e.name} onChange={() => update({ phep: d.phep.map((y) => (y.id === p.id ? { ...y, chuan_bi: !y.chuan_bi } : y)) })} /></td>
                    <th scope="row"><a href={'#tra-cuu/' + p.id} onClick={(ev) => { ev.preventDefault(); setPeek(peek === p.id ? null : p.id); }}>{p.e.name}</a>{miss.length > 0 && d.luc_tinh.length > 0 && <small className="warn"> thiếu tính {miss.join(', ')}</small>}</th>
                    <td>{p.e.data?.bac}</td>
                    <td className="num">{p.e.data?.gia}</td>
                    <td><button type="button" className="ghost" aria-label={'Bỏ ' + p.e.name} onClick={() => update({ phep: d.phep.filter((y) => y.id !== p.id) })}>✕</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {peek && <div className="peek"><EntryView e={byId.get(peek)} onClose={() => setPeek(null)} /></div>}
        </section>

        <div className="cs-two">
          <B label="Tiền riêng" big><input value={d.tien ?? ''} placeholder="0" onChange={(e) => set('tien')(e.target.value)} /></B>
          <B label="Nợ (đang thiếu ai, bao nhiêu)" big><input value={d.no ?? ''} placeholder="0" onChange={(e) => set('no')(e.target.value)} /></B>
        </div>
        <div className="cs-two">
          <section className="cs-box"><h3>Pháp bảo</h3>
            <textarea aria-label="Pháp bảo" placeholder="nhận chủ, bản mệnh, lần còn, tính nết" value={d.phap_bao ?? ''} onChange={(e) => set('phap_bao')(e.target.value)} /></section>
          <section className="cs-box"><h3>Hành trang, đồ lễ, tiền bạc</h3>
            <textarea aria-label="Hành trang" value={d.hanh_trang ?? ''} onChange={(e) => set('hanh_trang')(e.target.value)} /></section>
        </div>

        <section className="cs-box">
          <h3>Chuyện âm dương</h3>
          <div className="cs-two">
            <B label="Vì sao tôi thấy được ma"><textarea value={d.vi_sao_thay_ma ?? ''} onChange={(e) => set('vi_sao_thay_ma')(e.target.value)} /></B>
            <B label="Ân oán với người âm, thần thánh"><textarea value={d.an_oan ?? ''} placeholder="nợ ai, lời hứa, hạn" onChange={(e) => set('an_oan')(e.target.value)} /></B>
            <B label="Một món nợ chưa trả"><input value={d.mon_no ?? ''} onChange={(e) => set('mon_no')(e.target.value)} /></B>
            <B label="Người đã khuất tôi chưa buông được"><input value={d.nguoi_da_khuat ?? ''} onChange={(e) => set('nguoi_da_khuat')(e.target.value)} /></B>
          </div>
        </section>

        <section className="cs-box cs-private">
          <h3>Ghi chép riêng <small className="muted">chỉ chủ phiếu và GM xem</small></h3>
          <div className="cs-two">
            <B label="Vong đang theo vụ"><textarea value={d.vu_ma ?? ''} placeholder="tên thật, cách chết, muốn gì, Chấp, bằng chứng" onChange={(e) => set('vu_ma')(e.target.value)} /></B>
            <B label="Ghi chú khác"><textarea value={d.ghi_chu ?? ''} onChange={(e) => set('ghi_chu')(e.target.value)} /></B>
          </div>
        </section>
      </article>
      )}
      </fieldset>
      {editing && (
        <div className="row sheet-save">
          {!c._fresh && <button type="button" onClick={cancel}>Huỷ thay đổi</button>}
          <button type="button" className="pri" onClick={save}>Lưu hồ sơ</button>
        </div>
      )}

      <div className="row between sheet-bottom">
        <div className="row">
          {onUpload && <button type="button" className="pri" onClick={() => onUpload(latest.current)}>Đưa phiếu này lên mạng</button>}
          {players && (
            <div className="give">
              <label htmlFor="give-to">Giao phiếu cho người chơi</label>
              <select id="give-to" value={giveTo} onChange={(e) => setGiveTo(e.target.value)}>
                <option value="">chọn tài khoản…</option>
                {players.filter((p) => p.id !== c.owner_id).map((p) => <option key={p.id} value={p.id}>{p.display_name || 'không tên'}{p.role === 'gm' ? ' (GM)' : ''}</option>)}
              </select>
              <button type="button" disabled={!giveTo} onClick={() => { onGive(latest.current, giveTo); }}>Giao</button>
            </div>
          )}
          {players && onInvite && (
            <form className="give invite" onSubmit={(e) => { e.preventDefault(); onInvite(latest.current, inviteMail); }}>
              <label htmlFor="invite-mail">Người chơi chưa có tài khoản? Để sẵn cho email</label>
              <input id="invite-mail" type="email" value={inviteMail} placeholder="email người chơi sẽ đăng ký" onChange={(e) => setInviteMail(e.target.value)} />
              <button type="submit">{char.invite_email && !inviteMail.trim() ? 'Bỏ email' : 'Để sẵn'}</button>
              {char.invite_email && <small className="muted">Đang chờ {char.invite_email} đăng nhập để nhận phiếu.</small>}
            </form>
          )}
        </div>
        <button type="button" className={delArm ? 'danger' : ''} onClick={remove}>{delArm ? 'Bấm lần nữa để xoá hẳn' : 'Xoá phiếu'}</button>
      </div>
    </section>
  );
}
