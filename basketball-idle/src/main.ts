import './style.css';
import { Game } from './game';

const root = document.getElementById('app')!;
const game = new Game(root);
game.start();

// 디버깅용 (브라우저 콘솔에서 window.game.state 확인)
(window as unknown as { game: Game }).game = game;
