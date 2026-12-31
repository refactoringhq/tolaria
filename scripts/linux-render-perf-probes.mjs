// Per key: the key-to-second-frame sample and the gaps between its callbacks, from which the
// gate counts long tasks (summarizeKeyLongTasks). No timer runs in the page, and a probe
// installed for an earlier note removes its listeners first, so each key pays for one probe.
export const TYPING_PROBE = `
window.__tolariaTypingProbeOff?.();
const state = { gaps: [], inputs: 0, samples: [] };
window.__tolariaRenderPerf = state;
const onKey = (event) => {
  if (event.key.length !== 1) return;
  const start = event.timeStamp;
  const handled = performance.now();
  requestAnimationFrame(() => {
    const first = performance.now();
    requestAnimationFrame(() => {
      const second = performance.now();
      state.gaps.push([handled - start, first - handled, second - first]);
      state.samples.push(second - start);
    });
  });
};
const onInput = () => { state.inputs += 1; };
window.addEventListener('keydown', onKey, true);
document.addEventListener('input', onInput, true);
window.__tolariaTypingProbeOff = () => {
  window.removeEventListener('keydown', onKey, true);
  document.removeEventListener('input', onInput, true);
};
return true;`;

export const SAMPLE_PAINTED = `
const expected = arguments[0];
const deadline = performance.now() + arguments[1];
return new Promise((resolve, reject) => {
  const check = () => {
    if (window.__tolariaRenderPerf.samples.length >= expected) resolve(true);
    else if (performance.now() > deadline) reject(new Error('keystroke ' + expected + ' was never painted'));
    else setTimeout(check, 5);
  };
  check();
});`;

export const SCROLL_PROBE = `
const target = document.querySelector(arguments[0]);
if (!target) return null;
const state = { frames: [], maxTop: target.scrollTop, running: true, scrolls: [], startTop: target.scrollTop };
window.__tolariaRenderPerf = state;
target.addEventListener('scroll', () => {
  state.scrolls.push(performance.now());
  state.maxTop = Math.max(state.maxTop, target.scrollTop);
}, { passive: true });
const tick = (time) => { state.frames.push(time); if (state.running) requestAnimationFrame(tick); };
requestAnimationFrame(tick);
const rect = target.getBoundingClientRect();
return { dpr: devicePixelRatio, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };`;
