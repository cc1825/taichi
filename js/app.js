/* ═══════════════════════════════════════════════════════════════
   태극권 연습 — 연습 · 녹화 · 동작 가이드 · 편집 스튜디오
   ═══════════════════════════════════════════════════════════════ */
(() => {
'use strict';

const $ = id => document.getElementById(id);
const D = window.TAICHI_DATA || { principles:{items:[]}, forms:[], fan:[], breath:{boxes:[],list:[]} };
const LANG = window.TAICHI_LANG === 'zh' ? 'zh' : 'ko';
const ASSET_BASE = window.TAICHI_ASSET_BASE || '';
const L = (ko, zh) => (LANG === 'zh' ? zh : ko);

/* ───────────── 작은 유틸 ───────────── */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pad2 = n => String(n).padStart(2, '0');
function fmtClock(sec) {
  sec = Math.max(0, sec || 0);
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${pad2(s)}`;
}
function fmtFine(sec) {
  sec = Math.max(0, sec || 0);
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  const d = Math.floor((sec - Math.floor(sec)) * 10);
  return `${m}:${pad2(s)}.${d}`;
}
function todayStamp() {
  const n = new Date();
  return `${n.getFullYear()}${pad2(n.getMonth() + 1)}${pad2(n.getDate())}`;
}
let toastTimer = 0;
function toast(msg, ms = 2800) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
function waitEvent(el, evt, timeout = 5000) {
  return new Promise((res, rej) => {
    let done = false;
    const on = e => { if (done) return; done = true; clearTimeout(timer); el.removeEventListener(evt, on); res(e); };
    const timer = setTimeout(() => { if (done) return; done = true; el.removeEventListener(evt, on); rej(new Error('timeout ' + evt)); }, timeout);
    el.addEventListener(evt, on);
  });
}
function waitSeek(video, timeout = 2500) {
  return new Promise(res => {
    let done = false;
    const finish = v => { if (done) return; done = true; video.removeEventListener('seeked', finish); res(v); };
    const on = () => finish(true);
    video.addEventListener('seeked', on);
    setTimeout(() => { if (!done && !video.seeking && video.readyState >= 1) finish(true); }, 80);
    setTimeout(() => finish(false), timeout);
  });
}
function roundRectPath(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/* ───────────── 코덱 자동 선택 ───────────── */const MIME_CANDIDATES = [
  ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'],
  ['video/mp4;codecs=avc1.4D401F,mp4a.40.2', 'mp4'],
  ['video/mp4;codecs=avc1,mp4a.40.2', 'mp4'],
  ['video/mp4;codecs=avc3.42E01E,mp4a.40.2', 'mp4'],
  ['video/webm;codecs=vp9,opus', 'webm'],
  ['video/webm;codecs=vp8,opus', 'webm'],
  ['video/webm', 'webm']
];
function pickRecorderMime() {
  if (!window.MediaRecorder) return { mime: '', ext: 'webm' };
  for (const [m, ext] of MIME_CANDIDATES) {
    try { if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext }; } catch (e) { /* skip */ }
  }
  return { mime: '', ext: 'webm' };
}
function extFromMime(m) {
  if (!m) return '';
  if (m.includes('mp4')) return 'mp4';
  if (m.includes('webm')) return 'webm';
  return '';
}

/* ───────────── 유튜브 · 비리비리 링크 파싱 ───────────── */
function parseYouTubeId(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  try {
    const u = new URL(s);
    const v = u.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
  } catch (e) { /* not url */ }
  return null;
}

function parseBilibili(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const BV = 'BV[0-9A-Za-z]{10}';
  const bare = s.match(new RegExp('^(' + BV + ')$'));
  if (bare) return { bvid: bare[1], page: 1 };
  if (/(?:^|\/\/)(?:b23\.tv|bili2233\.cn)\//i.test(s)) return { short: true };
  let u = null;
  try { u = new URL(s.startsWith('//') ? 'https:' + s : s); } catch (e) { /* not url */ }
  if (u) {
    const host = u.hostname.toLowerCase();
    if (/(^|\.)(b23\.tv|bili2233\.cn)$/.test(host)) return { short: true };
    if (/(^|\.)bilibili\.com$/.test(host)) {
      const qb = u.searchParams.get('bvid');
      const m = u.pathname.match(new RegExp('\\/video\\/(' + BV + ')'));
      const bvid = (qb && new RegExp('^' + BV + '$').test(qb)) ? qb : (m ? m[1] : null);
      if (bvid) {
        let page = parseInt(u.searchParams.get('page') || u.searchParams.get('p') || '1', 10);
        if (!(page >= 1)) page = 1;
        return { bvid, page };
      }
    }
  }
  // 프로토콜 없이 붙여넣은 bilibili 주소도 받아 준다.
  if (/bilibili\.com/i.test(s)) {
    const rawB = s.match(new RegExp('[?&]bvid=(' + BV + ')'));
    const rawM = s.match(new RegExp('\\/video\\/(' + BV + ')'));
    const bvid = rawB ? rawB[1] : (rawM ? rawM[1] : null);
    if (bvid) {
      const pm = s.match(/[?&](?:p|page)=(\d+)/);
      let page = pm ? parseInt(pm[1], 10) : 1;
      if (!(page >= 1)) page = 1;
      return { bvid, page };
    }
  }
  return null;
}

/* ═══════════════════════════════════════════════════════════════
   상태
   ═══════════════════════════════════════════════════════════════ */
const PRESETS = {
  '24': { cn: '二十四式', full: L('양식 24식 · 简化二十四式太极拳', '二十四式 · 简化二十四式太极拳'), short: L('양식 24식', '24式太极拳'), url: ASSET_BASE + 'videos/taichi_24.mp4' },
  'fan': { cn: '太极扇', full: L('태극선(부채) · 太极扇', '太极扇 · 太极功夫扇'), short: L('태극선(부채)', '太极扇'), url: ASSET_BASE + 'videos/taichi_fan.mp4' }
};

const P = {
  preset: '24', type: 'preset', url: PRESETS['24'].url, name: PRESETS['24'].short, full: PRESETS['24'].full, cn: PRESETS['24'].cn,
  demoUrl: PRESETS['24'].url, demoLabel: PRESETS['24'].full, demoCn: PRESETS['24'].cn,
  speed: 1, mirror: false, split: 'stack', swap: false, recMode: 'split', recRatio: 'auto',
  ab: { a: null, b: null, on: false },
  countdown: true, demoAudible: true, micOn: false,
  yt: { id: null, player: null, ready: false, time: 0, duration: 0, state: -1 },
  bili: { bvid: null, page: 1 },
  cam: {
    stream: null, on: false, facing: 'user',
    // lensPref 'max' = 렌즈가 허용하는 최대 광각(후면 초광각 0.5× 우선), 'wide' = 일반 광각(1×)
    lensPref: 'max', lensKind: 'wide', lensLabel: '',
    zoom: null, zoomMin: null, zoomMax: null, hasZoom: false, canUltra: null
  },
  track: {
    on: false, cx: 0.5, cy: 0.46, rawX: 0.5, rawY: 0.46, conf: 0, lowFrames: 0,
    canvas: null, ctx: null, prev: null, bg: null, bgReady: false, tone: null, last: 0, rafId: 0
  },
  audio: { ctx: null, dest: null, demoGain: null, micGain: null, demoSrc: null, micSrc: null, micStream: null },
  rec: { active: false, recorder: null, chunks: [], canvas: null, drawId: 0, timer: 0, startTs: 0, mime: '', ext: '', mode: 'split', ratio: 'auto', trackOn: false, W: 0, H: 0, sourceSnapshot: null },
  recordings: []
};

const E = {
  loaded: false, blob: null, url: null, name: '', ext: '', mime: '', isRecorded: false, knownDuration: 0,
  duration: 0, width: 720, height: 1280, trimStart: 0, trimEnd: 0,
  speed: 1, flip: false,
  playhead: 0, playing: false, rafId: 0, loopSeeking: false, loopTimer: 0,
  audioMode: 'rec', baseVolume: 1, musicVolume: 0.8,
  music: { name: '', duration: 0, offset: 0, arrayBuffer: null, peaks: null, loaded: false, url: '' },
  demoUrl: null, demoLabel: '',
  exporting: false, exportCancel: false, exportFinish: null, exportRecorder: null,
  lastExport: null, resultUrl: ''
};

/* ═══════════════════════════════════════════════════════════════
   탭 전환
   ═══════════════════════════════════════════════════════════════ */
const VIEWS = { practice: 'viewPractice', guide: 'viewGuide', editor: 'viewEditor' };
const TABS = { practice: 'tabPractice', guide: 'tabGuide', editor: 'tabEditor' };
let currentTab = 'practice';

function showTab(tab) {
  if (!VIEWS[tab]) return;
  if (P.rec.active && tab !== 'practice') {
    toast(L('녹화 중에는 화면을 옮길 수 없어요. 녹화를 먼저 종료해 주세요.', '录制中无法切换画面，请先结束录制。'));
    return;
  }
  if (tab === currentTab) return;
  // 떠나기 전 정리
  if (currentTab === 'practice') {
    if (!P.rec.active) demoPause();
  }
  if (currentTab === 'editor') edPause();
  currentTab = tab;
  document.body.dataset.tab = tab === 'editor' ? 'editor' : (tab === 'guide' ? 'guide' : 'practice');
  Object.keys(VIEWS).forEach(k => {
    const v = $(VIEWS[k]);
    const on = k === tab;
    v.hidden = !on;
    v.classList.toggle('is-active', on);
    const t = $(TABS[k]);
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (tab === 'editor' && E.loaded) {
    requestAnimationFrame(() => {
      renderRuler();
      updateTimelineUI();
      updateEditorTimeUI();
      drawMusicWave();
      updateTimelinePlayhead();
    });
  }
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ═══════════════════════════════════════════════════════════════
   연습 화면 — 시범 소스
   ═══════════════════════════════════════════════════════════════ */
const demoVideo = () => $('demoVideo');
const selfVideo = () => $('selfVideo');

function setDemoPlaceholder(msg, isError) {
  const ph = $('demoPlaceholder');
  ph.hidden = false;
  ph.classList.toggle('is-error', !!isError);
  const p = ph.querySelector('p');
  if (p && msg) p.textContent = msg;
}

function loadLocalSource(opts) {
  destroyYt();
  P.type = opts.type;
  P.url = opts.url;
  P.name = opts.name;
  P.full = opts.full;
  P.cn = opts.cn;
  P.demoUrl = opts.url;
  P.demoLabel = opts.full;
  P.demoCn = opts.cn;
  if (opts.preset) P.preset = opts.preset;
  closeLinkRow();
  $('ytHolder').hidden = true;
  const v = demoVideo();
  v.hidden = false;
  resetAb();
  setDemoPlaceholder(L('시범 영상을 준비하고 있어요…', '正在准备示范视频…'));
  v.pause();
  v.src = opts.url;
  v.load();
  v.playbackRate = P.speed;
  applyDemoMirror();
  updateSourceUI();
  updateDemoProgress(0);
  updatePlayUI();
  if (P.audio.demoGain) P.audio.demoGain.gain.value = P.demoAudible ? 1 : 0;
}

function selectPreset(key) {
  if (!PRESETS[key]) return;
  const p = PRESETS[key];
  P.preset = key;
  loadLocalSource({ type: 'preset', preset: key, url: p.url, name: p.short, full: p.full, cn: p.cn });
}

function closeLinkRow() {
  const row = $('ytRow');
  if (row) row.hidden = true;
  const btn = $('btnYtToggle');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function destroyYt() {
  if (P.yt.player) {
    try { P.yt.player.destroy(); } catch (e) { /* ignore */ }
  }
  P.yt = { id: null, player: null, ready: false, time: 0, duration: 0, state: -1 };
  P.bili = { bvid: null, page: 1 };
  const holder = $('ytHolder');
  holder.hidden = true;
  holder.innerHTML = '<div id="ytPlayer"></div>';
}

function mountBiliFrame() {
  if (!P.bili.bvid) return;
  const holder = $('ytHolder');
  holder.hidden = false;
  const src = `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(P.bili.bvid)}&page=${P.bili.page}&autoplay=0`;
  holder.innerHTML = `<div id="ytPlayer"><iframe src="${src}" title="Bilibili" allowfullscreen="true" scrolling="no" frameborder="0" allow="autoplay; fullscreen; picture-in-picture"></iframe></div>`;
  const frame = holder.querySelector('iframe');
  if (frame) {
    frame.addEventListener('load', () => {
      if (P.type === 'bilibili') {
        $('demoPlaceholder').hidden = true;
        $('demoPlaceholder').classList.remove('is-error');
      }
    });
    frame.addEventListener('error', () => {
      if (P.type === 'bilibili') setDemoPlaceholder(L('비리비리 플레이어를 불러오지 못했어요. 네트워크 연결을 확인해 주세요.', '无法加载哔哩哔哩播放器，请检查网络连接。'), true);
    });
  }
}

function loadBilibili(info) {
  destroyYt();
  P.type = 'bilibili';
  P.bili = { bvid: info.bvid, page: info.page || 1 };
  P.demoUrl = null;
  P.demoLabel = 'Bilibili · ' + info.bvid + (P.bili.page > 1 ? ' P' + P.bili.page : '');
  P.demoCn = 'B站';
  P.name = 'Bilibili';
  P.full = L('비리비리 영상 · ', '哔哩哔哩视频 · ') + info.bvid + (P.bili.page > 1 ? ' · P' + P.bili.page : '');
  P.cn = 'B站';
  const v = demoVideo();
  v.pause();
  v.removeAttribute('src');
  v.load();
  v.hidden = true;
  setDemoPlaceholder(L('비리비리 플레이어를 불러오고 있어요…', '正在加载哔哩哔哩播放器…'));
  mountBiliFrame();
  resetAb();
  updateSourceUI();
  applyDemoMirror();
  updateDemoProgress(0);
  updatePlayUI();
}

let ytApiPromise = null;
function loadYtApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => reject(new Error('YouTube API 로드 실패'));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error('YouTube API 시간 초과')), 12000);
  }).catch(err => { ytApiPromise = null; throw err; });
  return ytApiPromise;
}

async function loadYouTube(id) {
  P.type = 'youtube';
  P.yt.id = id;
  P.yt.ready = false; P.yt.state = -1; P.yt.time = 0; P.yt.duration = 0;
  P.demoUrl = null; P.demoLabel = 'YouTube · ' + id; P.demoCn = 'YouTube';
  P.name = 'YouTube'; P.full = L('유튜브 영상 · ', 'YouTube 视频 · ') + id; P.cn = 'YouTube';
  const v = demoVideo();
  v.pause();
  v.removeAttribute('src');
  v.load();
  v.hidden = true;
  $('ytHolder').hidden = false;
  $('ytHolder').innerHTML = '<div id="ytPlayer"></div>';
  setDemoPlaceholder(L('유튜브 플레이어를 불러오고 있어요…', '正在加载 YouTube 播放器…'));
  resetAb();
  updateSourceUI();
  updateDemoProgress(0);
  updatePlayUI();
  try {
    await loadYtApi();
  } catch (e) {
    setDemoPlaceholder(L('유튜브 플레이어를 불러오지 못했어요. 네트워크 연결을 확인해 주세요.', '无法加载 YouTube 播放器，请检查网络连接。'), true);
    return;
  }
  if (P.type !== 'youtube' || P.yt.id !== id) return; // 그 사이 다른 소스로 바뀜
  const origin = (location.origin && location.origin !== 'null') ? location.origin : undefined;
  try {
    P.yt.player = new window.YT.Player('ytPlayer', {
      width: '100%', height: '100%', videoId: id,
      playerVars: { autoplay: 0, playsinline: 1, rel: 0, modestbranding: 1, controls: 1, fs: 0, enablejsapi: 1, origin },
      events: {
        onReady: () => {
          P.yt.ready = true;
          $('demoPlaceholder').hidden = true;
          $('demoPlaceholder').classList.remove('is-error');
          try { P.yt.duration = P.yt.player.getDuration() || 0; } catch (e) { /* ignore */ }
          applyDemoMirror();
          updatePlayUI();
        },
        onStateChange: ev => {
          P.yt.state = ev.data;
          if (window.YT && ev.data === window.YT.PlayerState.PLAYING) {
            try { P.yt.duration = P.yt.player.getDuration() || P.yt.duration; } catch (e) { /* ignore */ }
          }
          updatePlayUI();
        },
        onError: () => {
          setDemoPlaceholder(L('이 유튜브 영상은 재생할 수 없어요. 임베드가 허용된 영상인지 확인하거나 다른 링크를 넣어 보세요.', '该 YouTube 视频无法播放。请确认视频允许嵌入，或换一个链接。'), true);
        }
      }
    });
  } catch (e) {
    setDemoPlaceholder(L('유튜브 플레이어를 시작하지 못했어요.', '无法启动 YouTube 播放器。'), true);
  }
}

/* 유튜브 시간 폴링 (전역 250ms) */
let ytPollLastPlaying = null;
setInterval(() => {
  if (P.type !== 'youtube' || !P.yt.ready || !P.yt.player) return;
  try {
    const t = P.yt.player.getCurrentTime() || 0;
    const dur = P.yt.player.getDuration() || P.yt.duration;
    const st = P.yt.player.getPlayerState();
    P.yt.time = t; P.yt.duration = dur; P.yt.state = st;
    updateDemoProgress(t);
    checkAbLoop(t);
    if (ytPollLastPlaying !== (st === 1)) { ytPollLastPlaying = st === 1; updatePlayUI(); }
  } catch (e) { /* player not ready */ }
}, 250);

/* ── 소스 UI ── */
function updateSourceUI() {
  const embed = isEmbedMode();
  $('preset24').classList.toggle('is-active', P.type === 'preset' && P.preset === '24');
  $('presetFan').classList.toggle('is-active', P.type === 'preset' && P.preset === 'fan');
  $('btnOwnVideo').classList.toggle('is-active', P.type === 'custom');
  $('btnYtToggle').classList.toggle('is-active', embed);
  $('ytNotice').hidden = P.type !== 'youtube';
  $('biliNotice').hidden = P.type !== 'bilibili';
  $('customNotice').hidden = P.type !== 'custom';
  $('demoTagCn').textContent = P.cn;
  document.body.classList.toggle('is-bili', P.type === 'bilibili');
  applyRecModeUI();
  $('btnYtToggle').setAttribute('aria-expanded', $('ytRow').hidden ? 'false' : 'true');
}

function effectiveRecMode() {
  return (isEmbedMode() || P.recMode !== 'split') ? 'self' : 'split';
}

/* ── 녹화 비율(가로 16:9 · 세로 9:16 · 자동) ── */
const REC_RATIOS = ['16:9', '9:16', 'auto'];

function computeRecSize(recMode) {
  if (recMode === 'split') {
    let side;
    if (P.recRatio === '16:9') side = true;
    else if (P.recRatio === '9:16') side = false;
    else side = P.split === 'side';
    return side ? { W: 1280, H: 720 } : { W: 720, H: 1280 };
  }
  if (P.recRatio === '16:9') return { W: 1280, H: 720 };
  if (P.recRatio === '9:16') return { W: 720, H: 1280 };
  // 자동: 카메라 영상 비율 그대로(긴 변 1280, 짝수 픽셀)
  const sv = selfVideo();
  const sw = sv.videoWidth || 0, sh = sv.videoHeight || 0;
  if (sw && sh) {
    const sc = 1280 / Math.max(sw, sh);
    return {
      W: Math.max(2, Math.round(sw * sc / 2) * 2),
      H: Math.max(2, Math.round(sh * sc / 2) * 2)
    };
  }
  return { W: 720, H: 1280 };
}

function applyRecRatioUI() {
  const seg = $('recRatioSeg');
  if (!seg) return;
  seg.querySelectorAll('button[data-ratio]').forEach(b => {
    const on = b.dataset.ratio === P.recRatio;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function savePrefs() {
  try {
    localStorage.setItem('taichi.recRatio', P.recRatio);
    localStorage.setItem('taichi.trackOn', P.track.on ? '1' : '0');
    localStorage.setItem('taichi.lensPref', P.cam.lensPref);
  } catch (e) { /* ignore */ }
}

function loadPrefs() {
  try {
    const r = localStorage.getItem('taichi.recRatio');
    if (r && REC_RATIOS.includes(r)) P.recRatio = r;
    const t = localStorage.getItem('taichi.trackOn');
    if (t === '1') P.track.on = true;
    const lp = localStorage.getItem('taichi.lensPref');
    if (lp === 'max' || lp === 'wide') P.cam.lensPref = lp;
  } catch (e) { /* ignore */ }
}

/* 녹화에 쓰이는 '내 모습' 패널의 가로세로 비율(내 모습만=self, 2분할=분할된 반쪽). */
function selfPanelAspect() {
  const eff = effectiveRecMode();
  const sz = computeRecSize(eff === 'self' ? 'self' : 'split');
  if (eff === 'self') return sz.W / sz.H;
  return P.split === 'stack' ? sz.W / (sz.H / 2) : (sz.W / 2) / sz.H;
}

/* 세로로 선 카메라로 가로 비율(16:9 등)을 녹화하는 경우 → 가로 거치·후면 초광각 안내 */
function recLandscapeHint() {
  const v = selfVideo();
  const vw = v.videoWidth || 0, vh = v.videoHeight || 0;
  if (!vw || !vh) return false;
  return vh > vw && selfPanelAspect() > 1.02;
}

function applyRecModeUI() {
  const eff = effectiveRecMode();
  $('recModeSeg').querySelectorAll('button[data-recmode]').forEach(b => {
    const on = b.dataset.recmode === eff;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.disabled = b.dataset.recmode === 'split' && isEmbedMode();
  });
  const hint = $('recHint');
  if (P.type === 'youtube') {
    hint.textContent = L('유튜브 모드예요. 녹화에는 내 카메라 화면만 담기고, 소리는 마이크를 켜서 수음하거나 편집기에서 음악을 입혀 주세요.', 'YouTube 模式下，录制时只会录下你的摄像头画面。声音请开麦克风收音，或在剪辑器中添加音乐。');
    return;
  }
  if (P.type === 'bilibili') {
    hint.textContent = L('비리비리 모드예요. 재생·배속·구간 반복은 플레이어 안에서 조작하고, 녹화에는 내 카메라 화면만 담겨요. 소리는 마이크를 켜서 수음하거나 편집기에서 음악을 입혀 주세요.', 'B站 模式下，播放、倍速和循环请在播放器内操作，录制时只会录下你的摄像头画面。声音请开麦克风收音，或在剪辑器中添加音乐。');
    return;
  }
  const ratioTxt = P.recRatio === '16:9' ? L('가로 16:9', '横屏 16:9') : P.recRatio === '9:16' ? L('세로 9:16', '竖屏 9:16') : '';
  let s;
  if (eff === 'self') {
    s = ratioTxt
      ? L(`녹화 버튼을 누르면 3·2·1 뒤 시범 영상이 재생되며, 녹화 영상에는 내 모습만 ${ratioTxt} 비율로 담기고 시범 소리도 함께 담겨요.`,
          `按下录制后经过 3·2·1，示范视频开始播放；录制画面只包含你的身影，以${ratioTxt}比例保存，示范声音也会一起录入。`)
      : L('녹화 버튼을 누르면 3·2·1 뒤 시범 영상이 재생되며, 녹화 영상에는 내 모습만 담기고 시범 소리도 함께 담겨요.', '按下录制后经过 3·2·1，示范视频开始播放；录制画面只包含你的身影，示范声音也会一起录入。');
  } else if (ratioTxt) {
    const lay = P.recRatio === '16:9' ? L('좌우 2분할', '左右分屏') : L('상하 2분할', '上下分屏');
    s = P.type === 'custom'
      ? L(`녹화 버튼을 누르면 3·2·1 뒤 내 영상과 내 모습이 ${ratioTxt} ${lay}로 담기고, 영상 소리까지 함께 담겨요.`,
          `按下录制后经过 3·2·1，我的视频和你的身影会以${ratioTxt}${lay}一起录入，视频声音也会一起录下。`)
      : L(`녹화 버튼을 누르면 3·2·1 뒤 시범 영상과 내 모습이 ${ratioTxt} ${lay}로 담기고, 시범 소리까지 함께 담겨요.`,
          `按下录制后经过 3·2·1，示范视频和你的身影会以${ratioTxt}${lay}一起录入，示范声音也会一起录下。`);
  } else if (P.type === 'custom') {
    s = L('녹화 버튼을 누르면 3·2·1 뒤 내 영상과 내 모습이 2분할로 담기고, 영상 소리까지 함께 담겨요.', '按下录制后经过 3·2·1，我的视频和你的身影会以分屏一起录入，视频声音也会一起录下。');
  } else {
    s = L('녹화 버튼을 누르면 3·2·1 뒤 시범 영상과 내 모습이 2분할로 담기고, 시범 소리까지 함께 담겨요.', '按下录制后经过 3·2·1，示范视频和你的身影会以分屏一起录入，示范声音也会一起录下。');
  }
  if (P.track.on) s += L(' 🎯 자동 트래킹을 켜면 초광각으로 넓게 찍은 카메라 화면 안에서 녹화 창이 내 움직임을 따라 움직이며 화면을 꽉 채워요.', ' 🎯 开启自动跟踪后，录制窗口会在超广角宽幅画面中跟着你的移动而移动，并把画面铺满。');
  else s += L(' 📐 초광각으로 넓게 찍고, 녹화 비율에 맞는 작은 창만 담아 화면을 꽉 채워요(어두운 여백 없음).', ' 📐 用超广角宽幅取景，只截取符合录制比例的小窗口并铺满画面(无暗色边)。');
  if (recLandscapeHint()) s += L(' 📱 가로 16:9는 폰을 가로로 거치하거나 후면 초광각으로 넓게 잡으면 전신이 덜 잘려요.', ' 📱 录制横屏 16:9 时把手机横放，或用后置超广角取景，全身更不容易被裁掉。');
  hint.textContent = s;
}

function applyDemoMirror() {
  demoVideo().classList.toggle('mirrored', P.mirror);
  $('ytHolder').classList.toggle('mirrored', P.mirror);
  $('demoMirrorTag').hidden = !P.mirror;
  $('btnDemoMirror').setAttribute('aria-pressed', P.mirror ? 'true' : 'false');
}

/* ── 재생 제어 ── */
function isYtMode() { return P.type === 'youtube'; }
function isBiliMode() { return P.type === 'bilibili'; }
function isEmbedMode() { return isYtMode() || isBiliMode(); }
function demoDuration() {
  if (isYtMode()) return P.yt.duration || 0;
  const d = demoVideo().duration;
  return isFinite(d) && d > 0 ? d : 0;
}
function demoCurrentTime() {
  if (isYtMode()) return P.yt.time || 0;
  return demoVideo().currentTime || 0;
}
function demoIsPlaying() {
  if (isYtMode()) return P.yt.state === 1;
  const v = demoVideo();
  return !v.paused && !v.ended;
}

function ensureAudio() {
  if (P.audio.ctx) {
    if (P.audio.ctx.state === 'suspended') P.audio.ctx.resume().catch(() => {});
    return P.audio;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    const ctx = new AC();
    const dest = ctx.createMediaStreamDestination();
    const demoGain = ctx.createGain();
    demoGain.gain.value = P.demoAudible ? 1 : 0;
    demoGain.connect(dest);
    demoGain.connect(ctx.destination);
    const micGain = ctx.createGain();
    micGain.gain.value = 1;
    micGain.connect(dest);
    let demoSrc = null;
    try {
      demoSrc = ctx.createMediaElementSource(demoVideo());
      demoSrc.connect(demoGain);
      demoVideo().muted = false;
    } catch (e) {
      console.warn('MediaElementSource unavailable — fallback to element audio');
    }
    P.audio = { ctx, dest, demoGain, micGain, demoSrc, micSrc: null, micStream: null };
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch (e) {
    console.warn('AudioContext 초기화 실패', e);
    return null;
  }
  return P.audio;
}

function beep(freq, dur = 0.12, gainVal = 0.16) {
  const a = P.audio;
  if (!a || !a.ctx || a.ctx.state !== 'running') return;
  try {
    const o = a.ctx.createOscillator();
    const g = a.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, a.ctx.currentTime);
    g.gain.linearRampToValueAtTime(gainVal, a.ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, a.ctx.currentTime + dur);
    o.connect(g); g.connect(a.ctx.destination);
    o.start(); o.stop(a.ctx.currentTime + dur + 0.02);
  } catch (e) { /* ignore */ }
}

let playUiCache = null;
function updatePlayUI() {
  const playing = demoIsPlaying();
  if (playUiCache === playing) return;
  playUiCache = playing;
  const btn = $('btnPlay');
  if (!btn) return;
  btn.innerHTML = `<svg class="ic"><use href="#i-${playing ? 'pause' : 'play'}"/></svg><span id="btnPlayLabel">${playing ? L('일시정지', '暂停') : L('연습 시작', '开始练习')}</span>`;
}

async function toggleDemoPlay(force) {
  ensureAudio();
  if (isBiliMode()) {
    toast(L('비리비리 영상은 플레이어 안의 버튼으로 재생해 주세요.', '请在哔哩哔哩播放器内点击播放。'));
    return;
  }
  if (isYtMode()) {
    if (!P.yt.player || !P.yt.ready) { toast(L('유튜브 플레이어를 준비하고 있어요. 잠시 후 다시 눌러 주세요.', 'YouTube 播放器正在准备中，请稍后再按一次。')); return; }
    const want = force !== undefined ? force : !(P.yt.state === 1);
    try { want ? P.yt.player.playVideo() : P.yt.player.pauseVideo(); } catch (e) { /* ignore */ }
  } else {
    const v = demoVideo();
    const want = force !== undefined ? force : v.paused;
    if (want) {
      const dur = demoDuration();
      if (v.ended || (dur && v.currentTime >= dur - 0.08)) v.currentTime = 0;
      try { await v.play(); } catch (e) { toast(L('재생을 시작할 수 없어요. 한 번 더 눌러 주세요.', '无法开始播放，请再按一次。')); }
    } else {
      v.pause();
    }
  }
  playUiCache = null;
  updatePlayUI();
}

function demoPause() {
  if (isBiliMode()) {
    // B站 iframe은 외부에서 재생을 멈출 수 없어, 플레이어를 다시 불러와 초기 상태로 돌린다.
    if (P.bili.bvid) mountBiliFrame();
    playUiCache = null;
    updatePlayUI();
    return;
  }
  if (isYtMode()) {
    try { if (P.yt.player && P.yt.ready) P.yt.player.pauseVideo(); } catch (e) { /* ignore */ }
  } else {
    try { demoVideo().pause(); } catch (e) { /* ignore */ }
  }
  playUiCache = null;
  updatePlayUI();
}

function seekDemo(t) {
  const dur = demoDuration();
  t = clamp(t, 0, dur || 0);
  if (isYtMode()) {
    P.yt.time = t;
    try { P.yt.player && P.yt.ready && P.yt.player.seekTo(t, true); } catch (e) { /* ignore */ }
  } else {
    try { demoVideo().currentTime = t; } catch (e) { /* ignore */ }
  }
  updateDemoProgress(t);
}

function setDemoSpeed(speed) {
  P.speed = speed;
  demoVideo().playbackRate = speed;
  if (isYtMode() && P.yt.ready) { try { P.yt.player.setPlaybackRate(speed); } catch (e) { /* ignore */ } }
  $('speedSeg').querySelectorAll('button').forEach(b => b.classList.toggle('is-active', parseFloat(b.dataset.speed) === speed));
}

/* ── 진행 바 · A-B 반복 ── */
function updateDemoProgress(t) {
  const dur = demoDuration();
  const pct = dur ? clamp(t / dur * 100, 0, 100) : 0;
  const seek = $('demoSeek');
  if (seek) {
    seek.value = String(pct);
    seek.style.setProperty('--p', pct.toFixed(2) + '%');
  }
  const dt = $('demoTime');
  if (dt) dt.textContent = `${fmtClock(t)} / ${fmtClock(dur)}`;
  updateAbMarkers();
}

function updateAbMarkers() {
  const dur = demoDuration();
  const { a, b } = P.ab;
  const mka = $('abMarkA'), mkb = $('abMarkB'), zone = $('abZone');
  if (a != null && dur) { mka.hidden = false; mka.style.left = (a / dur * 100) + '%'; } else mka.hidden = true;
  if (b != null && dur) { mkb.hidden = false; mkb.style.left = (b / dur * 100) + '%'; } else mkb.hidden = true;
  if (a != null && b != null && b > a && dur) {
    zone.hidden = false;
    zone.style.left = (a / dur * 100) + '%';
    zone.style.width = ((b - a) / dur * 100) + '%';
  } else zone.hidden = true;
  const info = $('abInfo');
  if (!info) return;
  if (a == null && b == null) info.textContent = L('A–B 반복 꺼짐', 'A–B 循环关闭');
  else if (P.ab.on) info.textContent = L(`A–B 반복 켜짐 · ${fmtFine(a)} → ${fmtFine(b)}`, `A–B 循环开启 · ${fmtFine(a)} → ${fmtFine(b)}`);
  else if (a != null && b != null) info.textContent = L(`A ${fmtFine(a)} → B ${fmtFine(b)} · 반복 대기`, `A ${fmtFine(a)} → B ${fmtFine(b)} · 等待循环`);
  else if (a != null) info.textContent = L(`A ${fmtFine(a)} 지정됨 · B 지점을 지정하세요`, `已设 A ${fmtFine(a)} · 请设定 B 点`);
  else info.textContent = L(`B ${fmtFine(b)} 지정됨 · A 지점을 지정하세요`, `已设 B ${fmtFine(b)} · 请设定 A 点`);
  const tg = $('btnAbToggle');
  tg.textContent = P.ab.on ? L('반복 켜짐', '循环开启') : L('반복 꺼짐', '循环关闭');
  tg.setAttribute('aria-pressed', P.ab.on ? 'true' : 'false');
}

let abRafId = 0;

function resetAb() {
  stopAbLoop();
  P.ab = { a: null, b: null, on: false, seeking: false, seekTimer: 0, resume: false };
  updateAbMarkers();
}

function setAbPoint(which) {
  const t = demoCurrentTime();
  const ab = P.ab;
  if (which === 'a') {
    ab.a = t;
    if (ab.b != null && ab.b <= t + 0.2) ab.b = null;
  } else {
    if (ab.a == null) { toast(L('B 지점보다 A 지점을 먼저 지정해 주세요.', '请先设定 A 点，再设定 B 点。')); return; }
    if (t <= ab.a + 0.2) { toast(L('B 지점은 A 지점보다 뒤에 지정해 주세요.', 'B 点请设定在 A 点之后。')); return; }
    ab.b = t;
  }
  if (ab.a != null && ab.b != null && ab.b > ab.a) {
    // A·B가 모두 지정되면 바로 구간 반복을 시작한다.
    ab.on = true;
    startAbLoop();
    if (which === 'b' && !isYtMode()) {
      const v = demoVideo();
      if (!v.paused && v.currentTime >= ab.b - 0.05) abReturnToA();
    }
    toast(L(`A–B 구간 반복을 켰어요 · ${fmtFine(ab.a)} → ${fmtFine(ab.b)}`, `已开启 A–B 区间循环 · ${fmtFine(ab.a)} → ${fmtFine(ab.b)}`));
  } else {
    ab.on = false;
    stopAbLoop();
  }
  updateAbMarkers();
  updateDemoProgress(t);
}

/* B 지점을 지나면 A로 되돌리기. 되감는 동안(timeupdate가 옛 시간을 보고하는 사이) 중복 호출되지 않게 막는다. */
function abReturnToA() {
  const ab = P.ab;
  if (ab.seeking || ab.a == null) return;
  const v = demoVideo();
  ab.seeking = true;
  ab.resume = !v.paused || v.ended;
  clearTimeout(ab.seekTimer);
  ab.seekTimer = setTimeout(() => { ab.seeking = false; }, 700);
  try { v.currentTime = ab.a; } catch (e) { ab.seeking = false; }
  updateDemoProgress(ab.a);
  // iOS Safari에서 되감기 뒤 멈추는 경우 이어 재생
  if (ab.resume && v.paused) v.play().catch(() => {});
}

function startAbLoop() {
  if (abRafId || isYtMode()) return;
  const step = () => {
    abRafId = 0;
    if (!P.ab.on) return;
    const v = demoVideo();
    if (!P.ab.seeking) {
      if (v.ended) abReturnToA();
      else if (!v.paused) checkAbLoop(v.currentTime);
    }
    if (P.ab.on) abRafId = requestAnimationFrame(step);
  };
  abRafId = requestAnimationFrame(step);
}

function stopAbLoop() {
  if (abRafId) { cancelAnimationFrame(abRafId); abRafId = 0; }
  if (P.ab) { P.ab.seeking = false; clearTimeout(P.ab.seekTimer); }
}

function checkAbLoop(t) {
  const { a, b, on } = P.ab;
  if (!on || a == null || b == null || !(b > a)) return;
  if (t < b - 0.05) return;
  if (isYtMode()) seekDemo(a);
  else abReturnToA();
}

/* ── 카메라 (최대 광각: 초광각 렌즈 우선 선택 + 최소 줌 배율) ── */
const CAM_PLACEHOLDER_HTML = L('전면 카메라를 켜면<br>거울처럼 내 모습을 보며 따라 할 수 있어요', '打开前置摄像头后，<br>就像照镜子一样看着自己跟练');
const CAM_ULTRA_RE = /ultra[\s_-]*wide|ultra[\s_-]*grande|超广角|超廣角|초광각|울트라\s*와이드|超広角/i;
const CAM_TELE_RE = /telephoto|tele\b|望远|望遠|망원|長焦|长焦|遠攝|远摄/i;
const CAM_FRONT_RE = /front|前置|전면|前面|フロント/i;
const CAM_BACK_RE = /back|rear|后置|後置|후면|背面|後|リア/i;

function zoomText(z) {
  if (!Number.isFinite(z)) return '';
  return (Math.round(z * 10) / 10) + '×';
}

function camDeviceFacing(label) {
  const s = String(label || '');
  if (CAM_FRONT_RE.test(s)) return 'user';
  if (CAM_BACK_RE.test(s)) return 'environment';
  return '';
}

async function listVideoInputs() {
  try {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return (all || []).filter(d => d && d.kind === 'videoinput');
  } catch (e) { return []; }
}

/* 지금 facing 방향에서 렌즈 선호(pref: 'max'=최대 광각/초광각 우선, 'wide'=일반 광각)에 맞는 카메라 기기를 고른다.
   없으면 null → 브라우저 기본(facingMode) 카메라로 안전하게 연다. */
function pickCameraDevice(devices, facing, pref) {
  const usable = (devices || []).filter(d => d && d.deviceId);
  if (!usable.length) return null;
  const isTele = d => CAM_TELE_RE.test(d.label || '');
  const isUltra = d => CAM_ULTRA_RE.test(d.label || '') && !isTele(d);
  const sameFacing = usable.filter(d => camDeviceFacing(d.label) === facing);
  const pool = sameFacing.length ? sameFacing : usable.filter(d => !camDeviceFacing(d.label));
  if (!pool.length) return null;
  const ultra = pool.find(isUltra) || null;
  const wide = pool.find(d => !isUltra(d) && !isTele(d) && /dual[\s_-]*wide|wide|triple|三摄|三鏡|双广角|双寬|デュアル|广角/i.test(d.label || ''))
            || pool.find(d => !isUltra(d) && !isTele(d)) || null;
  return pref === 'wide' ? wide : (ultra || null);
}

function camVideoConstraints(facing, deviceId) {
  const v = { width: { ideal: 1280 }, height: { ideal: 720 } };
  if (deviceId) v.deviceId = { exact: deviceId };
  else v.facingMode = { ideal: facing };
  return { video: v, audio: false };
}

async function openCameraWithFallback(facing, deviceId) {
  try {
    return await navigator.mediaDevices.getUserMedia(camVideoConstraints(facing, deviceId));
  } catch (e) {
    if (!deviceId) throw e;
    return null; // 지정한 렌즈를 열지 못하면 호출부에서 기본 카메라로 폴백
  }
}

/* 트랙의 줌 범위를 읽고 렌즈가 허용하는 가장 넓은 화각(최소 배율)으로 맞춘다.
   iOS Safari 17+는 다중 렌즈 후면 카메라에서 0.5×가 초광각, 1×가 일반 광각이다. */
async function tuneLens(track) {
  const info = { kind: 'wide', zoom: null, zoomMin: null, zoomMax: null, hasZoom: false, label: (track && track.label) || '' };
  try {
    const caps = (typeof track.getCapabilities === 'function' ? track.getCapabilities() : {}) || {};
    const z = caps.zoom;
    if (z && Number.isFinite(z.min) && Number.isFinite(z.max) && z.max > z.min) {
      info.hasZoom = true; info.zoomMin = z.min; info.zoomMax = z.max;
      let target = P.cam.lensPref === 'wide' ? Math.max(1, z.min) : z.min;
      target = clamp(target, z.min, z.max);
      const cur = (typeof track.getSettings === 'function' ? track.getSettings().zoom : undefined);
      if (cur == null || Math.abs(cur - target) > 1e-3) {
        try { await track.applyConstraints({ advanced: [{ zoom: target }] }); } catch (e) { /* 지원 안 하는 제약 → 기본 화각 그대로 */ }
      }
    }
    const s = (typeof track.getSettings === 'function' ? track.getSettings() : {}) || {};
    if (Number.isFinite(s.zoom)) info.zoom = s.zoom;
  } catch (e) { /* capabilities 미지원 브라우저 */ }
  const byLabel = CAM_ULTRA_RE.test(info.label) && !CAM_TELE_RE.test(info.label);
  const byZoom = info.hasZoom && info.zoomMin < 1 && info.zoom != null && info.zoom <= info.zoomMin + 1e-3;
  info.kind = (byLabel || byZoom) ? 'ultra' : 'wide';
  return info;
}

function lensText(kind, zoom) {
  if (kind === 'ultra') return (zoom != null && zoom < 1) ? L('초광각 ', '超广角 ') + zoomText(zoom) : L('초광각', '超广角');
  return zoom != null ? L('광각 ', '广角 ') + zoomText(zoom) : L('광각', '广角');
}

function isSelfMirror() { return P.cam.facing !== 'environment'; }

function updateCamFacingUI() {
  const rear = P.cam.facing === 'environment';
  $('panelSelf').classList.toggle('is-rear', rear);
  const b = $('btnCamFlip');
  if (b) {
    b.title = rear ? L('전면 카메라로 전환', '切换到前置摄像头') : L('후면 카메라로 전환', '切换到后置摄像头');
  }
  updateCamLensUI();
}

function updateCamLensUI() {
  const b = $('btnLens');
  const tag = $('camLensTag');
  const maxOn = P.cam.lensPref !== 'wide';
  if (b) {
    b.setAttribute('aria-pressed', maxOn ? 'true' : 'false');
    const lab = $('lensBtnLabel');
    if (lab) lab.textContent = maxOn ? L('초광각 우선', '超广角优先') : L('일반 광각', '普通广角');
    if (P.cam.canUltra === false) {
      b.disabled = true;
      b.title = L('이 카메라(전면 등)는 초광각 렌즈가 없어 기본 광각으로 촬영해요.', '此摄像头(如前置)没有超广角镜头，将使用普通广角拍摄。');
    } else {
      b.disabled = false;
      b.title = L('최대 광각(초광각 0.5×)과 일반 광각(1×) 렌즈를 전환해요.', '在最大广角(超广角 0.5×)与普通广角(1×)镜头之间切换。');
    }
  }
  if (tag) {
    tag.hidden = !(P.cam.on && P.cam.lensLabel);
    tag.textContent = P.cam.lensLabel || '';
  }
}

function syncCamUI() {
  $('selfPlaceholder').hidden = P.cam.on;
  $('camState').textContent = P.cam.on ? L('켜짐', '开启') : L('꺼짐', '关闭');
  $('camState').classList.toggle('on', P.cam.on);
  $('btnCamEnable2').disabled = false;
  $('btnCamEnable2').setAttribute('aria-pressed', P.cam.on ? 'true' : 'false');
  $('camBtnLabel').textContent = P.cam.on ? L('카메라 끄기', '关闭摄像头') : L('카메라 켜기', '打开摄像头');
  if (!P.cam.on) resetTrackState();
  updateCamFacingUI();
  updateCamLensUI();
  applyRecModeUI();
  updateTrackOverlay();
}

function stopCameraStream() {
  if (P.cam.stream) {
    P.cam.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { /* ignore */ } });
  }
  P.cam.stream = null;
  const v = selfVideo();
  try { v.pause(); } catch (e) { /* ignore */ }
  try { v.srcObject = null; } catch (e) { /* ignore */ }
  P.cam.on = false;
}

function disableCamera() {
  stopCameraStream();
  $('selfPlaceholder').querySelector('p').innerHTML = CAM_PLACEHOLDER_HTML;
  syncCamUI();
}

async function enableCamera(force) {
  if (P.cam.on && !force) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('selfPlaceholder').querySelector('p').innerHTML = L('이 브라우저에서는 카메라를 쓸 수 없어요.', '此浏览器无法使用摄像头。');
    syncCamUI();
    return false;
  }
  try {
    const facing = P.cam.facing;
    // 1) 권한이 이미 있으면 기기 이름이 보인다 → 선호 렌즈(후면 초광각 등)를 바로 지정해 연다.
    const devices = await listVideoInputs();
    const cand = pickCameraDevice(devices, facing, P.cam.lensPref);
    let stream = cand ? await openCameraWithFallback(facing, cand.deviceId) : null;
    if (!stream) {
      stream = await navigator.mediaDevices.getUserMedia(camVideoConstraints(facing, null));
      // 2) 첫 권한 허용 뒤에야 기기 목록에 이름이 붙는다. 기본 카메라로 열렸는데 더 넓은 렌즈 후보가 있으면 한 번 바꿔 연다.
      if (!cand) {
        const devs2 = await listVideoInputs();
        const cand2 = pickCameraDevice(devs2, facing, P.cam.lensPref);
        const t0 = stream.getVideoTracks()[0];
        const curId = (t0 && typeof t0.getSettings === 'function' && t0.getSettings().deviceId) || null;
        if (cand2 && cand2.deviceId && cand2.deviceId !== curId) {
          try { stream.getTracks().forEach(t => { try { t.stop(); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ }
          const s2 = await openCameraWithFallback(facing, cand2.deviceId);
          if (s2) stream = s2;
          else stream = await navigator.mediaDevices.getUserMedia(camVideoConstraints(facing, null));
        }
      }
    }
    P.cam.stream = stream;
    const v = selfVideo();
    v.srcObject = stream;
    try { await v.play(); } catch (e) { /* ignore */ }
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.addEventListener('ended', () => {
        if (P.cam.stream === stream) { P.cam.stream = null; P.cam.on = false; syncCamUI(); }
      });
      const lens = await tuneLens(track);
      P.cam.lensKind = lens.kind;
      P.cam.zoom = lens.zoom;
      P.cam.zoomMin = lens.zoomMin;
      P.cam.zoomMax = lens.zoomMax;
      P.cam.hasZoom = lens.hasZoom;
      P.cam.lensLabel = lensText(lens.kind, lens.zoom);
      // 이 방향에서 초광각을 고를 수 있는지: 초광각 렌즈가 있거나, 줌 최소 배율이 1× 미만이거나, 지금 초광각이면 된다.
      const devNow = await listVideoInputs();
      const hasUltraDev = !!pickCameraDevice(devNow, facing, 'max');
      P.cam.canUltra = !!(hasUltraDev || (lens.hasZoom && lens.zoomMin < 1) || lens.kind === 'ultra');
    }
    P.cam.on = true;
    resetTrackState();
    syncCamUI();
    if (P.track.on) startTrackLoop();
    return true;
  } catch (e) {
    P.cam.on = false;
    $('selfPlaceholder').querySelector('p').innerHTML = (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'))
      ? L('카메라 권한이 필요해요.<br>브라우저 주소창의 카메라 아이콘에서 허용해 주세요.', '需要摄像头权限。<br>请在浏览器地址栏的摄像头图标中设为允许。')
      : L('카메라를 켤 수 없어요.<br>다른 앱이 카메라를 쓰고 있지 않은지 확인해 주세요.', '无法打开摄像头。<br>请确认没有其他应用占用摄像头。');
    syncCamUI();
    return false;
  }
}

async function flipCamera() {
  if (P.rec.active) return;
  const prev = P.cam.facing;
  const next = prev === 'user' ? 'environment' : 'user';
  const wasOn = P.cam.on;
  P.cam.facing = next;
  updateCamFacingUI();
  resetTrackState();
  if (wasOn) { stopCameraStream(); syncCamUI(); }
  let ok = await enableCamera(true);
  if (ok) {
    const msg = next === 'environment'
      ? L('🔄 후면 카메라로 전환했어요.', '🔄 已切换到后置摄像头。')
      : L('🔄 전면 카메라로 전환했어요.', '🔄 已切换到前置摄像头。');
    toast(P.cam.lensKind === 'ultra' ? msg + L(' (초광각 렌즈)', '（超广角镜头）') : msg);
    return;
  }
  if (wasOn) {
    // 전환이 실패하면 원래 카메라로 되돌린다.
    P.cam.facing = prev;
    updateCamFacingUI();
    ok = await enableCamera(true);
    toast(L('이 기기에서는 카메라를 전환할 수 없어 원래 카메라로 되돌렸어요.', '此设备无法切换摄像头，已恢复原摄像头。'), 3200);
  } else {
    toast(L('카메라를 켜지 못했어요.', '未能打开摄像头。'));
  }
}

/* 최대 광각(초광각 우선) ↔ 일반 광각(1×) 전환 */
async function toggleLens() {
  if (P.rec.active) return;
  const prevPref = P.cam.lensPref;
  P.cam.lensPref = prevPref === 'max' ? 'wide' : 'max';
  savePrefs();
  updateCamLensUI();
  if (!P.cam.on) return;
  resetTrackState();
  stopCameraStream(); syncCamUI();
  const ok = await enableCamera(true);
  if (ok) {
    const ultra = P.cam.lensKind === 'ultra';
    if (P.cam.lensPref === 'max' && !ultra && P.cam.canUltra === false) {
      toast(L('이 카메라(전면 등)에는 초광각 렌즈가 없어 기본 광각으로 촬영해요.', '此摄像头(如前置)没有超广角镜头，将使用普通广角拍摄。'), 3200);
    } else if (ultra) {
      toast(L('⤢ 초광각 렌즈로 전환했어요.', '⤢ 已切换到超广角镜头。'));
    } else {
      toast(L('📷 일반 광각으로 전환했어요.', '📷 已切换到普通广角。'));
    }
    return;
  }
  // 다시 열지 못하면 원래 선호로 되돌려 복구한다.
  P.cam.lensPref = prevPref;
  savePrefs();
  updateCamLensUI();
  await enableCamera(true);
  toast(L('렌즈를 전환하지 못해 원래 설정으로 되돌렸어요.', '未能切换镜头，已恢复原设置。'), 3200);
}

/* ── 마이크 ── */
function syncMicUI() {
  const btn = $('btnMic');
  btn.setAttribute('aria-pressed', P.micOn ? 'true' : 'false');
  $('micLabel').textContent = P.micOn ? L('마이크 켜짐', '麦克风开启') : L('마이크 꺼짐', '麦克风关闭');
}

async function setMic(on) {
  if (on) {
    if (P.micOn) return true;
    const a = ensureAudio();
    if (!a || !a.dest) { toast(L('이 브라우저에서는 마이크 믹싱을 지원하지 않아요.', '此浏览器不支持麦克风混音。')); syncMicUI(); return false; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(L('마이크를 쓸 수 없는 환경이에요.', '当前环境无法使用麦克风。')); return false; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const src = a.ctx.createMediaStreamSource(stream);
      src.connect(a.micGain);
      a.micStream = stream;
      a.micSrc = src;
      P.micOn = true;
      toast(L('마이크가 켜졌어요. 녹화에 마이크 소리도 함께 담깁니다.', '麦克风已开启，录制时会同时录入麦克风声音。'));
    } catch (e) {
      P.micOn = false;
      toast(L('마이크 권한을 얻지 못했어요.', '未能获得麦克风权限。'));
    }
  } else {
    const a = P.audio;
    if (a && a.micSrc) { try { a.micSrc.disconnect(); } catch (e) { /* ignore */ } a.micSrc = null; }
    if (a && a.micStream) { a.micStream.getTracks().forEach(t => { try { t.stop(); } catch (e) { /* ignore */ } }); a.micStream = null; }
    P.micOn = false;
  }
  syncMicUI();
  return P.micOn;
}

/* ═══════════════════════════════════════════════════════════════
   자동 인물/움직임 중앙 트래킹 (100% 로컬 순수 JS + Canvas, 외부 CDN 없음)
   - 저해상도 분석 캔버스(긴 변 96px)에서 프레임 간 움직임 + 배경 대비 전경 + 피부색 가중 중심 계산
   - EMA 스무딩 + 데드존 + 클램프 → 떨림 없이 대상 (cx, cy) 추적
   ═══════════════════════════════════════════════════════════════ */
/* 트래킹 크롭 배율 — 카메라 원본보다 작은 녹화 창(cover)을 이 배율만큼 더 줄여 패닝 여유를 만든다.
   초광각은 원본 화각이 매우 넓어 1.85×(좌우로 원본 폭의 ±23%를 따라 이동), 일반 광각은 1.5×.
   배율이 클수록 더 먼 곳까지 따라가지만 화면이 좁아지므로 2m 거리 전신과 균형을 맞춘 값. */
const TRACK_ZOOM_ULTRA = 1.85;
const TRACK_ZOOM_WIDE = 1.5;
const TRACK_HOME = { x: 0.5, y: 0.46 };

function trackZoom() {
  const ultra = P.cam.lensKind === 'ultra' || (P.cam.zoom != null && P.cam.zoom <= 0.7);
  return ultra ? TRACK_ZOOM_ULTRA : TRACK_ZOOM_WIDE;
}
const TRACK_AW_MAX = 96;              // 분석 캔버스 긴 변(px)

function resetTrackState() {
  const T = P.track;
  T.cx = TRACK_HOME.x; T.cy = TRACK_HOME.y;
  T.rawX = TRACK_HOME.x; T.rawY = TRACK_HOME.y;
  T.conf = 0; T.lowFrames = 0; T.last = 0;
  T.prev = null; T.bg = null; T.fgFrames = null; T.bgReady = false;
  T.tone = null;
}

function isSkinTone(r, g, b) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 45) return false;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 177;
}

function analyzeTrackFrame() {
  const v = selfVideo();
  const vw = v.videoWidth || 0, vh = v.videoHeight || 0;
  if (!vw || !vh || v.readyState < 2) return;
  const T = P.track;
  const s = TRACK_AW_MAX / Math.max(vw, vh);
  const aw = Math.max(24, Math.round(vw * s));
  const ah = Math.max(24, Math.round(vh * s));
  if (!T.canvas) {
    T.canvas = document.createElement('canvas');
    T.ctx = T.canvas.getContext('2d', { willReadFrequently: true });
  }
  if (T.canvas.width !== aw || T.canvas.height !== ah) {
    T.canvas.width = aw; T.canvas.height = ah;
    T.prev = null; T.bg = null; T.bgReady = false;
  }
  const c = T.ctx;
  c.drawImage(v, 0, 0, aw, ah);
  const data = c.getImageData(0, 0, aw, ah).data;
  const n = aw * ah;
  if (!T.prev || T.prev.length !== n) { T.prev = new Float32Array(n); T.bg = new Float32Array(n); T.fgFrames = new Uint16Array(n); }
  const prev = T.prev, bg = T.bg, fgFrames = T.fgFrames;
  // 첫 프레임은 기준 배경으로만 채운다.
  if (!T.bgReady) {
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      const lum = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      prev[i] = lum; bg[i] = lum;
    }
    T.bgReady = true;
    return;
  }
  const m = 2;
  let sumW = 0, sumX = 0, sumY = 0;
  let toneW = 0, toneR = 0, toneG = 0, toneB = 0;   // 지금 쫓는 대상의 색 모델(피부·옷 색) 표본
  for (let y = m; y < ah - m; y++) {
    const ny = (y + 0.5) / ah;
    for (let x = m; x < aw - m; x++) {
      const i = y * aw + x;
      const p = i * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const lum = (r * 77 + g * 150 + b * 29) >> 8;
      const dPrev = Math.abs(lum - prev[i]);
      const dBg = Math.abs(lum - bg[i]);
      // 배경 모델: 평소 배경은 조명 변화에 맞춰 빠르게 적응하지만, 대상이 덮고 있는 동안(dBg 큼)에는 거의 얼어 둔다.
      // 0.4초 이상 같은 자리에 멈춘 전경은 배경으로 흡수해(사람이 떠난 자리의 잔상 제거) 고스팅을 지운다.
      // 단, 지금 쫓는 대상의 색(피부·옷 색 모델)과 비슷한 픽셀은 대상으로 보고 남겨 둔다
      // → 제자리에 멈춰 서 있어도 대상을 놓치지 않고, 사람이 떠난 자리의 방 배경만 빠르게 지워진다.
      if (dPrev < 8) {
        if (dBg <= 20) { bg[i] += (lum - bg[i]) * 0.06; if (fgFrames[i]) fgFrames[i] = 0; }
        else {
          if (fgFrames[i] < 65000) fgFrames[i]++;
          if (fgFrames[i] > 12) {
            let keep = isSkinTone(r, g, b);
            if (!keep && T.tone) {
              keep = Math.abs(r - T.tone.r) + Math.abs(g - T.tone.g) + Math.abs(b - T.tone.b) < 96;
            }
            if (!keep) bg[i] += (lum - bg[i]) * 0.08;
          }
        }
      } else {
        fgFrames[i] = 0;
      }
      prev[i] = lum;
      let mot = (dPrev - 9) / 34;
      if (mot <= 0) mot = 0; else if (mot > 1) mot = 1;
      let fg = (dBg - 16) / 44;
      if (fg <= 0) fg = 0; else if (fg > 1) fg = 1;
      if (mot <= 0 && fg <= 0) continue;
      let w = (mot > fg ? mot : fg) + 0.35 * (mot < fg ? mot : fg);
      if (isSkinTone(r, g, b)) w *= 1.65;
      // 화면 가장자리 픽셀은 약간 덜 신뢰
      const bx = Math.min(x + 0.5, aw - x - 0.5) / aw;
      const by = Math.min(y + 0.5, ah - y - 0.5) / ah;
      const edge = Math.min(1, Math.min(bx, by) * 6 + 0.25);
      w *= edge;
      sumW += w; sumX += ((x + 0.5) / aw) * w; sumY += ny * w;
      if (w >= 0.35) { toneW += w; toneR += r * w; toneG += g * w; toneB += b * w; }
    }
  }
  if (toneW >= 15) {
    const tr = toneR / toneW, tg = toneG / toneW, tb = toneB / toneW;
    if (!T.tone) T.tone = { r: tr, g: tg, b: tb };
    else { T.tone.r += (tr - T.tone.r) * 0.08; T.tone.g += (tg - T.tone.g) * 0.08; T.tone.b += (tb - T.tone.b) * 0.08; }
  }
  const cov = sumW / n;
  T.conf = cov;
  if (cov >= 0.004 && sumW > 0) {
    T.lowFrames = 0;
    const rx = clamp(sumX / sumW, 0.03, 0.97);
    const ry = clamp(sumY / sumW, 0.03, 0.97);
    T.rawX = rx; T.rawY = ry;
    const dx = rx - T.cx, dy = ry - T.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.012) { // 데드존: 미세한 떨림은 무시
      const alpha = dist > 0.28 ? 0.055 : 0.11; // 급격한 점프는 더 부드럽게 (EMA)
      T.cx = clamp(T.cx + dx * alpha, 0, 1);
      T.cy = clamp(T.cy + dy * alpha, 0, 1);
    }
  } else {
    T.lowFrames++;
    if (T.lowFrames > 45) { // 1.5초 이상 대상이 안 보이면 중앙으로 아주 천천히 복귀
      T.cx += (TRACK_HOME.x - T.cx) * 0.012;
      T.cy += (TRACK_HOME.y - T.cy) * 0.012;
    }
  }
}

function startTrackLoop() {
  if (P.track.rafId) return;
  const step = t => {
    if (!P.track.on || !P.cam.on) { P.track.rafId = 0; updateTrackOverlay(); return; }
    if (!P.track.last || t - P.track.last >= 30) {
      P.track.last = t;
      try { analyzeTrackFrame(); } catch (e) { /* ignore */ }
    }
    updateTrackOverlay();
    P.track.rafId = requestAnimationFrame(step);
  };
  P.track.rafId = requestAnimationFrame(step);
}

function stopTrackLoop() {
  if (P.track.rafId) { cancelAnimationFrame(P.track.rafId); P.track.rafId = 0; }
}

function syncTrackUI() {
  const b = $('btnTrack');
  if (!b) return;
  b.setAttribute('aria-pressed', P.track.on ? 'true' : 'false');
  $('trackState').textContent = P.track.on ? L('켜짐', '开启') : L('꺼짐', '关闭');
  $('panelSelf').classList.toggle('tracking', P.track.on);
  $('trackChip').hidden = !(P.track.on && P.cam.on);
}

function setTrack(on, opts) {
  P.track.on = !!on;
  resetTrackState();
  if (P.track.on && P.cam.on) startTrackLoop();
  else if (!P.track.on) stopTrackLoop();
  syncTrackUI();
  updateTrackOverlay();
  applyRecModeUI();
  savePrefs();
  if (!opts || !opts.silent) {
    toast(P.track.on
      ? L('🎯 자동 트래킹을 켰어요. 움직이는 나를 따라 화면이 부드럽게 중앙을 유지해요.', '🎯 已开启自动跟踪。画面会平滑跟随移动的你并保持居中。')
      : L('자동 트래킹을 껐어요.', '已关闭自动跟踪。'));
  }
}

/* 카메라 비율과 녹화 비율이 달라서 원래 생기는 좌우 여유(0~1).
   예: 카메라가 16:9인데 9:16으로 담으면 cover 창은 원본 높이를 꽉 채우고 폭은 56%만 써서 좌우 여유가 이미 크다. */
function coverSlackX(vw, vh, aspect) {
  if (!vw || !vh) return 0;
  const baseW = (vw / vh > aspect) ? vh * aspect : vw;
  return Math.max(0, (vw - baseW) / vw);
}

/* 이 녹화 비율에 실제로 적용할 트래킹 배율 — 비율 차이로 이미 생긴 좌우 여유만큼은 확대를 덜 해,
   9:16처럼 좁은 창(가로 카메라 → 세로 녹화)이 과도하게 확대되지 않게 한다. */
function trackZoomFor(vw, vh, aspect) {
  const z = trackZoom();
  return 1 + (z - 1) * (1 - coverSlackX(vw, vh, aspect));
}

/* 카메라 원본에서 지금 '내 모습' 녹화에 쓰이는 크롭 창(항상 원본 안에 꽉 찬 cover 창).
   트래킹 OFF = 중앙 고정(확대 없음), ON = 추적 중심을 따라 이동하며 배율만큼 작아진 창. */
function selfCropRect(vw, vh, aspect) {
  if (P.track.on) return getTrackCrop(vw, vh, aspect, P.track.cx, P.track.cy, trackZoomFor(vw, vh, aspect));
  return getTrackCrop(vw, vh, aspect, TRACK_HOME.x, TRACK_HOME.y, 1);
}

/* 미리보기 패널 위에 "이렇게 잘려 녹화된다"는 크롭 프레임과 추적 중심을 그린다.
   크롭 창이 카메라 원본보다 작으면(트래킹 ON 또는 비율이 달라 잘라 담을 때) 항상 표시한다. */
function updateTrackOverlay() {
  const cv = $('trackOverlay');
  if (!cv) return;
  const panel = $('panelSelf');
  const v = selfVideo();
  const camReady = !!(P.cam.on && v.videoWidth && v.videoHeight);
  const cropNow = camReady ? selfCropRect(v.videoWidth, v.videoHeight, selfPanelAspect()) : null;
  const frameSmaller = !!cropNow && (cropNow.w < v.videoWidth - 1 || cropNow.h < v.videoHeight - 1);
  const show = !!(camReady && (P.track.on || frameSmaller));
  cv.hidden = !show;
  $('trackChip').hidden = !(P.track.on && camReady);
  if (!show) {
    if (cv._drawn) {
      try { cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); } catch (e) { /* ignore */ }
      cv._drawn = false;
    }
    return;
  }
  const pw = panel.clientWidth, ph = panel.clientHeight;
  if (pw < 2 || ph < 2) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.round(pw * dpr), ch = Math.round(ph * dpr);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, pw, ph);
  const vw = v.videoWidth, vh = v.videoHeight;
  // 녹화에 쓰이는 '내 모습' 패널의 비율(내 모습만=self, 2분할=분할된 반쪽)
  const aspect = selfPanelAspect();
  const crop = selfCropRect(vw, vh, aspect);
  // 미리보기 <video>는 object-fit:contain + (전면이면) 좌우 반전이라 그 좌표계로 옮긴다.
  const sc = Math.min(pw / vw, ph / vh);
  const dw = vw * sc, dh = vh * sc, dx = (pw - dw) / 2, dy = (ph - dh) / 2;
  const mirror = isSelfMirror();
  const mx = u => dx + (mirror ? (1 - u) : u) * dw;
  const xA = mx(crop.x / vw), xB = mx((crop.x + crop.w) / vw);
  const rx0 = Math.min(xA, xB), rx1 = Math.max(xA, xB);
  const ry0 = dy + (crop.y / vh) * dh, ry1 = dy + ((crop.y + crop.h) / vh) * dh;
  // 프레임 바깥은 어둡게
  g.fillStyle = 'rgba(8,10,8,.5)';
  g.fillRect(0, 0, pw, ry0);
  g.fillRect(0, ry1, pw, ph - ry1);
  g.fillRect(0, ry0, rx0, ry1 - ry0);
  g.fillRect(rx1, ry0, pw - rx1, ry1 - ry0);
  // 크롭 프레임(점선 + 모서리)
  const fw = rx1 - rx0, fh = ry1 - ry0;
  g.save();
  g.strokeStyle = 'rgba(236,208,150,.92)';
  g.lineWidth = 1.5;
  g.setLineDash([7, 5]);
  g.strokeRect(rx0 + 0.75, ry0 + 0.75, Math.max(0, fw - 1.5), Math.max(0, fh - 1.5));
  g.setLineDash([]);
  g.lineWidth = 2.4;
  const k = Math.min(18, fw * 0.22, fh * 0.22);
  g.beginPath();
  g.moveTo(rx0, ry0 + k); g.lineTo(rx0, ry0); g.lineTo(rx0 + k, ry0);
  g.moveTo(rx1 - k, ry0); g.lineTo(rx1, ry0); g.lineTo(rx1, ry0 + k);
  g.moveTo(rx0, ry1 - k); g.lineTo(rx0, ry1); g.lineTo(rx0 + k, ry1);
  g.moveTo(rx1 - k, ry1); g.lineTo(rx1, ry1); g.lineTo(rx1, ry1 - k);
  g.stroke();
  g.restore();
  // 추적 중심점(트래킹 중에만)
  if (P.track.on) {
    const tx = mx(P.track.cx), ty = dy + P.track.cy * dh;
    const pulse = 1 + 0.16 * Math.sin(performance.now() / 260);
    g.save();
    g.strokeStyle = 'rgba(255,255,255,.92)';
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(tx, ty, 11 * pulse, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(tx - 17, ty); g.lineTo(tx - 7, ty);
    g.moveTo(tx + 7, ty); g.lineTo(tx + 17, ty);
    g.moveTo(tx, ty - 17); g.lineTo(tx, ty - 7);
    g.moveTo(tx, ty + 7); g.lineTo(tx, ty + 17);
    g.stroke();
    g.fillStyle = '#ffd98a';
    g.beginPath(); g.arc(tx, ty, 3.4, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  cv._drawn = true;
}

/* ═══════════════════════════════════════════════════════════════
   녹화
   ═══════════════════════════════════════════════════════════════ */
function roundRectHelper(g, x, y, w, h, r) {
  if (typeof g.roundRect === 'function') { g.beginPath(); g.roundRect(x, y, w, h, r); }
  else roundRectPath(g, x, y, w, h, r);
}

function drawCover(g, el, x, y, w, h, flip) {
  const vw = el.videoWidth || el.width || 0;
  const vh = el.videoHeight || el.height || 0;
  if (!vw || !vh) return;
  const s = Math.max(w / vw, h / vh);
  const dw = vw * s, dh = vh * s;
  g.save();
  if (flip) {
    g.translate(x + w, y);
    g.scale(-1, 1);
    g.drawImage(el, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    g.drawImage(el, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  g.restore();
}

/* 대상 (cx, cy)를 중심으로 목표 비율(aspect)에 맞는 원본 크롭 사각형을 계산한다.
   zoom>1이면 크롭 창이 작아져 대상이 움직일 여유(패닝 마진)가 생긴다. */
function getTrackCrop(vw, vh, aspect, cx, cy, zoom) {
  let cw, ch;
  if (vw / vh > aspect) { ch = vh; cw = vh * aspect; }
  else { cw = vw; ch = vw / aspect; }
  const z = zoom && zoom > 1 ? zoom : 1;
  cw /= z; ch /= z;
  const tx = clamp(cx, 0, 1) * vw, ty = clamp(cy, 0, 1) * vh;
  return {
    x: clamp(tx - cw / 2, 0, vw - cw),
    y: clamp(ty - ch / 2, 0, vh - ch),
    w: cw, h: ch
  };
}

/* 카메라 원본의 크롭 창(c)을 패널에 꽉 차게 그린다(여백·레터박스 없음, 대상이 중앙에 유지되는 패닝). */
function drawCropRect(g, el, x, y, w, h, flip, c) {
  if (!c) return false;
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  if (flip) {
    g.translate(x + w, y);
    g.scale(-1, 1);
    g.drawImage(el, c.x, c.y, c.w, c.h, 0, 0, w, h);
  } else {
    g.drawImage(el, c.x, c.y, c.w, c.h, x, y, w, h);
  }
  g.restore();
  return true;
}

/* 패널 안에 영상을 자르지 않고 전체가 보이도록(contain) 꽉 찬 비율로 그린다.
   패널 사각형 바깥으로는 절대 그리지 않도록 clip + save/restore로 막는다. */
function drawPanelVideo(g, el, x, y, w, h, flip) {
  const vw = el.videoWidth || el.width || 0;
  const vh = el.videoHeight || el.height || 0;
  if (!vw || !vh) return false;
  const s = Math.min(w / vw, h / vh);
  const dw = vw * s, dh = vh * s;
  const dx = (w - dw) / 2, dy = (h - dh) / 2;
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  if (flip) {
    g.translate(x + w, y);
    g.scale(-1, 1);
    g.drawImage(el, dx, dy, dw, dh);
  } else {
    g.drawImage(el, x + dx, y + dy, dw, dh);
  }
  g.restore();
  return true;
}

function drawPanelPlaceholder(g, x, y, w, h, text) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#8b8272';
  g.font = '500 28px "Noto Sans KR", "Noto Sans SC", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + h / 2);
  g.restore();
}

function drawDemoPanel(g, x, y, w, h) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#0b0d0a'; g.fillRect(x, y, w, h);
  const v = demoVideo();
  const drawn = v.readyState >= 2 && v.videoWidth && drawPanelVideo(g, v, x, y, w, h, P.mirror);
  if (!drawn) drawPanelPlaceholder(g, x, y, w, h, L('시범 영상', '示范视频'));
  g.restore();
}

function drawSelfPanel(g, x, y, w, h) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#10140f'; g.fillRect(x, y, w, h);
  const v = selfVideo();
  let drawn = false;
  if (P.cam.on && v.readyState >= 2 && v.videoWidth && v.videoHeight) {
    const vw = v.videoWidth, vh = v.videoHeight;
    // 카메라 화면은 넓게 두고, 녹화 비율(w/h)에 맞는 cover 크롭 창만 패널에 꽉 차게 담는다(여백 없음).
    // 트래킹 ON이면 창이 배율만큼 작아진 만큼 추적 중심을 따라 좌우·상하로 부드럽게 움직인다.
    const crop = selfCropRect(vw, vh, w / h);
    drawn = drawCropRect(g, v, x, y, w, h, isSelfMirror(), crop);
  }
  if (!drawn) drawPanelPlaceholder(g, x, y, w, h, L('카메라 꺼짐', '摄像头关闭'));
  g.restore();
}

function drawRecordFrame(g, W, H) {
  const snap = P.rec.sourceSnapshot || { type: P.type };
  const selfOnly = P.rec.mode === 'self' || snap.type === 'youtube' || snap.type === 'bilibili';
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#0a0c09';
  g.fillRect(0, 0, W, H);
  g.restore();
  if (selfOnly) {
    // 내 모습만: 선택한 비율(가로 16:9 · 세로 9:16 · 자동)의 캔버스에 화각을 잘라내지 않고 담는다.
    drawSelfPanel(g, 0, 0, W, H);
    return;
  }
  const stack = P.split === 'stack';
  const halfW = stack ? W : W / 2;
  const halfH = stack ? H / 2 : H;
  let demoRect, selfRect;
  if (P.swap) {
    selfRect = { x: 0, y: 0, w: halfW, h: halfH };
    demoRect = stack ? { x: 0, y: halfH, w: W, h: halfH } : { x: halfW, y: 0, w: halfW, h: H };
  } else {
    demoRect = { x: 0, y: 0, w: halfW, h: halfH };
    selfRect = stack ? { x: 0, y: halfH, w: W, h: halfH } : { x: halfW, y: 0, w: halfW, h: H };
  }
  drawDemoPanel(g, demoRect.x, demoRect.y, demoRect.w, demoRect.h);
  drawSelfPanel(g, selfRect.x, selfRect.y, selfRect.w, selfRect.h);
  g.save();
  g.strokeStyle = 'rgba(217,189,130,.6)';
  g.lineWidth = 4;
  g.beginPath();
  if (stack) { g.moveTo(0, H / 2); g.lineTo(W, H / 2); } else { g.moveTo(W / 2, 0); g.lineTo(W / 2, H); }
  g.stroke();
  g.restore();
}

function lockPractice(locked) {
  document.querySelectorAll('.source-card .chip, #ownVideoInput, #btnYtAdd, #ytUrlInput, #btnSplitOrient, #btnSwap, #btnDemoMirror, #btnRestart, #speedSeg button, #btnSetA, #btnSetB, #btnAbToggle, #btnAbClear, #btnCamEnable2, #recModeSeg button, #recRatioSeg button, #btnTrack, #btnCamFlip, #btnLens').forEach(el => { el.disabled = locked; });
  document.querySelectorAll('.source-card').forEach(el => el.classList.toggle('is-locked', locked));
  if (!locked) updateCamLensUI(); // 잠금 해제 시 초광각 미지원 카메라의 비활성 상태를 되돌린다
}

function syncRecordUI() {
  const active = P.rec.active;
  $('btnRecord').hidden = active;
  $('btnStop').hidden = !active;
  $('btnRecord').classList.toggle('recording', active);
  $('recPill').hidden = !active;
  $('btnGoEditor').hidden = active || !P.recordings.length;
  $('editorDot').hidden = !P.recordings.length;
  lockPractice(active);
  if (!active) applyRecModeUI();
}

async function runCountdown() {
  const cd = $('countdown'), num = $('countNum');
  cd.hidden = false;
  for (let n = 3; n >= 1; n--) {
    num.textContent = String(n);
    num.style.animation = 'none';
    void num.offsetWidth;
    num.style.animation = '';
    beep(n === 1 ? 880 : 660, 0.12);
    await new Promise(r => setTimeout(r, 900));
  }
  beep(1040, 0.2);
  cd.hidden = true;
}

async function onRecordClick() {
  if (P.rec.active) return;
  ensureAudio();
  const ok = await enableCamera();
  if (!ok) { toast(L('녹화하려면 카메라 권한이 필요해요.', '录制需要摄像头权限。')); return; }
  if (isEmbedMode() && !P.micOn) {
    await setMic(true);
    if (!P.micOn) toast(L('마이크 없이 녹화돼요. 외부 링크 영상 소리는 편집기에서 음악으로 입힐 수 있어요.', '未开麦克风录制。外部链接视频的声音可在剪辑器中添加音乐。'), 3600);
  }
  demoPause();
  if (P.countdown) await runCountdown();
  startRecording();
}

function startRecording() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    toast(L('이 브라우저는 화면 녹화를 지원하지 않아요. 최신 Chrome · Safari를 써 주세요.', '此浏览器不支持画面录制，请使用最新版 Chrome · Safari。'), 3600);
    return;
  }
  const isYt = isEmbedMode();
  const recMode = (isYt || P.recMode !== 'split') ? 'self' : 'split';
  // 2분할에서 비율을 직접 고른 경우, 분할 방향을 비율에 맞춰 준다(가로 16:9 = 좌우 / 세로 9:16 = 상하).
  if (recMode === 'split') {
    if (P.recRatio === '16:9') P.split = 'side';
    else if (P.recRatio === '9:16') P.split = 'stack';
    applySplitUI();
  }
  const { W, H } = computeRecSize(recMode);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  P.rec.canvas = canvas;
  P.rec.W = W; P.rec.H = H;
  P.rec.mode = recMode;
  P.rec.ratio = P.recRatio;
  P.rec.trackOn = P.track.on;
  if (P.track.on) startTrackLoop();

  let canvasStream;
  try { canvasStream = canvas.captureStream(30); }
  catch (e) { toast(L('이 브라우저는 화면 녹화를 지원하지 않아요.', '此浏览器不支持画面录制。')); return; }
  const tracks = [...canvasStream.getVideoTracks()];
  if (P.audio.dest) tracks.push(...P.audio.dest.stream.getAudioTracks());
  if (!P.audio.dest && !isYt && typeof demoVideo().captureStream === 'function') {
    try {
      const cs = demoVideo().captureStream();
      if (cs.getAudioTracks().length) tracks.push(...cs.getAudioTracks());
    } catch (e) { /* ignore */ }
  }
  const stream = new MediaStream(tracks);
  const { mime, ext } = pickRecorderMime();
  let rec;
  try {
    const opts = { videoBitsPerSecond: 4500000, audioBitsPerSecond: 128000 };
    if (mime) opts.mimeType = mime;
    rec = new MediaRecorder(stream, opts);
  } catch (e) {
    toast(L('녹화를 시작할 수 없어요: ', '无法开始录制：') + (e && e.message ? e.message : e));
    return;
  }
  P.rec.recorder = rec;
  P.rec.chunks = [];
  P.rec.mime = rec.mimeType || mime || '';
  P.rec.ext = extFromMime(P.rec.mime) || ext;
  P.rec.sourceSnapshot = { demoUrl: P.demoUrl, demoLabel: P.demoLabel, cn: P.cn, type: P.type, recMode, ratio: P.recRatio, trackOn: P.track.on, W, H };
  rec.ondataavailable = e => { if (e.data && e.data.size) P.rec.chunks.push(e.data); };
  rec.onstop = () => finalizeRecording();
  rec.onerror = e => { console.warn('recorder error', e); toast(L('녹화 중 오류가 생겼어요.', '录制过程中发生错误。')); };

  P.rec.active = true;
  P.rec.startTs = performance.now();
  rec.start(250);

  const draw = () => {
    if (!P.rec.active) return;
    try { drawRecordFrame(g, P.rec.W, P.rec.H); } catch (e) { /* ignore */ }
    P.rec.drawId = requestAnimationFrame(draw);
  };
  P.rec.drawId = requestAnimationFrame(draw);

  $('recTime').textContent = '00:00';
  P.rec.timer = setInterval(() => {
    const s = (performance.now() - P.rec.startTs) / 1000;
    $('recTime').textContent = pad2(Math.floor(s / 60)) + ':' + pad2(Math.floor(s % 60));
  }, 250);
  syncRecordUI();
  if (!isBiliMode()) toggleDemoPlay(true);
}

function stopRecording() {
  if (!P.rec.active) return;
  const rec = P.rec.recorder;
  demoPause();
  if (rec && rec.state !== 'inactive') {
    try { rec.stop(); } catch (e) { finalizeRecording(); }
  } else {
    finalizeRecording();
  }
}

function finalizeRecording() {
  if (!P.rec.active) return;
  P.rec.active = false;
  clearInterval(P.rec.timer);
  cancelAnimationFrame(P.rec.drawId);
  const elapsed = Math.max(0.5, (performance.now() - P.rec.startTs) / 1000);
  syncRecordUI();
  const blob = new Blob(P.rec.chunks, { type: P.rec.mime || 'video/webm' });
  if (!blob.size) { toast(L('녹화된 영상이 비어 있어요.', '录制的视频为空。')); return; }
  const ext = P.rec.ext || extFromMime(P.rec.mime) || 'webm';
  const name = `${L('태극권_연습', '太极练习')}_${todayStamp()}.${ext}`;
  const item = {
    blob, name, ext, mime: P.rec.mime, duration: elapsed,
    createdAt: new Date(), label: P.rec.sourceSnapshot ? P.rec.sourceSnapshot.cn : P.cn,
    snapshot: P.rec.sourceSnapshot, url: URL.createObjectURL(blob)
  };
  P.recordings.unshift(item);
  syncRecordUI();
  openEditorWithRecording(item);
  showTab('editor');
  toast(L('녹화 완료! 편집 스튜디오에서 다듬어 보세요.', '录制完成！去剪辑工作室精修吧。'));
}

/* ═══════════════════════════════════════════════════════════════
   편집 스튜디오
   ═══════════════════════════════════════════════════════════════ */
const edVideo = () => $('edVideo');
const edDemo = () => $('edDemo');
const edRecAudio = () => $('edRecAudio');
const edMusic = () => $('edMusic');

function waitLoadedMetadata(el, timeout = 10000) {
  if (el.readyState >= 1 && isFinite(el.duration)) return Promise.resolve();
  return waitEvent(el, 'loadedmetadata', timeout).catch(() => null);
}

async function resolveDuration(video, known) {
  if (isFinite(video.duration) && video.duration > 0) return video.duration;
  const fixed = await new Promise(res => {
    let settled = false;
    const done = v => { if (settled) return; settled = true; video.removeEventListener('durationchange', onEv); video.removeEventListener('seeked', onEv); res(v); };
    const onEv = () => { if (isFinite(video.duration) && video.duration > 0) done(video.duration); };
    video.addEventListener('durationchange', onEv);
    video.addEventListener('seeked', onEv);
    try { video.currentTime = 1e7; } catch (e) { done(0); }
    setTimeout(() => done(isFinite(video.duration) && video.duration > 0 ? video.duration : 0), 1500);
  });
  if (fixed > 0) { try { video.currentTime = 0; } catch (e) { /* ignore */ } return fixed; }
  if (known > 0) return known;
  return (isFinite(video.duration) && video.duration > 0) ? video.duration : 0;
}

function resetMusic() {
  if (E.music.url) { try { URL.revokeObjectURL(E.music.url); } catch (e) { /* ignore */ } }
  const m = edMusic();
  m.pause();
  m.removeAttribute('src');
  try { m.load(); } catch (e) { /* ignore */ }
  E.music = { name: '', duration: 0, offset: 0, arrayBuffer: null, peaks: null, loaded: false, url: '' };
}

async function loadEditorVideo(opts) {
  // 기존 상태 정리
  edPause();
  resetMusic();
  if (E.url && E.url !== opts.url) { try { URL.revokeObjectURL(E.url); } catch (e) { /* ignore */ } }
  E.loaded = false;
  E.url = opts.url;
  E.blob = opts.blob || null;
  E.name = opts.name || L('영상', '视频');
  E.ext = opts.ext || '';
  E.mime = opts.mime || '';
  E.isRecorded = !!opts.isRecorded;
  E.knownDuration = opts.duration || 0;
  E.trimStart = 0; E.trimEnd = 0; E.playhead = 0; E.speed = 1; E.flip = false; E.playing = false; E.loopSeeking = false;
  E.audioMode = 'rec';
  E.baseVolume = 1; E.musicVolume = 0.8;
  if (opts.snapshot) {
    E.demoUrl = opts.snapshot.demoUrl || null;
    E.demoLabel = opts.snapshot.demoLabel || '';
  } else {
    E.demoUrl = P.demoUrl || null;
    E.demoLabel = P.demoLabel || '';
  }

  const v = edVideo();
  v.muted = true;
  v.playbackRate = 1;
  v.classList.remove('flipped');
  v.src = E.url;
  try { v.load(); } catch (e) { /* ignore */ }
  const ra = edRecAudio();
  ra.src = E.url;
  try { ra.load(); } catch (e) { /* ignore */ }
  edDemo().pause();
  if (!E.demoUrl) { edDemo().removeAttribute('src'); }
  else if (edDemo().src !== new URL(E.demoUrl, location.href).href && edDemo().getAttribute('src') !== E.demoUrl) { edDemo().src = E.demoUrl; try { edDemo().load(); } catch (e) { /* ignore */ } }

  $('edEmpty').hidden = true;
  $('edStudio').hidden = false;
  $('edSourceBadge').textContent = E.isRecorded ? L('녹화 영상', '录制视频') : L('불러온 영상', '导入的视频');
  $('edFileName').textContent = E.name;

  await waitLoadedMetadata(v, 10000);
  v.muted = true;
  const dur = await resolveDuration(v, E.knownDuration);
  E.duration = Math.max(0.2, dur || 0.2);
  E.width = v.videoWidth || 720;
  E.height = v.videoHeight || 1280;
  E.trimStart = 0;
  E.trimEnd = E.duration;
  E.playhead = 0;
  v.currentTime = 0;
  E.loaded = true;

  // UI 초기화
  $('edFlipToggle').setAttribute('aria-pressed', 'false');
  $('edSpeedSeg').querySelectorAll('button').forEach(b => b.classList.toggle('is-active', parseFloat(b.dataset.speed) === 1));
  $('edOffset').min = '0';
  $('edOffset').max = String(Math.max(1, Math.floor(E.duration)));
  $('edOffset').value = '0';
  $('edBaseVol').value = '100';
  $('edMusicVol').value = '80';
  $('exportResultVideo').removeAttribute('src');

  renderRuler();
  syncAudioUI();
  updateTimelineUI();
  updateEditorTimeUI();
  updateEditorPlayUI();
  updateTimelinePlayhead();
  generateThumbs(E.url, E.duration);
  updateEditorMeta();
}

function openEditorWithRecording(item) {
  loadEditorVideo({
    url: item.url, blob: item.blob, name: item.name, ext: item.ext, mime: item.mime,
    duration: item.duration, isRecorded: true, snapshot: item.snapshot
  });
}

function openEditorWithFile(file) {
  if (!file) return;
  if (file.type && !file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name)) {
    toast(L('영상 파일(MP4 · MOV · WebM)을 선택해 주세요.', '请选择视频文件(MP4 · MOV · WebM)。'));
    return;
  }
  const url = URL.createObjectURL(file);
  const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
  showTab('editor');
  loadEditorVideo({ url, blob: file, name: file.name, ext, mime: file.type, duration: 0, isRecorded: false, snapshot: null })
    .then(() => toast(L('영상을 불러왔어요. 이제 자르고 음악을 입혀 보세요.', '视频已导入，现在可以裁剪并添加音乐了。')))
    .catch(() => toast(L('영상을 열지 못했어요. 다른 파일을 선택해 주세요.', '无法打开视频，请选择其他文件。')));
}

/* ── 썸네일 ── */
function seekAndCapture(video, t) {
  return new Promise(res => {
    let done = false;
    const finish = val => { if (done) return; done = true; video.removeEventListener('seeked', onSeek); res(val); };
    const onSeek = () => {
      if (done) return;
      try {
        const cw = 160;
        const ch = Math.max(36, Math.round(cw * (video.videoHeight || 9) / (video.videoWidth || 16)));
        const c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        c.getContext('2d').drawImage(video, 0, 0, cw, ch);
        finish(c.toDataURL('image/jpeg', 0.62));
      } catch (e) { finish(null); }
    };
    video.addEventListener('seeked', onSeek);
    try { video.currentTime = Math.max(0.02, t); } catch (e) { finish(null); return; }
    setTimeout(() => finish(null), 1600);
  });
}

async function generateThumbs(url, duration) {
  $('tlThumbs').innerHTML = '';
  $('tlFilm').innerHTML = '';
  const tmp = document.createElement('video');
  tmp.muted = true; tmp.playsInline = true; tmp.preload = 'auto'; tmp.src = url;
  try { await waitEvent(tmp, 'loadedmetadata', 6000); } catch (e) { /* ignore */ }
  const dur = (isFinite(tmp.duration) && tmp.duration > 0) ? tmp.duration : duration;
  if (!dur) { tmp.removeAttribute('src'); tmp.load(); return; }
  const n = clamp(Math.ceil(dur / 2.5), 6, 14);
  const list = [];
  for (let i = 0; i < n; i++) {
    if (E.url !== url) break; // 다른 영상으로 바뀜
    const t = dur * (i + 0.5) / n;
    const u = await seekAndCapture(tmp, t);
    if (u) list.push(u);
  }
  tmp.removeAttribute('src');
  try { tmp.load(); } catch (e) { /* ignore */ }
  if (E.url !== url) return;
  const html = list.map(u => `<img src="${u}" alt="">`).join('');
  $('tlFilm').innerHTML = html;
  $('tlThumbs').innerHTML = html;
}

/* ── 미리보기 재생 ── */
function updateEditorPlayUI() {
  const btn = $('edPlay');
  if (!btn) return;
  btn.innerHTML = `<svg class="ic"><use href="#i-${E.playing ? 'pause' : 'play'}"/></svg>`;
  btn.setAttribute('aria-label', E.playing ? L('일시정지', '暂停') : L('재생', '播放'));
}

function updateEditorTimeUI() {
  if (!E.loaded) return;
  $('edTime').textContent = `${fmtFine(E.playhead)} / ${fmtFine(E.duration)}`;
  $('tlTrimInfo').textContent = `${fmtFine(E.trimStart)} – ${fmtFine(E.trimEnd)} · ${L('길이', '时长')} ${fmtFine(E.trimEnd - E.trimStart)}`;
  updateEditorMeta();
}

function updateEditorMeta() {
  const outLen = (E.trimEnd - E.trimStart) / (E.speed || 1);
  $('edExportMeta').textContent = `${L('길이', '时长')} ${fmtFine(outLen)} · ${E.speed}x · ${L('반전', '翻转')} ${E.flip ? L('켜짐', '开') : L('꺼짐', '关')}`;
}

function edStartDemoAudio(t) {
  if (!E.demoUrl) return;
  const dm = edDemo();
  if (!dm.getAttribute('src')) { dm.src = E.demoUrl; try { dm.load(); } catch (e) { /* ignore */ } }
  const dd = isFinite(dm.duration) ? dm.duration : 0;
  if (dd && t >= dd - 0.05) { dm.pause(); return; }
  try { dm.currentTime = dd ? Math.min(t, dd - 0.02) : t; } catch (e) { /* ignore */ }
  dm.muted = (E.audioMode !== 'demo');
  dm.volume = clamp(E.baseVolume, 0, 1);
  dm.playbackRate = E.speed;
  dm.play().catch(() => {});
}

function syncMonitorsQuiet(t) {
  try { edRecAudio().currentTime = clamp(t, 0, Math.max(0, E.duration - 0.05)); } catch (e) { /* ignore */ }
  if (E.audioMode === 'demo') {
    const dm = edDemo();
    if (dm.getAttribute('src')) {
      const dd = isFinite(dm.duration) ? dm.duration : 0;
      try { dm.currentTime = dd ? clamp(t, 0, dd - 0.02) : t; } catch (e) { /* ignore */ }
      dm.muted = (E.audioMode !== 'demo');
    }
  }
  if (E.audioMode === 'music' && E.music.loaded) {
    const st = E.trimStart + E.music.offset;
    try { edMusic().currentTime = t >= st ? ((t - st) % E.music.duration) : 0; } catch (e) { /* ignore */ }
  }
}

function edStartPlay() {
  if (!E.loaded) return;
  if (E.playhead >= E.trimEnd - 0.04 || E.playhead < E.trimStart - 0.02) E.playhead = E.trimStart;
  E.playing = true;
  E.loopSeeking = false;
  const v = edVideo();
  v.playbackRate = E.speed;
  v.currentTime = E.playhead;
  v.play().catch(() => {});
  const ra = edRecAudio();
  if (E.audioMode === 'rec' || E.audioMode === 'music') {
    try { ra.currentTime = E.playhead; } catch (e) { /* ignore */ }
    ra.playbackRate = E.speed;
    ra.volume = clamp(E.baseVolume, 0, 1);
    ra.play().catch(() => {});
  } else {
    ra.pause();
  }
  if (E.audioMode === 'music' && E.music.loaded) {
    const mu = edMusic();
    const st = E.trimStart + E.music.offset;
    mu.volume = clamp(E.musicVolume, 0, 1);
    mu.playbackRate = E.speed;
    if (E.playhead >= st) {
      try { mu.currentTime = (E.playhead - st) % E.music.duration; } catch (e) { /* ignore */ }
      mu.play().catch(() => {});
    }
  } else {
    edMusic().pause();
  }
  if (E.audioMode === 'demo') edStartDemoAudio(E.playhead);
  else edDemo().pause();
  updateEditorPlayUI();
  cancelAnimationFrame(E.rafId);
  E.rafId = requestAnimationFrame(tickPreview);
}

function tickPreview() {
  if (!E.playing) return;
  const v = edVideo();
  let t = v.currentTime;
  if (!E.loopSeeking && (t >= E.trimEnd - 0.02 || v.ended)) {
    // 트림 구간 반복 미리보기 — 되감는 동안 중복 점프하지 않도록 잠금
    E.loopSeeking = true;
    clearTimeout(E.loopTimer);
    E.loopTimer = setTimeout(() => { E.loopSeeking = false; }, 600);
    E.playhead = E.trimStart;
    try { v.currentTime = E.trimStart; } catch (e) { /* ignore */ }
    if (v.paused) v.play().catch(() => {});
    resyncMonitors(E.trimStart);
    t = E.trimStart;
  } else if (!E.loopSeeking) {
    E.playhead = t;
  }
  // 음악 늦게 시작하는 경우
  if (E.audioMode === 'music' && E.music.loaded) {
    const mu = edMusic();
    const st = E.trimStart + E.music.offset;
    if (t >= st && mu.paused) {
      try { mu.currentTime = (t - st) % E.music.duration; } catch (e) { /* ignore */ }
      mu.play().catch(() => {});
    }
  }
  updateEditorTimeUI();
  updateTimelinePlayhead();
  E.rafId = requestAnimationFrame(tickPreview);
}

function resyncMonitors(t) {
  const ra = edRecAudio();
  try { ra.currentTime = clamp(t, 0, Math.max(0, E.duration - 0.05)); } catch (e) { /* ignore */ }
  if (E.playing && (E.audioMode === 'rec' || E.audioMode === 'music') && ra.paused) ra.play().catch(() => {});
  if (E.audioMode === 'music' && E.music.loaded) {
    const mu = edMusic();
    const st = E.trimStart + E.music.offset;
    if (t >= st) {
      try { mu.currentTime = ((t - st) % E.music.duration); } catch (e) { /* ignore */ }
      if (E.playing && mu.paused) mu.play().catch(() => {});
    } else {
      mu.pause();
      try { mu.currentTime = 0; } catch (e) { /* ignore */ }
    }
  }
  if (E.audioMode === 'demo') {
    const dm = edDemo();
    const dd = isFinite(dm.duration) ? dm.duration : 0;
    if (dd && t >= dd - 0.05) dm.pause();
    else if (dm.getAttribute('src')) {
      try { dm.currentTime = dd ? Math.min(t, dd - 0.02) : t; } catch (e) { /* ignore */ }
      dm.muted = (E.audioMode !== 'demo');
      if (E.playing && dm.paused) dm.play().catch(() => {});
    }
  }
}

function edPause() {
  if (!E.playing && E.rafId) { cancelAnimationFrame(E.rafId); E.rafId = 0; }
  E.playing = false;
  E.loopSeeking = false;
  clearTimeout(E.loopTimer);
  cancelAnimationFrame(E.rafId);
  E.rafId = 0;
  try { edVideo().pause(); } catch (e) { /* ignore */ }
  try { edRecAudio().pause(); } catch (e) { /* ignore */ }
  try { edMusic().pause(); } catch (e) { /* ignore */ }
  try { edDemo().pause(); } catch (e) { /* ignore */ }
  updateEditorPlayUI();
}

function edPlayToggle(force) {
  if (!E.loaded) return;
  const want = force !== undefined ? force : !E.playing;
  if (want) edStartPlay(); else edPause();
}

function edSeekTo(t) {
  if (!E.loaded) return;
  edPause();
  E.playhead = clamp(t, 0, E.duration);
  try { edVideo().currentTime = E.playhead; } catch (e) { /* ignore */ }
  syncMonitorsQuiet(E.playhead);
  updateEditorTimeUI();
  updateTimelineUI();
}

/* ── 타임라인 ── */
function renderRuler() {
  const ruler = $('tlRuler');
  ruler.innerHTML = '';
  if (!E.loaded || !E.duration) return;
  const dur = E.duration;
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  let step = steps[steps.length - 1];
  for (const s of steps) { if (dur / s <= 9) { step = s; break; } }
  const minor = step >= 2 ? step / 2 : step;
  for (let t = 0; t <= dur + 0.001; t += minor) {
    const isMajor = step >= 2 ? (Math.round(t / minor) % 2 === 0) : true;
    const tick = document.createElement('div');
    tick.className = 'tl-tick' + (isMajor ? ' major' : '');
    tick.style.left = (t / dur * 100) + '%';
    if (isMajor) {
      const sp = document.createElement('span');
      sp.textContent = step < 1 ? t.toFixed(1) + 's' : fmtClock(t);
      tick.appendChild(sp);
    }
    ruler.appendChild(tick);
  }
}

function updateTimelineUI() {
  if (!E.loaded) return;
  const dur = E.duration || 1;
  const l = clamp(E.trimStart / dur * 100, 0, 100);
  const r = clamp(E.trimEnd / dur * 100, 0, 100);
  $('tlSelection').style.left = l + '%';
  $('tlSelection').style.width = Math.max(0.5, r - l) + '%';
  $('tlDimL').style.width = l + '%';
  $('tlDimR').style.width = Math.max(0, 100 - r) + '%';
  const base = $('tlBaseAudio');
  base.style.left = l + '%';
  base.style.width = Math.max(0.5, r - l) + '%';
  base.classList.toggle('is-gold', E.audioMode === 'music');
  $('tlBaseLabel').textContent = E.audioMode === 'demo' ? L('시범 영상 소리', '示范视频原声') : L('녹음된 원음', '录制原声');
  const mus = $('tlMusic');
  if (E.music.loaded) {
    const st = clamp((E.trimStart + E.music.offset) / dur, 0, 0.999);
    const w = clamp(E.music.duration / dur * 100, 6, 100 - st * 100);
    mus.hidden = false;
    mus.style.left = (st * 100) + '%';
    mus.style.width = w + '%';
    $('tlMusicName').textContent = '↻ ' + E.music.name;
  } else {
    mus.hidden = true;
  }
  updateTimelinePlayhead();
}

function updateTimelinePlayhead() {
  if (!E.loaded) return;
  const lane = $('tlVideoLane');
  const ph = $('tlPlayhead');
  if (!lane || !ph) return;
  const ratio = clamp(E.duration ? E.playhead / E.duration : 0, 0, 1);
  ph.style.left = (lane.offsetLeft + lane.offsetWidth * ratio) + 'px';
}

/* ── 음악 ── */
function setMusicLoading(on) {
  $('edMusicFile').textContent = on ? L('음악을 읽는 중…', '正在读取音乐…') : ($('edMusicFile').textContent || L('선택된 음악 없음', '未选择音乐'));
}

function computePeaks(audioBuffer, bins) {
  const chs = [];
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) chs.push(audioBuffer.getChannelData(c));
  const len = audioBuffer.length;
  const binSize = Math.max(1, Math.floor(len / bins));
  const peaks = new Array(bins).fill(0);
  for (let i = 0; i < bins; i++) {
    const start = i * binSize;
    const end = Math.min(len, start + binSize);
    let max = 0;
    const stride = Math.max(1, Math.floor((end - start) / 256));
    for (let c = 0; c < chs.length; c++) {
      const d = chs[c];
      for (let j = start; j < end; j += stride) {
        const v = Math.abs(d[j]);
        if (v > max) max = v;
      }
    }
    peaks[i] = max;
  }
  const top = Math.max(0.02, ...peaks);
  return peaks.map(p => Math.min(1, Math.pow(p / top, 0.8)));
}

function drawMusicWave() {
  const c = $('tlMusicWave');
  if (!c) return;
  const w = c.clientWidth || 0, h = c.clientHeight || 0;
  if (!w || !h) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const peaks = E.music.peaks;
  if (!peaks || !peaks.length) {
    g.fillStyle = 'rgba(255,231,176,.75)';
    g.font = '600 11px "Noto Sans KR", sans-serif';
    g.textBaseline = 'middle';
    g.fillText('♪', 8, h / 2);
    return;
  }
  g.fillStyle = 'rgba(255,231,176,.85)';
  const n = peaks.length;
  const bw = w / n;
  for (let i = 0; i < n; i++) {
    const bh = Math.max(2, peaks[i] * h * 0.78);
    g.fillRect(i * bw, (h - bh) / 2, Math.max(1, bw * 0.6), bh);
  }
}

async function onMusicFile(file) {
  if (!file) return;
  $('edMusicFile').textContent = L('음악을 읽는 중…', '正在读取音乐…');
  try {
    const buf = await file.arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    const actx = new AC();
    const ab = await actx.decodeAudioData(buf.slice(0));
    const peaks = computePeaks(ab, 220);
    actx.close().catch(() => {});
    if (E.music.url) { try { URL.revokeObjectURL(E.music.url); } catch (e) { /* ignore */ } }
    const url = URL.createObjectURL(file);
    const mu = edMusic();
    mu.src = url;
    mu.loop = true;
    mu.preload = 'auto';
    try { mu.load(); } catch (e) { /* ignore */ }
    E.music = { name: file.name, duration: ab.duration || 0, offset: 0, arrayBuffer: buf, peaks, loaded: true, url };
    E.audioMode = 'music';
    E.music.offset = 0;
    syncAudioUI();
    updateTimelineUI();
    updateEditorMeta();
    requestAnimationFrame(drawMusicWave);
    toast(L(`음악을 불러왔어요 — ${file.name}`, `已导入音乐 — ${file.name}`));
  } catch (e) {
    console.warn('music decode failed', e);
    $('edMusicFile').textContent = E.music.loaded ? E.music.name : L('선택된 음악 없음', '未选择音乐');
    toast(L('이 오디오 파일은 읽을 수 없어요. MP3 · M4A · WAV 파일을 선택해 주세요.', '无法读取此音频文件。请选择 MP3 · M4A · WAV 文件。'));
  }
}

function syncAudioUI() {
  $('audDemo').checked = E.audioMode === 'demo';
  $('audRec').checked = E.audioMode === 'rec';
  $('audMusic').checked = E.audioMode === 'music';
  $('audDemo').disabled = !E.demoUrl;
  if (E.audioMode === 'demo' && !E.demoUrl) E.audioMode = 'rec';
  const note = $('edAudioNote');
  if (!E.demoUrl) {
    note.hidden = false;
    note.textContent = L('외부 링크(유튜브·비리비리) 시범 영상은 브라우저 보안 정책상 소리를 가져올 수 없어요. 녹음된 원음에 내 음악을 입혀 보세요.', '外部链接(YouTube·B站)示范视频受浏览器安全策略限制，无法获取声音。请在录制的原声上添加自己的音乐。');
  } else if (E.audioMode === 'music' && !E.music.loaded) {
    note.hidden = false;
    note.textContent = L('음악 파일(MP3 · M4A · WAV)을 선택하면 타임라인에 올라갑니다.', '选择音乐文件(MP3 · M4A · WAV)后会显示在时间轴上。');
  } else {
    note.hidden = true;
  }
  const box = $('edMusicBox');
  box.classList.toggle('dim', E.audioMode !== 'music');
  $('edMusicFile').textContent = E.music.loaded ? `${E.music.name} · ${fmtClock(E.music.duration)}` : L('선택된 음악 없음', '未选择音乐');
  $('edOffset').max = String(Math.max(1, Math.floor(E.duration || 1)));
  $('edOffset').value = String(clamp(E.music.offset, 0, Number($('edOffset').max)));
  $('edOffsetVal').textContent = (E.music.offset || 0).toFixed(1) + L('초', '秒');
  $('edMusicVol').value = String(Math.round(E.musicVolume * 100));
  $('edMusicVolVal').textContent = Math.round(E.musicVolume * 100) + '%';
  $('edBaseVol').value = String(Math.round(E.baseVolume * 100));
  $('edBaseVolVal').textContent = Math.round(E.baseVolume * 100) + '%';
}

function setAudioMode(mode) {
  if (!E.loaded) return;
  if (mode === 'demo' && !E.demoUrl) { toast(L('외부 링크 모드에서는 시범 소리를 가져올 수 없어요.', '外部链接模式下无法获取示范原声。')); syncAudioUI(); return; }
  E.audioMode = mode;
  edPause();
  syncAudioUI();
  updateTimelineUI();
  if (mode === 'demo' && E.demoUrl) {
    const dm = edDemo();
    if (!dm.getAttribute('src')) { dm.src = E.demoUrl; try { dm.load(); } catch (e) { /* ignore */ } }
  }
  if (mode === 'music' && !E.music.loaded) toast(L('음악 파일을 선택해 주세요.', '请选择音乐文件。'));
}

/* ═══════════════════════════════════════════════════════════════
   내보내기 (Canvas + Web Audio + MediaRecorder)
   ═══════════════════════════════════════════════════════════════ */
function showExportModal(mode) {
  $('exportModal').hidden = false;
  $('exportProgressPane').hidden = mode !== 'progress';
  $('exportResultPane').hidden = mode !== 'result';
  if (mode === 'result') { $('exportResultVideo').currentTime = 0; }
  else { $('exportResultVideo').pause(); }
}

function hideExportModal() {
  $('exportModal').hidden = true;
  try { $('exportResultVideo').pause(); } catch (e) { /* ignore */ }
}

function updateExportProgress(elapsed, total) {
  const p = total ? clamp(elapsed / total, 0, 1) : 0;
  $('exportPct').textContent = Math.round(p * 100) + '%';
  $('exportRingFg').style.strokeDashoffset = String(188.5 * (1 - p));
  $('exportBarFill').style.width = (p * 100).toFixed(1) + '%';
  $('exportElapsed').textContent = fmtClock(elapsed);
  $('exportTotal').textContent = fmtClock(total);
}

async function startExport() {
  if (!E.loaded || E.exporting) return;
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    toast(L('이 브라우저는 영상 내보내기를 지원하지 않아요. 최신 Chrome · Safari를 써 주세요.', '此浏览器不支持视频导出，请使用最新版 Chrome · Safari。'));
    return;
  }
  const srcStart = E.trimStart, srcEnd = E.trimEnd, speed = E.speed || 1;
  const srcLen = srcEnd - srcStart;
  if (srcLen < 0.4) { toast(L('내보내려면 구간이 너무 짧아요. 조금 더 길게 잡아 주세요.', '要导出的区间太短了，请再拉长一些。')); return; }
  if (E.audioMode === 'demo' && !E.demoUrl) { toast(L('시범 소리를 가져올 수 없어요. 다른 오디오를 선택해 주세요.', '无法获取示范原声，请选择其他音频。')); return; }
  if (E.audioMode === 'music' && !E.music.loaded) { toast(L('음악 파일을 먼저 선택해 주세요.', '请先选择音乐文件。')); return; }

  edPause();
  E.exporting = true;
  E.exportCancel = false;
  E.exportFinish = null;
  showExportModal('progress');
  updateExportProgress(0, srcLen / speed);
  $('exportSub').textContent = L('타임라인을 차분히 렌더링하고 있어요. 화면을 유지해 주세요.', '正在平稳渲染时间轴，请保持屏幕开启。');

  const outDur = srcLen / speed;
  const vw = E.width || edVideo().videoWidth || 720;
  const vh = E.height || edVideo().videoHeight || 1280;
  const sc = Math.min(1, 1280 / Math.max(vw, vh));
  const W = Math.max(2, Math.round(vw * sc / 2) * 2);
  const H = Math.max(2, Math.round(vh * sc / 2) * 2);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');

  let xctx = null, dest = null, monitor = null, baseGain = null, musicGainNode = null;
  let exDemo = null, exAudio = null, musicNode = null;
  const extras = [];
  let stoppedFlag = false;

  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    xctx = new AC();
    if (xctx.state === 'suspended') await xctx.resume().catch(() => {});
    dest = xctx.createMediaStreamDestination();
    monitor = xctx.createGain();
    monitor.gain.value = 0.85;
    monitor.connect(xctx.destination);
    baseGain = xctx.createGain();
    baseGain.gain.value = E.baseVolume;
    baseGain.connect(dest); baseGain.connect(monitor);
    musicGainNode = xctx.createGain();
    musicGainNode.gain.value = E.musicVolume;
    musicGainNode.connect(dest); musicGainNode.connect(monitor);

    if (E.audioMode === 'demo') {
      exDemo = document.createElement('video');
      exDemo.src = E.demoUrl; exDemo.playsInline = true; exDemo.preload = 'auto'; exDemo.muted = false;
      exDemo.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;left:-10px;bottom:-10px';
      document.body.appendChild(exDemo); extras.push(exDemo);
      try { await waitEvent(exDemo, 'loadedmetadata', 8000); } catch (e) { /* ignore */ }
      const srcNode = xctx.createMediaElementSource(exDemo);
      srcNode.connect(baseGain);
      const dd = isFinite(exDemo.duration) ? exDemo.duration : 0;
      exDemo.currentTime = dd ? Math.min(srcStart, Math.max(0, dd - 0.05)) : srcStart;
      exDemo.playbackRate = speed;
    } else {
      exAudio = document.createElement('audio');
      exAudio.src = E.url; exAudio.preload = 'auto';
      exAudio.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none';
      document.body.appendChild(exAudio); extras.push(exAudio);
      try { await waitEvent(exAudio, 'loadedmetadata', 8000); } catch (e) { /* ignore */ }
      const srcNode = xctx.createMediaElementSource(exAudio);
      srcNode.connect(baseGain);
      exAudio.currentTime = srcStart;
      exAudio.playbackRate = speed;
    }

    if (E.audioMode === 'music' && E.music.arrayBuffer) {
      const ab = await xctx.decodeAudioData(E.music.arrayBuffer.slice(0));
      musicNode = xctx.createBufferSource();
      musicNode.buffer = ab;
      musicNode.loop = true;
      musicNode.playbackRate.value = speed;
      musicNode.connect(musicGainNode);
    }

    const v = edVideo();
    v.muted = true;
    v.playbackRate = speed;
    try { v.currentTime = srcStart; } catch (e) { /* ignore */ }
    await waitSeek(v, 3000);

    const cs = canvas.captureStream(30);
    const stream = new MediaStream([...cs.getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const { mime, ext } = pickRecorderMime();
    const recOpts = { videoBitsPerSecond: 5000000, audioBitsPerSecond: 128000 };
    if (mime) recOpts.mimeType = mime;
    const rec = new MediaRecorder(stream, recOpts);
    E.exportRecorder = rec;
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(res => { rec.onstop = res; });
    rec.start(200);

    const finish = () => {
      if (stoppedFlag) return;
      stoppedFlag = true;
      try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { /* ignore */ }
      try { v.pause(); } catch (e) { /* ignore */ }
      try { exDemo && exDemo.pause(); } catch (e) { /* ignore */ }
      try { exAudio && exAudio.pause(); } catch (e) { /* ignore */ }
      try { musicNode && musicNode.stop(); } catch (e) { /* ignore */ }
    };
    E.exportFinish = finish;

    await Promise.all([
      v.play().catch(() => {}),
      exDemo ? exDemo.play().catch(() => {}) : Promise.resolve(),
      exAudio ? exAudio.play().catch(() => {}) : Promise.resolve()
    ]);
    if (musicNode) {
      const delayOut = E.music.offset / speed;
      if (delayOut < outDur - 0.05) {
        try { musicNode.start(xctx.currentTime + delayOut); } catch (e) { /* ignore */ }
      }
    }

    const t0 = performance.now();
    const tick = () => {
      if (E.exportCancel) { finish(); return; }
      if (stoppedFlag) return;
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      try { drawCover(g, v, 0, 0, W, H, E.flip); } catch (e) { /* ignore */ }
      const cur = v.currentTime;
      const elapsed = clamp((cur - srcStart) / speed, 0, outDur);
      updateExportProgress(elapsed, outDur);
      if (v.ended || cur >= srcEnd - 0.015 || elapsed >= outDur - 0.025) { finish(); return; }
      if (performance.now() - t0 > (outDur + 6) * 1000) { finish(); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    await stopped;
    E.exportRecorder = null;
    extras.forEach(el => { try { el.pause(); el.removeAttribute('src'); el.load(); el.remove(); } catch (e) { /* ignore */ } });
    try { xctx.close(); } catch (e) { /* ignore */ }
    xctx = null;

    if (E.exportCancel) {
      E.exporting = false;
      E.exportCancel = false;
      hideExportModal();
      toast(L('내보내기를 취소했어요.', '已取消导出。'));
      return;
    }
    const outType = rec.mimeType || mime || 'video/webm';
    const blob = new Blob(chunks, { type: outType });
    if (!blob.size) throw new Error(L('빈 파일이 생성되었어요', '生成了空文件'));
    finalizeExport(blob, extFromMime(outType) || ext || 'webm', outDur);
  } catch (err) {
    console.warn('export failed', err);
    E.exporting = false;
    try { if (E.exportFinish) E.exportFinish(); } catch (e) { /* ignore */ }
    extras.forEach(el => { try { el.pause(); el.remove(); } catch (e) { /* ignore */ } });
    try { if (xctx) xctx.close(); } catch (e) { /* ignore */ }
    hideExportModal();
    toast(L('내보내기에 실패했어요: ', '导出失败：') + (err && err.message ? err.message : L('알 수 없는 오류', '未知错误')), 3600);
  }
}

function canShareFile(file) {
  try {
    return !!(file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
  } catch (e) { return false; }
}

function triggerDownload(url, filename) {
  try {
    const tmpA = document.createElement('a');
    tmpA.href = url;
    tmpA.download = filename;
    tmpA.style.display = 'none';
    document.body.appendChild(tmpA);
    tmpA.click();
    tmpA.remove();
  } catch (e) { /* ignore */ }
}

function finalizeExport(blob, ext, outDur) {
  E.exporting = false;
  E.exportCancel = false;
  const extFinal = ext === 'mp4' ? 'mp4' : 'webm';
  const filename = `${L('태극권_연습', '太极练习')}_${todayStamp()}.${extFinal}`;
  const fileType = blob.type || (extFinal === 'mp4' ? 'video/mp4' : 'video/webm');
  let file = null;
  try { file = new File([blob], filename, { type: fileType }); } catch (e) { file = null; }
  const shareReady = canShareFile(file);
  if (E.resultUrl) { try { URL.revokeObjectURL(E.resultUrl); } catch (e) { /* ignore */ } }
  E.resultUrl = URL.createObjectURL(blob);
  E.lastExport = { blob, file, filename, url: E.resultUrl, size: blob.size, type: fileType, duration: outDur };
  $('exportResultVideo').src = E.resultUrl;
  $('exportFileName').textContent = `${filename} · ${(blob.size / 1048576).toFixed(1)}MB · ${fmtFine(outDur)}`;
  const a = $('btnDownload');
  a.href = E.resultUrl;
  a.download = filename;
  // 공유(사진첩 저장)를 지원하는 모바일 브라우저: 두 버튼을 함께 보여 주고 자동 파일 저장은 하지 않는다.
  $('btnShare').hidden = !shareReady;
  a.classList.toggle('mint', !shareReady);
  a.classList.toggle('dark-ghost', shareReady);
  $('exportTip').textContent = shareReady
    ? L('사진첩에 저장을 누르면 공유 창이 열려요. 공유 창에서 ‘비디오 저장’을 누르면 사진첩에 저장됩니다.', '点击“保存到相册”会打开分享面板，在分享面板中选择“存储视频”即可保存到相册。')
    : L('저장 버튼이 열리지 않으면 영상을 길게 눌러 ‘비디오 저장’을 선택하세요.', '如果没有弹出保存按钮，请长按视频并选择“存储视频”。');
  showExportModal('result');
  // PC 등 공유를 지원하지 않는 환경에서만 자동으로 한 번 내려받기 시도
  if (!shareReady) triggerDownload(E.resultUrl, filename);
  // 편집기 상태 복구
  const v = edVideo();
  v.muted = true;
  v.playbackRate = E.speed;
  try { v.currentTime = clamp(E.playhead, E.trimStart, E.trimEnd); } catch (e) { /* ignore */ }
  updateEditorPlayUI();
  toast(shareReady ? L('내보내기 완료! 사진첩에 저장을 눌러 주세요.', '导出完成！请点击“保存到相册”。') : L('내보내기 완료! 파일로 저장했어요.', '导出完成！已保存为文件。'));
}

/* ═══════════════════════════════════════════════════════════════
   가이드 렌더
   ═══════════════════════════════════════════════════════════════ */
function renderGuide() {
  const pr = D.principles;
  $('principlesBox').innerHTML = `
    <div class="gp-head"><span class="cn">${pr.cn}</span><h2>${pr.title}</h2><p>${pr.desc}</p></div>
    <div class="gp-grid">${pr.items.map(it => `<div class="gp-item"><h3><b>${it.hanzi}</b><i>${it.pinyin}</i><span>${it.ko}</span></h3><p>${it.desc}</p></div>`).join('')}</div>
    <div class="gp-breath">${pr.breath}</div>`;

  $('formList').innerHTML = D.forms.map(f => `
    <article class="form-card paper" data-no="${f.no}">
      <div class="form-head">
        <div class="form-no ${f.cn.length > 1 ? 'long' : ''}">${f.cn}</div>
        <div class="form-titles">
          <div class="form-hanzi">${f.hanzi}</div>
          <div class="form-pinyin">${f.pinyin}</div>
          <div class="form-ko">${f.ko}</div>
        </div>
      </div>
      <p class="form-summary">${f.summary}</p>
      <ul class="form-cues">${f.cues.map(c => `<li data-tag="${c.tag}"><span class="cue-tag">${c.tag}</span><span>${c.text}</span></li>`).join('')}</ul>
    </article>`).join('');

  $('guideFan').innerHTML = D.fan.map(sec => {
    let body = '';
    if (sec.type === 'grid') {
      body = `<div class="gs-grid">${sec.items.map(it => `<div class="gs-item"><h3>${it.cn ? `<span class="cn">${it.cn}</span>` : ''}${it.py ? `<span class="py">${it.py}</span>` : ''}<span>${it.ko || ''}</span></h3><p>${it.desc}</p></div>`).join('')}</div>`;
    } else if (sec.type === 'list') {
      body = `<div class="gs-grid">${sec.items.map(it => `<div class="gs-item"><h3><span>${it.b}</span></h3><p>${it.desc}</p></div>`).join('')}</div>`;
    } else if (sec.type === 'breath') {
      body = `<div class="breath-strip">${D.breath.boxes.map(b => `<div class="breath-box"><b>${b.b}</b><span>${b.s}</span></div>`).join('')}</div>
              <ul class="breath-list">${D.breath.list.map(x => `<li>${x}</li>`).join('')}</ul>`;
    } else if (sec.type === 'steps') {
      body = `<ol class="gs-steps">${sec.items.map(it => `<li><b>${it.b}</b> — ${it.desc}</li>`).join('')}</ol>${sec.warn ? `<p class="gs-warn">${sec.warn}</p>` : ''}`;
    }
    return `<section class="guide-section paper"><div class="gs-head"><span class="gs-cn">${sec.cn}</span><h2>${sec.title}</h2></div><p class="gs-intro">${sec.intro}</p>${body}</section>`;
  }).join('') + renderFanForm();
}

function renderFanForm() {
  const ff = D.fanForm;
  if (!ff) return '';
  const fanCls = f => f.includes('开') && f.includes('合') ? 'mix' : (f.includes('开') ? 'open' : 'closed');
  const head = `<section class="guide-section paper fan-route-head"><div class="gs-head"><span class="gs-cn">${ff.cn}</span><h2>${ff.title}</h2></div><p class="gs-intro">${ff.intro}</p></section>`;
  const sections = ff.sections.map(sec => `
    <section class="guide-section paper fan-route" data-sec="${sec.no}">
      <div class="gs-head"><span class="gs-cn">${sec.cn}</span><h2>${sec.title}</h2></div>
      <p class="gs-intro">${sec.intro}</p>
      <div class="fan-route-grid">${sec.items.map(f => `
        <article class="fanmove" data-no="${f.no}" data-fan="${fanCls(f.fan)}">
          <div class="fm-top">
            <span class="fm-no">${f.no}</span>
            <div class="fm-titles">
              <div class="fm-hanzi">${f.cn}${f.trad ? `<span class="fm-trad">${f.trad}</span>` : ''}</div>
              <div class="fm-py">${f.py}${f.tradPy ? ` · ${f.tradPy}` : ''}</div>
              <div class="fm-ko">${f.ko}${f.koTrad ? ` <i>(${f.koTrad})</i>` : ''}</div>
            </div>
            <span class="fm-fan">${f.fan}</span>
          </div>
          <p class="fm-cue">${f.cue}</p>
        </article>`).join('')}</div>
    </section>`).join('');
  return head + sections;
}

/* ═══════════════════════════════════════════════════════════════
   이벤트 바인딩
   ═══════════════════════════════════════════════════════════════ */
function bindTabs() {
  $('tabPractice').addEventListener('click', () => showTab('practice'));
  $('tabGuide').addEventListener('click', () => showTab('guide'));
  $('tabEditor').addEventListener('click', () => showTab('editor'));
  $('brandHome').addEventListener('click', e => { e.preventDefault(); showTab('practice'); });
  $('guideTabForms').addEventListener('click', () => switchGuide('forms'));
  $('guideTabFan').addEventListener('click', () => switchGuide('fan'));
}
function switchGuide(which) {
  const forms = which === 'forms';
  $('guideForms').hidden = !forms;
  $('guideFan').hidden = forms;
  $('guideTabForms').classList.toggle('is-active', forms);
  $('guideTabFan').classList.toggle('is-active', !forms);
  $('guideTabForms').setAttribute('aria-selected', forms ? 'true' : 'false');
  $('guideTabFan').setAttribute('aria-selected', forms ? 'false' : 'true');
}

function bindPractice() {
  // 첫 제스처에서 오디오 그래프 준비 (iOS Safari 자동재생 정책)
  document.addEventListener('pointerdown', () => { ensureAudio(); }, { once: true, capture: true });

  $('preset24').addEventListener('click', () => selectPreset('24'));
  $('presetFan').addEventListener('click', () => selectPreset('fan'));
  $('btnOwnVideo').addEventListener('click', () => $('ownVideoInput').click());
  $('ownVideoInput').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name)) { toast(L('영상 파일을 선택해 주세요.', '请选择视频文件。')); return; }
    const url = URL.createObjectURL(file);
    loadLocalSource({ type: 'custom', url, name: file.name, full: file.name, cn: L('내 영상', '我的视频') });
    toast(L('내 영상을 불러왔어요. 바로 따라 연습해 보세요.', '已导入我的视频，马上跟着练起来吧。'));
  });

  $('btnYtToggle').addEventListener('click', () => {
    const row = $('ytRow');
    row.hidden = !row.hidden;
    $('btnYtToggle').setAttribute('aria-expanded', row.hidden ? 'false' : 'true');
    if (!row.hidden) $('ytUrlInput').focus();
  });
  const addLink = () => {
    const raw = $('ytUrlInput').value;
    const bili = parseBilibili(raw);
    if (bili && bili.short) {
      toast(L('b23.tv 단축 링크는 여기서 펼칠 수 없어요. 브라우저에서 연 뒤 주소창의 bilibili.com/video/BV… 전체 주소를 복사해 붙여넣어 주세요.', 'b23.tv 短链无法在此展开。请在浏览器中打开后，复制地址栏里 bilibili.com/video/BV… 的完整地址粘贴到这里。'), 4600);
      return;
    }
    if (bili) {
      closeLinkRow();
      loadBilibili(bili);
      return;
    }
    const id = parseYouTubeId(raw);
    if (id) {
      closeLinkRow();
      loadYouTube(id);
      return;
    }
    toast(L('링크에서 영상 주소를 찾지 못했어요. 유튜브(youtu.be/…, youtube.com/watch?v=…) 또는 비리비리(bilibili.com/video/BV…) 전체 주소를 넣어 주세요.', '未从链接中找到视频地址。请输入 YouTube(youtu.be/…、youtube.com/watch?v=…) 或哔哩哔哩(bilibili.com/video/BV…) 的完整地址。'), 4600);
  };
  $('btnYtAdd').addEventListener('click', addLink);
  $('ytUrlInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });

  // 시범 비디오 이벤트
  const v = demoVideo();
  v.addEventListener('loadeddata', () => {
    if (isYtMode()) return;
    $('demoPlaceholder').hidden = true;
    updateDemoProgress(v.currentTime);
    updatePlayUI();
  });
  v.addEventListener('canplay', () => { if (!isYtMode()) $('demoPlaceholder').hidden = true; });
  v.addEventListener('timeupdate', () => {
    if (isYtMode()) return;
    updateDemoProgress(v.currentTime);
    checkAbLoop(v.currentTime);
  });
  v.addEventListener('play', () => { playUiCache = null; updatePlayUI(); });
  v.addEventListener('pause', () => { playUiCache = null; updatePlayUI(); });
  v.addEventListener('ended', () => { playUiCache = null; updatePlayUI(); });
  v.addEventListener('error', () => {
    if (isYtMode()) return;
    setDemoPlaceholder(L('시범 영상을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', '无法加载示范视频，请稍后重试。'), true);
  });
  v.addEventListener('seeked', () => {
    const ab = P.ab;
    if (ab.seeking) { ab.seeking = false; clearTimeout(ab.seekTimer); }
    if (ab.on && ab.resume) {
      ab.resume = false;
      if (v.paused) v.play().catch(() => {});
    }
  });

  // 재생 · 처음부터
  $('btnPlay').addEventListener('click', () => toggleDemoPlay());
  $('btnRestart').addEventListener('click', () => {
    seekDemo(0);
    if (!demoIsPlaying()) toggleDemoPlay(true);
  });

  // 배속
  $('speedSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-speed]');
    if (!b) return;
    setDemoSpeed(parseFloat(b.dataset.speed));
  });

  // 거울 반전 · 분할 · 위치
  $('btnDemoMirror').addEventListener('click', () => {
    P.mirror = !P.mirror;
    applyDemoMirror();
  });
  $('btnSplitOrient').addEventListener('click', () => {
    P.split = P.split === 'stack' ? 'side' : 'stack';
    // 2분할에서 비율을 직접 고른 상태라면 분할 방향에 맞춰 비율 표시를 갱신
    if (P.recMode === 'split' && P.recRatio !== 'auto') {
      P.recRatio = P.split === 'side' ? '16:9' : '9:16';
      applyRecRatioUI();
      savePrefs();
    }
    applySplitUI();
    applyRecModeUI();
    updateTrackOverlay();
  });
  $('btnSwap').addEventListener('click', () => {
    P.swap = !P.swap;
    $('stageWrap').dataset.swap = P.swap ? 'true' : 'false';
    $('btnSwap').setAttribute('aria-pressed', P.swap ? 'true' : 'false');
  });

  // 진행 바
  $('demoSeek').addEventListener('input', e => {
    const dur = demoDuration();
    if (!dur) return;
    const t = parseFloat(e.target.value) / 100 * dur;
    seekDemo(t);
  });

  // A-B 반복
  $('btnSetA').addEventListener('click', () => setAbPoint('a'));
  $('btnSetB').addEventListener('click', () => setAbPoint('b'));
  $('btnAbToggle').addEventListener('click', () => {
    const ab = P.ab;
    const { a, b } = ab;
    if (!(a != null && b != null && b > a)) { toast(L('A 지점과 B 지점을 먼저 지정해 주세요.', '请先设定 A 点和 B 点。')); return; }
    ab.on = !ab.on;
    if (ab.on) {
      startAbLoop();
      const t = demoCurrentTime();
      if (t < a || t >= b - 0.05) seekDemo(a);
    } else {
      stopAbLoop();
    }
    updateAbMarkers();
    updateDemoProgress(demoCurrentTime());
  });
  $('btnAbClear').addEventListener('click', () => { resetAb(); updateDemoProgress(demoCurrentTime()); });

  // 체크박스 · 마이크 · 카메라
  $('chkCountdown').addEventListener('change', e => { P.countdown = e.target.checked; });
  $('chkDemoSound').addEventListener('change', e => {
    P.demoAudible = e.target.checked;
    const a = ensureAudio();
    if (a && a.demoGain) a.demoGain.gain.value = P.demoAudible ? 1 : 0;
    else demoVideo().muted = !P.demoAudible;
  });
  $('btnMic').addEventListener('click', () => setMic(!P.micOn));
  $('btnCamEnable').addEventListener('click', () => { enableCamera(); });
  $('btnCamEnable2').addEventListener('click', () => {
    if (P.cam.on) { disableCamera(); toast(L('카메라를 껐어요.', '已关闭摄像头。')); }
    else enableCamera();
  });
  $('btnCamFlip').addEventListener('click', () => { if (!P.rec.active) flipCamera(); });
  $('btnLens').addEventListener('click', () => { if (!P.rec.active) toggleLens(); });

  // 내 카메라 화면 메타데이터가 준비되면 힌트(녹화 비율 안내)와 트래킹 가이드를 갱신
  selfVideo().addEventListener('loadedmetadata', () => { applyRecModeUI(); updateTrackOverlay(); });

  // 녹화 방식 (내 모습만 / 2분할 같이)
  $('recModeSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-recmode]');
    if (!b || b.disabled || P.rec.active) return;
    if (b.dataset.recmode === 'split' && isEmbedMode()) { toast(L('외부 링크 모드에서는 내 모습만 녹화돼요.', '外部链接模式下只录下你的画面。')); return; }
    P.recMode = b.dataset.recmode;
    applyRecModeUI();
    updateTrackOverlay();
  });

  // 녹화 비율 (가로 16:9 / 세로 9:16 / 자동)
  $('recRatioSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-ratio]');
    if (!b || b.disabled || P.rec.active) return;
    P.recRatio = b.dataset.ratio;
    // 2분할 같이: 비율 선택이 분할 방향(좌우 1280×720 / 상하 720×1280)과 바로 연결된다.
    if (P.recMode === 'split' && P.recRatio !== 'auto') {
      P.split = P.recRatio === '16:9' ? 'side' : 'stack';
      applySplitUI();
    }
    applyRecRatioUI();
    applyRecModeUI();
    updateTrackOverlay();
    savePrefs();
  });

  // 자동 트래킹
  $('btnTrack').addEventListener('click', () => { if (!P.rec.active) setTrack(!P.track.on); });

  // 녹화
  $('btnRecord').addEventListener('click', onRecordClick);
  $('btnStop').addEventListener('click', stopRecording);
  $('btnGoEditor').addEventListener('click', () => showTab('editor'));
}

function bindEditor() {
  edVideo().addEventListener('seeked', () => {
    if (E.loopSeeking) { E.loopSeeking = false; clearTimeout(E.loopTimer); }
  });
  $('btnEmptyPractice').addEventListener('click', () => showTab('practice'));
  $('btnEmptyLoad').addEventListener('click', () => $('edLoadInput').click());
  $('btnEdLoad').addEventListener('click', () => $('edLoadInput').click());
  $('edLoadInput').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) openEditorWithFile(file);
  });

  // 미리보기 컨트롤
  $('edPlay').addEventListener('click', () => edPlayToggle());
  $('edFlipToggle').addEventListener('click', () => {
    if (!E.loaded) return;
    E.flip = !E.flip;
    edVideo().classList.toggle('flipped', E.flip);
    $('edFlipToggle').setAttribute('aria-pressed', E.flip ? 'true' : 'false');
    updateEditorMeta();
  });
  $('edSpeedSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-speed]');
    if (!b || !E.loaded) return;
    E.speed = parseFloat(b.dataset.speed);
    $('edSpeedSeg').querySelectorAll('button').forEach(x => x.classList.toggle('is-active', x === b));
    const v = edVideo();
    v.playbackRate = E.speed;
    const ra = edRecAudio(); ra.playbackRate = E.speed;
    const dm = edDemo(); dm.playbackRate = E.speed;
    const mu = edMusic(); mu.playbackRate = E.speed;
    if (E.playing) resyncMonitors(E.playhead);
    updateEditorMeta();
  });
  $('btnTrimReset').addEventListener('click', () => {
    if (!E.loaded) return;
    edPause();
    E.trimStart = 0;
    E.trimEnd = E.duration;
    E.playhead = clamp(E.playhead, 0, E.duration);
    syncMonitorsQuiet(E.playhead);
    updateTimelineUI();
    updateEditorTimeUI();
  });

  // 오디오 모드
  $('edAudioModes').addEventListener('change', e => {
    const r = e.target.closest('input[name="audMode"]');
    if (!r) return;
    setAudioMode(r.value);
  });
  $('btnMusicPick').addEventListener('click', () => $('musicInput').click());
  $('musicInput').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) onMusicFile(f);
  });
  $('edOffset').addEventListener('input', e => {
    E.music.offset = clamp(parseFloat(e.target.value) || 0, 0, E.duration || 0);
    $('edOffsetVal').textContent = E.music.offset.toFixed(1) + L('초', '秒');
    updateTimelineUI();
    if (E.playing) resyncMonitors(E.playhead);
    else syncMonitorsQuiet(E.playhead);
  });
  $('edMusicVol').addEventListener('input', e => {
    E.musicVolume = clamp(parseInt(e.target.value, 10) / 100, 0, 1.5);
    $('edMusicVolVal').textContent = Math.round(E.musicVolume * 100) + '%';
    edMusic().volume = clamp(E.musicVolume, 0, 1);
  });
  $('edBaseVol').addEventListener('input', e => {
    E.baseVolume = clamp(parseInt(e.target.value, 10) / 100, 0, 1.5);
    $('edBaseVolVal').textContent = Math.round(E.baseVolume * 100) + '%';
    edRecAudio().volume = clamp(E.baseVolume, 0, 1);
    edDemo().volume = clamp(E.baseVolume, 0, 1);
  });

  // 내보내기
  $('btnExport').addEventListener('click', startExport);
  $('btnExport2').addEventListener('click', startExport);
  $('btnExportCancel').addEventListener('click', () => {
    E.exportCancel = true;
    if (E.exportFinish) { try { E.exportFinish(); } catch (e) { /* ignore */ } }
    $('exportSub').textContent = L('취소하는 중…', '正在取消…');
  });
  $('btnExportAgain').addEventListener('click', () => hideExportModal());
  // iOS Safari에서는 navigator.share()를 클릭 핸들러 안에서 바로(await 없이) 호출해야 공유 창이 열린다.
  $('btnShare').addEventListener('click', () => {
    const ex = E.lastExport;
    if (!ex || !ex.file) return;
    const file = ex.file;
    let shared = false;
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        shared = true;
      }
    } catch (e) { shared = false; }
    if (!shared) {
      triggerDownload(ex.url, ex.filename);
      toast(L('이 브라우저는 공유를 지원하지 않아 파일로 다운로드했어요.', '此浏览器不支持分享，已改为下载文件。'), 3600);
      return;
    }
    navigator.share({ files: [file], title: L('태극권 연습', '太极练习') })
      .then(() => toast(L('사진첩 저장이 완료됐어요!', '已保存到相册！'), 3600))
      .catch(err => {
        if (err && err.name === 'AbortError') return; // 사용자가 공유 창을 닫음
        if (err && err.name === 'NotAllowedError') {
          toast(L('공유 창을 열 수 없어요. ‘💾 파일로 다운로드’를 눌러 주세요.', '无法打开分享面板。请点击“💾 下载文件”。'), 4000);
          return;
        }
        triggerDownload(ex.url, ex.filename);
        toast(L('공유를 열지 못해 파일로 다운로드했어요.', '未能打开分享，已改为下载文件。'), 3600);
      });
  });

  // 내보내기 모달 닫기 (✕ 버튼 · 바깥 클릭)
  $('btnExportClose').addEventListener('click', () => {
    if (E.exporting) { E.exportCancel = true; if (E.exportFinish) { try { E.exportFinish(); } catch (e) { /* ignore */ } } return; }
    hideExportModal();
  });
  $('exportModal').addEventListener('click', e => {
    if (e.target === $('exportModal') && !E.exporting) hideExportModal();
  });
}

function bindTimeline() {
  const body = $('tlBody'), lane = $('tlVideoLane');
  let drag = null;

  const scrubTo = clientX => {
    if (!E.loaded) return;
    const r = lane.getBoundingClientRect();
    const ratio = clamp((clientX - r.left) / (r.width || 1), 0, 1);
    edPause();
    const t = ratio * E.duration;
    E.playhead = t;
    try { edVideo().currentTime = t; } catch (e) { /* ignore */ }
    syncMonitorsQuiet(t);
    updateTimelineUI();
    updateEditorTimeUI();
  };

  body.addEventListener('pointerdown', e => {
    if (!E.loaded) return;
    const hL = e.target.closest('#trimHandleL');
    const hR = e.target.closest('#trimHandleR');
    const mus = e.target.closest('#tlMusic');
    if (hL || hR) {
      e.preventDefault(); e.stopPropagation();
      const el = hL || hR;
      drag = { type: hL ? 'trimL' : 'trimR', id: e.pointerId };
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      edPause();
      return;
    }
    if (mus) {
      e.preventDefault(); e.stopPropagation();
      const r = lane.getBoundingClientRect();
      drag = { type: 'music', id: e.pointerId, x0: e.clientX, offset0: E.music.offset, laneW: r.width || 1 };
      try { mus.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      return;
    }
    e.preventDefault();
    edPause();
    drag = { type: 'scrub', id: e.pointerId };
    scrubTo(e.clientX);
  });

  body.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || !E.loaded) return;
    if (drag.type === 'scrub') { scrubTo(e.clientX); return; }
    const r = lane.getBoundingClientRect();
    const ratio = clamp((e.clientX - r.left) / (r.width || 1), 0, 1);
    const t = ratio * E.duration;
    if (drag.type === 'trimL') {
      E.trimStart = clamp(t, 0, E.trimEnd - 0.3);
    } else if (drag.type === 'trimR') {
      E.trimEnd = clamp(t, E.trimStart + 0.3, E.duration);
    } else if (drag.type === 'music') {
      const dt = (e.clientX - drag.x0) / drag.laneW * E.duration;
      E.music.offset = clamp(drag.offset0 + dt, 0, Math.max(0, E.duration - 0.1));
      $('edOffset').value = E.music.offset.toFixed(1);
      $('edOffsetVal').textContent = E.music.offset.toFixed(1) + L('초', '秒');
    }
    updateTimelineUI();
    updateEditorTimeUI();
  });

  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const type = drag.type;
    drag = null;
    if (type === 'trimL' || type === 'trimR') {
      const t = clamp(E.playhead, E.trimStart, E.trimEnd);
      E.playhead = t;
      try { edVideo().currentTime = t; } catch (err) { /* ignore */ }
      syncMonitorsQuiet(t);
      updateTimelineUI();
      updateEditorTimeUI();
      updateTimelinePlayhead();
    } else if (type === 'music') {
      if (E.playing) resyncMonitors(E.playhead);
      else syncMonitorsQuiet(E.playhead);
    }
  };
  body.addEventListener('pointerup', endDrag);
  body.addEventListener('pointercancel', endDrag);
}

/* ═══════════════════════════════════════════════════════════════
   시작
   ═══════════════════════════════════════════════════════════════ */
function applySplitUI() {
  $('stageWrap').dataset.split = P.split;
  $('btnSplitOrient').setAttribute('aria-pressed', P.split === 'side' ? 'true' : 'false');
  $('splitLabel').textContent = P.split === 'stack' ? L('좌우 분할', '左右分屏') : L('위아래 분할', '上下分屏');
}

function init() {
  renderGuide();
  bindTabs();
  bindPractice();
  bindEditor();
  bindTimeline();
  loadPrefs();
  // 넓은 화면(태블릿 가로·PC)에서는 좌우 분할을 기본으로
  if (window.innerWidth >= 860) P.split = 'side';
  applySplitUI();
  syncCamUI();
  syncMicUI();
  syncRecordUI();
  applyRecRatioUI();
  updateSourceUI();
  syncTrackUI();
  updateCamFacingUI();
  updateTrackOverlay();
  loadLocalSource({ type: 'preset', preset: '24', url: PRESETS['24'].url, name: PRESETS['24'].short, full: PRESETS['24'].full, cn: PRESETS['24'].cn });
  // 카메라는 첫 진입 후 조용히 요청
  setTimeout(() => { enableCamera().catch(() => {}); }, 300);
}

/* 검증·디버깅용 읽기 전용 핸들(사용 기능에는 영향 없음) */
try {
  window.TAICHI_DEBUG = {
    get rec() { return { active: P.rec.active, W: P.rec.W, H: P.rec.H, mode: P.rec.mode, ratio: P.rec.ratio, trackOn: P.rec.trackOn, canvas: P.rec.canvas }; },
    get track() { return { on: P.track.on, cx: P.track.cx, cy: P.track.cy, rawX: P.track.rawX, rawY: P.track.rawY, conf: P.track.conf }; },
    get cam() {
      return {
        on: P.cam.on, facing: P.cam.facing, w: selfVideo().videoWidth, h: selfVideo().videoHeight,
        lensPref: P.cam.lensPref, lensKind: P.cam.lensKind, lensLabel: P.cam.lensLabel,
        zoom: P.cam.zoom, zoomMin: P.cam.zoomMin, zoomMax: P.cam.zoomMax, hasZoom: P.cam.hasZoom, canUltra: P.cam.canUltra
      };
    },
    get state() { return { recMode: P.recMode, recRatio: P.recRatio, split: P.split, eff: effectiveRecMode() }; },
    computeRecSize, getTrackCrop, selfCropRect, selfPanelAspect, trackZoom, trackZoomFor,
    TRACK_ZOOM_ULTRA, TRACK_ZOOM_WIDE, recLandscapeHint
  };
} catch (e) { /* ignore */ }

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
