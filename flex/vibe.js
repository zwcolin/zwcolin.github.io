/* Background music for the FLEx page.
   Off by default. The toggle fades the track in/out; while it plays, an
   audio-reactive ambience layer (edge glows + soft waves along the bottom)
   fades in under the content, and the button shows a live equalizer. */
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

/* ── ambience ─────────────────────────────────────────── */
// Two soft layers with no crisp shapes, so nothing competes with the text:
// colour glows drifting at the viewport edges, and translucent waves along
// the bottom whose height and speed follow the music.
var W = 0, H = 0, CH = 0, cols = [], brand = "", last = 0;
var E = [0, 0, 0, 0], AV = [0, 0, 0, 0], R = [0, 0, 0, 0], eq = [0, 0, 0, 0],
    bAvg = 0, bDev = 0, bloom = 0, lastBeat = 0;
// glow anchors (viewport fractions) keep the light at the edges, off the text column
var ANCH = [[0.06, 0.10], [0.97, 0.48], [0.22, 0.98]],
    SPD  = [[0.11, 0.07], [0.08, 0.12], [0.06, 0.09]];
// waves: the canvas covers the bottom WAVE_H of the viewport (matches style.css).
// base/amp are fractions of that strip; band picks which part of the sound drives it;
// a = peak opacity [light, dark].
var WAVE_H = 0.34;
var WAVES = [
  { c:0, base:0.46, amp:0.12, k:[1.3, 2.9], v:[0.32, -0.21], band:0, a:[0.075, 0.13] },
  { c:2, base:0.60, amp:0.10, k:[1.9, 4.1], v:[-0.26, 0.38], band:2, a:[0.06, 0.10] },
  { c:1, base:0.74, amp:0.08, k:[2.7, 5.3], v:[0.44, -0.30], band:3, a:[0.05, 0.085] }
];
for (var wi = 0; wi < WAVES.length; wi++) WAVES[wi].p = [Math.random() * 6.283, Math.random() * 6.283];

function palette(){
  return mqDark.matches
    ? [[65,155,215], [240,105,25], [185,162,242]]
    : [[22,119,241], [240,105,25], [106,63,192]];
}
function theme(){
  cols = palette().map(function(c){ return c.join(","); });
  brand = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#1677f1";
}
function resize(){
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight; CH = Math.round(H * WAVE_H);
  cvs.width = Math.round(W * dpr); cvs.height = Math.round(CH * dpr);
  g2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (mqRM.matches && layer.classList.contains("on")) drawWaves(0, true);
}
var rzT = 0;
window.addEventListener("resize", function(){ clearTimeout(rzT); rzT = setTimeout(function(){ if (W) resize(); }, 120); });
onMq(mqDark, function(){ if (W){ theme(); if (mqRM.matches && layer.classList.contains("on")) drawWaves(0, true); } });

function avg(a, i, j){ var s = 0; for (var k = i; k < j; k++) s += a[k]; return s / (j - i) / 255; }

function placeGlows(t, bass, mid, bl){
  for (var i = 0; i < glows.length; i++){
    var x = ANCH[i][0] * W + Math.sin(t * SPD[i][0] + i) * W * 0.07,
        y = ANCH[i][1] * H + Math.cos(t * SPD[i][1] + i * 2) * H * 0.06;
    glows[i].style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) scale(" +
      (1 + 0.14 * bass + 0.08 * bl).toFixed(3) + ")";
    glows[i].style.opacity = Math.min(1, 0.5 + 0.35 * mid + 0.25 * bl).toFixed(3);
  }
}

function drawWaves(dt, still){
  var dark = mqDark.matches, step = Math.max(8, W / 90);
  g2d.clearRect(0, 0, W, CH);
  g2d.globalCompositeOperation = dark ? "lighter" : "source-over";
  for (var i = 0; i < WAVES.length; i++){
    var w = WAVES[i], lvl = R[w.band],
        A = w.amp * CH * (0.45 + 0.9 * lvl + 0.35 * bloom), by = w.base * CH;
    if (!still){
      var sp = 1.5 * (1 + 1.4 * lvl + 0.8 * bloom);
      w.p[0] += dt * w.v[0] * sp; w.p[1] += dt * w.v[1] * sp;
    }
    g2d.beginPath(); g2d.moveTo(0, CH);
    for (var x = 0; x <= W + step; x += step){
      var u = x / W * 6.283;
      g2d.lineTo(x, by - A * (0.62 * Math.sin(u * w.k[0] + w.p[0]) + 0.38 * Math.sin(u * w.k[1] + w.p[1])));
    }
    g2d.lineTo(W, CH); g2d.closePath();
    // fade in from the crest down, so the top of each wave has no hard edge
    var a = w.a[dark ? 1 : 0] * (0.75 + 0.35 * lvl + 0.25 * bloom),
        g = g2d.createLinearGradient(0, by - A * 1.1, 0, CH);
    g.addColorStop(0, "rgba(" + cols[w.c] + ",0)");
    // and thin out again toward the bottom so the three layers do not stack up
    g.addColorStop(0.35, "rgba(" + cols[w.c] + "," + a.toFixed(3) + ")");
    g.addColorStop(1, "rgba(" + cols[w.c] + "," + (a * 0.3).toFixed(3) + ")");
    g2d.fillStyle = g; g2d.fill();
  }
  g2d.globalCompositeOperation = "source-over";
}

function pulse(){
  if (ring && ring.animate) ring.animate(
    [{ boxShadow:"0 0 0 0 " + brand, opacity:0.55 }, { boxShadow:"0 0 0 14px " + brand, opacity:0 }],
    { duration:900, easing:"cubic-bezier(.22,1,.36,1)" });
}

function frame(ts){
  raf = requestAnimationFrame(frame);
  var dt = Math.min(0.05, (ts - last) / 1000 || 0.016), t = ts / 1000; last = ts;

  // band energies, 0..1. Bins are ~94 Hz wide at 48 kHz with fftSize 512.
  var b = 0, lm = 0, m = 0, h = 0;
  if (on && an){
    an.getByteFrequencyData(freq);
    b = avg(freq, 1, 4); lm = avg(freq, 4, 12); m = avg(freq, 12, 40); h = avg(freq, 40, 140);
  } else if (on){        // no analyser (file://, old browser): a steady synthetic pulse
    var beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 1.9)), 12);
    b = 0.35 + 0.5 * beat; lm = 0.4 + 0.15 * Math.sin(t * 1.1); m = 0.4 + 0.1 * Math.sin(t * 0.7); h = 0.3 + 0.1 * Math.sin(t * 1.7);
  }
  // Levels relative to each band's recent average, so a track with loud,
  // steady bass still moves: +-10% around the average spans most of 0..1.
  var raw = [b, lm, m, h], k = Math.min(1, dt * 12), ka = Math.min(1, dt * 0.8);
  for (var i = 0; i < 4; i++){
    E[i] += (raw[i] - E[i]) * k;
    AV[i] += (E[i] - AV[i]) * ka;
    R[i] = Math.max(0, Math.min(1, (E[i] - 0.75 * AV[i]) / (0.5 * AV[i] + 0.05)));
  }

  // beat: raw bass jumps above its running average by more than its usual wobble
  var kb = Math.min(1, dt * 2);
  bAvg += (b - bAvg) * kb; bDev += (Math.abs(b - bAvg) - bDev) * kb;
  if (on && b - bAvg > Math.max(0.03, 1.6 * bDev) && b > 0.2 && t - lastBeat > 0.3){ lastBeat = t; bloom = 1; pulse(); }
  bloom *= Math.exp(-dt * 3.2);

  placeGlows(t, R[0], R[2], bloom);
  drawWaves(dt, false);

  for (i = 0; i < bars.length; i++){
    eq[i] += (R[i] - eq[i]) * Math.min(1, dt * 18);
    bars[i].style.transform = "scaleY(" + (0.18 + 0.82 * eq[i]).toFixed(3) + ")";
  }
  if (prog) prog.style.boxShadow = "0 0 " + (3 + 12 * R[0] + 8 * bloom).toFixed(1) + "px " + brand;
}

function startVisuals(){
  clearTimeout(hideTimer);
  if (!W){ theme(); resize(); }
  layer.classList.add("on");
  if (mqRM.matches){       // reduced motion: still glows and still waves, nothing moves
    placeGlows(0, 0, 0.5, 0);
    drawWaves(0, true);
    for (var i = 0; i < bars.length; i++) bars[i].style.transform = "scaleY(" + [0.55, 0.85, 0.6, 0.4][i] + ")";
    return;
  }
  if (!raf){ last = performance.now(); raf = requestAnimationFrame(frame); }
}
function stopVisuals(){
  layer.classList.remove("on");
  clearTimeout(hideTimer);
  // let the loop wind down (energies decay) while the layer fades, then stop
  hideTimer = setTimeout(function(){
    cancelAnimationFrame(raf); raf = 0;
    g2d.clearRect(0, 0, W, CH);
    if (prog) prog.style.boxShadow = "";
  }, 1700);
}
})();
