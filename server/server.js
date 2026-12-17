/*
 * 온유 악보 서버
 *  - score-app(웹 화면)을 제공하고
 *  - PDF 악보를 Audiveris(악보 인식 프로그램)로 MusicXML(.mxl)로 바꿔 줍니다.
 *
 * 외부 패키지 없이 Node.js 18 이상에서 실행됩니다.
 *
 * API
 *   GET  /api/health              → { ok, audiveris }
 *   POST /api/omr                 (본문: PDF 파일 그대로, Content-Type: application/pdf)
 *                                 → { id }
 *   GET  /api/omr/:id             → { status: queued|running|done|error, position, elapsed, message, results }
 *   GET  /api/omr/:id/result?n=0  → .mxl 파일 (n번째 악장)
 *
 * 환경 변수
 *   PORT              기본 8080
 *   HOST              기본 0.0.0.0
 *   AUDIVERIS_CMD     Audiveris 실행 파일 경로 (기본: PATH 에서 'Audiveris')
 *   OMR_LANG          문자 인식 언어 (기본 eng+kor)
 *   OMR_CONCURRENCY   동시에 인식할 개수 (기본 1)
 *   OMR_TIMEOUT_SEC   한 파일 인식 제한 시간 (기본 600초)
 *   MAX_UPLOAD_MB     업로드 최대 크기 (기본 30MB)
 *   MAX_QUEUE         대기열 최대 길이 (기본 20)
 */
'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = process.env.HOST || '0.0.0.0';
const AUDIVERIS = process.env.AUDIVERIS_CMD || 'Audiveris';
const OMR_LANG = process.env.OMR_LANG || 'eng+kor';
const CONCURRENCY = Math.max(1, parseInt(process.env.OMR_CONCURRENCY || '1', 10));
const TIMEOUT_MS = parseInt(process.env.OMR_TIMEOUT_SEC || '600', 10) * 1000;
const MAX_UPLOAD = parseFloat(process.env.MAX_UPLOAD_MB || '30') * 1024 * 1024;
const MAX_QUEUE = parseInt(process.env.MAX_QUEUE || '20', 10);
const STATIC_DIR = path.resolve(process.env.STATIC_DIR || path.join(__dirname, '..', 'score-app'));
const WORK_DIR = process.env.WORK_DIR || path.join(os.tmpdir(), 'onyou-omr');
const JOB_TTL_MS = 60 * 60 * 1000; // 결과 보관 1시간

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
};

/* ---------------- 작업 대기열 ---------------- */
const jobs = new Map();
const queue = [];
let running = 0;

function log(...a) { console.log(new Date().toISOString(), ...a); }

let audiverisOk = null;
function checkAudiveris() {
  return new Promise((resolve) => {
    let done = false;
    const p = spawn(AUDIVERIS, ['-help'], { stdio: 'ignore' });
    const t = setTimeout(() => { if (!done) { done = true; p.kill('SIGKILL'); resolve(true); } }, 20000);
    p.on('error', () => { if (!done) { done = true; clearTimeout(t); resolve(false); } });
    p.on('exit', () => { if (!done) { done = true; clearTimeout(t); resolve(true); } });
  });
}

function pump() {
  while (running < CONCURRENCY && queue.length) {
    const job = queue.shift();
    running++;
    runJob(job).catch(e => {
      job.status = 'error';
      job.message = '인식 중 오류: ' + e.message;
      log('job', job.id, 'error', e.message);
    }).finally(() => {
      running--;
      job.finishedAt = Date.now();
      pump();
    });
  }
}

async function runJob(job) {
  job.status = 'running';
  job.startedAt = Date.now();
  const outDir = path.join(job.dir, 'out');
  await fsp.mkdir(outDir, { recursive: true });
  const args = [
    '-batch',
    '-option', 'org.audiveris.omr.text.Language.defaultSpecification=' + OMR_LANG,
    '-export',
    '-output', outDir,
    '--', job.pdf,
  ];
  log('job', job.id, 'start');
  const logs = [];
  const code = await new Promise((resolve, reject) => {
    const p = spawn(AUDIVERIS, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = (d) => { logs.push(d.toString()); if (logs.length > 400) logs.shift(); };
    p.stdout.on('data', keep);
    p.stderr.on('data', keep);
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('시간 초과 (' + (TIMEOUT_MS / 1000) + '초)')); }, TIMEOUT_MS);
    p.on('error', (e) => { clearTimeout(t); reject(new Error('Audiveris를 실행할 수 없습니다: ' + e.message)); });
    p.on('exit', (c) => { clearTimeout(t); resolve(c); });
  });

  const files = (await fsp.readdir(outDir)).filter(f => /\.mxl$/i.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!files.length) {
    const text = logs.join('');
    const reason = /no staves|No staff/i.test(text) ? '오선(보표)을 찾지 못했습니다.' :
      /resolution|interline|too small/i.test(text) ? '악보 이미지 해상도가 너무 낮습니다. 300dpi 이상으로 스캔해 주세요.' :
        '악보를 인식하지 못했습니다.';
    job.status = 'error';
    job.message = reason + ' (깨끗한 인쇄본 PDF일수록 잘 인식됩니다)';
    log('job', job.id, 'no output, exit', code);
    return;
  }
  job.results = files.map(f => path.join(outDir, f));
  job.status = 'done';
  log('job', job.id, 'done', files.join(','), ((Date.now() - job.startedAt) / 1000).toFixed(1) + 's');
}

async function cleanup() {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.finishedAt && now - job.finishedAt > JOB_TTL_MS) {
      jobs.delete(id);
      fsp.rm(job.dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
setInterval(cleanup, 5 * 60 * 1000).unref();

/* ---------------- HTTP ---------------- */
function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('파일이 너무 큽니다 (최대 ' + Math.round(limit / 1048576) + 'MB)'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleUpload(req, res) {
  if (audiverisOk === false) return sendJSON(res, 503, { error: '이 서버에 악보 인식 프로그램(Audiveris)이 설치되어 있지 않습니다.' });
  if (queue.length >= MAX_QUEUE) return sendJSON(res, 503, { error: '대기 중인 악보가 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  const buf = await readBody(req, MAX_UPLOAD);
  if (buf.length < 5 || buf.slice(0, 5).toString('latin1') !== '%PDF-') return sendJSON(res, 400, { error: 'PDF 파일이 아닙니다.' });
  const id = crypto.randomBytes(12).toString('hex');
  const dir = path.join(WORK_DIR, id);
  await fsp.mkdir(dir, { recursive: true });
  const pdf = path.join(dir, 'score.pdf');
  await fsp.writeFile(pdf, buf);
  const job = { id, dir, pdf, status: 'queued', createdAt: Date.now(), results: [], message: '' };
  jobs.set(id, job);
  queue.push(job);
  log('job', id, 'queued', (buf.length / 1024).toFixed(0) + 'KB');
  pump();
  sendJSON(res, 202, { id });
}

function jobStatus(job) {
  const now = Date.now();
  return {
    status: job.status,
    position: job.status === 'queued' ? queue.indexOf(job) + 1 : 0,
    elapsed: job.startedAt ? Math.round(((job.finishedAt || now) - job.startedAt) / 1000) : 0,
    message: job.message,
    results: job.results.length,
  };
}

async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(STATIC_DIR, '.' + rel);
  if (!file.startsWith(STATIC_DIR + path.sep) && file !== STATIC_DIR) { res.writeHead(403); return res.end(); }
  try {
    const st = await fsp.stat(file);
    if (!st.isFile()) throw new Error('not file');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': /\/vendor\//.test(rel) ? 'public, max-age=86400' : 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('찾을 수 없습니다');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/api/health' && req.method === 'GET') {
      return sendJSON(res, 200, { ok: true, audiveris: !!audiverisOk, queue: queue.length, running });
    }
    if (p === '/api/omr' && req.method === 'POST') return await handleUpload(req, res);
    let m;
    if ((m = p.match(/^\/api\/omr\/([0-9a-f]{24})$/)) && req.method === 'GET') {
      const job = jobs.get(m[1]);
      if (!job) return sendJSON(res, 404, { error: '작업을 찾을 수 없습니다 (1시간이 지나면 삭제됩니다).' });
      return sendJSON(res, 200, jobStatus(job));
    }
    if ((m = p.match(/^\/api\/omr\/([0-9a-f]{24})\/result$/)) && req.method === 'GET') {
      const job = jobs.get(m[1]);
      if (!job || job.status !== 'done') return sendJSON(res, 404, { error: '결과가 없습니다.' });
      const n = Math.max(0, Math.min(job.results.length - 1, parseInt(url.searchParams.get('n') || '0', 10) || 0));
      const data = await fsp.readFile(job.results[n]);
      res.writeHead(200, { 'Content-Type': 'application/vnd.recordare.musicxml', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
      return res.end(data);
    }
    if (p.startsWith('/api/')) return sendJSON(res, 404, { error: '없는 주소입니다.' });
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return await serveStatic(req, res, p);
  } catch (e) {
    log('error', e.message);
    if (!res.headersSent) sendJSON(res, e.status || 500, { error: e.message });
    else res.end();
  }
});

(async () => {
  await fsp.mkdir(WORK_DIR, { recursive: true });
  audiverisOk = await checkAudiveris();
  server.listen(PORT, HOST, () => {
    log('온유 악보 서버: http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT);
    log('Audiveris:', audiverisOk ? '사용 가능 (' + AUDIVERIS + ')' : '찾을 수 없음 — PDF 자동 인식이 꺼집니다');
  });
})();
