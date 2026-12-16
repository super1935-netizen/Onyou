import { createInitialState, SAVE_VERSION, type GameState } from './state';

const KEY = 'basketball-idle-save';

/**
 * 저장소. 현재는 localStorage (Android WebView 에서도 앱 데이터로 유지됨).
 * 추후 클라우드 저장(Google Play Games Saved Games 등)으로 교체할 때 이 파일만 바꾸면 된다.
 */
export function save(state: GameState): void {
  state.lastSaved = Date.now();
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function load(): GameState | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return migrate(JSON.parse(raw));
  } catch (e) {
    console.error('세이브 파일 손상', e);
    return null;
  }
}

export function reset(): void {
  localStorage.removeItem(KEY);
}

/** 이전 버전 세이브를 현재 구조로 변환. 새 필드는 기본값으로 채운다. */
export function migrate(data: Partial<GameState>): GameState {
  const base = createInitialState(data.lastSaved ?? Date.now());
  const merged: GameState = {
    ...base,
    ...data,
    stats: { ...base.stats, ...data.stats },
    totals: { ...base.totals, ...data.totals },
    settings: { ...base.settings, ...data.settings },
    minigames: {
      shoot: { ...base.minigames.shoot, ...data.minigames?.shoot },
      steal: { ...base.minigames.steal, ...data.minigames?.steal },
      pass: { ...base.minigames.pass, ...data.minigames?.pass },
    },
    history: data.history ?? [],
  };
  // if ((data.version ?? 0) < 2) { ... } 처럼 버전별 변환을 여기에 추가
  merged.version = SAVE_VERSION;
  return merged;
}
