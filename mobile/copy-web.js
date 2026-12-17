// score-app(웹 화면)을 앱 안에 넣을 www 폴더로 복사합니다.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'score-app');
const dst = path.join(__dirname, 'www');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true, filter: (p) => !/README\.md$/.test(p) });
console.log('copied', src, '->', dst);
