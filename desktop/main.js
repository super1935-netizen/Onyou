// 악보 리더기 — Windows 프로그램
// 프로그램 안에 들어 있는 인식 서버(Audiveris)를 켜고, 그 화면을 창으로 띄웁니다.
// 같은 와이파이의 휴대폰 앱은 이 PC의 서버에 연결해 PDF를 인식합니다.
const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const PORT = 17800;   // 휴대폰 앱이 기본으로 찾는 포트
let win = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(boot);
}

function resource(...p) {
  // 설치된 프로그램: resources 폴더 / 개발 중: desktop/bundle, 저장소 폴더
  return app.isPackaged ? path.join(process.resourcesPath, ...p) : null;
}

async function boot() {
  Menu.setApplicationMenu(null);
  let serverDir, bundle;
  if (app.isPackaged) {
    serverDir = resource('onyou', 'server');
    bundle = (...p) => resource(...p);
  } else {
    serverDir = path.join(__dirname, '..', 'server');
    bundle = (...p) => path.join(__dirname, 'bundle', ...p);
  }
  const javaExe = bundle('jre', 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  if (fs.existsSync(javaExe)) {
    process.env.AUDIVERIS_JAVA = javaExe;
    process.env.AUDIVERIS_HOME = bundle('audiveris');
    process.env.TESSDATA_PREFIX = bundle('tessdata');
  }
  process.env.WORK_DIR = path.join(app.getPath('temp'), 'score-reader-omr');
  if (app.isPackaged) process.env.STATIC_DIR = resource('onyou', 'score-app');

  let port;
  try {
    const server = require(path.join(serverDir, 'server.js'));
    port = await server.start(PORT, '0.0.0.0');
  } catch (e) {
    dialog.showErrorBox('악보 리더기', '프로그램을 시작하지 못했습니다.\n\n' + (e && e.message || e));
    app.quit();
    return;
  }

  win = new BrowserWindow({
    width: 1320, height: 900, minWidth: 720, minHeight: 520,
    title: '악보 리더기',
    icon: app.isPackaged ? undefined : path.join(__dirname, '..', 'score-app', 'icons', 'icon-512.png'),
    backgroundColor: '#f7f3ec',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  const home = 'http://127.0.0.1:' + port + '/';
  // 바깥 링크는 기본 브라우저로 엽니다
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(home)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(home)) { e.preventDefault(); shell.openExternal(url); }
  });
  win.loadURL(home);
}

app.on('window-all-closed', () => app.quit());
