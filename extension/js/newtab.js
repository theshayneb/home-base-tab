import { startBoxes } from './boxes.js';
import { dayOf } from './dates.js';
import { $ } from './dom.js';
import { startLinks } from './links.js';
import { refresh, startTodos } from './todos.js';
import { refreshWeek, startWeek } from './week.js';

let day = dayOf(new Date());

function tick() {
  const now = new Date();
  const [time, half] = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).split(/\s/);
  $('#time').textContent = time;
  $('#half').textContent = half;
  $('#date').textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  if (dayOf(now) !== day) {
    day = dayOf(now);
    refresh(true);
    refreshWeek();
  }
  setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
}

tick();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const now = new Date();
  $('#time').textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).split(/\s/)[0];
});
startBoxes();
startLinks();
startTodos();
startWeek();
