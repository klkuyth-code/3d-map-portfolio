import availableVideos from 'virtual:konoha-festival-videos';
import { INTERACTIONS } from './blueprint.js';

const FADE_MS = 400;

export function makeFestivalVideo(container, player, closeButton, returnFocus) {
  const sources = new Map(Object.entries(availableVideos));
  let request = 0, current = null, busy = false, closing = false, closeTimer = null;
  let message = null;
  function clear() {
    player.pause();
    if (player.hasAttribute('src')) {
      player.removeAttribute('src');
      player.load();
    }
    container.hidden = true;
    container.inert = true;
    current = null;
    busy = false;
    closing = false;
    message = null;
  }
  function close() {
    if (!busy || closing) return;
    request++;
    closing = true;
    container.classList.remove('visible');
    if (container.hidden) clear();
    else {
      container.inert = true;
      closeTimer = setTimeout(() => {
        clear();
        returnFocus();
      }, FADE_MS);
    }
  }
  async function play(spot, notify) {
    if (busy) return;
    const source = sources.get(spot.id);
    if (!source) { notify(spot.title + '的真人电影待接入'); return; }
    clearTimeout(closeTimer);
    const token = ++request;
    current = spot.id;
    busy = true;
    message = notify;
    player.src = source;
    try {
      await player.play();
      if (request !== token) return;
      container.hidden = false;
      container.inert = false;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (request !== token) return;
        container.classList.add('visible');
        if (!document.body.classList.contains('clean')) closeButton.focus({ preventScroll: true });
      }));
    } catch (error) {
      if (request !== token) return;
      clear();
      notify(spot.title + '的真人电影读取失败');
    }
  }
  player.addEventListener('ended', close);
  player.addEventListener('error', () => {
    if (!current || closing || container.hidden) return;
    message?.('真人电影播放中断');
    close();
  });
  closeButton.addEventListener('click', close);
  function bind(id, url) {
    if (!INTERACTIONS.some(spot => spot.id === id)) throw new RangeError('Unknown festival video ' + id);
    if (url == null) sources.delete(id);
    else sources.set(id, url);
  }
  return { play, close, bind, active: () => busy, state: () => ({ current, visible: !container.hidden, closing, fadeMs: FADE_MS }) };
}
