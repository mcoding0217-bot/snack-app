'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'missing-key'
);

const DEFAULT_QTY = 30;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const fmtKo = (k) => {
  const [a, b, c] = k.split('-');
  return `${a}년 ${Number(b)}월 ${Number(c)}일`;
};
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

const ERR = {
  TAKEN: '죄송합니다. 해당 날짜는 이미 다른 회원이 신청했습니다. 다른 날짜를 선택해 주세요.',
  WEEKEND_HOLIDAY: '주말과 공휴일에는 신청할 수 없습니다. 평일을 선택해 주세요.',
  EMPTY: '간식을 하나 이상 선택해 주세요.',
  FORBIDDEN: '인증번호가 맞지 않습니다. 본인 또는 관리자만 수정·취소할 수 있어요.',
  NOT_FOUND: '이미 취소되었거나 없는 신청입니다.',
  BAD_PIN: '인증번호 형식이 올바르지 않습니다.',
};
const errMsg = (e) => {
  const m = (e && e.message) || '';
  for (const k of Object.keys(ERR)) if (m.includes(k)) return ERR[k];
  return `오류가 발생했습니다. 잠시 후 다시 시도해 주세요. (상세: ${m || '알 수 없음'})`;
};

const getMine = () => {
  try {
    return JSON.parse(localStorage.getItem('snack_mine') || '{}');
  } catch (e) {
    return {};
  }
};
const setMine = (date, value) => {
  try {
    const m = getMine();
    if (value) m[date] = value;
    else delete m[date];
    localStorage.setItem('snack_mine', JSON.stringify(m));
  } catch (e) {}
};
const makePin = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(100000 + (a[0] % 900000));
};

const reasonBlocked = (key, holidays) => {
  if (holidays.has(key)) return '공휴일';
  const [a, b, c] = key.split('-').map(Number);
  const w = new Date(a, b - 1, c).getDay();
  if (c === 31) return '휴관';
  if (w === 0) return '일요일';
  if (w === 6) return '토요일';
  return '';
};

const items = (s) => {
  const l = [];
  l.push(['우유', s.milk > 0 ? `${s.milk}개` : '주문안함']);
  l.push(['계란', s.egg > 0 ? `${s.egg}개` : '주문안함']);
  (s.others || []).forEach((o) => l.push([o.n, `${o.q}개`]));
  return l;
};

function Qty({ v, set }) {
  return (
    <div className="q">
      <button type="button" className="g" onClick={() => set(Math.max(0, v - 1))}>−</button>
      <input
        type="number"
        min="0"
        value={v}
        onChange={(e) => set(Math.max(0, parseInt(e.target.value, 10) || 0))}
      />
      <button type="button" className="g" onClick={() => set(v + 1)}>＋</button>
    </div>
  );
}

function SnackForm({ date, initial, secret, onSaved, onClose }) {
  const [name, setName] = useState(
    initial ? initial.name : (typeof window !== 'undefined' && localStorage.getItem('snack_name')) || ''
  );
  const [milk, setMilk] = useState(initial ? initial.milk : 0);
  const [egg, setEgg] = useState(initial ? initial.egg : 0);
  const [milkOn, setMilkOn] = useState(initial ? initial.milk > 0 : false);
  const [eggOn, setEggOn] = useState(initial ? initial.egg > 0 : false);
  const [others, setOthers] = useState(initial ? (initial.others || []).map((o) => ({ ...o })) : []);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const nm = name.trim();
    const mv = milkOn ? milk : 0;
    const ev = eggOn ? egg : 0;
    const oth = others.filter((o) => o.n.trim() && o.q > 0).map((o) => ({ n: o.n.trim(), q: o.q }));
    if (!nm) return setMsg('이름을 입력해 주세요.');
    if (!mv && !ev && !oth.length) return setMsg('간식을 하나 이상 선택하고 수량을 1개 이상으로 입력해 주세요.');
    setBusy(true);
    setMsg('');
    try {
      if (initial) {
        const { error } = await supabase.rpc('update_snack', {
          p_id: initial.id, p_secret: secret, p_name: nm, p_milk: mv, p_egg: ev, p_others: oth,
        });
        if (error) throw error;
        onSaved('수정되었습니다.', false);
      } else {
        const pin = makePin();
        const { data, error } = await supabase.rpc('create_snack', {
          p_date: date, p_name: nm, p_milk: mv, p_egg: ev, p_others: oth, p_pin: pin,
        });
        if (error) throw error;
        try { localStorage.setItem('snack_name', nm); } catch (e) {}
        setMine(date, { id: data, pin });
        onSaved(`신청이 완료되었습니다 🎉 수정·취소용 인증번호: ${pin} (이 기기에 저장되었어요. 꼭 기억해 주세요)`, true);
      }
    } catch (e) {
      setMsg(errMsg(e));
      setBusy(false);
      if ((e && e.message || '').includes('TAKEN')) onSaved(errMsg(e), false, true);
    }
  };

  return (
    <div className="card">
      <h3>{fmtKo(date)} 간식 {initial ? '수정' : '신청'}</h3>
      <label>신청자 이름 *</label>
      <input type="text" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />

      <label>🥛 우유</label>
      <div className="row">
        <input
          type="checkbox"
          checked={milkOn}
          onChange={(e) => { setMilkOn(e.target.checked); if (e.target.checked && milk === 0) setMilk(DEFAULT_QTY); }}
        />
        {milkOn ? <Qty v={milk} set={setMilk} /> : <span className="sub">선택하면 수량 입력</span>}
      </div>

      <label>🥚 계란</label>
      <div className="row">
        <input
          type="checkbox"
          checked={eggOn}
          onChange={(e) => { setEggOn(e.target.checked); if (e.target.checked && egg === 0) setEgg(DEFAULT_QTY); }}
        />
        {eggOn ? <Qty v={egg} set={setEgg} /> : <span className="sub">선택하면 수량 입력</span>}
      </div>

      <label>🍪 기타 간식</label>
      {others.map((o, i) => (
        <div className="row" key={i}>
          <input
            type="text"
            placeholder="간식 이름"
            value={o.n}
            onChange={(e) => setOthers(others.map((x, j) => (j === i ? { ...x, n: e.target.value } : x)))}
          />
          <Qty v={o.q} set={(q) => setOthers(others.map((x, j) => (j === i ? { ...x, q } : x)))} />
          <button type="button" className="r" onClick={() => setOthers(others.filter((_, j) => j !== i))}>삭제</button>
        </div>
      ))}
      <button type="button" className="g" onClick={() => setOthers([...others, { n: '', q: DEFAULT_QTY }])}>
        + 기타 간식 추가
      </button>

      {msg && <div className="note err">{msg}</div>}
      <div className="row" style={{ marginTop: 14 }}>
        <button type="button" onClick={submit} disabled={busy}>{initial ? '수정 저장' : '신청하기'}</button>
        <button type="button" className="g" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}

function Detail({ date, slot, isAdmin, adminPw, onClose, onChanged, setNote }) {
  const mine = typeof window !== 'undefined' ? getMine()[date] : null;
  const auto = !!(mine && slot && mine.id === slot.id);
  const [pin, setPin] = useState(auto ? mine.pin : '');
  const [needPin, setNeedPin] = useState(false);
  const [nameIn, setNameIn] = useState('');
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState('');
  const secret = isAdmin ? adminPw : pin;
  const showPinInput = !isAdmin && (!auto || needPin);

  if (!slot || editing) {
    return (
      <SnackForm
        date={date}
        initial={editing ? slot : null}
        secret={secret}
        onClose={onClose}
        onSaved={(text, isPin, isErr) => {
          setNote({ text, pin: isPin, err: !!isErr });
          onChanged();
          onClose();
        }}
      />
    );
  }

  const cancel = async () => {
    const useSecret = isAdmin || (auto && !needPin);
    if (!useSecret && !nameIn.trim()) return setMsg('취소하려면 신청자 이름을 입력해 주세요.');
    if (!window.confirm('정말 신청을 취소할까요?')) return;
    const { error } = useSecret
      ? await supabase.rpc('cancel_snack', { p_id: slot.id, p_secret: secret })
      : await supabase.rpc('cancel_snack_by_name', { p_id: slot.id, p_name: nameIn });
    if (error) {
      if ((error.message || '').includes('FORBIDDEN')) {
        if (useSecret) setNeedPin(true);
        return setMsg(useSecret ? errMsg(error) : '신청자 이름이 일치하지 않습니다. 신청할 때 입력한 이름을 똑같이 입력해 주세요.');
      }
      return setMsg(errMsg(error));
    }
    setMine(date, null);
    setNote({ text: '신청이 취소되었습니다. 해당 날짜는 다시 신청 가능해요.' });
    onChanged();
    onClose();
  };

  return (
    <div className="card">
      <h3>{fmtKo(date)} 간식 신청 현황</h3>
      <p>신청자: <b>{slot.name}</b></p>
      <ul>
        {items(slot).map(([a, b], i) => (<li key={i}>{a} {b}</li>))}
      </ul>
      {showPinInput && (
        <>
          <label>신청 취소: 신청자 이름 입력</label>
          <input type="text" value={nameIn} onChange={(e) => setNameIn(e.target.value)} placeholder="신청할 때 입력한 이름" maxLength={20} />
          <label>신청 수정: 인증번호 입력</label>
          <input type="tel" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.trim())} placeholder="인증번호 6자리 (수정할 때만)" />
        </>
      )}
      {isAdmin && <p className="sub">관리자로 접속 중이라 입력 없이 수정·취소할 수 있습니다.</p>}
      {!isAdmin && auto && !needPin && <p className="sub">✅ 이 기기에서 신청한 내역이라 입력 없이 수정·취소할 수 있어요.</p>}
      {msg && <div className="note err">{msg}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        <button type="button" onClick={() => (secret ? setEditing(true) : setMsg('수정하려면 인증번호를 입력해 주세요. (취소는 신청자 이름만 입력하면 됩니다)'))}>수정</button>
        <button type="button" className="r" onClick={cancel}>신청 취소</button>
        <button type="button" className="g" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}

function Admin({ adminPw, setAdminPw, ym, setYm, openDate }) {
  const [pw, setPw] = useState('');
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');

  const range = () => [ymd(ym.y, ym.m, 1), ymd(ym.y, ym.m, new Date(ym.y, ym.m + 1, 0).getDate())];

  const fetchRows = useCallback(async (password) => {
    const from = ymd(ym.y, ym.m, 1);
    const to = ymd(ym.y, ym.m, new Date(ym.y, ym.m + 1, 0).getDate());
    return supabase.rpc('admin_list', { p_pw: password, p_from: from, p_to: to });
  }, [ym]);

  useEffect(() => {
    if (!adminPw) return;
    fetchRows(adminPw).then(({ data, error }) => {
      if (error) {
        setErr(errMsg(error));
        setAdminPw('');
      } else {
        setRows(data || []);
      }
    });
  }, [adminPw, fetchRows, setAdminPw]);

  const login = async () => {
    setErr('');
    const { error } = await fetchRows(pw);
    if (error) return setErr('관리자 비밀번호가 맞지 않습니다.');
    try { sessionStorage.setItem('snack_admin', pw); } catch (e) {}
    setAdminPw(pw);
    setPw('');
  };

  if (!adminPw) {
    return (
      <div className="card">
        <h3>🔒 관리자 로그인</h3>
        <input type="password" placeholder="관리자 비밀번호" value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div className="note err">{err}</div>}
        <div className="row" style={{ marginTop: 10 }}><button type="button" onClick={login}>로그인</button></div>
      </div>
    );
  }

  const active = rows.filter((r) => r.status === 'active');
  const cancelled = rows.filter((r) => r.status === 'cancelled');
  let milk = 0, egg = 0;
  const other = {};
  active.forEach((r) => {
    milk += r.milk || 0;
    egg += r.egg || 0;
    (r.others || []).forEach((o) => { other[o.n] = (other[o.n] || 0) + o.q; });
  });
  const shown = active.filter((r) => `${r.name} ${items(r).map((x) => x[0]).join(' ')}`.includes(q));

  const csv = () => {
    const head = ['날짜', '신청자', '우유', '계란', '기타간식', '상태'];
    const body = rows.map((r) => [
      r.snack_date, r.name, r.milk || 0, r.egg || 0,
      (r.others || []).map((o) => `${o.n} ${o.q}`).join('; '),
      r.status === 'active' ? '신청' : '취소',
    ]);
    const text = '﻿' + [head, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `간식신청_${ym.y}-${pad(ym.m + 1)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const [from] = range();
  return (
    <div>
      <div className="bar">
        <button type="button" className="g" onClick={() => setYm(ym.m === 0 ? { y: ym.y - 1, m: 11 } : { y: ym.y, m: ym.m - 1 })}>◀</button>
        <b>{from.slice(0, 4)}년 {ym.m + 1}월 현황</b>
        <button type="button" className="g" onClick={() => setYm(ym.m === 11 ? { y: ym.y + 1, m: 0 } : { y: ym.y, m: ym.m + 1 })}>▶</button>
      </div>
      <div className="card">
        <b>집계</b>
        <p>🥛 우유 {milk}개 · 🥚 계란 {egg}개</p>
        <p>{Object.entries(other).map(([a, b]) => `${a} ${b}개`).join(' · ') || '기타 간식 없음'}</p>
      </div>
      <div className="card">
        <input type="search" placeholder="이름·간식 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <div style={{ overflowX: 'auto', marginTop: 8 }}>
          <table>
            <thead><tr><th>날짜</th><th>신청자</th><th>내역</th><th></th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>{Number(r.snack_date.slice(8))}일</td>
                  <td>{r.name}</td>
                  <td>{items(r).map(([a, b]) => `${a} ${b}`).join(', ')}</td>
                  <td><button type="button" className="g" onClick={() => openDate(r.snack_date)}>열기</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <b>취소된 신청 ({cancelled.length})</b>
        <p>{cancelled.map((r) => `${fmtKo(r.snack_date)} ${r.name}`).join('\n') || '없음'}</p>
      </div>
      <div className="card row">
        <button type="button" onClick={csv}>⬇ CSV 다운로드</button>
        <button type="button" className="g" onClick={() => { try { sessionStorage.removeItem('snack_admin'); } catch (e) {} setAdminPw(''); }}>로그아웃</button>
      </div>
    </div>
  );
}

// 공휴일은 처음 화면에서 바로 쓰도록 내장하고, 서버 값이 오면 그 값으로 덮어씁니다.
const BUILTIN_HOLIDAYS = [
  '2026-01-01','2026-02-16','2026-02-17','2026-02-18','2026-03-01','2026-03-02',
  '2026-05-01','2026-05-05','2026-05-24','2026-05-25','2026-06-03','2026-06-06',
  '2026-08-15','2026-08-17','2026-09-24','2026-09-25','2026-09-26','2026-10-03',
  '2026-10-05','2026-10-09','2026-12-25',
  '2027-01-01','2027-02-06','2027-02-07','2027-02-08','2027-02-09','2027-03-01',
  '2027-05-01','2027-05-05','2027-05-13','2027-06-06','2027-08-15','2027-08-16',
  '2027-09-14','2027-09-15','2027-09-16','2027-10-03','2027-10-04','2027-10-09',
  '2027-10-11','2027-12-25',
];
const cacheKey = (y, m) => `snack_cache_${y}-${pad(m + 1)}`;
const readCache = (y, m) => {
  try {
    const v = localStorage.getItem(cacheKey(y, m));
    return v ? JSON.parse(v) : null;
  } catch (e) {
    return null;
  }
};
const writeCache = (y, m, o) => {
  try { localStorage.setItem(cacheKey(y, m), JSON.stringify(o)); } catch (e) {}
};

export default function Home() {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [snacks, setSnacks] = useState({});
  const [holidays, setHolidays] = useState(new Set(BUILTIN_HOLIDAYS));
  const [view, setView] = useState(null);
  const [tab, setTab] = useState('cal');
  const [note, setNote] = useState(null);
  const [adminPw, setAdminPw] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    const from = ymd(ym.y, ym.m, 1);
    const to = ymd(ym.y, ym.m, new Date(ym.y, ym.m + 1, 0).getDate());
    const { data, error } = await supabase.rpc('get_snacks', { p_from: from, p_to: to });
    if (!error) {
      const o = {};
      (data || []).forEach((r) => { o[r.snack_date] = r; });
      setSnacks(o);
      writeCache(ym.y, ym.m, o);
      setStale(false);
      setLoadErr('');
    } else {
      setLoadErr(error.message || String(error));
    }
    setLoading(false);
  }, [ym]);

  useEffect(() => {
    // 지난번에 본 내용이 있으면 먼저 바로 보여 주고, 서버 최신값이 오면 바꿉니다.
    const c = readCache(ym.y, ym.m);
    if (c) {
      setSnacks(c);
      setStale(true);
      setLoading(false);
    } else {
      setSnacks({});
      setStale(false);
      setLoading(true);
    }
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    supabase.rpc('get_holidays').then(({ data }) => {
      if (data) setHolidays(new Set(data.map((x) => (typeof x === 'string' ? x : Object.values(x)[0]))));
    });
    try {
      const p = sessionStorage.getItem('snack_admin');
      if (p) setAdminPw(p);
    } catch (e) {}
  }, []);

  const first = new Date(ym.y, ym.m, 1).getDay();
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const todayKey = ymd(now.getFullYear(), now.getMonth(), now.getDate());
  const ready = !loading;
  const prev = () => setYm(ym.m === 0 ? { y: ym.y - 1, m: 11 } : { y: ym.y, m: ym.m - 1 });
  const next = () => setYm(ym.m === 11 ? { y: ym.y + 1, m: 0 } : { y: ym.y, m: ym.m + 1 });

  return (
    <main>
      <h1>우리 모임 간식 신청소 🍪</h1>
      <div className="tabs">
        <button type="button" className={tab === 'cal' ? '' : 'g'} onClick={() => { setTab('cal'); setView(null); }}>📅 달력</button>
        <button type="button" className={tab === 'adm' ? '' : 'g'} onClick={() => { setTab('adm'); setView(null); }}>🔒 관리자</button>
      </div>

      {note && (
        <div className={`note ${note.err ? 'err' : ''}`}>
          {note.text}
          <div style={{ marginTop: 6 }}><button type="button" className="g" onClick={() => setNote(null)}>확인</button></div>
        </div>
      )}

      {loadErr && <div className="note err">데이터를 불러오지 못했습니다. (상세: {loadErr})</div>}

      {tab === 'adm' && (
        <Admin
          adminPw={adminPw}
          setAdminPw={setAdminPw}
          ym={ym}
          setYm={setYm}
          openDate={(d) => { setTab('cal'); setView(d); }}
        />
      )}

      {tab === 'cal' && view && (
        <Detail
          key={view + (snacks[view] ? snacks[view].id : 'new')}
          date={view}
          slot={snacks[view]}
          isAdmin={!!adminPw}
          adminPw={adminPw}
          onClose={() => setView(null)}
          onChanged={load}
          setNote={setNote}
        />
      )}

      {tab === 'cal' && !view && (
        <>
          <div className="bar">
            <button type="button" className="g" onClick={prev}>◀</button>
            <b>{ym.y}년 {ym.m + 1}월</b>
            <button type="button" className="g" onClick={next}>▶</button>
          </div>
          {loading && <div className="sub" style={{ textAlign: 'center' }}>불러오는 중…</div>}
          {!loading && stale && <div className="sub" style={{ textAlign: 'center' }}>최신 내용 확인 중…</div>}
          <div className="grid">
            {DOW.map((w) => (<div className="dw" key={w}>{w}</div>))}
            {Array.from({ length: first }).map((_, i) => (<div className="d e" key={'e' + i} />))}
            {Array.from({ length: days }).map((_, i) => {
              const d = i + 1;
              const key = ymd(ym.y, ym.m, d);
              const s = snacks[key];
              if (!ready) {
                return (
                  <button type="button" key={key} className="d t x" disabled>
                    <b>{d}</b><span>…</span>
                  </button>
                );
              }
              const blocked = reasonBlocked(key, holidays);
              if (key < todayKey) {
                return (
                  <button type="button" key={key} className="d t x" disabled>
                    <b>{d}</b>
                    {s ? (<><span className="n">{s.name}</span><span>신청 완료</span></>) : (<span>지난 날짜</span>)}
                  </button>
                );
              }
              if (!s && blocked) {
                return (
                  <button type="button" key={key} className="d t x" disabled>
                    <b>{d}</b><span>{blocked}</span><span>신청 불가</span>
                  </button>
                );
              }
              return (
                <button type="button" key={key} className={`d ${s ? 't' : ''}`} onClick={() => { setNote(null); setView(key); }}>
                  <b>{d}</b>
                  {s ? (<><span className="n">{s.name}</span><span>신청 완료</span></>) : (<span>신청 가능</span>)}
                </button>
              );
            })}
          </div>
          <div className="leg"><span>🟩 신청 가능</span><span>⬜ 신청 완료</span><span>🚫 주말·공휴일·31일 휴관</span><span>⏳ 지난 날짜(수정 불가)</span></div>
        </>
      )}
    </main>
  );
}
