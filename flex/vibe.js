/* Background music for the FLEx page.
   Off by default. The toggle fades the track in/out; while it plays, a
   "Balearic sunset" ambience fades in under the content: a horizon glow and
   sea of soft waves along the bottom, edge glows, thin neon lines at the very
   edges of the screen, and stage-light beams in the margins during drops.
   It follows the song's beat and sections from media/FLEx.timeline.json
   (made by _make_flex_timeline.py), so it pulses on the kick and changes
   with the breakdowns, build-ups and drops. Nothing crisp sits behind text. */
(function(){
"use strict";
var audio = document.getElementById("bgm"),
    btn   = document.getElementById("bgm-btn"),
    layer = document.getElementById("vibe"),
    cvs   = document.getElementById("vibe-c");
if (!audio || !btn || !layer || !cvs || !cvs.getContext) return;

var label = btn.querySelector(".bgm-label"),
    ring  = btn.querySelector(".bgm-ring"),
    bars  = btn.querySelectorAll(".bgm-eq i"),
    glows = layer.querySelectorAll(".vg"),
    hzWarm = layer.querySelector(".vh-w"), hzCool = layer.querySelector(".vh-c"),
    beams = layer.querySelectorAll(".vb"),
    neonW = layer.querySelectorAll(".vn-w"), neonC = layer.querySelectorAll(".vn-c"),
    prog  = document.getElementById("prog"),
    g2d   = cvs.getContext("2d");

function mq(q){ return window.matchMedia ? window.matchMedia(q) : { matches:false }; }
function onMq(m, fn){ if (m.addEventListener) m.addEventListener("change", fn); else if (m.addListener) m.addListener(fn); }
var mqRM = mq("(prefers-reduced-motion: reduce)"), mqDark = mq("(prefers-color-scheme: dark)");

var VOL = 0.6;            // target loudness; it is background music
var on = false;           // what the listener asked for
var ctx = null, gain = null, an = null, freq = null, noGraph = false;
var raf = 0, hideTimer = 0, fadeTimer = 0, fadeIv = 0;

/* ── UI state ─────────────────────────────────────────── */
function setUI(state){    // "off" | "loading" | "on"
  btn.classList.toggle("on", state === "on");
  btn.classList.toggle("loading", state === "loading");
  var active = state !== "off", txt = active ? "Pause soundtrack" : "Play soundtrack";
  btn.setAttribute("aria-pressed", active ? "true" : "false");
  btn.setAttribute("aria-label", txt);
  if (label) label.textContent = txt;
}

/* ── audio graph: element -> analyser -> gain -> out ──────
   Gain does the fades because iOS ignores media.volume. Built on first tap
   (AudioContext needs a user gesture). Skipped on file://, where Chrome
   treats the track as cross-origin and the graph would output silence. */
function initGraph(){
  if (ctx || noGraph) return;
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || location.protocol === "file:"){ noGraph = true; return; }
  try {
    // iOS: let Web Audio play with the ringer switch off, like normal media
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    var c = new AC(), g = c.createGain(), a = c.createAnalyser();
    g.gain.value = 0;
    a.fftSize = 512; a.smoothingTimeConstant = 0.6;
    a.connect(g); g.connect(c.destination);
    // last, so a failure here leaves the element un-captured and still audible
    c.createMediaElementSource(audio).connect(a);
    ctx = c; gain = g; an = a; freq = new Uint8Array(a.frequencyBinCount);
  } catch (e){ noGraph = true; }
}

function fade(to, ms, done){
  clearTimeout(fadeTimer); clearInterval(fadeIv);
  if (gain){
    var t = ctx.currentTime, p = gain.gain;
    p.cancelScheduledValues(t); p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(to, t + ms / 1000);
  } else {
    var from = audio.volume, t0 = Date.now();
    fadeIv = setInterval(function(){
      var k = Math.min(1, (Date.now() - t0) / ms);
      audio.volume = from + (to - from) * k;
      if (k >= 1) clearInterval(fadeIv);
    }, 30);
  }
  if (done) fadeTimer = setTimeout(done, ms + 20);
}

function start(){
  on = true; setUI("loading");
  initGraph();
  if (ctx && ctx.state !== "running") ctx.resume();
  if (!gain && audio.paused) audio.volume = 0;
  var p = audio.play();
  if (p && p.catch) p.catch(function(){ if (on){ on = false; setUI("off"); stopVisuals(); } });
  // re-pressed during a fade-out: the track never paused, so "playing" will not fire
  if (audio.readyState >= 3){ setUI("on"); startVisuals(); }
  fade(VOL, 1200);
  mediaSession();
  loadTimeline();
}

function stop(){
  on = false; setUI("off"); stopVisuals();
  fade(0, 600, function(){ if (!on) audio.pause(); });
}

btn.addEventListener("click", function(){ btn.classList.remove("hint"); on ? stop() : start(); });

// Full label where it fits: always on wide screens, and at the top of the page
// elsewhere; tuck to an icon once the reader scrolls into the text.
var mqWide = mq("(min-width: 1180px)");
function tuck(){ btn.classList.toggle("compact", !mqWide.matches && window.scrollY > 60); }
window.addEventListener("scroll", tuck, { passive:true });
onMq(mqWide, tuck);
tuck();
btn.classList.add("hint");

audio.addEventListener("playing", function(){ if (on){ setUI("on"); startVisuals(); } });
audio.addEventListener("waiting", function(){ if (on) setUI("loading"); });
// paused or resumed from outside the page (OS media controls, headphones)
audio.addEventListener("pause", function(){ if (on){ on = false; setUI("off"); stopVisuals(); } });
audio.addEventListener("play", function(){ if (!on){ on = true; setUI("loading"); fade(VOL, 400); } });
audio.addEventListener("error", function(){ if (on){ on = false; setUI("off"); stopVisuals(); } });
// iOS suspends the context when the tab is backgrounded; pick back up on return
document.addEventListener("visibilitychange", function(){
  if (!document.hidden && on && ctx && ctx.state !== "running") ctx.resume();
});

function mediaSession(){
  if (!("mediaSession" in navigator) || mediaSession.done) return;
  mediaSession.done = true;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title:"FLEx", album:"Thanks for Failing",
      artwork:[{ src:"og.png", sizes:"1200x630", type:"image/png" }]
    });
    navigator.mediaSession.setActionHandler("play",  function(){ if (!on) start(); });
    navigator.mediaSession.setActionHandler("pause", function(){ if (on) stop(); });
  } catch (e){}
}

/* ── timeline: every beat + per-bar sections ─────────────── */
var TL = null, tlTried = false, bi = 0;
function loadTimeline(){
  if (tlTried || !window.fetch) return;
  tlTried = true;
  fetch("media/FLEx.timeline.json").then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
    if (!d || !d.beats || !d.mode) return;
    var bt = [], acc = 0;
    for (var i = 0; i < d.beats.length; i++){ acc += d.beats[i]; bt.push(acc / 100); }
    d.bt = bt; TL = d;
  }).catch(function(){});   // no timeline: fall back to live beat detection
}
// where the song is: beat index, fraction through the beat, bar, beat-in-bar
function where(t){
  var b = TL.bt, n = b.length;
  if (bi >= n || b[bi] > t) bi = 0;            // looped or seeked back
  while (bi < n - 1 && b[bi + 1] <= t) bi++;
  var a = b[bi], z = bi + 1 < n ? b[bi + 1] : a + 60 / TL.bpm,
      rel = bi - TL.off, bar = Math.floor(rel / 4);
  return { frac: t < a ? 0 : Math.min(1, (t - a) / (z - a)),
           bar: Math.max(0, Math.min(TL.mode.length - 1, bar)), inBar: ((rel % 4) + 4) % 4 };
}
// per-section targets: I intensity, Wm warmth (dusk -> sunset), P kick pump depth, B beams
var MODE = { d:{ I:1.00, Wm:1.00, P:0.30, B:1 },
             g:{ I:0.62, Wm:0.62, P:0.20, B:0 },
             b:{ I:0.26, Wm:0.12, P:0.05, B:0 } };
function targets(bar){
  var u = TL.build[bar] || 0, m = MODE[TL.mode.charAt(bar)] || MODE.g;
  if (u > 0) return { I:0.26 + 0.50 * u, Wm:0.12 + 0.70 * u, P:0.05 + 0.18 * u, B:0 };
  return m;
}

/* ── ambience ─────────────────────────────────────────── */
var W = 0, H = 0, CH = 0, brand = "", last = 0;
var E = [0, 0, 0, 0], AV = [0, 0, 0, 0], R = [0, 0, 0, 0], eq = [0, 0, 0, 0],
    bAvg = 0, bDev = 0, bloom = 0, lastBeat = 0;
var S = { I:0, Wm:0.5, P:0, B:0 }, hit = 0, lastBar = -1, lastMode = "", wavePh = [0, 0, 0, 0, 0, 0];
var beamAng = [0, 0];
// glow anchors (viewport fractions) keep the light at the edges, off the text column
var ANCH = [[0.06, 0.10], [0.97, 0.48], [0.22, 0.98]],
    SPD  = [[0.11, 0.07], [0.08, 0.12], [0.06, 0.09]];
// sea: the canvas covers the bottom WAVE_H of the viewport (matches style.css)
var WAVE_H = 0.34;
var WAVES = [
  { base:0.46, amp:0.12, k:[1.3, 2.9], dir:[1, -0.6], a:[0.07, 0.12] },
  { base:0.60, amp:0.10, k:[1.9, 4.1], dir:[-0.8, 1.1], a:[0.055, 0.095] },
  { base:0.74, amp:0.08, k:[2.7, 5.3], dir:[1.2, -0.9], a:[0.045, 0.08] }
];
// [cool dusk, warm sunset] per wave, from the Meta swatch families:
// Blue 600 -> Pink 800, Purple 600 -> Pink 600, Teal 600 -> Yellow 500
var WCOL = [[[21,133,187], [194,51,130]], [[113,109,164], [218,123,166]], [[0,160,141], [246,213,36]]];

function theme(){
  brand = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#1677f1";
}
function resize(){
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight; CH = Math.round(H * WAVE_H);
  cvs.width = Math.round(W * dpr); cvs.height = Math.round(CH * dpr);
  g2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (mqRM.matches && layer.classList.contains("on")) still();
}
var rzT = 0;
window.addEventListener("resize", function(){ clearTimeout(rzT); rzT = setTimeout(function(){ if (W) resize(); }, 120); });
onMq(mqDark, function(){ if (W){ theme(); if (mqRM.matches && layer.classList.contains("on")) still(); } });

function avg(a, i, j){ var s = 0; for (var k = i; k < j; k++) s += a[k]; return s / (j - i) / 255; }
function mix(c, d, k){ return Math.round(c[0] + (d[0] - c[0]) * k) + "," + Math.round(c[1] + (d[1] - c[1]) * k) + "," + Math.round(c[2] + (d[2] - c[2]) * k); }
function op(el, v){ el.style.opacity = Math.max(0, Math.min(1, v)).toFixed(3); }

function drawWaves(kick, off){
  var dark = mqDark.matches, step = Math.max(8, W / 90), pump = 1 - S.P * kick;
  g2d.clearRect(0, 0, W, CH);
  g2d.globalCompositeOperation = dark ? "lighter" : "source-over";
  for (var i = 0; i < WAVES.length; i++){
    var w = WAVES[i], col = mix(WCOL[i][0], WCOL[i][1], S.Wm),
        A = w.amp * CH * (0.35 + 0.55 * S.I + 0.15 * R[i === 0 ? 0 : i + 1] + 0.25 * hit) * (1 + 0.12 * off * S.I),
        by = w.base * CH, p0 = wavePh[i * 2], p1 = wavePh[i * 2 + 1];
    g2d.beginPath(); g2d.moveTo(0, CH);
    for (var x = 0; x <= W + step; x += step){
      var u = x / W * 6.283;
      g2d.lineTo(x, by - A * (0.62 * Math.sin(u * w.k[0] + p0) + 0.38 * Math.sin(u * w.k[1] + p1)));
    }
    g2d.lineTo(W, CH); g2d.closePath();
    // soft crest (fades in from the top), thinning again toward the bottom
    var a = w.a[dark ? 1 : 0] * (0.7 + 0.4 * S.I) * pump,
        g = g2d.createLinearGradient(0, by - A * 1.1, 0, CH);
    g.addColorStop(0, "rgba(" + col + ",0)");
    g.addColorStop(0.35, "rgba(" + col + "," + a.toFixed(3) + ")");
    g.addColorStop(1, "rgba(" + col + "," + (a * 0.3).toFixed(3) + ")");
    g2d.fillStyle = g; g2d.fill();
  }
  g2d.globalCompositeOperation = "source-over";
}

function paint(t, kick, off){
  var pump = 1 - S.P * kick, i;
  for (i = 0; i < glows.length; i++){
    var x = ANCH[i][0] * W + Math.sin(t * SPD[i][0] + i) * W * 0.07,
        y = ANCH[i][1] * H + Math.cos(t * SPD[i][1] + i * 2) * H * 0.06;
    glows[i].style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) scale(" +
      (1 + 0.05 * S.I + 0.05 * hit).toFixed(3) + ")";
    op(glows[i], (0.30 + 0.50 * S.I + 0.20 * hit) * pump);
  }
  if (hzWarm) op(hzWarm, (0.25 + 0.75 * S.I) * S.Wm * pump);
  if (hzCool) op(hzCool, (0.35 + 0.40 * S.I) * (1 - S.Wm) * pump);
  // neon: steady tubes that brighten a touch on the kick (no flashing)
  var nl = (0.30 + 0.45 * S.I + 0.25 * hit) * (1 + 0.22 * kick * S.I);
  for (i = 0; i < neonW.length; i++) op(neonW[i], nl * S.Wm);
  for (i = 0; i < neonC.length; i++) op(neonC[i], nl * (1 - S.Wm));
  drawWaves(kick, off);
}

function pulse(){
  if (ring && ring.animate) ring.animate(
    [{ boxShadow:"0 0 0 0 " + brand, opacity:0.55 }, { boxShadow:"0 0 0 14px " + brand, opacity:0 }],
    { duration:900, easing:"cubic-bezier(.22,1,.36,1)" });
}

function frame(ts){
  raf = requestAnimationFrame(frame);
  var dt = Math.min(0.05, (ts - last) / 1000 || 0.016), t = ts / 1000; last = ts;

  // live band energies (button equalizer + a little wave texture)
  var b = 0, lm = 0, m = 0, h = 0;
  if (on && an){
    an.getByteFrequencyData(freq);
    b = avg(freq, 1, 4); lm = avg(freq, 4, 12); m = avg(freq, 12, 40); h = avg(freq, 40, 140);
  } else if (on && !TL){   // no analyser and no timeline: a steady synthetic pulse
    var sb = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2.13)), 12);
    b = 0.35 + 0.5 * sb; lm = 0.4 + 0.15 * Math.sin(t * 1.1); m = 0.4 + 0.1 * Math.sin(t * 0.7); h = 0.3 + 0.1 * Math.sin(t * 1.7);
  }
  // relative to each band's recent average, so a loud, steady mix still moves
  var raw = [b, lm, m, h], k = Math.min(1, dt * 12), ka = Math.min(1, dt * 0.8), i;
  for (i = 0; i < 4; i++){
    E[i] += (raw[i] - E[i]) * k; AV[i] += (E[i] - AV[i]) * ka;
    R[i] = Math.max(0, Math.min(1, (E[i] - 0.75 * AV[i]) / (0.5 * AV[i] + 0.05)));
  }

  var kick = 0, off = 0, tg, fast = false, beatDur = 60 / 127.7;
  if (TL && on){
    var pos = where(audio.currentTime - (ctx && ctx.outputLatency || 0));
    kick = Math.exp(-pos.frac * 7);                                   // 1 on the kick, gone by mid-beat
    off = Math.exp(-(pos.frac - 0.5) * (pos.frac - 0.5) / 0.015);       // off-beat lift (rolling bass)
    tg = targets(pos.bar); beatDur = 60 / TL.bpm;
    var md = TL.mode.charAt(pos.bar);
    if (pos.bar !== lastBar){
      if (md === "d" && lastMode !== "d" && lastBar >= 0){ hit = 1; fast = true; }   // the drop lands
      if (md !== "b") pulse();                                                        // ring on each downbeat
      // stage beams pick a new angle each 8-bar phrase
      var ph = Math.floor(pos.bar / 8);
      beamAng = [-6 + 9 * Math.sin(ph * 2.3), 6 + 9 * Math.sin(ph * 1.7 + 1)];
      lastBar = pos.bar; lastMode = md;
    }
    if (md === "d" && lastMode === "d" && hit > 0.6) fast = true;
  } else {
    // fallback: live beat detection
    var kb = Math.min(1, dt * 2);
    bAvg += (b - bAvg) * kb; bDev += (Math.abs(b - bAvg) - bDev) * kb;
    if (on && b - bAvg > Math.max(0.03, 1.6 * bDev) && b > 0.2 && t - lastBeat > 0.3){ lastBeat = t; bloom = 1; pulse(); }
    bloom *= Math.exp(-dt * 6);
    kick = bloom;
    tg = on ? { I:0.45 + 0.4 * R[0], Wm:0.6, P:0.18, B:0 } : { I:0, Wm:S.Wm, P:0, B:0 };
  }
  if (!on) tg = { I:0, Wm:S.Wm, P:0, B:0 };
  hit *= Math.exp(-dt * 1.4);

  var r = Math.min(1, dt * (fast ? 8 : 1.6));
  S.I += (tg.I - S.I) * r; S.Wm += (tg.Wm - S.Wm) * r; S.P += (tg.P - S.P) * r;
  S.B += (tg.B - S.B) * Math.min(1, dt * 1.5);

  // waves roll about one wavelength per 4 bars, slower in breakdowns
  var sp = 6.283 / (16 * beatDur) * (0.45 + 0.55 * S.I);
  for (i = 0; i < WAVES.length; i++){ wavePh[i * 2] += dt * sp * WAVES[i].dir[0]; wavePh[i * 2 + 1] += dt * sp * WAVES[i].dir[1]; }

  for (i = 0; i < beams.length; i++){
    var cur = parseFloat(beams[i].dataset.a || "0"), ang = cur + (beamAng[i] - cur) * Math.min(1, dt * 0.8);
    beams[i].dataset.a = ang.toFixed(2);
    beams[i].style.transform = "rotate(" + (ang + 1.5 * Math.sin(t * 0.5 + i * 2)).toFixed(2) + "deg)";
    op(beams[i], S.B * (0.6 + 0.4 * kick));
  }

  paint(t, kick, off);

  for (i = 0; i < bars.length; i++){
    eq[i] += (R[i] - eq[i]) * Math.min(1, dt * 18);
    bars[i].style.transform = "scaleY(" + (0.18 + 0.82 * eq[i]).toFixed(3) + ")";
  }
  // tight glow so the rail never tints text scrolling under the top edge
  if (prog) prog.style.boxShadow = "0 0 " + (2 + 3 * kick * S.I + 2 * hit).toFixed(1) + "px rgba(" +
    mix([21,133,187], [194,51,130], S.Wm) + ",.6)";
}

// reduced motion: a still sunset, no pulsing, no beams
function still(){
  S = { I:0.5, Wm:0.65, P:0, B:0 }; hit = 0;
  paint(0, 0, 0);
  for (var i = 0; i < beams.length; i++) op(beams[i], 0);
}

function startVisuals(){
  clearTimeout(hideTimer);
  if (!W){ theme(); resize(); }
  layer.classList.add("on");
  if (prog) prog.classList.add("neon");
  if (mqRM.matches){
    still();
    for (var i = 0; i < bars.length; i++) bars[i].style.transform = "scaleY(" + [0.55, 0.85, 0.6, 0.4][i] + ")";
    return;
  }
  if (!raf){ last = performance.now(); lastBar = -1; raf = requestAnimationFrame(frame); }
}
function stopVisuals(){
  layer.classList.remove("on");
  clearTimeout(hideTimer);
  // let the loop wind down while the layer fades, then stop
  hideTimer = setTimeout(function(){
    cancelAnimationFrame(raf); raf = 0;
    g2d.clearRect(0, 0, W, CH);
    if (prog){ prog.style.boxShadow = ""; prog.classList.remove("neon"); }
  }, 1700);
}
})();
