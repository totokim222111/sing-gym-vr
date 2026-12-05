import controls from './developerControls.html?raw';
import { mountLanding } from '../flow/landing';
import { GAME_NAME } from '../flow/tuning';
import './style.css';

const page = location.pathname.split('/').pop();
const query = new URLSearchParams(location.search);
const hasDeveloperOptions = Array.from(query.keys()).some(key=>key!=='env'&&key!=='mood'&&key!=='coach'&&key!=='hitdebug'&&key!=='mode');
export const developerPage = page === 'dev.html' || query.has('demo') ||
  (page === 'play.html' && (import.meta.env.DEV || hasDeveloperOptions));
document.title = developerPage ? GAME_NAME + ' · 개발자 모드' : GAME_NAME;
document.body.insertAdjacentHTML('beforeend', controls);
document.body.classList.toggle('game-page', !developerPage);
if (!developerPage) mountLanding();
void import('./play').catch(error => {
  const status = document.getElementById('landing-status') ?? document.getElementById('status');
  if (status) status.textContent = '게임을 열 수 없습니다. ' + String(error);
});

