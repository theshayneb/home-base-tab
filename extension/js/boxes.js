import { $ } from './dom.js';

/** When both boxes are short, the calendar fills the leftover space so the bottoms still line up. */
function settle() {
  const boxes = $('.boxes');
  boxes.classList.remove('roomy');
  const spare = boxes.getBoundingClientRect().bottom - $('#week').getBoundingClientRect().bottom;
  boxes.classList.toggle('roomy', spare > 1);
}

export function startBoxes() {
  new ResizeObserver(settle).observe($('.boxes'));
  new MutationObserver(settle).observe($('.boxes'), { childList: true, characterData: true, subtree: true, attributeFilter: ['hidden'] });
  document.fonts.ready.then(settle);
}
