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
const SYNC = ['fridge','pantry','cart','cat'];
let fridge = store.get('fridge', ['계란','김치','양파','대파','두부','밥']);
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
    if (PANTRY_NAMES.includes(u)) continue;          // '고추장'이 '고추'로 잡히지 않게
    if (cands.some(c => c.length >= 2 && u.includes(c))) return true;
  }
  return false;
}
function analyze(r){
  const all = fridge.concat(pantry);
  const ing = r.i.map(([n,q]) => ({n, q, ok: hasItem(n, fridge), s:false}));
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
  more.onclick = () => { expanded[id] = !open; renderFridge(); };
}
const LIMIT = 5, expanded = {};

/* ── 냉장고 ── */
function addFridge(text){
  const parts = text.split(/[,，、\n]+|\s+/).map(s => s.trim()).filter(Boolean);
  let added = 0;
  for (const p of parts){ if (!fridge.some(f => norm(f) === norm(p))){ fridge.push(p); added++; } }
  store.set('fridge', fridge);
  renderAll();
  return added;
}
function renderFridge(){
  $('fCount').textContent = fridge.length ? `${fridge.length}가지` : '';
  $('fChips').innerHTML = fridge.length
    ? fridge.map((f, i) => `<span class="chip">${esc(f)}<button type="button" class="x" data-del="${i}" aria-label="${esc(f)} 빼기">×</button></span>`).join('')
    : '<div class="empty" style="width:100%">냉장고가 비어 있어요. 가진 재료를 입력해 주세요.</div>';
  $('quick').innerHTML = QUICK.map(q => `<button type="button" class="chip ${fridge.some(f => norm(f) === q) ? 'has' : ''}" data-q="${q}">+ ${q}</button>`).join('');
  $('pantry').innerHTML = window.PANTRY.map(([n]) => `<button type="button" data-p="${n}" aria-pressed="${pantry.includes(n)}">${n}</button>`).join('');

  const scored = R.map(r => ({r, a: analyze(r)})).filter(x => x.a.have > 0);
  const ready = scored.filter(x => x.a.miss.length === 0).sort((x, y) => y.a.have - x.a.have);
  const almost = scored.filter(x => x.a.miss.length >= 1 && x.a.miss.length <= 2)
                       .sort((x, y) => x.a.miss.length - y.a.miss.length || y.a.have - x.a.have);
  $('readyN').textContent = ready.length ? `${ready.length}개` : '';
  $('almostN').textContent = almost.length ? `${almost.length}개` : '';
  listInto('ready', ready, '아직 재료가 모두 갖춰진 요리가 없어요. 아래 요리들은 조금만 더 있으면 돼요!');
  listInto('almost', almost, '재료를 더 입력하면 추천이 늘어나요.');
}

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
  famOpen = false;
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
      <h3>만드는 법</h3>
      <ol class="steps">${r.st.map(s => `<li><span>${esc(s)}</span></li>`).join('')}</ol>
      <div class="ext"><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(r.name + ' 레시피')}" target="_blank" rel="noopener">유튜브로 ${esc(r.name)} 보기</a></div>
    </div>`;
  $('sheet').classList.add('on');
  document.body.style.overflow = 'hidden';
  $('dBox').scrollTop = 0;
  const tc = $('toCart');
  if (tc) tc.onclick = () => {
    let n = 0;
    for (const m of a.miss){ if (!cart.some(c => norm(c.n) === norm(m.n) && !c.d)){ cart.push({n:m.n, r:r.name, d:false}); n++; } }
    store.set('cart', cart); renderCart();
    toast(n ? `${n}가지를 장보기에 담았어요` : '이미 장보기에 있어요');
  };
}
function closeSheet(){ famOpen = false; $('sheet').classList.remove('on'); document.body.style.overflow = ''; openId = null; }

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
      try{ await cloud.set({fridge, pantry, cart, cat, at: Date.now()}); setSaved(`자동 저장됨 ${hhmm()}`); return; }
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
      if (Array.isArray(d.fridge)) fridge = d.fridge.map(String);
      if (Array.isArray(d.pantry)) pantry = d.pantry.map(String);
      if (Array.isArray(d.cart)) cart = d.cart.map(c => ({n:String(c.n), r:String(c.r || ''), d:!!c.d}));
      if (CATS.includes(d.cat)) cat = d.cat;
      for (const k of SYNC) try{ localStorage.setItem('fr_'+k, JSON.stringify({fridge, pantry, cart, cat}[k])); }catch(e){}
      renderAll();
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
const FAM_KEYS = ['fridge','pantry','cart'];
let house = store.get('house', null), famRef = null, famUnsub = null, famState = 'off', famErr = '';
let famDirty = new Set(), famTimer = null, fbLoading = null, fdb = null;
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
  if (Array.isArray(d.fridge)) fridge = d.fridge.map(String);
  if (Array.isArray(d.pantry)) pantry = d.pantry.map(String);
  if (Array.isArray(d.cart)) cart = d.cart.map(c => ({n:String(c.n), r:String(c.r || ''), d:!!c.d}));
  for (const k of FAM_KEYS) try{ localStorage.setItem('fr_'+k, JSON.stringify({fridge, pantry, cart}[k])); }catch(e){}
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
    if (mode === 'create') await timeout(FB.setDoc(ref, {fridge, pantry, cart, at: Date.now()}));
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
    const up = {at: Date.now()};
    for (const key of famDirty) up[key] = {fridge, pantry, cart}[key];
    famDirty = new Set();
    try{ await FB.updateDoc(famRef, up); setSaved(`가족과 동기화됨 ${hhmm()}`); }
    catch(e){ famState = 'error'; famErr = famMsg(e); renderFam(); }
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
  $('famSub').textContent = famState === 'on' ? '냉장고·양념·장보기 목록이 실시간으로 같이 바뀌어요' : famState === 'error' ? famErr : '배우자와 냉장고·장보기 목록을 실시간으로 공유해요';
  if (famOpen) openFam();
}
let famOpen = false;
function openFam(){
  famOpen = true; openId = null;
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
  renderFridge(); renderWeather(); renderCart();
  if ($('sInput').value) doSearch($('sInput').value, false);
  if (openId){ const r = R.find(x => x.id === openId); if (r) openRecipe(r); }
}
const TABS = ['fridge','weather','search','cart'];
function route(){
  const t = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'fridge';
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
  const t = e.target.closest('[data-del],[data-q],[data-p],[data-id],[data-c],[data-close],[data-cx]');
  if (!t) return;
  if (t.dataset.del != null){ fridge.splice(+t.dataset.del, 1); store.set('fridge', fridge); renderAll(); }
  else if (t.dataset.q){ addFridge(t.dataset.q); }
  else if (t.dataset.p){
    const n = t.dataset.p; pantry = pantry.includes(n) ? pantry.filter(x => x !== n) : pantry.concat(n);
    store.set('pantry', pantry); renderAll();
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
  for (const b of bought) if (!fridge.some(f => norm(f) === norm(b.n))) fridge.push(b.n);
  cart = cart.filter(c => !c.d);
  store.set('fridge', fridge); store.set('cart', cart); renderAll();
  toast(`${bought.length}가지를 냉장고에 넣었어요`);
});
$('cClear').addEventListener('click', () => { if (!cart.length) return; cart = []; store.set('cart', cart); renderCart(); toast('장보기 목록을 비웠어요'); });
$('wxRe').addEventListener('click', () => loadWeather(true));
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
$('famBtn').addEventListener('click', openFam);
renderFam();
if (house) famConnect(house, 'resume');
}
