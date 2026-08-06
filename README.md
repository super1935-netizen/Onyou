<!DOCTYPE html>
<html lang="ko">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>온유함으로 땅을 차지하라!</title>
    <!-- Google Fonts -->
    <link href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Noto+Sans+KR:wght@400;700;900&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg-primary: #121212;
            --bg-card: #1e1e1e;
            --text-primary: #ffffff;
            --text-secondary: #aaaaaa;
            --accent-gold: #ffd700;
            --accent-red: #ff4757;
            --border-color: #333333;
            --brightness: 100%;
        }

        body.light-mode {
            --bg-primary: #f5f6fa;
            --bg-card: #ffffff;
            --text-primary: #2f3640;
            --text-secondary: #718093;
            --border-color: #dcdde1;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            user-select: none;
            font-family: 'Noto Sans KR', sans-serif;
        }

        body {
            background-color: #000;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            overflow: hidden;
        }

        /* 모바일 뷰포트 컨테이너 */
        #app-container {
            width: 100%;
            max-width: 480px;
            height: 100vh;
            max-height: 920px;
            background-color: var(--bg-primary);
            color: var(--text-primary);
            position: relative;
            display: flex;
            flex-direction: column;
            filter: brightness(var(--brightness));
            overflow: hidden;
            box-shadow: 0 0 20px rgba(0,0,0,0.8);
        }

        /* 헤더 영역 */
        header {
            position: absolute;
            top: 18%;
            width: 100%;
            text-align: center;
            z-index: 100;
            transition: all 0.8s cubic-bezier(0.68, -0.55, 0.27, 1.55);
        }

        header.in-game {
            top: 10px;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            background: rgba(0,0,0,0.4);
            backdrop-filter: blur(5px);
            padding: 8px 0;
        }

        .main-title {
            font-family: 'Black Han Sans', sans-serif;
            font-size: 1.8rem;
            color: var(--accent-gold);
            text-shadow: 2px 2px 4px rgba(0,0,0,0.8), 0 0 10px rgba(255, 215, 0, 0.5);
            transition: all 0.8s ease;
        }

        header.in-game .main-title {
            font-size: 1.2rem;
        }

        /* 교차하는 칼 에니메이션 */
        .swords-container {
            font-size: 2.2rem;
            margin-top: 15px;
            display: inline-block;
            transition: all 0.8s ease;
            position: relative;
        }

        .swords-container.morphing {
            animation: swordCross 1.2s ease-in-out infinite alternate;
        }

        @keyframes swordCross {
            0% { transform: scale(1) rotate(0deg); }
            100% { transform: scale(1.25) rotate(15deg); }
        }

        /* 로그인 후 칼 챙챙 애니메이션 */
        .swords-container.clash-action {
            animation: swordClash 0.5s ease 2;
        }

        @keyframes swordClash {
            0% { transform: scale(1) rotate(0deg); }
            50% { transform: scale(1.4) rotate(-30deg) translateX(-5px); }
            100% { transform: scale(1) rotate(0deg); }
        }

        header.in-game .swords-container {
            margin-top: 0;
            font-size: 1.3rem;
        }

        /* 로그인/회원가입/비밀번호 찾기 폼 영역 */
        #auth-section {
            position: absolute;
            bottom: 8%;
            width: 85%;
            left: 7.5%;
            background: var(--bg-card);
            padding: 24px;
            border-radius: 16px;
            border: 1px solid var(--border-color);
            box-shadow: 0 10px 25px rgba(0,0,0,0.5);
            transition: opacity 0.5s ease, transform 0.5s ease;
            z-index: 90;
        }

        .auth-tab {
            display: flex;
            margin-bottom: 15px;
            border-bottom: 1px solid var(--border-color);
        }

        .auth-tab button {
            flex: 1;
            padding: 8px;
            background: none;
            border: none;
            color: var(--text-secondary);
            font-weight: bold;
            cursor: pointer;
        }

        .auth-tab button.active {
            color: var(--accent-gold);
            border-bottom: 2px solid var(--accent-gold);
        }

        .input-group {
            margin-bottom: 12px;
            text-align: left;
        }

        .input-group label {
            font-size: 0.75rem;
            color: var(--text-secondary);
            display: block;
            margin-bottom: 4px;
        }

        .input-group input {
            width: 100%;
            padding: 10px;
            border-radius: 8px;
            border: 1px solid var(--border-color);
            background: var(--bg-primary);
            color: var(--text-primary);
            outline: none;
        }

        .checkbox-group {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 0.85rem;
            margin-bottom: 15px;
        }

        .btn-primary {
            width: 100%;
            padding: 12px;
            border: none;
            border-radius: 8px;
            background: linear-gradient(45deg, #f1c40f, #e67e22);
            color: #fff;
            font-weight: bold;
            font-size: 1rem;
            cursor: pointer;
            box-shadow: 0 4px 10px rgba(230, 126, 34, 0.4);
        }

        /* 메인 게임 화면 */
        #game-section {
            display: none;
            flex: 1;
            flex-direction: column;
            position: relative;
            height: 100%;
            padding-top: 60px;
            padding-bottom: 60px;
        }

        /* 지도 및 점유 현황 레이아웃 */
        .map-wrapper {
            position: relative;
            width: 92%;
            margin: 10px auto;
            aspect-ratio: 3 / 4;
            background-image: url('13541.jpg');
            background-size: contain;
            background-position: center;
            background-repeat: no-repeat;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 15px rgba(0,0,0,0.5);
            border: 2px solid var(--border-color);
        }

        /* 10x10 (100 분할) 땅따먹기 그리드 */
        #grid-container {
            display: grid;
            grid-template-columns: repeat(10, 1fr);
            grid-template-rows: repeat(10, 1fr);
            width: 100%;
            height: 100%;
            position: absolute;
            top: 0;
            left: 0;
        }

        .grid-cell {
            border: none; /* 보이지 않는 칸 */
            transition: background-color 0.4s ease;
            opacity: 0.65;
        }

        /* 우측 상단 플로팅 플레이어 현황 리스트 */
        .leaderboard-overlay {
            position: absolute;
            top: 70px;
            right: 15px;
            width: 140px;
            background: rgba(0, 0, 0, 0.75);
            backdrop-filter: blur(5px);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 10px;
            padding: 8px;
            font-size: 0.75rem;
            z-index: 80;
            max-height: 150px;
            overflow-y: auto;
        }

        .leaderboard-title {
            font-weight: bold;
            color: var(--accent-gold);
            margin-bottom: 5px;
            border-bottom: 1px solid #444;
            padding-bottom: 3px;
        }

        .player-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 4px;
        }

        .player-color-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            display: inline-block;
            margin-right: 4px;
        }

        /* 하단 메인 UI 탭 버튼 */
        .bottom-nav {
            position: absolute;
            bottom: 0;
            width: 100%;
            height: 60px;
            background: var(--bg-card);
            border-top: 1px solid var(--border-color);
            display: flex;
            z-index: 100;
        }

        .nav-item {
            flex: 1;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            font-size: 0.8rem;
            color: var(--text-secondary);
            cursor: pointer;
        }

        .nav-item.active {
            color: var(--accent-gold);
            font-weight: bold;
        }

        .nav-item span {
            font-size: 1.2rem;
            margin-bottom: 2px;
        }

        /* 탭 모달 모음 */
        .tab-content {
            display: none;
            position: absolute;
            bottom: 60px;
            left: 0;
            width: 100%;
            height: calc(100% - 120px);
            background: rgba(0,0,0,0.85);
            backdrop-filter: blur(10px);
            z-index: 95;
            padding: 20px;
            overflow-y: auto;
        }

        .tab-content.active {
            display: block;
        }

        .tab-header {
            font-size: 1.2rem;
            font-weight: bold;
            color: var(--accent-gold);
            margin-bottom: 15px;
            border-bottom: 1px solid var(--border-color);
            padding-bottom: 8px;
        }

        /* 미션 스타일 */
        .mission-sub-tabs {
            display: flex;
            gap: 10px;
            margin-bottom: 15px;
        }

        .mission-sub-tab {
            flex: 1;
            padding: 8px;
            background: var(--bg-card);
            border: 1px solid var(--border-color);
            color: var(--text-secondary);
            border-radius: 6px;
            cursor: pointer;
            text-align: center;
        }

        .mission-sub-tab.active {
            background: var(--accent-gold);
            color: #000;
            font-weight: bold;
        }

        .timer-box {
            font-size: 0.8rem;
            color: var(--accent-red);
            margin-bottom: 10px;
            text-align: right;
        }

        .mission-card {
            background: var(--bg-card);
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 10px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            border: 1px solid var(--border-color);
        }

        .mission-info h4 { font-size: 0.95rem; margin-bottom: 4px; }
        .mission-info p { font-size: 0.75rem; color: var(--text-secondary); }

        .btn-sm {
            padding: 6px 12px;
            border: none;
            border-radius: 6px;
            background: var(--accent-gold);
            color: #000;
            font-weight: bold;
            font-size: 0.8rem;
            cursor: pointer;
        }

        .btn-sm:disabled {
            background: #555;
            color: #888;
            cursor: not-allowed;
        }

        /* 내 정보 스타일 */
        .info-stat-card {
            background: var(--bg-card);
            padding: 15px;
            border-radius: 10px;
            margin-bottom: 15px;
            text-align: center;
            border: 1px solid var(--border-color);
        }

        .info-stat-card .val {
            font-size: 2rem;
            font-weight: 900;
            color: var(--accent-gold);
        }

        .completed-mission-list {
            list-style: none;
        }

        .completed-mission-item {
            background: var(--bg-card);
            padding: 10px;
            border-radius: 6px;
            margin-bottom: 8px;
            display: flex;
            justify-content: space-between;
            font-size: 0.85rem;
            border: 1px solid var(--border-color);
        }

        /* 설정 스타일 */
        .setting-item {
            margin-bottom: 20px;
            background: var(--bg-card);
            padding: 15px;
            border-radius: 8px;
            border: 1px solid var(--border-color);
        }

        .setting-item label {
            display: block;
            margin-bottom: 10px;
            font-size: 0.9rem;
        }

        .setting-item input[type="range"] {
            width: 100%;
        }

        /* 게임 클리어 오버레이 */
        #clear-modal {
            display: none;
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.92);
            z-index: 200;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            text-align: center;
            padding: 20px;
        }

        #clear-modal h1 {
            font-family: 'Black Han Sans', sans-serif;
            color: var(--accent-gold);
            font-size: 2rem;
            margin-bottom: 15px;
            animation: bounce 1s infinite alternate;
        }

        #clear-modal .clear-badge {
            font-size: 3rem;
            color: #2ecc71;
            margin-bottom: 20px;
        }

        @keyframes bounce {
            0% { transform: translateY(0); }
            100% { transform: translateY(-10px); }
        }
    </style>
</head>
<body>

<div id="app-container">
    <!-- 헤더 (제목 및 크로스 칼) -->
    <header id="main-header">
        <div class="main-title">온유함으로 땅을 차지하라!</div>
        <div class="swords-container morphing" id="swords">⚔️</div>
    </header>

    <!-- 1. 인증/로그인 섹션 -->
    <div id="auth-section">
        <div class="auth-tab">
            <button id="tab-btn-login" class="active" onclick="switchAuthTab('login')">로그인</button>
            <button id="tab-btn-signup" onclick="switchAuthTab('signup')">회원가입</button>
            <button id="tab-btn-find" onclick="switchAuthTab('find')">비번찾기</button>
        </div>

        <!-- 로그인 폼 -->
        <form id="login-form" onsubmit="handleLogin(event)">
            <div class="input-group">
                <label for="login-id">아이디</label>
                <input type="text" id="login-id" required>
            </div>
            <div class="input-group">
                <label for="login-pw">비밀번호</label>
                <input type="password" id="login-pw" required>
            </div>
            <div class="checkbox-group">
                <input type="checkbox" id="remember-id">
                <label for="remember-id">아이디 저장</label>
            </div>
            <button type="submit" class="btn-primary">접속하기</button>
        </form>

        <!-- 회원가입 폼 -->
        <form id="signup-form" style="display:none;" onsubmit="handleSignup(event)">
            <div class="input-group">
                <label for="signup-id">아이디</label>
                <input type="text" id="signup-id" required>
            </div>
            <div class="input-group">
                <label for="signup-pw">비밀번호</label>
                <input type="password" id="signup-pw" required>
            </div>
            <div class="input-group">
                <label for="signup-color-question">질문: 가장 좋아하는 색깔은?</label>
                <input type="text" id="signup-color-question" placeholder="비밀번호 찾기용 답변" required>
            </div>
            <button type="submit" class="btn-primary">가입하고 스타팅 포인트 받기</button>
        </form>

        <!-- 비밀번호 찾기 폼 -->
        <form id="find-form" style="display:none;" onsubmit="handleFindPw(event)">
            <div class="input-group">
                <label for="find-id">아이디</label>
                <input type="text" id="find-id" required>
            </div>
            <div class="input-group">
                <label for="find-color-answer">가장 좋아하는 색깔은?</label>
                <input type="text" id="find-color-answer" placeholder="회원가입 시 입력한 색깔" required>
            </div>
            <button type="submit" class="btn-primary">비밀번호 확인</button>
        </form>
    </div>

    <!-- 2. 게임 메인 섹션 -->
    <div id="game-section">
        <!-- 실시간 참가자 현황 (우측 플로팅) -->
        <div class="leaderboard-overlay">
            <div class="leaderboard-title">참가자 점유율</div>
            <div id="leaderboard-list">
                <!-- JS 동적 생성 -->
            </div>
        </div>

        <!-- 지도 / 100분할 그리드 -->
        <div class="map-wrapper">
            <div id="grid-container">
                <!-- 10x10 = 100개의 셀 자동 생성 -->
            </div>
        </div>

        <!-- 하단 3개 탭 컨텐츠 -->
        <!-- [1] 미션 탭 -->
        <div id="tab-missions" class="tab-content">
            <div class="tab-header">개척 미션</div>
            <div class="mission-sub-tabs">
                <button class="mission-sub-tab active" id="btn-sub-daily" onclick="switchMissionSubTab('daily')">일일 미션 (+0.05%)</button>
                <button class="mission-sub-tab" id="btn-sub-weekly" onclick="switchMissionSubTab('weekly')">주간 미션 (+0.1%)</button>
            </div>
            <div class="timer-box" id="mission-timer">초기화 남은 시간: 계산 중...</div>
            <div id="mission-list">
                <!-- 미션 목록 동적 생성 -->
            </div>
        </div>

        <!-- [2] 내 정보 탭 -->
        <div id="tab-myinfo" class="tab-content">
            <div class="tab-header">내 개척 정보</div>
            <div class="info-stat-card">
                <div style="font-size: 0.85rem; color: var(--text-secondary);">현재 나의 기여 개척도</div>
                <div class="val" id="my-progress-text">0.00%</div>
            </div>
            <div class="tab-header" style="font-size: 1rem;">완수한 미션 내역</div>
            <ul class="completed-mission-list" id="completed-mission-list">
                <!-- 완수 미션 기록 -->
            </ul>
        </div>

        <!-- [3] 설정 탭 -->
        <div id="tab-settings" class="tab-content">
            <div class="tab-header">환경 설정</div>
            <div class="setting-item">
                <label for="brightness-slider">화면 밝기 조절</label>
                <input type="range" id="brightness-slider" min="30" max="100" value="100" oninput="adjustBrightness(this.value)">
            </div>
            <div class="setting-item">
                <div class="checkbox-group" style="margin-bottom:0;">
                    <input type="checkbox" id="theme-toggle" onchange="toggleTheme(this.checked)">
                    <label for="theme-toggle" style="margin-bottom:0;">다크 모드 해제 (라이트 모드)</label>
                </div>
            </div>
        </div>

        <!-- 하단 네비게이션 바 -->
        <nav class="bottom-nav">
            <div class="nav-item" onclick="openTab('missions')" id="nav-missions">
                <span>📜</span>미션
            </div>
            <div class="nav-item" onclick="openTab('myinfo')" id="nav-myinfo">
                <span>👤</span>내 정보
            </div>
            <div class="nav-item" onclick="openTab('settings')" id="nav-settings">
                <span>⚙️</span>설정
            </div>
        </nav>
    </div>

    <!-- 3. 게임 클리어 연출 모달 -->
    <div id="clear-modal">
        <div class="clear-badge">🏆</div>
        <h1>온유함으로 땅을 차지하라!</h1>
        <p style="color: #fff; font-size: 1.2rem; margin-bottom: 20px;">강릉시 전 지역 100% 개척 완료!</p>
        <button class="btn-primary" onclick="closeClearModal()">확인</button>
    </div>
</div>

<script>
    /* ===================================================
       1. 상태 관리 & 로컬 스토리지 DB 로직
    =================================================== */
    const STORAGE_KEY_USERS = 'ON_USERS_DB_V1';
    const STORAGE_KEY_CURRENT_USER = 'ON_CURRENT_USER_V1';
    const STORAGE_KEY_SAVED_ID = 'ON_SAVED_ID_V1';
    
    // 네 귀퉁이 스타팅 포인트 모서리 좌표 지정 (10x10 그리드 기준 Index)
    const CORNER_STARTS = [0, 9, 90, 99]; // 좌상, 우상, 좌하, 우하

    let db = {
        users: JSON.parse(localStorage.getItem(STORAGE_KEY_USERS)) || {}
    };

    let currentUser = null;
    let timerInterval = null;
    let currentMissionType = 'daily';

    // 기본 샘플 미션 데이터
    const MISSION_DATA = {
        daily: [
            { id: 'd1', title: '강릉 성산면 둘러보기', desc: '지역 지도를 확인하고 출석하기' },
            { id: 'd2', title: '온유함 마음 다지기', desc: '협동 수칙 읽고 동의하기' },
            { id: 'd3', title: '일일 이웃 응원', desc: '개척자들과 인사 나누기' }
        ],
        weekly: [
            { id: 'w1', title: '주간 강릉시 전역 탐방', desc: '주간 미션 수행하기' },
            { id: 'w2', title: '주간 온유함의 실천', desc: '주간 협동 땅따먹기 기여하기' }
        ]
    };

    // 초기화 및 자동 아이디 불러오기
    window.onload = () => {
        const savedId = localStorage.getItem(STORAGE_KEY_SAVED_ID);
        if (savedId) {
            document.getElementById('login-id').value = savedId;
            document.getElementById('remember-id').checked = true;
        }
        initGridUI();
    };

    /* ===================================================
       2. 인증 및 계정 로직 (회원가입, 비밀번호 찾기)
    =================================================== */
    function switchAuthTab(tab) {
        document.querySelectorAll('.auth-tab button').forEach(b => b.classList.remove('active'));
        document.getElementById(`tab-btn-${tab}`).classList.add('active');

        document.getElementById('login-form').style.display = tab === 'login' ? 'block' : 'none';
        document.getElementById('signup-form').style.display = tab === 'signup' ? 'block' : 'none';
        document.getElementById('find-form').style.display = tab === 'find' ? 'block' : 'none';
    }

    function generateRandomColor() {
        const colors = ['#e74c3c', '#3498db', '#2ecc71', '#9b59b6', '#f1c40f', '#1abc9c', '#e67e22'];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    // 스타팅 포인트 중복 감시 및 할당 로직
    function getUniqueStartingPoint() {
        const usedStarts = Object.values(db.users).map(u => u.startPoint);
        const available = CORNER_STARTS.filter(p => !usedStarts.includes(p));
        if (available.length > 0) {
            return available[Math.floor(Math.random() * available.length)];
        }
        // 모서리가 다 찬 경우 그리드 내부 임의의 중복되지 않는 위치 지정
        let randomPoint;
        do {
            randomPoint = Math.floor(Math.random() * 100);
        } while (usedStarts.includes(randomPoint));
        return randomPoint;
    }

    function handleSignup(e) {
        e.preventDefault();
        const id = document.getElementById('signup-id').value.trim();
        const pw = document.getElementById('signup-pw').value.trim();
        const colorAnswer = document.getElementById('signup-color-question').value.trim();

        if (db.users[id]) {
            alert('이미 존재하는 아이디입니다.');
            return;
        }

        const newUser = {
            id: id,
            pw: pw,
            colorAnswer: colorAnswer,
            userColor: generateRandomColor(),
            startPoint: getUniqueStartingPoint(),
            progressPercent: 0.0,
            completedMissions: {} // { missionId: count }
        };

        db.users[id] = newUser;
        localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(db.users));
        alert('회원가입이 완료되었습니다! 로그인 해주세요.');
        switchAuthTab('login');
        document.getElementById('login-id').value = id;
    }

    function handleFindPw(e) {
        e.preventDefault();
        const id = document.getElementById('find-id').value.trim();
        const answer = document.getElementById('find-color-answer').value.trim();

        const user = db.users[id];
        if (!user) {
            alert('존재하지 않는 아이디입니다.');
            return;
        }

        if (user.colorAnswer.toLowerCase() === answer.toLowerCase()) {
            alert(`[비밀번호 찾기 성공]\n${id} 님의 비밀번호는 [ ${user.pw} ] 입니다.`);
        } else {
            alert('질문 답변(가장 좋아하는 색깔)이 일치하지 않습니다.');
        }
    }

    function handleLogin(e) {
        e.preventDefault();
        const id = document.getElementById('login-id').value.trim();
        const pw = document.getElementById('login-pw').value.trim();
        const remember = document.getElementById('remember-id').checked;

        const user = db.users[id];
        if (!user || user.pw !== pw) {
            alert('아이디 또는 비밀번호가 올바르지 않습니다.');
            return;
        }

        if (remember) {
            localStorage.setItem(STORAGE_KEY_SAVED_ID, id);
        } else {
            localStorage.removeItem(STORAGE_KEY_SAVED_ID);
        }

        currentUser = user;
        startInGameTransition();
    }

    /* ===================================================
       3. 메인 전환 및 애니메이션 연출
    =================================================== */
    function startInGameTransition() {
        // 인증창 숨김
        document.getElementById('auth-section').style.opacity = '0';
        setTimeout(() => {
            document.getElementById('auth-section').style.display = 'none';
        }, 500);

        // 헤더 위로 이동 및 칼 챙챙 애니메이션
        const header = document.getElementById('main-header');
        const swords = document.getElementById('swords');

        header.classList.add('in-game');
        swords.classList.remove('morphing');
        
        // 칼 두번 챙챙 애니메이션 트리거
        setTimeout(() => {
            swords.classList.add('clash-action');
        }, 600);

        // 게임 화면 표시
        setTimeout(() => {
            document.getElementById('game-section').style.display = 'flex';
            updateGameMapUI();
            updateLeaderboard();
            startTimers();
        }, 800);
    }

    /* ===================================================
       4. 땅따먹기 100분할 그리드 & 확장 로직
    =================================================== */
    function initGridUI() {
        const gridContainer = document.getElementById('grid-container');
        gridContainer.innerHTML = '';
        for (let i = 0; i < 100; i++) {
            const cell = document.createElement('div');
            cell.className = 'grid-cell';
            cell.id = `grid-cell-${i}`;
            gridContainer.appendChild(cell);
        }
    }

    // 각 플레이어의 진행도(%)에 따라 스타팅 포인트에서 상하좌우(BFS)로 영역 채우기
    function updateGameMapUI() {
        // 전체 그리드 초기화
        for (let i = 0; i < 100; i++) {
            const cell = document.getElementById(`grid-cell-${i}`);
            cell.style.backgroundColor = 'transparent';
        }

        let totalOccupiedCells = 0;

        // 플레이어별 차지 영역 계산
        Object.values(db.users).forEach(user => {
            if (user.progressPercent <= 0) return;

            // 1%당 1칸의 완전 영역 차지
            const cellsToFill = Math.floor(user.progressPercent);
            if (cellsToFill <= 0) return;

            const occupied = calculateBFSExpansion(user.startPoint, cellsToFill);
            totalOccupiedCells += occupied.length;

            occupied.forEach(idx => {
                const cell = document.getElementById(`grid-cell-${idx}`);
                if (cell) {
                    cell.style.backgroundColor = user.userColor;
                }
            });
        });

        // 100% 개척 완료 체크
        if (totalOccupiedCells >= 100) {
            document.getElementById('clear-modal').style.display = 'flex';
        }
    }

    // 상하좌우 확장을 위한 BFS 알고리즘
    function calculateBFSExpansion(startIdx, count) {
        const result = [];
        const visited = new Set();
        const queue = [startIdx];
        visited.add(startIdx);

        while (queue.length > 0 && result.length < count) {
            const current = queue.shift();
            result.push(current);

            const r = Math.floor(current / 10);
            const c = current % 10;

            // 상하좌우 이웃 탐색
            const neighbors = [];
            if (r > 0) neighbors.push((r - 1) * 10 + c); // 상
            if (r < 9) neighbors.push((r + 1) * 10 + c); // 하
            if (c > 0) neighbors.push(r * 10 + (c - 1)); // 좌
            if (c < 9) neighbors.push(r * 10 + (c + 1)); // 우

            for (const n of neighbors) {
                if (!visited.has(n)) {
                    visited.add(n);
                    queue.push(n);
                }
            }
        }
        return result;
    }

    function updateLeaderboard() {
        const list = document.getElementById('leaderboard-list');
        list.innerHTML = '';

        Object.values(db.users).forEach(user => {
            const row = document.createElement('div');
            row.className = 'player-row';
            row.innerHTML = `
                <div>
                    <span class="player-color-dot" style="background:${user.userColor}"></span>
                    <span>${user.id}</span>
                </div>
                <strong>${user.progressPercent.toFixed(2)}%</strong>
            `;
            list.appendChild(row);
        });
    }

    /* ===================================================
       5. 미션 & 타이머 로직
    =================================================== */
    function switchMissionSubTab(type) {
        currentMissionType = type;
        document.getElementById('btn-sub-daily').classList.toggle('active', type === 'daily');
        document.getElementById('btn-sub-weekly').classList.toggle('active', type === 'weekly');
        renderMissions();
    }

    function renderMissions() {
        const container = document.getElementById('mission-list');
        container.innerHTML = '';

        const missions = MISSION_DATA[currentMissionType];
        missions.forEach(m => {
            const card = document.createElement('div');
            card.className = 'mission-card';
            card.innerHTML = `
                <div class="mission-info">
                    <h4>${m.title}</h4>
                    <p>${m.desc}</p>
                </div>
                <button class="btn-sm" onclick="completeMission('${m.id}')">완수하기</button>
            `;
            container.appendChild(card);
        });
    }

    function completeMission(missionId) {
        if (!currentUser) return;

        const increment = currentMissionType === 'daily' ? 0.05 : 0.10;
        currentUser.progressPercent += increment;

        // 미션 완수 카운트 저장
        if (!currentUser.completedMissions[missionId]) {
            currentUser.completedMissions[missionId] = 0;
        }
        currentUser.completedMissions[missionId]++;

        // DB 업데이트
        db.users[currentUser.id] = currentUser;
        localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(db.users));

        alert(`미션을 완수했습니다! 땅 개척도 +${increment}% 상승!`);
        
        updateGameMapUI();
        updateLeaderboard();
        updateMyInfoUI();
    }

    // 일일(밤 12시), 주간(일요일 밤 12시) 타이머
    function startTimers() {
        if (timerInterval) clearInterval(timerInterval);
        
        timerInterval = setInterval(() => {
            const now = new Date();
            let target = new Date();

            if (currentMissionType === 'daily') {
                // 매일 밤 12시(00:00:00)까지 남은 시간
                target.setHours(24, 0, 0, 0);
            } else {
                // 매주 일요일 밤 12시까지 남은 시간
                const day = now.getDay();
                const diffDays = (7 - day) % 7;
                target.setDate(now.getDate() + diffDays);
                target.setHours(24, 0, 0, 0);
            }

            const diff = target - now;
            const hours = String(Math.floor(diff / (1000 * 60 * 60))).padStart(2, '0');
            const minutes = String(Math.floor((diff / (1000 * 60)) % 60)).padStart(2, '0');
            const seconds = String(Math.floor((diff / 1000) % 60)).padStart(2, '0');

            document.getElementById('mission-timer').innerText = 
                `${currentMissionType === 'daily' ? '일일' : '주간'} 미션 초기화 남은 시간: ${hours}:${minutes}:${seconds}`;
        }, 1000);
    }

    /* ===================================================
       6. UI 탭 제어 & 내 정보 & 설정 로직
    =================================================== */
    function openTab(tabName) {
        document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

        document.getElementById(`tab-${tabName}`).classList.add('active');
        document.getElementById(`nav-${tabName}`).classList.add('active');

        if (tabName === 'missions') {
            renderMissions();
        } else if (tabName === 'myinfo') {
            updateMyInfoUI();
        }
    }

    function updateMyInfoUI() {
        if (!currentUser) return;
        document.getElementById('my-progress-text').innerText = `${currentUser.progressPercent.toFixed(2)}%`;

        const list = document.getElementById('completed-mission-list');
        list.innerHTML = '';

        const allMissions = [...MISSION_DATA.daily, ...MISSION_DATA.weekly];
        let hasRecords = false;

        allMissions.forEach(m => {
            const count = currentUser.completedMissions[m.id] || 0;
            if (count > 0) {
                hasRecords = true;
                const li = document.createElement('li');
                li.className = 'completed-mission-item';
                li.innerHTML = `<span>${m.title}</span> <strong>${count}회 완료</strong>`;
                list.appendChild(li);
            }
        });

        if (!hasRecords) {
            list.innerHTML = '<li class="completed-mission-item" style="justify-content:center; color:#888;">완수한 미션 내역이 없습니다.</li>';
        }
    }

    function adjustBrightness(val) {
        document.documentElement.style.setProperty('--brightness', `${val}%`);
    }

    function toggleTheme(isLight) {
        if (isLight) {
            document.body.classList.add('light-mode');
        } else {
            document.body.classList.remove('light-mode');
        }
    }

    function closeClearModal() {
        document.getElementById('clear-modal').style.display = 'none';
    }
</script>
</body>
</html>
