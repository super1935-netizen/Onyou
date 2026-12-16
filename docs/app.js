{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s).replace(/\s+/g, '').trim();
const CATS = ['한식','양식','일식','중식','분식'];
const R = window.RECIPES, A = window.ALIASES;
const PANTRY_NAMES = window.PANTRY.map(p => p[0]);
const QUICK = ['계란','김치','양파','대파','두부','감자','당근','돼지고기','소고기','밥','햄','참치','어묵','애호박','버섯','우유','콩나물','양배추','라면','스파게티','새우','치즈','식빵','오이','토마토'];

/* ── 저장 ── */
const store = {
  get(k, d){ try{ const v = localStorage.getItem('fr_'+k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('fr_'+k, JSON.stringify(v)); }catch(e){} if (SYNC.includes(k)) autosave(k); }
};
const SYNC = ['fridge','pantry','cart','cat','log','meals'];
const FC = window.FOOD_CATS;
const LOCS = ['냉장','냉동','실온'];
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const addDays = (n, from) => { const d = from ? new Date(from + 'T00:00') : new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const daysLeft = exp => exp ? Math.round((new Date(exp + 'T00:00') - new Date(today() + 'T00:00')) / 864e5) : null;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/* 재료 사전: '이름:위치:일수' → {n, c, g, e, loc, d, base} */
const FIDX = new Map(), FALL = [];
for (const c of FC) for (const g of c.groups){
  g.list = g.items.map(raw => {
    const [n, l, dd] = raw.split(':');
    const e = {n, c: c.k, g: g.g, e: g.e || c.e, loc: l || g.loc || c.loc, d: dd != null ? +dd : (g.d != null ? g.d : c.d), base: g.base || '', pantry: !!c.pantry};
    if (!FIDX.has(norm(n))){ FIDX.set(norm(n), e); FALL.push(e); }
    return e;
  });
}
const FLONG = FALL.filter(e => norm(e.n).length >= 2 && !e.pantry).sort((a, b) => norm(b.n).length - norm(a.n).length);
const PANTRY_SET = new Set(PANTRY_NAMES.concat(FALL.filter(e => e.pantry).map(e => norm(e.n))));
function foodInfo(n){
  const k = norm(n);
  return FIDX.get(k) || FLONG.find(e => k.includes(norm(e.n))) || null;
}
function newItem(n, at){
  const e = foodInfo(n);
  return {id: uid(), n: String(n), loc: e ? e.loc : '냉장', q: 1, exp: e && e.d ? addDays(e.d) : '', c: e ? e.c : '기타', at: at || Date.now()};
}
const fixItems = arr => (Array.isArray(arr) ? arr : []).map(x => typeof x === 'string' ? newItem(x)
  : {id: String(x.id || uid()), n: String(x.n || ''), loc: LOCS.includes(x.loc) ? x.loc : '냉장', q: Math.max(1, +x.q || 1), exp: /^\d{4}-\d\d-\d\d$/.test(x.exp) ? x.exp : '', c: String(x.c || '기타'), at: +x.at || Date.now()}).filter(x => x.n);
let fridge = fixItems(store.get('fridge', ['계란','김치','양파','대파','두부','밥']));
const names = () => fridge.flatMap(f => { const e = foodInfo(f.n); return e && e.base && e.base !== f.n ? [f.n, e.base] : [f.n]; });
let log = store.get('log', []);            // [{t:'add'|'eat'|'toss'|'move', n, at}]
let meals = store.get('meals', {});        // {'2026-12-16': {'아침':['김치찌개'], ...}}
let loc = '전체';
function addLog(t, n){ log.unshift({t, n, at: Date.now()}); if (log.length > 500) log.length = 500; store.set('log', log); }
let pantry = store.get('pantry', window.PANTRY.filter(p => p[1]).map(p => p[0]));
let cart = store.get('cart', []);          // [{n:'이름', r:'레시피명', d:false}]
let cat = store.get('cat', '한식');
let wxType = 'mild';

/* ── 재료 매칭 ── */
function hasItem(need, list){
  const n = norm(need), cands = (A[n] || [n]).map(norm);
  for (const raw of list){
    const u = norm(raw);
    if (!u) continue;
    if (cands.includes(u)) return true;
    // 양념은 끝말만 맞춰요: '진간장'→간장 O, '고추장'→고추 X
    if (PANTRY_SET.has(u)){ if (cands.some(c => c.length >= 2 && u.endsWith(c))) return true; continue; }
    if (cands.some(c => c.length >= 2 && u.includes(c))) return true;
  }
  return false;
}
function analyze(r){
  const fn = names(), all = fn.concat(pantry);
  const ing = r.i.map(([n,q]) => ({n, q, ok: hasItem(n, fn), s:false}));
  const sea = r.s.map(([n,q]) => ({n, q, ok: hasItem(n, all), s:true}));
  const items = ing.concat(sea);
  const miss = items.filter(x => !x.ok);
  const have = ing.filter(x => x.ok).length;
  return {items, miss, have, total: items.length, mainTotal: ing.length};
}

/* ── 카드 ── */
const LV = ['', '쉬움', '보통', '어려움'];
function card(r, a, opts = {}){
  const tags = [];
  if (opts.wx && r.w.includes(wxType)) tags.push('<span class="tag fit">오늘 날씨에 딱</span>');
  if (!opts.wx) tags.push(a.miss.length ? `<span class="tag no">${a.miss.length}개 부족</span>` : '<span class="tag ok">바로 가능</span>');
  const need = a.miss.length
    ? `<div class="need">필요한 재료 <span style="color:var(--miss);font-weight:700">${a.miss.map(m => esc(m.n)).join(', ')}</span></div>` : '';
  return `<button class="card" type="button" data-id="${esc(r.id)}">
    <div class="row"><h3>${esc(r.name)}</h3>${tags.join('')}</div>
    <div class="meta">${esc(r.cat)} · ${r.t}분 · ${LV[r.lv]}</div>${need}</button>`;
}
function listInto(id, items, emptyMsg, opts){
  const box = $(id), more = $(id + 'More'), open = expanded[id];
  const shown = open ? items : items.slice(0, LIMIT);
  box.innerHTML = items.length ? shown.map(x => card(x.r, x.a, opts)).join('') : `<div class="empty">${emptyMsg}</div>`;
  if (!more) return;
  more.hidden = items.length <= LIMIT;
  more.textContent = open ? '접기' : `${items.length - LIMIT}개 더 보기`;
  more.onclick = () => { expanded[id] = !open; renderRecipeLists(); };
}
const LIMIT = 5, expanded = {};

/* ── 냉장고 ── */
const catOf = k => FC.find(c => c.k === k);
const icon = it => { const e = foodInfo(it.n); return e ? e.e : (catOf(it.c) || {e:'🍽️'}).e; };
function addFridge(text, opt = {}){
  const parts = text.split(/[,，、\n]+|\s+/).map(s => s.trim()).filter(Boolean);
  let added = 0;
  for (const p of parts){
    if (fridge.some(f => norm(f.n) === norm(p))) continue;
    const it = newItem(p);
    if (opt.loc) it.loc = opt.loc;
    fridge.push(it); addLog('add', p); added++;
  }
  store.set('fridge', fridge);
  renderAll();
  return added;
}
function removeItem(id, how){
  const i = fridge.findIndex(f => f.id === id); if (i < 0) return;
  const it = fridge[i];
  if (it.q > 1 && how === 'eat'){ it.q--; } else fridge.splice(i, 1);
  addLog(how, it.n); store.set('fridge', fridge); renderAll();
  toast(how === 'eat' ? `${it.n} 먹었어요` : how === 'toss' ? `${it.n} 버렸어요` : `${it.n} 뺐어요`);
}
function dday(it){
  const d = daysLeft(it.exp);
  if (d == null) return {t:'기한 없음', k:''};
  if (d < 0) return {t:`${-d}일 지남`, k:'bad'};
  if (d === 0) return {t:'오늘까지', k:'bad'};
  if (d <= 3) return {t:`D-${d}`, k:'warn'};
  return {t:`D-${d}`, k:''};
}
const urgent = () => fridge.filter(f => { const d = daysLeft(f.exp); return d != null && d <= 3; }).sort((a, b) => daysLeft(a.exp) - daysLeft(b.exp));
function renderFridge(){
  $('fCount').textContent = fridge.length ? `${fridge.length}가지` : '';
  // 주의할 재료
  const u = urgent(), over = u.filter(f => daysLeft(f.exp) < 0).length;
  $('alert').className = 'alert' + (u.length ? ' on' : '');
  $('alert').innerHTML = u.length
    ? `<b>주의할 재료 ${u.length}개</b><span>${over ? `기한 지남 ${over}개 · ` : ''}빨리 먹어야 해요</span>
       <div class="achips">${u.map(f => `<button type="button" class="achip ${dday(f).k}" data-item="${esc(f.id)}">${icon(f)} ${esc(f.n)} <i>${dday(f).t}</i></button>`).join('')}</div>`
    : `<b>주의할 재료가 없어요</b><span>소비기한이 3일 안으로 남으면 여기에 알려드려요</span>`;
  // 보관 위치 탭
  const cnt = l => l === '전체' ? fridge.length : fridge.filter(f => f.loc === l).length;
  $('locSeg').innerHTML = ['전체', ...LOCS].map(l => `<button type="button" role="tab" aria-selected="${l === loc}" data-loc="${l}">${l} <b>${cnt(l)}</b></button>`).join('');
  const list = fridge.filter(f => loc === '전체' || f.loc === loc)
    .sort((a, b) => (daysLeft(a.exp) ?? 9999) - (daysLeft(b.exp) ?? 9999) || a.n.localeCompare(b.n, 'ko'));
  $('fList').innerHTML = list.length ? list.map(f => { const d = dday(f); return `<li><button type="button" data-item="${esc(f.id)}">
      <span class="fi">${icon(f)}</span><span class="fn"><b>${esc(f.n)}</b><small>${esc(f.loc)} · ${f.q}개 · ${esc(f.c)}</small></span>
      <span class="dd ${d.k}">${d.t}</span><span class="go" aria-hidden="true">›</span></button></li>`; }).join('')
    : `<div class="empty">${loc === '전체' ? '냉장고가 비어 있어요. 재료를 담아 주세요.' : `${loc}에 보관 중인 재료가 없어요.`}</div>`;
  $('quick').innerHTML = QUICK.map(q => `<button type="button" class="chip ${fridge.some(f => norm(f.n) === q) ? 'has' : ''}" data-q="${q}">+ ${q}</button>`).join('');
  const extra = pantry.filter(n => !PANTRY_NAMES.includes(n));
  $('pantry').innerHTML = PANTRY_NAMES.concat(extra).map(n => `<button type="button" data-p="${esc(n)}" aria-pressed="${pantry.includes(n)}">${esc(n)}</button>`).join('');
}
function renderRecipeLists(){
  const scored = R.map(r => ({r, a: analyze(r)})).filter(x => x.a.have > 0);
  const ready = scored.filter(x => x.a.miss.length === 0).sort((x, y) => y.a.have - x.a.have);
  const almost = scored.filter(x => x.a.miss.length >= 1 && x.a.miss.length <= 2)
                       .sort((x, y) => x.a.miss.length - y.a.miss.length || y.a.have - x.a.have);
  $('readyN').textContent = ready.length ? `${ready.length}개` : '';
  $('almostN').textContent = almost.length ? `${almost.length}개` : '';
  listInto('ready', ready, '아직 재료가 모두 갖춰진 요리가 없어요.');
  listInto('almost', almost, '재료를 더 담으면 추천이 늘어나요.');
}

/* 시트 공통 */
let sheetKind = null;
function openSheet(kind, title, sub, body){
  sheetKind = kind; famOpen = kind === 'fam'; if (kind !== 'recipe') openId = null;
  $('dBox').innerHTML = `<div class="hd"><div><h2 id="dTitle">${title}</h2>${sub ? `<div class="meta">${sub}</div>` : ''}</div><button class="ibtn" type="button" data-close aria-label="닫기">닫기</button></div><div class="in">${body}</div>`;
  if (!$('sheet').classList.contains('on')){ $('sheet').classList.add('on'); document.body.style.overflow = 'hidden'; $('dBox').scrollTop = 0; }
}

/* 재료 상세 */
let itemId = null;
function openItem(id){
  const it = fridge.find(f => f.id === id); if (!it){ closeSheet(); return; }
  itemId = id;
  const d = dday(it);
  openSheet('item', `${icon(it)} ${esc(it.n)}`, `${esc(it.c)} · ${d.t}`, `
    <h3>보관 위치</h3>
    <div class="seg3">${LOCS.map(l => `<button type="button" data-iloc="${l}" aria-pressed="${it.loc === l}">${l}</button>`).join('')}</div>
    <h3>수량</h3>
    <div class="qty"><button type="button" class="gbtn" data-iq="-1" aria-label="하나 줄이기">−</button><b>${it.q}개</b><button type="button" class="gbtn" data-iq="1" aria-label="하나 늘리기">+</button></div>
    <h3>소비기한</h3>
    <div class="field"><input type="date" id="iExp" value="${esc(it.exp)}" aria-label="소비기한"></div>
    <div class="pchips" style="padding-top:8px">${[3,7,14,30].map(n => `<button type="button" data-iexp="${n}">오늘부터 ${n}일</button>`).join('')}<button type="button" data-iexp="0">기한 없음</button></div>
    <h3>다 썼나요?</h3>
    <div class="btns"><button class="pbtn" type="button" data-ihow="eat">${it.q > 1 ? '1개 먹었어요' : '다 먹었어요'}</button><button class="gbtn warnb" type="button" data-ihow="toss">버렸어요</button><button class="gbtn" type="button" data-ihow="del">그냥 빼기</button></div>`);
  $('iExp').onchange = e => { it.exp = e.target.value; store.set('fridge', fridge); renderFridge(); openItem(id); };
}
function itemAction(t){
  const it = fridge.find(f => f.id === itemId); if (!it) return;
  if (t.dataset.iloc){ if (it.loc !== t.dataset.iloc){ it.loc = t.dataset.iloc; addLog('move', `${it.n} → ${it.loc}`); } }
  else if (t.dataset.iq){ it.q = Math.max(1, it.q + +t.dataset.iq); }
  else if (t.dataset.iexp != null){ const n = +t.dataset.iexp; it.exp = n ? addDays(n) : ''; }
  else if (t.dataset.ihow){ closeSheet(); removeItem(it.id, t.dataset.ihow); return; }
  store.set('fridge', fridge); renderAll(); openItem(it.id);
}

/* 카테고리로 담기 */
const POP = ['계란','대파','양파','두부','김치','돼지고기','우유','감자','애호박','당근','콩나물','팽이버섯','닭가슴살','고추장','다진마늘','간장','참치캔','햄','어묵','밥'];
function popular(){
  const cnt = {};
  for (const l of log) if (l.t === 'add') cnt[l.n] = (cnt[l.n] || 0) + 1;
  const mine = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  return [...new Set(mine.concat(POP))].slice(0, 10);
}
const inPantry = n => pantry.includes(n);
const owned = (n, pan) => pan ? inPantry(n) : fridge.some(f => norm(f.n) === norm(n));
function pickBtn(n, pan){
  const has = owned(n, pan);
  return `<button type="button" ${pan ? 'data-p' : 'data-pick'}="${esc(n)}" aria-pressed="${has}">${has ? '✓ ' : ''}${esc(n)}</button>`;
}
function rowBtn(e, i){
  const pan = e ? e.pantry : false, n = e.n, has = owned(n, pan);
  return `<li class="rk">${i != null ? `<span class="no">${i + 1}</span>` : ''}<span class="fi sm">${e.e}</span>
    <span class="fn"><b>${esc(n)}</b><small>${esc(e.c)} · ${esc(e.g)}</small></span>
    <button type="button" class="dam ${has ? 'on' : ''}" ${pan ? 'data-p' : 'data-pick'}="${esc(n)}" aria-pressed="${has}">${has ? (pan ? '있음' : '담음') : '담기'}</button></li>`;
}
let catQ = '';
function catResults(){
  const q = norm(catQ);
  if (!q) return '';
  const hits = FALL.filter(e => norm(e.n).includes(q)).sort((a, b) => (norm(a.n) === q ? -1 : 0) - (norm(b.n) === q ? -1 : 0) || a.n.length - b.n.length).slice(0, 40);
  return hits.length ? `<ul class="rank">${hits.map(e => rowBtn(e)).join('')}</ul>`
    : `<div class="empty">'${esc(catQ)}'은(는) 목록에 없어요.<br><button class="pbtn" type="button" data-pick="${esc(catQ.trim())}" style="margin-top:10px">그래도 '${esc(catQ.trim())}' 담기</button></div>`;
}
function openCats(k){
  if (!k){
    const pop = popular().map(n => foodInfo(n) || {n, c:'기타', g:'직접 입력', e:'🍽️', pantry:false});
    openSheet('cats', '재료 담기', '찾거나 눌러서 냉장고에 바로 담아요', `
      <div class="field csearch"><input id="cSearch" type="search" placeholder="재료 이름으로 찾기 (예: 적상추, 한우)" autocomplete="off" value="${esc(catQ)}" aria-label="재료 찾기"></div>
      <div id="cRes">${catResults()}</div>
      <div id="cHome" ${catQ ? 'hidden' : ''}>
        <h3>카테고리</h3>
        <div class="cgrid">${FC.map(c => `<button type="button" data-cat="${esc(c.k)}"><span class="ce">${c.e}</span><b>${esc(c.k)}</b></button>`).join('')}</div>
        <h3>${log.some(l => l.t === 'add') ? '자주 담는 재료' : '인기 재료'}</h3>
        <ul class="rank">${pop.map((e, i) => rowBtn(e, i)).join('')}</ul>
      </div>`);
    const inp = $('cSearch');
    inp.oninput = () => { catQ = inp.value; $('cRes').innerHTML = catResults(); $('cHome').hidden = !!catQ.trim(); };
    return;
  }
  const c = catOf(k); if (!c){ openCats(); return; }
  const total = c.groups.reduce((s, g) => s + g.list.length, 0);
  openSheet('cat:' + k, `${c.e} ${esc(k)}`, c.pantry ? `가진 양념을 눌러 체크해요 · ${total}가지` : `${total}가지 · 기본 보관 ${c.loc}`,
    `<div class="btns" style="margin:0 0 6px"><button class="gbtn" type="button" data-cat="">‹ 전체 카테고리</button></div>
    <nav class="gjump">${c.groups.map((g, i) => `<a href="#" data-gj="g${i}">${g.e} ${esc(g.g)}</a>`).join('')}</nav>
    ${c.groups.map((g, i) => `<section class="grp" id="g${i}"><h3>${g.e} ${esc(g.g)} <small>${g.list.length}</small></h3>
      <div class="pick">${g.list.map(e => pickBtn(e.n, c.pantry)).join('')}</div></section>`).join('')}`);
}
/* 활동 기록 */
const LOGT = {add:['담았어요','var(--acc)'], eat:['먹었어요','var(--leaf)'], toss:['버렸어요','var(--miss)'], move:['옮겼어요','#b7791f']};
let logF = 'all';
function openLog(){
  const rows = log.filter(l => logF === 'all' || l.t === logF);
  const fmt = t => new Date(t).toLocaleString('ko-KR', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'});
  openSheet('log', '최근 활동', '재료를 담고, 먹고, 버린 기록이에요', `
    <div class="pchips">${[['all','전체'], ...Object.entries(LOGT).map(([k, v]) => [k, v[0]])].map(([k, v]) => `<button type="button" data-logf="${k}" aria-pressed="${logF === k}">${v}</button>`).join('')}</div>
    ${rows.length ? `<ul class="loglist">${rows.slice(0, 200).map(l => `<li><span class="lt" style="color:${LOGT[l.t][1]}">${LOGT[l.t][0]}</span><b>${esc(l.n)}</b><small>${fmt(l.at)}</small></li>`).join('')}</ul>`
      : '<div class="empty">최근 활동이 없어요</div>'}`);
}

/* 재료 현황 */
function renderStats(){
  const u = urgent(), over = u.filter(f => daysLeft(f.exp) < 0);
  const soon = u.filter(f => daysLeft(f.exp) >= 0);
  const bar = groups => {
    const tot = groups.reduce((s, g) => s + g[1], 0) || 1;
    const colors = ['#0b8a86','#f2a33a','#1f9d6b','#d9452b','#7a5af5','#0aa2c0','#c05621','#718096','#d53f8c','#2f855a','#b7791f','#4a5568','#805ad5','#319795'];
    return `<div class="sbar">${groups.map((g, i) => `<i style="width:${g[1] / tot * 100}%;background:${colors[i % colors.length]}"></i>`).join('')}</div>
      <ul class="legend">${groups.map((g, i) => `<li><span style="background:${colors[i % colors.length]}"></span>${esc(g[0])}<b>${g[1]}개</b><small>${Math.round(g[1] / tot * 100)}%</small></li>`).join('')}</ul>`;
  };
  const byCat = Object.entries(fridge.reduce((m, f) => (m[f.c] = (m[f.c] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]);
  const byLoc = LOCS.map(l => [l, fridge.filter(f => f.loc === l).length]).filter(g => g[1]);
  // 재료 담은 날 (최근 20주)
  const addDaysCount = {};
  for (const l of log) if (l.t === 'add'){ const k = ymd(new Date(l.at)); addDaysCount[k] = (addDaysCount[k] || 0) + 1; }
  const start = new Date(); start.setDate(start.getDate() - start.getDay() - 7 * 19);
  let cells = '', months = '';
  for (let w = 0; w < 20; w++){
    const wd = new Date(start); wd.setDate(start.getDate() + w * 7);
    months += `<span>${wd.getDate() <= 7 ? (wd.getMonth() + 1) + '월' : ''}</span>`;
    for (let d = 0; d < 7; d++){
      const day = new Date(start); day.setDate(start.getDate() + w * 7 + d);
      const k = ymd(day), n = addDaysCount[k] || 0, fut = k > today();
      cells += `<i style="grid-column:${w + 1};grid-row:${d + 1}" class="h${fut ? 'x' : n >= 5 ? 3 : n >= 3 ? 2 : n ? 1 : 0}" title="${k} ${n}개"></i>`;
    }
  }
  const dayN = Object.keys(addDaysCount).length;
  const wdc = [0,0,0,0,0,0,0]; for (const [k, n] of Object.entries(addDaysCount)) wdc[new Date(k + 'T00:00').getDay()] += n;
  const top = wdc.indexOf(Math.max(...wdc)), WD = '일월화수목금토';
  const mon = today().slice(0, 7);
  const thisMon = log.filter(l => ymd(new Date(l.at)).startsWith(mon));
  const eat = thisMon.filter(l => l.t === 'eat').length, toss = thisMon.filter(l => l.t === 'toss').length;
  $('statsBox').innerHTML = `
    <div class="scard"><small>지금 보관 중인 재료</small><div class="big">${fridge.length}개</div>
      <div class="two"><button type="button" data-go="fridge"><small>소비기한 임박</small><b class="${soon.length ? 'w' : ''}">${soon.length}개</b></button><button type="button" data-go="fridge"><small>소비기한 지남</small><b class="${over.length ? 'r' : ''}">${over.length}개</b></button></div></div>
    <div class="scard"><h3>재료를 담은 날</h3><small>최근 20주 동안 ${dayN}일 재료를 담았어요</small>
      <div class="hm-m">${months}</div><div class="hm">${cells}</div>
      <div class="hm-l">적게 <i class="h0"></i><i class="h1"></i><i class="h2"></i><i class="h3"></i> 많이</div>
      ${dayN ? `<p class="tip">주로 <b>${WD[top]}요일</b>에 장을 봐요 · 평균 ${Math.round(Object.values(addDaysCount).reduce((a, b) => a + b, 0) / dayN)}개씩 담아요</p>` : ''}</div>
    <div class="scard"><h3>이번 달 재료 사용</h3><div class="two"><div><small>먹었어요</small><b class="g">${eat}번</b></div><div><small>버렸어요</small><b class="${toss ? 'r' : ''}">${toss}번</b></div></div>
      ${eat + toss ? `<p class="tip">버린 비율 ${Math.round(toss / (eat + toss) * 100)}%${toss / (eat + toss) > .3 ? ' · 조금 적게 사보는 건 어때요?' : ' · 알뜰하게 잘 쓰고 있어요'}</p>` : ''}</div>
    <div class="scard"><h3>카테고리별로 보면</h3>${byCat.length ? `<small>가장 많은 건 ${esc(byCat[0][0])}예요</small>${bar(byCat)}` : '<small>아직 담은 재료가 없어요</small>'}</div>
    <div class="scard"><h3>보관 위치별로 보면</h3>${byLoc.length ? bar(byLoc) : '<small>아직 담은 재료가 없어요</small>'}</div>
    <button class="more" type="button" id="logBtn2">최근 활동 전체 보기</button>`;
  $('logBtn2').onclick = openLog;
}

/* 식단 캘린더 */
const SLOTS = [['아침','#3b82f6'],['점심','#f59e0b'],['저녁','#8b5cf6'],['외식','#14a37a'],['배달','#e11d48']];
let mMonth = today().slice(0, 7), mDay = today(), mSlot = slotNow();
function mealsOf(k){ return meals[k] || {}; }
function addMeal(day, slot, text){
  const m = meals[day] = meals[day] || {};
  (m[slot] = m[slot] || []).push(text);
  store.set('meals', meals);
}
function renderMeals(){
  const [y, mo] = mMonth.split('-').map(Number);
  $('mTitle').textContent = `${y}년 ${mo}월`;
  const first = new Date(y, mo - 1, 1), n = new Date(y, mo, 0).getDate();
  let html = '일월화수목금토'.split('').map((d, i) => `<b class="wd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</b>`).join('');
  for (let i = 0; i < first.getDay(); i++) html += '<span></span>';
  for (let d = 1; d <= n; d++){
    const k = `${mMonth}-${pad(d)}`, m = mealsOf(k), wd = new Date(y, mo - 1, d).getDay();
    const dots = SLOTS.filter(([s]) => (m[s] || []).length).map(([, c]) => `<i style="background:${c}"></i>`).join('');
    html += `<button type="button" data-mday="${k}" class="${k === mDay ? 'sel' : ''} ${k === today() ? 'tod' : ''} ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}"><span>${d}</span><em>${dots}</em></button>`;
  }
  $('mCal').innerHTML = html;
  const dd = new Date(mDay + 'T00:00'), m = mealsOf(mDay);
  $('mDayTitle').textContent = `${dd.getMonth() + 1}월 ${dd.getDate()}일 ${'일월화수목금토'[dd.getDay()]}요일${mDay === today() ? ' · 오늘' : ''}`;
  $('mSlots').innerHTML = SLOTS.map(([s, c]) => `<li><span class="ms" style="color:${c}">${s}</span><span class="me">${(m[s] || []).map((t, i) => `<span class="chip">${esc(t)}<button type="button" class="x" data-mdel="${s}|${i}" aria-label="${esc(t)} 지우기">×</button></span>`).join('') || '<small>기록 없음</small>'}</span></li>`).join('');
  $('mSlotSeg').innerHTML = SLOTS.map(([s]) => `<button type="button" data-mslot="${s}" aria-pressed="${s === mSlot}">${s}</button>`).join('');
  // 이번 달 리포트
  const keys = Object.keys(meals).filter(k => k.startsWith(mMonth) && Object.values(meals[k]).some(a => a.length)).sort();
  let streak = 0; for (let d = new Date(); ; d.setDate(d.getDate() - 1)){ const k = ymd(d); if (meals[k] && Object.values(meals[k]).some(a => a.length)) streak++; else break; }
  const freq = {}; for (const k of keys) for (const a of Object.values(meals[k])) for (const t of a) freq[t] = (freq[t] || 0) + 1;
  const topM = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const outN = keys.reduce((s, k) => s + (meals[k]['외식'] || []).length + (meals[k]['배달'] || []).length, 0);
  $('mReport').innerHTML = `<h3>${mo}월 식단 리포트</h3>
    <div class="three"><div><small>기록한 날</small><b>${keys.length}일</b></div><div><small>연속 기록</small><b>${streak}일째</b></div><div><small>외식·배달</small><b>${outN}번</b></div></div>
    ${topM.length ? `<p class="tip">이번 달 많이 먹은 메뉴: ${topM.map(([t, n]) => `<b>${esc(t)}</b> ${n}번`).join(', ')}</p>` : '<p class="tip">이번 달 첫 끼를 기록해 보세요</p>'}`;
}
function slotNow(){ const h = new Date().getHours(); return h < 10 ? '아침' : h < 15 ? '점심' : '저녁'; }

/* ── 날씨 ── */
const WX = {
  cold:{label:'쌀쌀해요', title:'추운 날엔 뜨끈한 국물 요리', sub:'몸을 따뜻하게 녹여줄 찌개, 국, 덮밥을 골랐어요.'},
  hot:{label:'더워요', title:'더운 날엔 시원하고 가벼운 요리', sub:'불 앞에 오래 서지 않아도 되는 시원한 메뉴예요.'},
  rain:{label:'비가 와요', title:'비 오는 날엔 전과 얼큰한 국물', sub:'빗소리엔 지글지글 전, 칼칼한 국물이 제격이죠.'},
  snow:{label:'눈이 와요', title:'눈 오는 날엔 든든하고 따뜻하게', sub:'따뜻한 국물과 뭉근한 요리로 추위를 이겨요.'},
  mild:{label:'선선해요', title:'날씨 좋은 날, 가볍게 한 끼', sub:'오늘 같은 날엔 뭐든 맛있어요. 무난하고 맛있는 메뉴예요.'}
};
const ICONS = {
  sun:'<circle cx="32" cy="32" r="12" fill="#ffd76a"/><g stroke="#ffd35c" stroke-width="4" stroke-linecap="round"><path d="M32 6v7M32 51v7M6 32h7M51 32h7M13.6 13.6l5 5M45.4 45.4l5 5M13.6 50.4l5-5M45.4 18.6l5-5"/></g>',
  cloud:'<circle cx="22" cy="24" r="9" fill="#ffd76a"/><path d="M20 50h26a10 10 0 0 0 0-20 14 14 0 0 0-26.5 4A8 8 0 0 0 20 50z" fill="#d8f3ff"/>',
  rain:'<path d="M18 38h26a10 10 0 0 0 0-20 14 14 0 0 0-26.5 4A8 8 0 0 0 18 38z" fill="#d8f3ff"/><g stroke="#bfe3ff" stroke-width="4" stroke-linecap="round"><path d="M22 45l-3 8M33 45l-3 8M44 45l-3 8"/></g>',
  snow:'<path d="M18 38h26a10 10 0 0 0 0-20 14 14 0 0 0-26.5 4A8 8 0 0 0 18 38z" fill="#d8f3ff"/><g fill="#d8f3ff"><circle cx="21" cy="49" r="3"/><circle cx="32" cy="54" r="3"/><circle cx="43" cy="49" r="3"/></g>',
  cold:'<path d="M18 44h26a10 10 0 0 0 0-20 14 14 0 0 0-26.5 4A8 8 0 0 0 18 44z" fill="#d8f3ff"/><path d="M14 54h36" stroke="#bfe3ff" stroke-width="4" stroke-linecap="round"/>'
};
function codeDesc(c){
  if (c === 0) return '맑음'; if (c <= 2) return '구름 조금'; if (c === 3) return '흐림';
  if (c === 45 || c === 48) return '안개'; if (c >= 51 && c <= 57) return '이슬비';
  if (c >= 61 && c <= 67) return '비'; if (c >= 71 && c <= 77) return '눈';
  if (c >= 80 && c <= 82) return '소나기'; if (c === 85 || c === 86) return '눈';
  if (c >= 95) return '뇌우'; return '';
}
function classify(code, temp){
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if (temp >= 26) return 'hot';
  if (temp <= 10) return 'cold';
  return 'mild';
}
function seasonGuess(){
  const m = new Date().getMonth() + 1;
  return m >= 6 && m <= 8 ? 'hot' : (m === 12 || m <= 2) ? 'cold' : 'mild';
}
function showWeather(d){
  wxType = d.type;
  const icon = d.type === 'rain' ? 'rain' : d.type === 'snow' ? 'snow' : d.code <= 1 ? 'sun' : d.type === 'cold' ? 'cold' : 'cloud';
  $('wxIcon').innerHTML = ICONS[icon];
  $('wxTemp').textContent = d.temp == null ? '--°' : `${Math.round(d.temp)}°`;
  $('wxPlace').textContent = `${d.place}${d.desc ? ' · ' + d.desc : ''}${d.feel != null ? ` · 체감 ${Math.round(d.feel)}°` : ''}`;
  $('wxMsg').textContent = `${WX[d.type].label} — ${WX[d.type].title}`;
  $('wxTitle').textContent = WX[d.type].title;
  $('wxSub').textContent = `${d.place}${d.temp == null ? '' : ' ' + Math.round(d.temp) + '°'} · 내 냉장고 재료로 바로 만들 수 있는 요리만 골랐어요.`;
  renderWeather();
}
async function fetchWeather(lat, lon, placeFallback){
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`;
  const res = await fetch(u); if (!res.ok) throw new Error('weather');
  const j = await res.json(), c = j.current;
  let place = placeFallback;
  try{
    const g = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ko`)).json();
    place = [g.principalSubdivision, g.city || g.locality].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' ') || place;
  }catch(e){}
  const d = {temp:c.temperature_2m, feel:c.apparent_temperature, code:c.weather_code, desc:codeDesc(c.weather_code), place, type:classify(c.weather_code, c.temperature_2m), at:Date.now()};
  store.set('wx', d);
  return d;
}
function loadWeather(force){
  const cached = store.get('wx', null);
  if (cached && !force && Date.now() - cached.at < 30 * 60 * 1000){ showWeather(cached); return; }
  $('wxMsg').textContent = '현재 위치의 날씨를 확인하는 중…';
  const fallback = async why => {
    try{ showWeather(await fetchWeather(37.5665, 126.978, '서울(기본)')); $('wxPlace').textContent += ` · ${why}`; }
    catch(e){ showWeather({type:seasonGuess(), temp:null, code:3, place:'날씨 정보를 못 가져왔어요', desc:'계절 기준 추천'}); }
  };
  if (!navigator.geolocation){ fallback('위치 사용 불가'); return; }
  navigator.geolocation.getCurrentPosition(
    async p => { try{ showWeather(await fetchWeather(p.coords.latitude.toFixed(3), p.coords.longitude.toFixed(3), '내 위치')); }catch(e){ fallback('날씨 오류'); } },
    () => fallback('위치 권한 꺼짐'),
    {timeout:10000, maximumAge:10 * 60 * 1000}
  );
}
function renderWeather(){
  $('seg').innerHTML = CATS.map(c => `<button type="button" role="tab" aria-selected="${c === cat}" data-c="${c}">${c}</button>`).join('');
  // 냉장고 재료로 바로 만들 수 있는 요리만, 날씨에 잘 맞는 순으로 5개
  const list = R.filter(r => r.cat === cat).map(r => ({r, a: analyze(r)}))
    .filter(x => x.a.miss.length === 0)
    .map(x => ({...x, score: (x.r.w.includes(wxType) ? 10 : 0) + (x.r.w[0] === wxType ? 3 : 0) + x.a.have * 0.5}))
    .sort((x, y) => y.score - x.score).slice(0, LIMIT);
  $('wxList').innerHTML = list.length ? list.map(x => card(x.r, x.a, {wx:true})).join('')
    : `<div class="empty">지금 냉장고 재료로 바로 만들 수 있는 ${esc(cat)} 요리가 없어요.<br>
       <a href="#fridge" style="color:var(--acc);font-weight:700">냉장고에 재료 추가하기</a></div>`;
}

/* ── 검색 ── */
function doSearch(q, autoOpen){
  q = norm(q);
  const out = $('sOut');
  if (!q){ out.innerHTML = ''; return; }
  const byName = R.filter(r => norm(r.name).includes(q) || q.includes(norm(r.name)));
  const byIng = R.filter(r => !byName.includes(r) && r.i.some(([n]) => norm(n).includes(q) || (A[norm(n)] || []).includes(q)));
  const hits = byName.concat(byIng);
  const ext = `<div class="ext">
     <a href="https://www.10000recipe.com/recipe/list.html?q=${encodeURIComponent(q)}" target="_blank" rel="noopener">만개의레시피에서 '${esc(q)}' 찾기</a>
     <a href="https://www.youtube.com/results?search_query=${encodeURIComponent(q + ' 레시피')}" target="_blank" rel="noopener">유튜브 영상 보기</a></div>`;
  if (!hits.length){
    out.innerHTML = `<div class="empty">'${esc(q)}' 레시피가 앱에 아직 없어요. 아래에서 더 찾아보세요.</div>${ext}`;
    return;
  }
  out.innerHTML = `<p class="note" style="margin-bottom:10px">${hits.length}개 레시피를 찾았어요${byIng.length ? ` (이름 ${byName.length} · 재료 ${byIng.length})` : ''}</p>
    <div class="grid">${hits.map(r => card(r, analyze(r))).join('')}</div>${ext}`;
  if (autoOpen && (hits.length === 1 || (byName.length === 1 && norm(byName[0].name) === q))) openRecipe(byName[0] || hits[0]);
}

/* ── 상세 ── */
let openId = null;
function openRecipe(r){
  famOpen = false; sheetKind = 'recipe';
  openId = r.id;
  const a = analyze(r);
  const li = x => `<li class="${x.ok ? '' : 'no'}"><span class="ic" aria-hidden="true">${x.ok ? '✓' : '!'}</span><span class="nm">${esc(x.n)}</span><span class="q">${esc(x.q)}</span><span class="sr-only" style="position:absolute;left:-9999px">${x.ok ? '있음' : '없음'}</span></li>`;
  const main = a.items.filter(x => !x.s), sea = a.items.filter(x => x.s);
  const missHtml = a.miss.length
    ? `<div class="missbox">냉장고에 없는 재료 <b>${a.miss.length}가지</b>: ${a.miss.map(m => `<b>${esc(m.n)}</b>`).join(', ')}
        <div class="btns"><button class="pbtn" type="button" id="toCart">부족한 재료 장보기에 담기</button></div></div>`
    : `<div class="missbox" style="background:var(--leaf);color:#fff">필요한 재료가 모두 있어요. 바로 만들어 보세요!</div>`;
  $('dBox').innerHTML = `
    <div class="hd"><div><h2 id="dTitle">${esc(r.name)}</h2><div class="meta">${esc(r.cat)} · ${r.t}분 · ${LV[r.lv]}${r.w.includes(wxType) ? ' · 오늘 날씨에 딱' : ''}</div></div>
      <button class="ibtn" type="button" data-close aria-label="닫기">닫기</button></div>
    <div class="in">
      ${missHtml}
      <h3>재료 <span class="note" style="font-family:'Noto Sans KR'">(${a.total - a.miss.length}/${a.total} 보유)</span></h3>
      <ul class="ings">${main.map(li).join('')}</ul>
      ${sea.length ? `<h3>양념</h3><ul class="ings">${sea.map(li).join('')}</ul>` : ''}
      <div class="btns"><button class="gbtn" type="button" id="toMeal">오늘 ${slotNow()}으로 식단에 기록</button></div>
      <h3>만드는 법</h3>
      <ol class="steps">${r.st.map(s => `<li><span>${esc(s)}</span></li>`).join('')}</ol>
      <div class="ext"><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(r.name + ' 레시피')}" target="_blank" rel="noopener">유튜브로 ${esc(r.name)} 보기</a></div>
    </div>`;
  $('sheet').classList.add('on');
  document.body.style.overflow = 'hidden';
  $('dBox').scrollTop = 0;
  $('toMeal').onclick = () => { addMeal(today(), slotNow(), r.name); renderMeals(); renderStats(); toast(`오늘 ${slotNow()}에 ${r.name}을(를) 기록했어요`); };
  const tc = $('toCart');
  if (tc) tc.onclick = () => {
    let n = 0;
    for (const m of a.miss){ if (!cart.some(c => norm(c.n) === norm(m.n) && !c.d)){ cart.push({n:m.n, r:r.name, d:false}); n++; } }
    store.set('cart', cart); renderCart();
    toast(n ? `${n}가지를 장보기에 담았어요` : '이미 장보기에 있어요');
  };
}
function closeSheet(){ famOpen = false; sheetKind = null; itemId = null; $('sheet').classList.remove('on'); document.body.style.overflow = ''; openId = null; }

/* ── 장보기 ── */
function renderCart(){
  const left = cart.filter(c => !c.d).length;
  $('cN').textContent = cart.length ? `남은 ${left}개` : '';
  $('cBadge').hidden = !left; $('cBadge').textContent = left;
  $('cList').innerHTML = cart.length ? cart.map((c, i) => `<li class="${c.d ? 'done' : ''}">
      <label><input type="checkbox" data-ck="${i}" ${c.d ? 'checked' : ''}><span>${esc(c.n)}${c.r ? `<br><small>${esc(c.r)}</small>` : ''}</span></label>
      <button class="xbtn" type="button" data-cx="${i}" aria-label="${esc(c.n)} 삭제">×</button></li>`).join('')
    : '<div class="empty">레시피에서 부족한 재료를 담으면 여기에 모여요.</div>';
}

/* ── 자동 저장 ── */
let cloud = null, cloudReady = false, saveTimer = null;
const hhmm = () => new Date().toLocaleTimeString('ko-KR', {hour:'2-digit', minute:'2-digit'});
function setSaved(txt, busy){ const el = $('saved'); el.textContent = txt; el.classList.toggle('ing', !!busy); }
function autosave(k){
  if (k && house && k !== 'cat') famPush(k);
  setSaved('저장 중…', true);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if (cloud && cloudReady){
      try{ await cloud.set({fridge, pantry, cart, cat, log, meals, at: Date.now()}); setSaved(`자동 저장됨 ${hhmm()}`); return; }
      catch(e){ /* 계정 저장 실패 시 기기 저장으로 안내 */ }
    }
    setSaved(`이 기기에 자동 저장됨 ${hhmm()}`);
  }, 600);
}
async function initCloud(){
  if (typeof window.claude?.use !== 'function') return;
  try{
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const ref = db.doc(`data/users/${id}/app`);
    const snap = await Promise.race([ref.get(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 10000))]);
    cloud = ref;
    if (snap.exists){
      const d = snap.data();
      if (CATS.includes(d.cat)) cat = d.cat;
      applyRemote(d);
      setSaved(`불러옴 · ${d.at ? new Date(d.at).toLocaleString('ko-KR', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}) : ''} 저장본`);
    } else {
      setSaved('내 계정에 자동 저장 켜짐');
    }
    cloudReady = true;
  }catch(e){ cloud = null; }
}

/* ── 가족 공유 (Firebase) ── */
const FIREBASE = {
  apiKey: 'AIzaSyCWFqBFvtHwwTbKWxoUuQXha0EWoJ73uLI',
  authDomain: 'myrecipe-15677.firebaseapp.com',
  projectId: 'myrecipe-15677',
  storageBucket: 'myrecipe-15677.firebasestorage.app',
  messagingSenderId: '515984221580',
  appId: '1:515984221580:web:434aa4515e0c4e5db662a9'
};
const FAM_KEYS = ['fridge','pantry','cart','log','meals'];
const FAM_EXTRA = ['log','meals'];   // 보안 규칙이 예전 버전이면 이 값만 따로 실패해도 괜찮게
let house = store.get('house', null), famRef = null, famUnsub = null, famState = 'off', famErr = '';
let famExtraOk = true, famDirty = new Set(), famTimer = null, fbLoading = null, fdb = null;
function loadFB(){
  if (window.FB) return Promise.resolve();
  return fbLoading || (fbLoading = new Promise((ok, no) => {
    const sc = document.createElement('script'); sc.src = 'firebase.js';
    sc.onload = ok; sc.onerror = () => { fbLoading = null; no(new Error('load')); };
    document.head.appendChild(sc);
  }));
}
function newCode(){
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(8));
  const c = [...r].map(x => A[x % A.length]).join('');
  return `FR-${c.slice(0,4)}-${c.slice(4)}`;
}
const cleanCode = v => String(v).toUpperCase().replace(/\s+/g, '');
function famMsg(e){
  const c = e && e.code || '';
  if (c.includes('permission')) return 'Firebase 보안 규칙이 아직 설정되지 않았어요';
  if (c.includes('not-found') || String(e && e.message).includes('not found')) return 'Firebase 데이터베이스가 아직 없어요';
  if (e && e.message === 'nocode') return '그 코드를 찾을 수 없어요. 다시 확인해 주세요';
  if (e && e.message === 'load') return '인터넷 연결을 확인해 주세요';
  return '연결하지 못했어요. 잠시 후 다시 시도해 주세요';
}
function applyRemote(d){
  if (Array.isArray(d.fridge)) fridge = fixItems(d.fridge);
  if (Array.isArray(d.pantry)) pantry = d.pantry.map(String);
  if (Array.isArray(d.cart)) cart = d.cart.map(c => ({n:String(c.n), r:String(c.r || ''), d:!!c.d}));
  if (Array.isArray(d.log)) log = d.log.filter(l => l && LOGT[l.t]).map(l => ({t:l.t, n:String(l.n), at:+l.at || 0}));
  if (d.meals && typeof d.meals === 'object') meals = d.meals;
  for (const k of FAM_KEYS) try{ localStorage.setItem('fr_'+k, JSON.stringify({fridge, pantry, cart, log, meals}[k])); }catch(e){}
  renderAll();
}
async function famConnect(code, mode){
  famState = 'connecting'; famErr = ''; renderFam();
  try{
    await loadFB();
    if (!fdb){
      const app = FB.initializeApp(FIREBASE);
      fdb = FB.initializeFirestore(app, {experimentalAutoDetectLongPolling: true});
    }
    const ref = FB.doc(fdb, 'households', code);
    const timeout = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 12000))]);
    if (mode === 'create'){ await timeout(FB.setDoc(ref, {fridge, pantry, cart, at: Date.now()})); FB.updateDoc(ref, {log, meals}).catch(() => {}); }
    else {
      const snap = await timeout(FB.getDoc(ref));
      if (!snap.exists()){ if (mode === 'join') throw new Error('nocode'); }
      else applyRemote(snap.data());
    }
    if (famUnsub) famUnsub();
    famRef = ref; house = code; store.set('house', code);
    famUnsub = FB.onSnapshot(ref, snap => {
      if (snap.metadata.hasPendingWrites || !snap.exists()) return;
      applyRemote(snap.data());
      setSaved(`가족과 동기화됨 ${hhmm()}`);
    }, e => { famState = 'error'; famErr = famMsg(e); renderFam(); });
    famState = 'on'; renderFam();
    setSaved(`가족과 동기화됨 ${hhmm()}`);
    return true;
  }catch(e){
    famState = house ? 'error' : 'off'; famErr = famMsg(e); renderFam();
    return false;
  }
}
function famPush(k){
  famDirty.add(k);
  clearTimeout(famTimer);
  famTimer = setTimeout(async () => {
    if (!famRef || famState !== 'on') return;
    const vals = {fridge, pantry, cart, log, meals}, up = {at: Date.now()}, ex = {};
    for (const key of famDirty) (FAM_EXTRA.includes(key) ? ex : up)[key] = vals[key];
    famDirty = new Set();
    try{
      if (Object.keys(up).length > 1) await FB.updateDoc(famRef, up);
      if (Object.keys(ex).length) await FB.updateDoc(famRef, ex).catch(e => { famExtraOk = false; });
      setSaved(`가족과 동기화됨 ${hhmm()}`);
    }catch(e){ famState = 'error'; famErr = famMsg(e); renderFam(); }
  }, 500);
}
function famLeave(){
  if (famUnsub) famUnsub();
  famUnsub = null; famRef = null; house = null; famState = 'off';
  try{ localStorage.removeItem('fr_house'); }catch(e){}
  renderFam();
}
function renderFam(){
  const b = $('famBtn');
  b.classList.toggle('on', famState === 'on'); b.classList.toggle('err', famState === 'error');
  $('famTitle').textContent = famState === 'on' ? `가족 공유 중 · ${house}` : famState === 'connecting' ? '가족 공유 연결 중…' : famState === 'error' ? '가족 공유 연결 문제' : '가족과 함께 쓰기';
  $('famSub').textContent = famState === 'on' ? (famExtraOk ? '냉장고·장보기·식단·활동 기록이 실시간으로 같이 바뀌어요' : '식단·활동 기록은 Firebase 규칙 업데이트가 필요해요') : famState === 'error' ? famErr : '배우자와 냉장고·장보기 목록을 실시간으로 공유해요';
  if (famOpen) openFam();
}
let famOpen = false;
function openFam(){
  famOpen = true; openId = null; sheetKind = 'fam';
  let body;
  if (house && famState !== 'off'){
    body = `<p>이 코드를 배우자 휴대폰의 이 앱에서 입력하면 같은 냉장고를 함께 써요.</p>
      <div class="code">${esc(house)}</div>
      <div class="btns"><button class="pbtn" type="button" id="famShare">코드 보내기</button><button class="gbtn" type="button" id="famCopy">코드 복사</button></div>
      <p style="margin-top:16px">상태: <b style="color:${famState === 'on' ? 'var(--leaf)' : 'var(--miss)'}">${famState === 'on' ? '실시간 공유 중' : famState === 'connecting' ? '연결 중…' : esc(famErr)}</b></p>
      ${famState === 'error' ? '<div class="btns"><button class="gbtn" type="button" id="famRetry">다시 연결</button></div>' : ''}
      <h3>공유 끊기</h3><p>끊어도 이 휴대폰의 목록은 그대로 남아요.</p>
      <div class="btns"><button class="gbtn" type="button" id="famLeave">이 휴대폰 공유 끊기</button></div>`;
  } else {
    body = `<p>한 사람이 <b>우리집 코드</b>를 만들고, 다른 사람이 그 코드를 입력하면 연결돼요. 냉장고 재료, 양념 선반, 장보기 목록이 두 휴대폰에서 똑같이 보여요.</p>
      <h3>처음 시작하는 사람</h3>
      <p>지금 이 휴대폰의 냉장고 목록으로 우리집을 만들어요.</p>
      <div class="btns"><button class="pbtn" type="button" id="famCreate">우리집 코드 만들기</button></div>
      <h3>코드를 받은 사람</h3>
      <form class="field" id="famJoin" autocomplete="off"><input id="famCode" placeholder="FR-XXXX-XXXX" aria-label="우리집 코드" autocapitalize="characters"><button class="pbtn" type="submit">참여</button></form>
      <p class="warn">참여하면 이 휴대폰의 냉장고·장보기 목록이 우리집 목록으로 바뀌어요.</p>
      ${famErr ? `<p class="warn" style="font-weight:700">${esc(famErr)}</p>` : ''}`;
  }
  $('dBox').innerHTML = `<div class="hd"><div><h2 id="dTitle">가족과 함께 쓰기</h2><div class="meta">우리집 코드로 데이터 공유</div></div><button class="ibtn" type="button" data-close aria-label="닫기">닫기</button></div><div class="in fam">${body}</div>`;
  $('sheet').classList.add('on'); document.body.style.overflow = 'hidden';
  const on = (id, f) => { const el = $(id); if (el) el.onclick = f; };
  on('famCreate', () => famConnect(newCode(), 'create').then(ok => ok && toast('우리집 코드를 만들었어요')));
  on('famRetry', () => famConnect(house, 'resume'));
  on('famLeave', () => { famLeave(); toast('공유를 끊었어요'); });
  on('famCopy', async () => { try{ await navigator.clipboard.writeText(house); toast('코드를 복사했어요'); }catch(e){ toast(house); } });
  on('famShare', async () => {
    const text = `냉장고 레시피 우리집 코드: ${house}\n앱에서 '가족과 함께 쓰기' → 코드 입력\n${location.protocol.startsWith('http') && !NATIVE ? location.href.split('#')[0] : 'https://super1935-netizen.github.io/Onyou/'}`;
    if (navigator.share){ try{ await navigator.share({text}); }catch(e){} return; }
    try{ await navigator.clipboard.writeText(text); toast('공유 문구를 복사했어요'); }catch(e){ toast(house); }
  });
  const f = $('famJoin');
  if (f) f.onsubmit = e => { e.preventDefault(); const c = cleanCode($('famCode').value); if (c.length < 8){ toast('코드를 확인해 주세요'); return; } famConnect(c, 'join').then(ok => ok && toast('우리집에 연결됐어요')); };
}

/* ── 공통 ── */
let tt;
function toast(m){ const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1800); }
function renderAll(){
  renderFridge(); renderRecipeLists(); renderWeather(); renderCart(); renderMeals(); renderStats();
  if ($('sInput').value) doSearch($('sInput').value, false);
  reopen(); widgetPush();
}
function reopen(){
  if (!sheetKind) return;
  if (sheetKind === 'recipe' && openId){ const r = R.find(x => x.id === openId); if (r) openRecipe(r); }
  else if (sheetKind === 'item') openItem(itemId);
  else if (sheetKind === 'cats'){ if (catQ.trim() && $('cRes')) $('cRes').innerHTML = catResults(); else openCats(); }
  else if (sheetKind.startsWith('cat:')) openCats(sheetKind.slice(4));
  else if (sheetKind === 'log') openLog();
}
const TABS = ['fridge','weather','meals','cart','stats'];
function route(){
  let h = location.hash.slice(1); if (h === 'search') h = 'weather';
  const t = TABS.includes(h) ? h : 'fridge';
  for (const id of TABS) $(id).classList.toggle('on', id === t);
  document.querySelectorAll('nav.tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === t));
  window.scrollTo(0, 0);
}

/* ── 이벤트 ── */
$('fForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('fInput').value.trim(); if (!v) return;
  const n = addFridge(v); $('fInput').value = '';
  toast(n ? `${n}가지 재료를 넣었어요` : '이미 있는 재료예요');
});
document.addEventListener('click', e => {
  const gj = e.target.closest('[data-gj]');
  if (gj){ e.preventDefault(); const el = $(gj.dataset.gj); if (el) el.scrollIntoView({behavior:'smooth', block:'start'}); return; }
  const t = e.target.closest('[data-q],[data-p],[data-id],[data-c],[data-close],[data-cx],[data-item],[data-loc],[data-iloc],[data-iq],[data-iexp],[data-ihow],[data-cat],[data-pick],[data-logf],[data-mday],[data-mdel],[data-mslot],[data-go]');
  if (!t) return;
  const ds = t.dataset;
  if (ds.iloc || ds.iq || ds.iexp != null || ds.ihow){ itemAction(t); return; }
  if (ds.item){ openItem(ds.item); return; }
  if (ds.loc){ loc = ds.loc; renderFridge(); return; }
  if (ds.cat != null){ if (!ds.cat) catQ = ''; openCats(ds.cat || null); return; }
  if (ds.pick){
    const f = fridge.find(x => norm(x.n) === norm(ds.pick));
    if (f){ fridge = fridge.filter(x => x !== f); store.set('fridge', fridge); renderAll(); toast(`${ds.pick} 뺐어요`); }
    else { addFridge(ds.pick); toast(`${ds.pick} 담았어요`); }
    return;
  }
  if (ds.logf){ logF = ds.logf; openLog(); return; }
  if (ds.mday){ mDay = ds.mday; renderMeals(); return; }
  if (ds.mslot){ mSlot = ds.mslot; renderMeals(); return; }
  if (ds.mdel){ const [sl, i] = ds.mdel.split('|'); const m = meals[mDay]; if (m && m[sl]){ m[sl].splice(+i, 1); if (!m[sl].length) delete m[sl]; if (!Object.keys(m).length) delete meals[mDay]; store.set('meals', meals); renderMeals(); renderStats(); } return; }
  if (ds.go){ location.hash = ds.go; return; }
  if (t.dataset.q){ addFridge(t.dataset.q); }
  else if (t.dataset.p){
    const n = t.dataset.p; pantry = pantry.includes(n) ? pantry.filter(x => x !== n) : pantry.concat(n);
    store.set('pantry', pantry); renderAll();
    if (sheetKind && sheetKind.startsWith('cat:')) openCats(sheetKind.slice(4));
  }
  else if (t.dataset.id){ const r = R.find(x => x.id === t.dataset.id); if (r) openRecipe(r); }
  else if (t.dataset.c){ cat = t.dataset.c; store.set('cat', cat); renderWeather(); }
  else if (t.dataset.cx != null){ cart.splice(+t.dataset.cx, 1); store.set('cart', cart); renderCart(); }
  else if (t.hasAttribute('data-close')) closeSheet();
});
document.addEventListener('change', e => {
  if (e.target.dataset.ck != null){ cart[+e.target.dataset.ck].d = e.target.checked; store.set('cart', cart); renderCart(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
$('sForm').addEventListener('submit', e => { e.preventDefault(); $('sInput').blur(); doSearch($('sInput').value, true); });
$('sInput').addEventListener('input', () => doSearch($('sInput').value, false));
$('cForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('cInput').value.trim(); if (!v) return;
  cart.push({n:v, r:'', d:false}); store.set('cart', cart); $('cInput').value = ''; renderCart();
});
$('cCopy').addEventListener('click', async () => {
  const txt = '[장보기 목록]\n' + cart.filter(c => !c.d).map(c => '- ' + c.n).join('\n');
  try{ await navigator.clipboard.writeText(txt); toast('복사했어요'); }catch(e){ toast('복사가 안 돼요. 길게 눌러 복사해 주세요'); }
});
$('cMove').addEventListener('click', () => {
  const bought = cart.filter(c => c.d);
  if (!bought.length){ toast('체크한 재료가 없어요'); return; }
  cart = cart.filter(c => !c.d); store.set('cart', cart);
  addFridge(bought.map(b => b.n).join(','));
  toast(`${bought.length}가지를 냉장고에 넣었어요`);
});
$('cClear').addEventListener('click', () => { if (!cart.length) return; cart = []; store.set('cart', cart); renderCart(); toast('장보기 목록을 비웠어요'); });
$('wxRe').addEventListener('click', () => loadWeather(true));
$('catBtn').addEventListener('click', () => openCats());
$('logBtn').addEventListener('click', openLog);
$('mPrev').addEventListener('click', () => { const [y, m] = mMonth.split('-').map(Number); const d = new Date(y, m - 2, 1); mMonth = ymd(d).slice(0, 7); renderMeals(); });
$('mNext').addEventListener('click', () => { const [y, m] = mMonth.split('-').map(Number); const d = new Date(y, m, 1); mMonth = ymd(d).slice(0, 7); renderMeals(); });
$('mToday').addEventListener('click', () => { mMonth = today().slice(0, 7); mDay = today(); renderMeals(); });
$('mForm').addEventListener('submit', e => {
  e.preventDefault(); const v = $('mInput').value.trim(); if (!v) return;
  addMeal(mDay, mSlot, v); $('mInput').value = ''; renderMeals(); renderStats(); toast(`${mSlot}에 기록했어요`);
});
$('shareBtn').addEventListener('click', async () => {
  const url = location.href.split('#')[0];
  if (navigator.share){ try{ await navigator.share({title:'냉장고 레시피', text:'냉장고 재료로 만드는 레시피 앱', url}); }catch(e){} return; }
  try{ await navigator.clipboard.writeText(url); toast('링크를 복사했어요'); }catch(e){ toast(url); }
});
window.addEventListener('hashchange', route);

/* ── 설치(PWA) ── */
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const standalone = NATIVE || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (NATIVE) $('shareBtn').hidden = true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let deferred = null;
function showInstall(){
  if (standalone || store.get('hideInstall', false)) { $('installBox').innerHTML = ''; return; }
  if (deferred){
    $('installBox').innerHTML = `<div class="install"><p><b>앱으로 설치하기</b>홈 화면에 추가하면 앱처럼 바로 열 수 있어요.</p><button class="pbtn" id="instBtn" type="button">설치</button><button class="xbtn" id="instX" type="button" aria-label="닫기" style="color:inherit">×</button></div>`;
    $('instBtn').onclick = async () => { deferred.prompt(); await deferred.userChoice; deferred = null; showInstall(); };
  } else if (isIOS){
    $('installBox').innerHTML = `<div class="install"><p><b>아이폰에 앱으로 설치하기</b>Safari 아래쪽 <u>공유 버튼(□↑)</u> → <u>홈 화면에 추가</u>를 누르세요.</p><button class="xbtn" id="instX" type="button" aria-label="닫기" style="color:inherit">×</button></div>`;
  } else { $('installBox').innerHTML = ''; return; }
  $('instX').onclick = () => { store.set('hideInstall', true); showInstall(); };
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; showInstall(); });
window.addEventListener('appinstalled', () => { deferred = null; toast('설치 완료! 홈 화면에서 열어보세요'); showInstall(); });
if (!NATIVE && 'serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* 시작 */
route(); showWeather({type:seasonGuess(), temp:null, code:3, place:'위치 확인 중', desc:''});
renderAll(); showInstall(); loadWeather(false);
setSaved(store.get('fridge', null) ? '이 기기에 자동 저장 중' : '');
initCloud();
/* ── 안드로이드 홈 화면 위젯 ── */
var WCAT = {'한식':'🍲','양식':'🍝','일식':'🍣','중식':'🥟','분식':'🍢'};
var wTimer = null;
function hasWidget(){ return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.nativePromise); }
function widgetPush(){
  if (!hasWidget()) return;
  clearTimeout(wTimer);
  wTimer = setTimeout(() => {
    const fit = r => (r.w.includes(wxType) ? 10 : 0) + (r.w[0] === wxType ? 3 : 0);
    const all = R.map(r => ({r, a: analyze(r)})).filter(x => x.a.have > 0);
    const ready = all.filter(x => !x.a.miss.length).sort((x, y) => fit(y.r) - fit(x.r) || y.a.have - x.a.have);
    const near = all.filter(x => x.a.miss.length === 1).sort((x, y) => fit(y.r) - fit(x.r));
    const pick = ready.slice(0, 12).concat(ready.length < 6 ? near.slice(0, 6 - ready.length) : []);
    const recipes = pick.map(x => ({id: x.r.id, name: x.r.name, e: WCAT[x.r.cat] || '🍳',
      sub: `${x.r.cat} · ${x.r.t}분 · ${x.a.miss.length ? x.a.miss[0].n + ' 부족' : '바로 가능'}`}));
    const items = cart.filter(c => !c.d).map(c => c.n);
    window.Capacitor.nativePromise('Widget', 'update', {recipes, cart: items, title: ready.length ? '지금 만들 수 있어요' : '재료 1개만 더 있으면'}).catch(() => {});
  }, 400);
}
async function widgetTake(){
  if (!hasWidget()) return;
  try{
    const r = await window.Capacitor.nativePromise('Widget', 'take', {});
    const pend = Array.isArray(r.pending) ? r.pending : [];
    let n = 0;
    for (const v of pend){ if (v && !cart.some(c => norm(c.n) === norm(v) && !c.d)){ cart.unshift({n: String(v), r:'', d:false}); n++; } }
    if (n){ store.set('cart', cart); renderAll(); toast(`위젯에서 ${n}가지를 장보기에 담았어요`); }
    if (r.open){ const rc = R.find(x => x.id === r.open); if (rc){ location.hash = 'weather'; openRecipe(rc); } }
  }catch(e){}
}
document.addEventListener('widgetsync', widgetTake);
widgetTake(); widgetPush();
$('famBtn').addEventListener('click', openFam);
renderFam();
if (house) famConnect(house, 'resume');
}
