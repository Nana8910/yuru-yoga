import * as db from './db.js';
import { icon } from './icons.js';

// ---------- 定数 ----------
const ANGLES = [
  { key: 'open', label: '開脚' },
  { key: 'right', label: '右側' },
  { key: 'left', label: '左側' },
];
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const MESSAGES = ['1回でもOK。ゆるく続けよう', '今日もえらい！その調子', '朝も晩もできたね！'];
const TABS = ['today', 'record', 'photo', 'settings'];

// ---------- 日付ユーティリティ（すべて端末のローカル時刻） ----------
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ym = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const parseYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysInMonth = (y, m1) => new Date(y, m1, 0).getDate(); // m1: 1〜12
const weekOf = (day) => (day <= 7 ? 1 : day <= 14 ? 2 : day <= 21 ? 3 : 4);
const shiftMonth = (ymStr, n) => {
  const [y, m] = ymStr.split('-').map(Number);
  return ym(new Date(y, m - 1 + n, 1));
};
const monthLabel = (ymStr) => {
  const [y, m] = ymStr.split('-').map(Number);
  return `${y}年${m}月`;
};
const dateLabel = (d) => `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
const weekRanges = (dim) => [
  [1, 7],
  [8, 14],
  [15, 21],
  [22, dim],
];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- 状態 ----------
const data = { records: {}, program: {}, memos: {}, photos: {} };
const state = {
  tab: 'today',
  recMonth: ym(new Date()),
  photoMonth: ym(new Date()),
  photoAngle: 'open',
  compareMonth: null,
  sheetDate: null,
  viewer: null,
};
const app = document.getElementById('app');

const getRec = (date) => data.records[date] || { am: false, pm: false };
const photoKey = (month, angle) => `${month}|${angle}`;
const urlCache = new WeakMap();
function photoUrl(p) {
  if (!p) return null;
  if (!urlCache.has(p.blob)) urlCache.set(p.blob, URL.createObjectURL(p.blob));
  return urlCache.get(p.blob);
}
function getProgram(w) {
  if (!data.program[w]) data.program[w] = { poses: [''], videoUrl: '' };
  return data.program[w];
}

// ---------- 共通パーツ ----------
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2200);
}

function checkButton(date, slot, size = 'big') {
  const on = getRec(date)[slot];
  const label = slot === 'am' ? '朝' : '晩';
  return `
    <button class="check ${slot} ${size} ${on ? 'on' : ''}" data-act="toggle" data-date="${date}" data-slot="${slot}" aria-pressed="${on}" aria-label="${label}のストレッチ ${on ? 'できた' : 'まだ'}">
      <span class="check-icon">${icon(slot === 'am' ? 'sun' : 'moon')}</span>
      <span class="check-label">${label}</span>
      <span class="check-state">${on ? `${icon('check')}できた` : 'まだ'}</span>
    </button>`;
}

function dots(rec) {
  return `<span class="dots"><i class="dot am ${rec.am ? 'on' : ''}"></i><i class="dot pm ${rec.pm ? 'on' : ''}"></i></span>`;
}

function monthNav(act, value, { max } = {}) {
  const atMax = max && value >= max;
  return `
    <div class="month-nav">
      <button class="icon-btn" data-act="${act}" data-delta="-1" aria-label="前の月">${icon('left')}</button>
      <h1>${monthLabel(value)}</h1>
      <button class="icon-btn" data-act="${act}" data-delta="1" aria-label="次の月" ${atMax ? 'disabled' : ''}>${icon('right')}</button>
    </div>`;
}

// ---------- ① 今日 ----------
function viewToday() {
  const now = new Date();
  const today = ymd(now);
  const day = now.getDate();
  const w = weekOf(day);
  const prog = getProgram(w);
  const poses = prog.poses.map((s) => s.trim()).filter(Boolean);
  const rec = getRec(today);
  const n = (rec.am ? 1 : 0) + (rec.pm ? 1 : 0);
  const thisMonth = ym(now);

  let monthCount = 0;
  for (const [k, r] of Object.entries(data.records)) {
    if (k.startsWith(thisMonth)) monthCount += (r.am ? 1 : 0) + (r.pm ? 1 : 0);
  }

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(now, -i);
    const r = getRec(ymd(d));
    last7.push(`
      <div class="day7 ${i === 0 ? 'is-today' : ''}">
        <span class="wd">${i === 0 ? '今日' : WD[d.getDay()]}</span>
        <span class="dn">${d.getDate()}</span>
        ${dots(r)}
      </div>`);
  }

  const noPhoto = !ANGLES.some((a) => data.photos[photoKey(thisMonth, a.key)]);

  return `
    <header class="today-head">
      <p class="date">${dateLabel(now)}</p>
      <div class="head-row">
        <span class="day-n">Day ${day}</span>
        <span class="chip w${w}">Week ${w}</span>
      </div>
    </header>

    <section class="card poses w${w}-soft">
      <div class="card-head">
        <h2>今週のポーズ</h2>
        ${
          prog.videoUrl
            ? `<a class="btn video" href="${esc(prog.videoUrl)}" ${/^https?:/i.test(prog.videoUrl) ? 'target="_blank" rel="noopener"' : ''}>${icon('play')}動画</a>`
            : ''
        }
      </div>
      ${
        poses.length
          ? `<ul class="pose-list">${poses.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`
          : `<p class="muted">ポーズと動画は <a href="#settings">設定</a> から登録できます</p>`
      }
    </section>

    <div class="checks">
      ${checkButton(today, 'am')}
      ${checkButton(today, 'pm')}
    </div>

    <p class="message">${MESSAGES[n]}</p>

    <section class="card">
      <h2>最近の7日</h2>
      <div class="last7">${last7.join('')}</div>
      <p class="month-count">今月は <b>${monthCount}</b> 回できたよ</p>
    </section>

    ${
      noPhoto
        ? `<a class="nudge" href="#photo">${icon('camera')}<span>今月の写真を撮ろう</span>${icon('right', 'small')}</a>`
        : ''
    }
  `;
}

// ---------- ② 記録 ----------
function viewRecord() {
  const now = new Date();
  const cur = ym(now);
  const mStr = state.recMonth;
  const [y, m] = mStr.split('-').map(Number);
  const dim = daysInMonth(y, m);
  const upto = mStr === cur ? now.getDate() : mStr < cur ? dim : 0;
  const todayStr = ymd(now);

  let count = 0;
  let doneDays = 0;
  const doneByDay = [];
  for (let d = 1; d <= dim; d++) {
    const r = getRec(`${mStr}-${pad(d)}`);
    count += (r.am ? 1 : 0) + (r.pm ? 1 : 0);
    doneByDay[d] = r.am || r.pm;
    if (d <= upto && doneByDay[d]) doneDays++;
  }

  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 月曜始まり
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span class="cell blank"></span>');
  for (let d = 1; d <= dim; d++) {
    const date = `${mStr}-${pad(d)}`;
    const future = date > todayStr;
    const r = getRec(date);
    cells.push(`
      <button class="cell w${weekOf(d)} ${date === todayStr ? 'today' : ''}" data-act="openday" data-date="${date}" ${future ? 'disabled' : ''} aria-label="${m}月${d}日">
        <span class="cd">${d}</span>${dots(r)}
      </button>`);
  }

  const bars = weekRanges(dim)
    .map(([s, e], i) => {
      const total = e - s + 1;
      let done = 0;
      for (let d = s; d <= e; d++) if (doneByDay[d]) done++;
      return `
        <div class="wbar">
          <span class="chip w${i + 1}">Week ${i + 1}</span>
          <div class="track"><div class="fill w${i + 1}-strong" style="width:${(done / total) * 100}%"></div></div>
          <span class="wnum"><b>${done}</b> / ${total}日</span>
        </div>`;
    })
    .join('');

  return `
    ${monthNav('recmonth', mStr, { max: cur })}

    <div class="stats">
      <div class="stat"><span class="stat-label">ストレッチ</span><span class="stat-val"><b>${count}</b>回</span></div>
      <div class="stat"><span class="stat-label">できた日</span><span class="stat-val"><b>${doneDays}</b> / ${upto}日</span></div>
    </div>

    <section class="card">
      <div class="cal-head">${['月', '火', '水', '木', '金', '土', '日'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="cal">${cells.join('')}</div>
      <p class="hint">日付をタップすると記録を直せます</p>
    </section>

    <section class="card">
      <h2>週ごとの実施</h2>
      <div class="wbars">${bars}</div>
    </section>

    ${state.sheetDate ? viewDaySheet(state.sheetDate) : ''}
  `;
}

function viewDaySheet(date) {
  const d = parseYmd(date);
  const w = weekOf(d.getDate());
  return `
    <div class="sheet-backdrop" data-act="closesheet">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${dateLabel(d)}の記録">
        <div class="sheet-head">
          <h2>${dateLabel(d)}</h2>
          <span class="chip w${w}">Week ${w}</span>
        </div>
        <div class="checks">
          ${checkButton(date, 'am', 'mid')}
          ${checkButton(date, 'pm', 'mid')}
        </div>
        <button class="btn wide" data-act="closesheet">閉じる</button>
      </div>
    </div>`;
}

// ---------- ③ 写真 ----------
function viewPhoto() {
  const cur = ym(new Date());
  const pm = state.photoMonth;
  const angle = state.photoAngle;
  const angleLabel = ANGLES.find((a) => a.key === angle).label;
  const p = data.photos[photoKey(pm, angle)];

  // 比較できる月（この角度の写真がある、表示中以外の月）
  const candidates = Object.values(data.photos)
    .filter((x) => x.angle === angle && x.month !== pm)
    .map((x) => x.month)
    .sort()
    .reverse();
  let cmp = state.compareMonth;
  if (!candidates.includes(cmp)) cmp = candidates.find((x) => x < pm) || candidates[0] || null;
  state.compareMonth = cmp;
  const cp = cmp ? data.photos[photoKey(cmp, angle)] : null;

  const tabs = ANGLES.map(
    (a) => `<button role="tab" class="seg ${a.key === angle ? 'on' : ''}" data-act="angle" data-angle="${a.key}" aria-selected="${a.key === angle}">${a.label}</button>`
  ).join('');

  const pickers = (again) => `
    <div class="photo-actions">
      <label class="btn primary" for="in-cam">${icon('camera')}${again ? '撮り直す' : 'カメラで撮る'}</label>
      <label class="btn" for="in-lib">${icon('image')}${again ? '選び直す' : '写真から選ぶ'}</label>
      ${again ? `<button class="btn ghost" data-act="delphoto" aria-label="写真を削除">${icon('trash')}</button>` : ''}
    </div>
    <input type="file" id="in-cam" accept="image/*" capture="environment" hidden>
    <input type="file" id="in-lib" accept="image/*" hidden>`;

  const mainPhoto = p
    ? `<button class="photo-frame" data-act="view" data-key="${photoKey(pm, angle)}"><img src="${photoUrl(p)}" alt="${monthLabel(pm)} ${angleLabel}"></button>
       <p class="hint">${p.takenAt ? `${parseYmd(p.takenAt).getMonth() + 1}月${parseYmd(p.takenAt).getDate()}日に保存` : ''}</p>`
    : `<div class="photo-frame empty">${icon('camera')}<span>${monthLabel(pm)}の「${angleLabel}」はまだありません</span></div>`;

  const compare = cp
    ? `
      <div class="compare">
        <figure>
          <button class="photo-frame sm" data-act="view" data-key="${photoKey(cmp, angle)}"><img src="${photoUrl(cp)}" alt="${monthLabel(cmp)}"></button>
          <figcaption>${monthLabel(cmp)}</figcaption>
        </figure>
        <figure>
          ${
            p
              ? `<button class="photo-frame sm" data-act="view" data-key="${photoKey(pm, angle)}"><img src="${photoUrl(p)}" alt="${monthLabel(pm)}"></button>`
              : `<div class="photo-frame sm empty">${icon('camera')}</div>`
          }
          <figcaption><b>${monthLabel(pm)}</b></figcaption>
        </figure>
      </div>
      <label class="field-label" for="cmp-select">比べる月</label>
      <select id="cmp-select" class="select">
        ${candidates.map((c) => `<option value="${c}" ${c === cmp ? 'selected' : ''}>${monthLabel(c)}</option>`).join('')}
      </select>`
    : `<p class="muted">ほかの月の「${angleLabel}」の写真がたまると、ここで並べて見比べられます</p>`;

  // これまでの記録
  const months = new Set([
    ...Object.values(data.photos).map((x) => x.month),
    ...Object.keys(data.memos).filter((k) => data.memos[k]),
  ]);
  const history = [...months]
    .sort()
    .reverse()
    .map((mo) => {
      const thumbs = ANGLES.map((a) => {
        const ph = data.photos[photoKey(mo, a.key)];
        return ph
          ? `<span class="thumb"><img src="${photoUrl(ph)}" alt="${a.label}"></span>`
          : `<span class="thumb empty"></span>`;
      }).join('');
      return `
        <button class="hist ${mo === pm ? 'on' : ''}" data-act="gomonth" data-month="${mo}">
          <span class="hist-month">${monthLabel(mo)}</span>
          <span class="thumbs">${thumbs}</span>
          ${data.memos[mo] ? `<span class="hist-memo">${esc(data.memos[mo])}</span>` : ''}
        </button>`;
    })
    .join('');

  return `
    ${monthNav('photomonth', pm, { max: cur })}
    <div class="segs" role="tablist" aria-label="アングル">${tabs}</div>

    <section class="card">
      ${mainPhoto}
      ${pickers(!!p)}
    </section>

    <section class="card">
      <h2>見比べる</h2>
      ${compare}
    </section>

    <section class="card">
      <h2>${monthLabel(pm)}のひとことメモ</h2>
      <textarea id="memo" class="textarea" rows="3" placeholder="例：前より床に手がつくようになった" data-month="${pm}">${esc(data.memos[pm] || '')}</textarea>
    </section>

    ${
      history
        ? `<section class="card"><h2>これまでの記録</h2><div class="hist-list">${history}</div></section>`
        : ''
    }

    ${state.viewer ? viewViewer(state.viewer) : ''}
  `;
}

function viewViewer(key) {
  const p = data.photos[key];
  if (!p) return '';
  const a = ANGLES.find((x) => x.key === p.angle);
  return `
    <div class="viewer" data-act="closeviewer">
      <img src="${photoUrl(p)}" alt="">
      <p>${monthLabel(p.month)}・${a ? a.label : ''}</p>
      <button class="icon-btn light" data-act="closeviewer" aria-label="閉じる">${icon('close')}</button>
    </div>`;
}

// ---------- ④ 設定 ----------
function viewSettings() {
  const weeks = [1, 2, 3, 4]
    .map((w) => {
      const prog = getProgram(w);
      const poses = prog.poses.length ? prog.poses : [''];
      const range = ['1〜7日', '8〜14日', '15〜21日', '22日〜月末'][w - 1];
      return `
        <section class="card week-set">
          <div class="card-head">
            <h2><span class="chip w${w}">Week ${w}</span></h2>
            <span class="muted small">${range}</span>
          </div>
          <span class="field-label">ポーズ</span>
          ${poses
            .map(
              (p, i) => `
            <div class="pose-row">
              <input class="input pose-input" data-week="${w}" data-idx="${i}" value="${esc(p)}" placeholder="ポーズ名" aria-label="Week ${w} ポーズ ${i + 1}">
              <button class="icon-btn" data-act="delpose" data-week="${w}" data-idx="${i}" aria-label="このポーズを削除">${icon('close')}</button>
            </div>`
            )
            .join('')}
          <button class="btn ghost add" data-act="addpose" data-week="${w}">${icon('plus')}ポーズを追加</button>
          <label class="field-label" for="video-${w}">動画URL</label>
          <input id="video-${w}" class="input video-input" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" data-week="${w}" value="${esc(prog.videoUrl)}" placeholder="https://… または shortcuts://…">
        </section>`;
    })
    .join('');

  return `
    <h1 class="page-title">設定</h1>
    <h2 class="section-title">プログラム</h2>
    ${weeks}

    <h2 class="section-title">バックアップ</h2>
    <section class="card">
      <p class="muted">記録・写真・メモ・設定をまとめて1つのファイルに書き出します。ときどき書き出して「ファイル」アプリなどに保存しておくと安心です。</p>
      <div class="backup-actions">
        <button class="btn primary" data-act="export">${icon('download')}書き出す</button>
        <label class="btn" for="in-import">${icon('upload')}読み込む</label>
        <input type="file" id="in-import" accept="application/json,.json" hidden>
      </div>
    </section>

    <p class="about">データはこの端末の中だけに保存されています。</p>
  `;
}

// ---------- 描画 ----------
const views = { today: viewToday, record: viewRecord, photo: viewPhoto, settings: viewSettings };

function render() {
  const modalWasOpen = !!app.querySelector('.sheet-backdrop, .viewer');
  app.innerHTML = views[state.tab]();
  if (modalWasOpen) {
    app.querySelectorAll('.sheet-backdrop, .sheet, .viewer').forEach((el) => (el.style.animation = 'none'));
  }
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const on = a.dataset.tab === state.tab;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.body.classList.toggle('modal-open', !!(state.sheetDate || state.viewer));
}

function setTab(tab) {
  state.tab = TABS.includes(tab) ? tab : 'today';
  state.sheetDate = null;
  state.viewer = null;
  render();
  window.scrollTo(0, 0);
}

// ---------- 操作 ----------
async function toggle(date, slot) {
  const rec = { ...getRec(date) };
  rec[slot] = !rec[slot];
  if (!rec.am && !rec.pm) {
    delete data.records[date];
    render();
    await db.del('records', date);
  } else {
    data.records[date] = rec;
    render();
    await db.put('records', date, rec);
  }
  const btn = app.querySelector(`.check[data-date="${date}"][data-slot="${slot}"]`);
  if (btn && rec[slot]) btn.classList.add('pop');
}

async function resizeImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const MAX = 1600;
    const s = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function savePhoto(file) {
  if (!file) return;
  const month = state.photoMonth;
  const angle = state.photoAngle;
  try {
    const blob = await resizeImage(file);
    const key = photoKey(month, angle);
    const takenAt = ymd(new Date());
    await db.putPhoto(key, { month, angle, takenAt, blob });
    data.photos[key] = { month, angle, takenAt, blob };
    render();
    toast('写真を保存しました');
  } catch (e) {
    console.error(e);
    toast('写真を読み込めませんでした');
  }
}

async function exportBackup() {
  try {
    toast('書き出しています…');
    const json = await db.exportAll();
    const name = `yuru-yoga-backup-${ymd(new Date())}.json`;
    const blob = new Blob([JSON.stringify(json)], { type: 'application/json' });
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        toast('書き出しました');
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('書き出しました');
  } catch (e) {
    console.error(e);
    toast('書き出しに失敗しました');
  }
}

async function importBackup(file) {
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    if (!db.validateBackup(json)) {
      toast('このアプリのバックアップファイルではないようです');
      return;
    }
    const when = json.exportedAt ? new Date(json.exportedAt).toLocaleString('ja-JP') : '不明';
    if (!confirm(`${when} のバックアップを読み込みます。\n今のデータはすべて置き換わります。よろしいですか？`)) return;
    await db.importAll(json);
    Object.assign(data, await db.loadAll());
    render();
    toast('読み込みました');
  } catch (e) {
    console.error(e);
    toast('読み込みに失敗しました');
  }
}

const saveTimers = {};
function debounceSave(id, fn, ms = 400) {
  clearTimeout(saveTimers[id]);
  saveTimers[id] = setTimeout(fn, ms);
}

function normalizeUrl(s) {
  const t = s.trim();
  if (!t) return '';
  if (/^(javascript|data|vbscript):/i.test(t)) return '';
  // https:// のほか、shortcuts:// などアプリを開くリンクもそのまま使う
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
}

// ---------- イベント（委譲） ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;

  // 背景タップで閉じる系は、中身のクリックでは閉じない
  if ((act === 'closesheet' || act === 'closeviewer') && el.classList.contains('sheet-backdrop') && e.target !== el) return;

  switch (act) {
    case 'toggle':
      return toggle(el.dataset.date, el.dataset.slot);
    case 'recmonth':
      state.recMonth = shiftMonth(state.recMonth, Number(el.dataset.delta));
      return render();
    case 'photomonth':
      state.photoMonth = shiftMonth(state.photoMonth, Number(el.dataset.delta));
      return render();
    case 'openday':
      state.sheetDate = el.dataset.date;
      return render();
    case 'closesheet':
      state.sheetDate = null;
      return render();
    case 'angle':
      state.photoAngle = el.dataset.angle;
      return render();
    case 'gomonth':
      state.photoMonth = el.dataset.month;
      render();
      return window.scrollTo({ top: 0, behavior: 'smooth' });
    case 'view':
      state.viewer = el.dataset.key;
      return render();
    case 'closeviewer':
      state.viewer = null;
      return render();
    case 'delphoto': {
      const key = photoKey(state.photoMonth, state.photoAngle);
      if (!confirm('この写真を削除しますか？')) return;
      delete data.photos[key];
      await db.del('photos', key);
      return render();
    }
    case 'addpose': {
      const prog = getProgram(el.dataset.week);
      prog.poses.push('');
      render();
      const inputs = app.querySelectorAll(`.pose-input[data-week="${el.dataset.week}"]`);
      inputs[inputs.length - 1]?.focus();
      return db.put('program', Number(el.dataset.week), prog);
    }
    case 'delpose': {
      const prog = getProgram(el.dataset.week);
      prog.poses.splice(Number(el.dataset.idx), 1);
      await db.put('program', Number(el.dataset.week), prog);
      return render();
    }
    case 'export':
      return exportBackup();
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.classList.contains('pose-input')) {
    const w = Number(t.dataset.week);
    const prog = getProgram(w);
    prog.poses[Number(t.dataset.idx)] = t.value;
    debounceSave(`prog${w}`, () => db.put('program', w, prog));
  } else if (t.id === 'memo') {
    const month = t.dataset.month;
    const v = t.value;
    if (v.trim()) data.memos[month] = v;
    else delete data.memos[month];
    debounceSave(`memo${month}`, () => (v.trim() ? db.put('memos', month, v) : db.del('memos', month)));
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.classList.contains('video-input')) {
    const w = Number(t.dataset.week);
    const prog = getProgram(w);
    prog.videoUrl = normalizeUrl(t.value);
    t.value = prog.videoUrl;
    db.put('program', w, prog);
    toast('保存しました');
  } else if (t.id === 'in-cam' || t.id === 'in-lib') {
    savePhoto(t.files[0]);
  } else if (t.id === 'in-import') {
    importBackup(t.files[0]);
  } else if (t.id === 'cmp-select') {
    state.compareMonth = t.value;
    render();
  }
});

// メモは画面を離れるときにも確実に保存
document.addEventListener('focusout', (e) => {
  const t = e.target;
  if (t.id === 'memo') {
    const month = t.dataset.month;
    clearTimeout(saveTimers[`memo${month}`]);
    t.value.trim() ? db.put('memos', month, t.value) : db.del('memos', month);
  } else if (t.classList.contains('pose-input')) {
    const w = Number(t.dataset.week);
    clearTimeout(saveTimers[`prog${w}`]);
    db.put('program', w, getProgram(w));
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (state.sheetDate || state.viewer)) {
    state.sheetDate = null;
    state.viewer = null;
    render();
  }
});

window.addEventListener('hashchange', () => setTab(location.hash.slice(1)));

// 日付が変わっていたら描き直す（夜にアプリを開きっぱなしにしたとき用）
let lastDay = ymd(new Date());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ymd(new Date()) !== lastDay) {
    lastDay = ymd(new Date());
    state.recMonth = ym(new Date());
    state.photoMonth = ym(new Date());
    if (!['settings'].includes(state.tab)) render();
  }
});

// ---------- 起動 ----------
async function init() {
  document.querySelectorAll('.tab-icon').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
  try {
    Object.assign(data, await db.loadAll());
  } catch (e) {
    console.error(e);
    app.innerHTML = '<p class="message">データを読み込めませんでした。プライベートブラウズでは使えません。</p>';
    return;
  }
  setTab(location.hash.slice(1) || 'today');

  // 端末の容量が少ないときにもデータを消されにくくする
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW登録失敗', e));
  }
}

init();
