/**
 * Logical screen size for the game. On phones and tablets the game is always landscape:
 * if the device is held upright, the whole app is turned a quarter turn with CSS, so
 * width and height here are the swapped values everything should lay out against.
 */
export const view = { w: window.innerWidth, h: window.innerHeight, rotated: false, touch: false };

export function measure(appEl) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  view.touch = window.matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
  view.rotated = view.touch && h > w;
  view.w = view.rotated ? h : w;
  view.h = view.rotated ? w : h;
  if (appEl) {
    appEl.classList.toggle('touch', view.touch);
    appEl.classList.toggle('force-landscape', view.rotated);
    appEl.classList.toggle('compact', view.h < 540);
    appEl.style.width = view.rotated ? `${view.w}px` : '';
    appEl.style.height = view.rotated ? `${view.h}px` : '';
  }
  return view;
}
