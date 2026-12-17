// 빌드 확인용: 프로그램에 넣을 Audiveris로 예제 PDF를 실제로 인식해 봅니다.
//   node selftest.js 예제.pdf      (AUDIVERIS_JAVA / AUDIVERIS_HOME / TESSDATA_PREFIX 필요)
const fs = require('fs');
const path = require('path');
const pdf = process.argv[2];
process.env.WORK_DIR = process.env.WORK_DIR || path.join(require('os').tmpdir(), 'score-reader-selftest');
const server = require(path.join(__dirname, '..', 'server', 'server.js'));

(async () => {
  const port = await server.start(18900, '127.0.0.1');
  const base = 'http://127.0.0.1:' + port + '/api/';
  const health = await (await fetch(base + 'health')).json();
  console.log('health', JSON.stringify(health));
  if (!health.audiveris) throw new Error('Audiveris를 찾지 못했습니다');
  const res = await fetch(base + 'omr', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: fs.readFileSync(pdf) });
  const { id, error } = await res.json();
  if (!id) throw new Error('업로드 실패: ' + error);
  for (let i = 0; i < 150; i++) {
    await new Promise(r => setTimeout(r, 2000));
    const s = await (await fetch(base + 'omr/' + id)).json();
    if (s.status === 'error') throw new Error('인식 실패: ' + s.message);
    if (s.status === 'done') {
      const buf = Buffer.from(await (await fetch(base + 'omr/' + id + '/result')).arrayBuffer());
      console.log('인식 성공:', s.elapsed + '초,', buf.length, 'bytes');
      if (buf.length < 500) throw new Error('결과가 너무 작습니다');
      process.exit(0);
    }
  }
  throw new Error('시간 초과');
})().catch(e => { console.error(e.message || e); process.exit(1); });
