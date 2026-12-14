// Sound effects via Web Audio: decoded once, then played as many overlapping copies as needed.
window.SFX = (() => {
"use strict";
const AC = window.AudioContext || window.webkitAudioContext;
let ctx = null, gain = null; const buffers = {};
let on = true; try { on = localStorage.getItem("million:sound") !== "off"; } catch {}
const FILES = { mill: "sounds/card_draw.wav", r2: "sounds/retro2.wav", r3: "sounds/retro3.wav", r4: "sounds/retro4.wav",
                r5: "sounds/retro5.wav", r6: "sounds/retro6.wav", r7: "sounds/retro7.wav", r10: "sounds/retro10.wav" };
// Answer sounds: Retro2 = unanswered, Retro3 … Retro7 = Staple … Mythic, Retro10 = One in a Mill-ion.
const ANSWER = ["r3", "r4", "r5", "r6", "r7", "r10"];
const LEVEL = { r2: 1.8 };                               // Retro2 is recorded ~6 dB quieter

function init() {
  if (ctx || !AC) return;
  ctx = new AC(); gain = ctx.createGain(); gain.gain.value = 0.8; gain.connect(ctx.destination);
  for (const [k, url] of Object.entries(FILES))
    fetch(url).then(r => r.arrayBuffer()).then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej))).then(buf => { buffers[k] = buf; }).catch(() => {});
}
// Browsers (iOS especially) only allow audio after a tap, so start it on the first one.
function unlock() {
  // iPhone: play through the silent switch like a game, instead of being muted as a "ringer" sound
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
  init(); if (!ctx) return;
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  // iOS only fully unlocks after a sound starts inside a tap, so start a silent one
  try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch {}
}
["pointerdown", "keydown", "touchend"].forEach(ev => addEventListener(ev, unlock, { passive: true }));

return {
  // n = how many cards in a row so far: pitch creeps up as the mill speeds up
  play(name, n = 0, vol = 0.75) {
    if (!on || !ctx || !buffers[name]) return;
    if (ctx.state !== "running") { ctx.resume().catch(() => {}); }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffers[name];
    src.playbackRate.value = 0.94 + Math.min(0.22, n * 0.007) + (Math.random() - 0.5) * 0.08;
    g.gain.value = vol * (0.85 + Math.random() * 0.15);
    src.connect(g).connect(gain); src.start();
  },
  // tier: -1 = unanswered, 0 … 5 = Staple … One in a Mill-ion. Always two quick hits.
  answer(tier) {
    if (!on || !ctx) return;
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    const name = tier < 0 ? "r2" : ANSWER[tier], buf = buffers[name]; if (!buf) return;
    const hits = [[0, 1], [0.11, 1]];
    const t0 = ctx.currentTime + 0.01;
    hits.forEach(([dt, rate], i) => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; src.playbackRate.value = rate;
      g.gain.value = 0.7 * (LEVEL[name] || 1) * (i ? 0.9 : 1);
      src.connect(g).connect(gain); src.start(t0 + dt);
    });
  },
  get on() { return on; },
  toggle() { on = !on; try { localStorage.setItem("million:sound", on ? "on" : "off"); } catch {} if (on) unlock(); return on; },
  ready: () => !!(ctx && buffers.r3),
  test() { unlock(); const go = () => this.answer(0); buffers.r3 ? go() : setTimeout(go, 400); },   // a blip so you can hear it's on
};
})();
