(function(){
"use strict";
var D = window.D, NS = "http://www.w3.org/2000/svg";
var RM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var fmt = function(x,d){ return (x==null) ? "–" : Number(x).toFixed(d==null?2:d); };
var sgn = function(x,d){ return (x>=0?"+":"\u2212") + fmt(Math.abs(x),d); };
var esc = function(t){ return JSON.stringify(String(t)).slice(1,-1); };
var trim = function(t){ return esc(t).trim() || esc(t); };

function el(t,a,txt){
  var n = document.createElementNS(NS,t);
  for (var k in a) if (a[k]!=null) n.setAttribute(k,a[k]);
  if (txt!=null) n.textContent = txt;
  return n;
}
function clear(n){ while(n && n.firstChild) n.removeChild(n.firstChild); }
function tag(t,cls,txt){
  var n=document.createElement(t); if(cls) n.className=cls;
  if(txt!=null) n.textContent=txt; return n;
}
function css(v){ return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }

/* ── tooltip singleton ─────────────────────────────────── */
var TIP = document.getElementById("tip");
function tipShow(html, x, y){
  TIP.innerHTML = html;
  TIP.classList.add("on");
  var r = TIP.getBoundingClientRect();
  var left = x + 16, top = y - r.height - 12;
  if (left + r.width > window.innerWidth - 10) left = x - r.width - 16;
  if (top < 8) top = y + 20;
  TIP.style.left = left + "px";
  TIP.style.top  = top + "px";
}
function tipHide(){ TIP.classList.remove("on"); }
function swatch(v){ return '<i style="background:'+v+'"></i>'; }
/* legend item; key shape follows the mark (deck: dash for lines, square for bars) */
function key(shape, col, label){
  return '<b><i class="k-'+shape+'" style="background:'+col+'"></i>'+label+'</b>';
}

/* ── phone layout ──────────────────────────────────────────
   Every chart is laid out on a 680-unit canvas, which a phone shrinks to under
   half size (11px type renders at 5px). Below NARROW_AT a chart redraws on a
   canvas as wide as its real box, so type renders 1:1, with a layout made for
   that width. Wider boxes never enter this path. */
var NARROW_AT = 560;
function narrowW(n){
  var w = n ? parseFloat(getComputedStyle(n).width) : NaN;
  return (w > 0 && w < NARROW_AT) ? Math.floor(w) : 0;
}
/* redraw when a box crosses into or out of the phone layout, or changes width
   inside it (rotation). Height-only resizes, like a mobile URL bar, do nothing. */
function reflow(n, draw){
  var last = narrowW(n), t = null;
  window.addEventListener("resize", function(){
    clearTimeout(t);
    t = setTimeout(function(){
      var w = narrowW(n);
      if (w !== last){ last = w; draw(); }
    }, 160);
  });
}
function textW(node, fs){
  try { var w = node.getComputedTextLength(); if (w > 0) return w; } catch(e){}
  return (node.textContent||"").length * (fs||12) * 0.56;
}
/* in-chart legend for the phone layout: left to right, wrapping when the next
   item would run past W. Returns the height it used. */
function svgLegend(svg, items, x0, y0, W){
  var x = x0, y = y0, rowH = 18;
  items.forEach(function(g){
    var t = el("text",{x:0, y:y+9.5, class:"tick"}, g[0]);
    svg.appendChild(t);
    var w = 14 + textW(t, 11.5);
    if (x > x0 && x + w > W){ x = x0; y += rowH; t.setAttribute("y", y+9.5); }
    svg.appendChild(el("rect",{x:x, y:y+1, width:9, height:9, rx:2.5, fill:css(g[1])}));
    t.setAttribute("x", x+14);
    x += w + 14;
  });
  return y - y0 + rowH;
}

/* ── scroll reveal + progress rail ─────────────────────── */
(function(){
  var bar = document.getElementById("prog");
  var tick = function(){
    var h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.width = (h>0 ? (window.scrollY/h)*100 : 0) + "%";
  };
  window.addEventListener("scroll", tick, {passive:true});
  window.addEventListener("resize", tick); tick();

  var items = [].slice.call(document.querySelectorAll(".rv"));
  if (RM || !("IntersectionObserver" in window)){
    items.forEach(function(n){ n.classList.add("in"); });
    return;
  }
  var io = new IntersectionObserver(function(es){
    var k = 0;
    es.forEach(function(e){
      if (!e.isIntersecting) return;
      e.target.style.transitionDelay = (k++ * 75) + "ms";   // stagger a batch
      e.target.classList.add("in");
      io.unobserve(e.target);
    });
  }, {rootMargin:"0px 0px -10% 0px", threshold:0.05});
  items.forEach(function(n){ io.observe(n); });
})();

/* animate a line's draw-in the first time its figure is seen */
function armDraw(svg){
  if (RM) return;
  var fig = svg.closest("figure") || svg;
  var run = function(){
    [].slice.call(svg.querySelectorAll("path.ln")).forEach(function(p){
      var L; try { L = p.getTotalLength(); } catch(e){ L = 0; }
      if (!L) return;
      p.style.setProperty("--len", L);
      p.classList.remove("draw"); void p.getBBox();
      p.classList.add("draw");
    });
    [].slice.call(svg.querySelectorAll(".gain")).forEach(function(n){ n.classList.add("in"); });
    [].slice.call(svg.querySelectorAll(".dot,.lab")).forEach(function(n,i){
      n.classList.add("pop");
      n.style.animationDelay = (0.55 + i*0.018) + "s";
    });
  };
  if (!("IntersectionObserver" in window)){ run(); return; }
  if (fig.__drawn){ run(); return; }
  var io = new IntersectionObserver(function(es){
    es.forEach(function(e){ if (e.isIntersecting){ fig.__drawn = 1; run(); io.disconnect(); } });
  }, {threshold:0.15});
  io.observe(fig);
}

/* ── small builders ────────────────────────────────────── */
function table(host, head, rows){
  clear(host);
  var t = tag("table"), th = document.createElement("thead"), tr = document.createElement("tr");
  head.forEach(function(h){ tr.appendChild(tag("th",null,h)); });
  th.appendChild(tr); t.appendChild(th);
  var tb = document.createElement("tbody");
  rows.forEach(function(r){
    var x = document.createElement("tr");
    if (r.cls) x.className = r.cls;
    (r.cells||r).forEach(function(c){
      x.appendChild(tag("td",(c && c.cls)||null,(c && c.v!==undefined)?c.v:c));
    });
    tb.appendChild(x);
  });
  t.appendChild(tb); host.appendChild(t);
}
function btnRow(host, items, initial, onPick){
  clear(host);
  var bs = items.map(function(it,i){
    var b = tag("button", null, it.label);
    b.setAttribute("aria-pressed", String(i===initial));
    b.onclick = function(){
      bs.forEach(function(o){ o.setAttribute("aria-pressed","false"); });
      b.setAttribute("aria-pressed","true");
      onPick(it.value, i);
    };
    host.appendChild(b); return b;
  });
  onPick(items[initial].value, initial);
}

/* ── line chart with crosshair + tooltip ───────────────── */
function lineChart(svg, cfg){
  clear(svg);
  var nw = narrowW(svg);
  var W = nw || cfg.W||680, H = nw ? (cfg.Hn || Math.round(nw*0.8)) : (cfg.H||300),
      L = nw ? 40 : (cfg.L||54), R = nw ? (cfg.Rn||88) : (cfg.R||114), T = (nw && cfg.Tn) || cfg.T||22, B = cfg.B||46;
  if (nw && cfg.xticksN) cfg = Object.assign({}, cfg, {xticks:cfg.xticksN});
  svg.setAttribute("viewBox","0 0 "+W+" "+H);
  var iw = W-L-R, ih = H-T-B, logx = !!cfg.logx, xs = cfg.xs, ys = cfg.ys;
  var fx = function(v){
    var t = logx ? (Math.log(v)-Math.log(xs[0]))/(Math.log(xs[1])-Math.log(xs[0]))
                 : (v-xs[0])/(xs[1]-xs[0]);
    return L + t*iw;
  };
  var fy = function(v){ return T + ih - (v-ys[0])/(ys[1]-ys[0])*ih; };

  (cfg.yticks||[]).forEach(function(v){
    svg.appendChild(el("line",{x1:L,x2:L+iw,y1:fy(v),y2:fy(v),class:"gl"}));
    svg.appendChild(el("text",{x:L-11,y:fy(v)+4,class:"tick","text-anchor":"end"},
      cfg.ytickfmt?cfg.ytickfmt(v):String(v)));
  });
  svg.appendChild(el("line",{x1:L,x2:L+iw,y1:T+ih,y2:T+ih,class:"ax"}));
  (cfg.xticks||[]).forEach(function(v){
    svg.appendChild(el("text",{x:fx(v),y:T+ih+21,class:"tick","text-anchor":"middle"},String(v)));
  });
  if (cfg.xlab) svg.appendChild(el("text",{x:L+iw/2,y:H-4,class:"tick","text-anchor":"middle"},cfg.xlab));
  if (cfg.ylab) svg.appendChild(el("text",{x:nw?0:L-11,y:T-14,class:"tick","text-anchor":nw?"start":"end"},cfg.ylab));

  (cfg.rules||[]).forEach(function(r){
    svg.appendChild(el("line",{x1:L,x2:L+iw,y1:fy(r.y),y2:fy(r.y),class:"ax",
      "stroke-dasharray":"5 5"}));
    svg.appendChild(el("text",{x:L+3,y:fy(r.y)-7,class:"tick"},(nw&&r.labelN)||r.label));
  });

  var drawn = [], endLabels = [];
  var vis = cfg.series.map(function(s){
    return {s:s, pts:s.pts.filter(function(p){ return p[0]>=xs[0] && p[0]<=xs[1]; })};
  }).filter(function(x){ return x.pts.length; });

  /* shade the gap between two series — the thing the figure is actually about */
  if (cfg.band){
    var lo = vis[cfg.band.a], up = vis[cfg.band.b];
    if (lo && up){
      var fwd = up.pts.map(function(p,i){
        return (i?"L":"M")+fx(p[0]).toFixed(2)+" "+fy(p[1]).toFixed(2); }).join(" ");
      var back = lo.pts.slice().reverse().map(function(p){
        return "L"+fx(p[0]).toFixed(2)+" "+fy(p[1]).toFixed(2); }).join(" ");
      svg.appendChild(el("path",{d:fwd+" "+back+" Z", fill:css(cfg.band.color||"--s3"),
        "fill-opacity":0.14, stroke:"none", class:"gain"}));
    }
  }

  vis.forEach(function(v){
    var s = v.s, pts = v.pts;
    drawn.push({s:s, pts:pts});
    var d = pts.map(function(p,i){ return (i?"L":"M")+fx(p[0]).toFixed(2)+" "+fy(p[1]).toFixed(2); }).join(" ");
    svg.appendChild(el("path",{d:d, class:"ln "+s.cls+(s.lead?" lead":""),
      "stroke-opacity":s.dim?0.4:(s.lead?1:(cfg.band?0.82:1)),
      "stroke-dasharray":s.dash||null}));
    if (s.dots) pts.forEach(function(p){
      svg.appendChild(el("circle",{cx:fx(p[0]),cy:fy(p[1]),r:3.6,class:"dot "+s.fill}));
    });
    /* the name wears a text ink; a dot beside it carries the series colour */
    var last = pts[pts.length-1], ly = fy(last[1])+4;
    var key = el("circle",{cx:fx(last[0])+14, cy:ly-4, r:4, class:"dot "+s.fill});
    var lb  = el("text",{x:fx(last[0])+24, y:ly, class:"lab",
      style:"fill:var(--ink)"}, s.label);
    svg.appendChild(key); svg.appendChild(lb);
    endLabels.push({node:lb, key:key, y:ly});
  });

  /* keep end labels from stacking on top of each other */
  if (endLabels.length > 1){
    endLabels.sort(function(a,b){ return a.y-b.y; });
    for (var q=1;q<endLabels.length;q++){
      var need = endLabels[q-1].y + 14;
      if (endLabels[q].y < need){ endLabels[q].y = need; }
    }
    var over = endLabels[endLabels.length-1].y - (T+ih+4);
    if (over > 0) endLabels.forEach(function(e){ e.y -= over; });
    endLabels.forEach(function(e){
      e.node.setAttribute("y", e.y.toFixed(1));
      e.key.setAttribute("cy", (e.y-4).toFixed(1));
    });
  }

  /* hover layer */
  var g = el("g",{opacity:0}), vline = el("line",{y1:T,y2:T+ih,class:"ax"});
  g.appendChild(vline);
  var hDots = drawn.map(function(){ var c = el("circle",{r:5.2,class:"dot"}); g.appendChild(c); return c; });
  svg.appendChild(g);

  var hit = el("rect",{x:L,y:T,width:iw,height:ih,fill:"transparent",style:"cursor:crosshair"});
  svg.appendChild(hit);

  function nearest(series, xv){
    var best = null;
    series.pts.forEach(function(p){
      if (best===null || Math.abs(p[0]-xv) < Math.abs(best[0]-xv)) best = p;
    });
    return best;
  }
  hit.addEventListener("mousemove", function(ev){
    var box = svg.getBoundingClientRect(), sc = W/box.width;
    var px = (ev.clientX-box.left)*sc;
    var t = (px-L)/iw;
    var xv = logx ? Math.exp(Math.log(xs[0]) + t*(Math.log(xs[1])-Math.log(xs[0])))
                  : xs[0] + t*(xs[1]-xs[0]);
    var rows = [], anchor = null;
    drawn.forEach(function(dd,i){
      var p = nearest(dd, xv);
      if (!p){ hDots[i].setAttribute("opacity",0); return; }
      if (anchor===null) anchor = p[0];
      hDots[i].setAttribute("cx",fx(p[0])); hDots[i].setAttribute("cy",fy(p[1]));
      hDots[i].setAttribute("opacity",1);
      /* p1→s1 … and pr3→r3 for the ordinal ramp */
      var col = css("--" + dd.s.cls.replace(/^pr/,"r").replace(/^p(\d)/,"s$1"));
      hDots[i].setAttribute("fill", col);
      rows.push({lab:dd.s.label, v:p[1], col:col});
    });
    if (anchor===null) return;
    vline.setAttribute("x1",fx(anchor)); vline.setAttribute("x2",fx(anchor));
    g.setAttribute("opacity",1);
    rows.sort(function(a,b){ return b.v-a.v; });
    var html = "<em>"+(cfg.hoverLab||"k")+" = "+(anchor%1?anchor.toFixed(1):anchor)+"</em><br>"
      + rows.map(function(r){ return swatch(r.col)+r.lab+" &nbsp;<b>"+fmt(r.v)+"%</b>"; }).join("<br>");
    tipShow(html, ev.clientX, ev.clientY);
  });
  hit.addEventListener("mouseleave", function(){ g.setAttribute("opacity",0); tipHide(); });

  armDraw(svg);
  return {fx:fx, fy:fy, L:L, T:T, iw:iw, ih:ih, svg:svg, nw:nw};
}

/* ════════════ 1. the 1274 stepper ════════════ */
(function(){
  var tr = D.trap, grid = document.getElementById("trap-grid"),
      cap = document.getElementById("trap-cap"), nEl = document.getElementById("trap-n"),
      playB = document.getElementById("trap-play"),
      n = 1, t = null, playing = false, prev = 0;
  var rows = [["Independent sampling","pass",tr.pass],["Sequential revision","rev",tr.rev],
              ["FLEx","flex",tr.flex]];
  function draw(){
    clear(grid);
    rows.forEach(function(r){
      grid.appendChild(tag("div","rl",r[0]));
      for (var i=0;i<8;i++){
        var v = r[2][i], shown = i<n, c = tag("div","cell "+r[1]);
        if (!shown){ c.className += " none"; c.textContent = "·"; }
        else if (v==null){ c.className += " none"; c.textContent = "—"; }
        else { c.textContent = v; c.className += (v===tr.answer) ? " ok" : " on"; }
        if (shown && i>=prev) c.classList.add("in");
        grid.appendChild(c);
      }
    });
    prev = n;
    nEl.textContent = "attempt "+n+" of 8";
    var solved = tr.flex.slice(0,n).indexOf(tr.answer) >= 0;
    var uniq = {}; tr.pass.slice(0,n).forEach(function(v){ uniq[v]=1; });
    var u = Object.keys(uniq).length;
    cap.innerHTML = "AIME 2025 problem 2, Qwen3&nbsp;4B, reference answer <b>588</b>. After "+n
      +" attempt"+(n>1?"s":"")+": independent sampling has produced "+u+" distinct answer"
      +(u>1?"s":"")+" and no solution; sequential revision has returned 1274 "+n+" time"
      +(n>1?"s":"")+"; FLEx "+(solved?"<b>has solved it and stopped</b>.":"is still searching.");
  }
  /* loops: advance to 8, hold, wrap back to 1, keep going */
  function tick(){
    if (n >= 8){ n = 1; prev = 0; draw(); t = setTimeout(tick, 820); return; }
    n++; draw();
    t = setTimeout(tick, n >= 8 ? 2100 : 620);
  }
  function play(){ if (playing) return; playing = true; playB.textContent = "❚❚ Pause"; t = setTimeout(tick, 520); }
  function pause(){ playing = false; clearTimeout(t); t = null; playB.textContent = "▶ Play"; }
  playB.onclick = function(){ playing ? pause() : play(); };
  document.getElementById("trap-step").onclick = function(){
    pause(); n = (n >= 8) ? 1 : n+1; if (n === 1) prev = 0; draw();
  };
  document.getElementById("trap-reset").onclick = function(){ pause(); n = 1; prev = 0; draw(); };
  draw();
  /* start itself once the reader can actually see it */
  if (!RM && "IntersectionObserver" in window){
    var io = new IntersectionObserver(function(es){
      es.forEach(function(e){
        if (e.isIntersecting){ play(); }
        else { pause(); }
      });
    }, {threshold:0.3});
    io.observe(document.getElementById("fig-trap"));
  } else if (RM) {
    playB.textContent = "▶ Play";
  }
})();

/* ════════════ 2. logit widget on a real step ════════════ */
(function(){
  var T = D.tok, svg = document.getElementById("logit-svg"),
      cap = document.getElementById("logit-cap"), tabHost = document.getElementById("logit-tab"),
      lam = document.getElementById("lam"), lamV = document.getElementById("lam-v"),
      alf = document.getElementById("alf"), step = "251", built = null;

  function softmax(xs){
    var m = Math.max.apply(null, xs.filter(isFinite));
    var e = xs.map(function(v){ return isFinite(v)?Math.exp(v-m):0; });
    var s = e.reduce(function(a,b){return a+b;},0);
    return e.map(function(v){ return s>0?v/s:0; });
  }
  function model(){
    var s = T.steps[step], l = parseFloat(lam.value), a = parseFloat(alf.value);
    var cl={}, fa={};
    s.clean.forEach(function(e){ cl[e[0]]=e[1]; });
    s.fail .forEach(function(e){ fa[e[0]]=e[1]; });
    // only candidates measured on both streams, so every number shown is real
    var toks = s.clean.map(function(e){return e[0];}).filter(function(t){ return fa[t]!=null; });
    var zcMax = Math.max.apply(null, toks.map(function(t){return cl[t];}));
    var thr = zcMax + Math.log(a);
    var z = toks.map(function(t){ return cl[t]<thr ? -Infinity : (1+l)*cl[t]-l*fa[t]; });
    return {toks:toks, cl:cl, fa:fa, lam:l, alpha:a, thr:thr,
            pc:softmax(toks.map(function(t){return cl[t];})),
            pf:softmax(toks.map(function(t){return fa[t];})),
            pz:softmax(z), masked:z.map(function(v){ return !isFinite(v); })};
  }

  function build(m){
    clear(svg);
    var nw = narrowW(svg);
    var W=nw||680, L=nw?96:118, R=nw?46:62, T0=34, rowH=nw?34:37, n=m.toks.length, iw=W-L-R;
    var legend = [["clean context","--s1"],["failure context","--s2"],["FLEx","--s3"]];
    if (nw) T0 = svgLegend(svg, legend, 0, 0, W) + 12;
    else legend.forEach(function(g,i){
      svg.appendChild(el("rect",{x:L+i*124,y:4,width:10,height:10,rx:3,fill:css(g[1])}));
      svg.appendChild(el("text",{x:L+i*124+16,y:13.5,class:"tick"},g[0]));
    });
    var H=T0+n*rowH+42;
    svg.setAttribute("viewBox","0 0 "+W+" "+H);
    var rows = m.toks.map(function(t,i){
      var y=T0+i*rowH, bh=7.5, gap=1.8;
      var lbl = el("text",{x:L-12,y:y+16,class:"tick","text-anchor":"end",
        style:"font-family:var(--font-mono);font-size:11.5px"}, esc(t));
      svg.appendChild(lbl);
      var bars = ["--s1","--s2","--s3"].map(function(c,j){
        var r = el("rect",{x:L,y:y+j*(bh+gap),width:1,height:bh,rx:2.5,fill:css(c),
          class:"bar","fill-opacity":j===2?1:0.45});
        svg.appendChild(r); return r;
      });
      var pct = el("text",{x:L+iw+(nw?6:10),y:y+16,class:"tick",
        style:"font-family:var(--font-mono);font-size:11.5px;font-weight:500;fill:"+css("--s3")});
      svg.appendChild(pct);
      var hit = el("rect",{x:nw?0:L-110,y:y-2,width:nw?W:iw+170,height:rowH-3,fill:"transparent"});
      svg.appendChild(hit);
      return {y:y, lbl:lbl, bars:bars, pct:pct, hit:hit, tok:t, i:i};
    });
    svg.appendChild(el("line",{x1:L,x2:L+iw,y1:T0+n*rowH+8,y2:T0+n*rowH+8,class:"ax"}));
    svg.appendChild(el("text",{x:L,y:T0+n*rowH+26,class:"tick"},"0%"));
    svg.appendChild(el("text",{x:L+iw,y:T0+n*rowH+26,class:"tick","text-anchor":"end"},"100%"));
    return {rows:rows, iw:iw, n:n};
  }

  function paint(){
    var m = model();
    lamV.textContent = m.lam.toFixed(2);
    if (!built || built.n !== m.toks.length || built.step !== step){
      built = build(m); built.step = step;
    }
    built.rows.forEach(function(r,i){
      var dim = m.masked[i];
      [m.pc[i],m.pf[i],m.pz[i]].forEach(function(p,j){
        r.bars[j].setAttribute("width", Math.max(0.8,p*built.iw).toFixed(2));
        r.bars[j].setAttribute("fill-opacity", (dim&&j===2)?0.12:(j===2?1:0.45));
      });
      r.lbl.setAttribute("fill-opacity", dim?0.4:1);
      r.pct.textContent = dim ? "masked" : (m.pz[i]*100).toFixed(1)+"%";
      r.pct.setAttribute("fill-opacity", dim?0.4:1);
      r.hit.onmousemove = function(ev){
        var zf = dim ? "masked by α" : fmt((1+m.lam)*m.cl[r.tok]-m.lam*m.fa[r.tok],2);
        tipShow("<em>"+esc(r.tok)+"</em><br>"
          + swatch(css("--s1"))+"clean &nbsp;<b>"+fmt(m.pc[i]*100,1)+"%</b> &nbsp;<em>z "+fmt(m.cl[r.tok],2)+"</em><br>"
          + swatch(css("--s2"))+"failure &nbsp;<b>"+fmt(m.pf[i]*100,1)+"%</b> &nbsp;<em>z "+fmt(m.fa[r.tok],2)+"</em><br>"
          + swatch(css("--s3"))+"FLEx &nbsp;<b>"+(dim?"—":fmt(m.pz[i]*100,1)+"%")+"</b> &nbsp;<em>z "+zf+"</em>",
          ev.clientX, ev.clientY);
      };
      r.hit.onmouseleave = tipHide;
    });

    var nm = m.masked.filter(Boolean).length;
    var top  = m.toks[m.pz.indexOf(Math.max.apply(null,m.pz))];
    var ctop = m.toks[m.pc.indexOf(Math.max.apply(null,m.pc))];
    var ftop = m.toks[m.pf.indexOf(Math.max.apply(null,m.pf))];
    cap.innerHTML = "Qwen3&nbsp;8B, AIME 2025, decoding step "+step+". Clean context leads with <b>"
      +trim(ctop)+"</b>, failure context with <b>"+trim(ftop)+"</b>, combination with <b>"+trim(top)
      +"</b> at "+(Math.max.apply(null,m.pz)*100).toFixed(1)+"%. α drops "+nm+" of "+m.toks.length
      +" candidate"+(nm===1?"":"s")+" below the plausibility threshold. The model sampled <b>"
      +trim(T.steps[step].sampled)+"</b>. We renormalize bars over the candidates shown.";

    table(tabHost, ["token","z clean","z failure","z FLEx","p clean","p failure","p FLEx"],
      m.toks.map(function(t,i){
        return [ esc(t), fmt(m.cl[t],2), fmt(m.fa[t],2),
          m.masked[i]?"masked":fmt((1+m.lam)*m.cl[t]-m.lam*m.fa[t],2),
          fmt(m.pc[i]*100,1)+"%", fmt(m.pf[i]*100,1)+"%", fmt(m.pz[i]*100,1)+"%" ];
      }));
  }
  btnRow(document.getElementById("logit-picks"),
    T.picks.map(function(p){ return {label:"step "+p[0]+" · "+p[1], value:p[0]}; }), 0,
    function(v){ step=v; built=null; paint(); });
  lam.oninput = paint; alf.onchange = function(){ paint(); };
  paint();
  reflow(svg, function(){ built = null; paint(); });
})();

/* ════════════ 3. token walk ════════════ */
(function(){
  var T = D.tok, host = document.getElementById("walk"),
      svg = document.getElementById("walk-svg"), cap = document.getElementById("walk-cap"),
      spans = [];
  function softmax(xs){
    var m=Math.max.apply(null,xs), e=xs.map(function(v){return Math.exp(v-m);});
    var s=e.reduce(function(a,b){return a+b;},0); return e.map(function(v){return v/s;});
  }
  var cur = null;
  function showStep(s){
    cur = s;
    clear(svg);
    var st = s==null ? null : T.steps[String(s)];
    if (!st){
      cap.innerHTML = "A span of the generated attempt. <b>We highlight the positions where the "
        + "contrast changes which token leads.</b> Selecting one shows its distributions.";
      svg.setAttribute("viewBox","0 0 680 1"); return;
    }
    var cl={}, fa={};
    st.clean.forEach(function(e){cl[e[0]]=e[1];}); st.fail.forEach(function(e){fa[e[0]]=e[1];});
    var toks = st.clean.map(function(e){return e[0];})
                 .filter(function(t){return fa[t]!=null;}).slice(0,6);
    var pc=softmax(toks.map(function(t){return cl[t];})),
        pf=softmax(toks.map(function(t){return fa[t];})),
        pz=softmax(toks.map(function(t){return 1.8*cl[t]-0.8*fa[t];}));
    var nw = narrowW(svg);
    var W=nw||680,L=nw?96:118,R=nw?8:18,T0=30,rowH=27,iw=W-L-R;
    var leg = [["clean","--s1"],["failure","--s2"],["FLEx","--s3"]];
    if (nw) T0 = svgLegend(svg, leg, 0, 12, W) + 22;
    else leg.forEach(function(g,i){
      svg.appendChild(el("rect",{x:L+i*84,y:2,width:9,height:9,rx:2.5,fill:css(g[1])}));
      svg.appendChild(el("text",{x:L+i*84+14,y:11,class:"tick"},g[0]));
    });
    var H=T0+toks.length*rowH+12;
    svg.setAttribute("viewBox","0 0 "+W+" "+H);
    toks.forEach(function(t,i){
      var y=T0+i*rowH;
      svg.appendChild(el("text",{x:L-12,y:y+13,class:"tick","text-anchor":"end",
        style:"font-family:var(--font-mono);font-size:11.5px"}, esc(t)));
      [[pc[i],"--s1"],[pf[i],"--s2"],[pz[i],"--s3"]].forEach(function(p,j){
        svg.appendChild(el("rect",{x:L,y:y+j*6,width:Math.max(0.8,p[0]*iw).toFixed(2),height:5,
          rx:1.8,fill:css(p[1]),"fill-opacity":j===2?1:0.45}));
      });
    });
    cap.innerHTML = "Step "+s+": clean leads with <b>"+trim(toks[pc.indexOf(Math.max.apply(null,pc))])
      +"</b>, the combination with <b>"+trim(toks[pz.indexOf(Math.max.apply(null,pz))])
      +"</b>, and the model sampled <b>"+trim(st.sampled)
      +"</b>. 28 of 1,226 tokens in this attempt change this way.";
  }
  clear(host);
  T.walk.forEach(function(w){
    var sp = document.createElement("span");
    sp.textContent = w.t;
    if (w.flip){
      sp.className = "fl"; sp.title = "step "+w.s;
      sp.onclick = function(){
        spans.forEach(function(o){ o.classList.remove("sel"); });
        sp.classList.add("sel"); showStep(w.s);
      };
      spans.push(sp);
    }
    host.appendChild(sp);
  });
  showStep(null);
  reflow(svg, function(){ showStep(cur); });
})();

/* ════════════ 4. per-model scaling — 2 × 4 small multiples ════════════ */
(function(){
  var grid = document.getElementById("scale-grid"), SPAN = 30, lines = [], bands = [];
  document.getElementById("scale-leg").innerHTML =
    key("line", css("--s1"), "independent sampling") + key("line", css("--s2"), "sequential revision")
    + key("lead", css("--s3"), "FLEx") + '<b><i class="k-band"></i>FLEx gain</b>';

  function panel(svg, mn, m, nw){
    var W=180, H=126, L=30, R=5, T=7, B=20, fs="9.5px";
    if (nw){                         /* phone: 2 columns, canvas = real panel width */
      W = Math.floor(parseFloat(getComputedStyle(svg).width)) || 150;
      H = Math.round(W*0.74); L = 29; fs = "10px";
    }
    var iw=W-L-R, ih=H-T-B;
    var all = m.pass.concat(m.rev, m.flex);
    var mid = (Math.min.apply(null,all) + Math.max.apply(null,all)) / 2;
    var lo = Math.round((mid - SPAN/2)/5)*5, hi = lo + SPAN;
    svg.setAttribute("viewBox","0 0 "+W+" "+H);
    var fx = function(k){ return L + (k-1)/7*iw; };
    var fy = function(v){ return T + ih - (v-lo)/SPAN*ih; };
    [lo, lo+10, lo+20, hi].forEach(function(v){
      svg.appendChild(el("line",{x1:L,x2:L+iw,y1:fy(v),y2:fy(v),class:"gl"}));
      svg.appendChild(el("text",{x:L-6,y:fy(v)+3.4,class:"tick","text-anchor":"end",
        style:"font-size:"+fs}, v+"%"));
    });
    svg.appendChild(el("line",{x1:L,x2:L+iw,y1:T+ih,y2:T+ih,class:"ax"}));
    [1,4,8].forEach(function(k){
      svg.appendChild(el("text",{x:fx(k),y:T+ih+13,class:"tick","text-anchor":"middle",
        style:"font-size:"+fs}, String(k)));
    });
    /* the band between FLEx and independent sampling is the headline, so
       shade it and let the FLEx line carry twice the weight of the baselines */
    var fwd = m.flex.map(function(y,i){
      return (i?"L":"M")+fx(i+1).toFixed(2)+" "+fy(y).toFixed(2); }).join(" ");
    var back = m.pass.map(function(_,i){
      return "L"+fx(8-i).toFixed(2)+" "+fy(m.pass[7-i]).toFixed(2); }).join(" ");
    var band = el("path",{d:fwd+" "+back+" Z", fill:css("--s3"), "fill-opacity":0.14,
      stroke:"none", class:"gain"});
    svg.appendChild(band); bands.push(band);

    [["pass","p1"],["rev","p2"],["flex","p3"]].forEach(function(sr){
      var lead = sr[0]==="flex";
      var d = m[sr[0]].map(function(y,i){
        return (i?"L":"M")+fx(i+1).toFixed(2)+" "+fy(y).toFixed(2); }).join(" ");
      var pth = el("path",{d:d, class:"ln sm-ln "+sr[1]+(lead?" lead":""),
        "stroke-opacity":lead?1:0.78});
      svg.appendChild(pth); lines.push(pth);
    });

    var cross = el("line",{y1:T, y2:T+ih, class:"ax", opacity:0});
    svg.appendChild(cross);
    var hit = el("rect",{x:L,y:T,width:iw,height:ih,fill:"transparent",style:"cursor:crosshair"});
    svg.appendChild(hit);
    hit.addEventListener("mousemove", function(ev){
      var box = svg.getBoundingClientRect();
      var k = Math.max(1, Math.min(8, Math.round(1 + ((ev.clientX-box.left)*(W/box.width) - L)/iw*7)));
      cross.setAttribute("x1",fx(k)); cross.setAttribute("x2",fx(k)); cross.setAttribute("opacity",1);
      var rows = [["FLEx","--s3",m.flex[k-1]],["independent","--s1",m.pass[k-1]],
                  ["sequential","--s2",m.rev[k-1]]];
      tipShow("<em>"+mn+" &middot; k = "+k+"</em><br>"
        + rows.map(function(r){ return swatch(css(r[1]))+r[0]+" &nbsp;<b>"+fmt(r[2])+"%</b>"; }).join("<br>"),
        ev.clientX, ev.clientY);
    });
    hit.addEventListener("mouseleave", function(){ cross.setAttribute("opacity",0); tipHide(); });
  }

  function build(){
    clear(grid); lines.length = 0; bands.length = 0;
    var nw = narrowW(grid);
    D.fig2_models.forEach(function(mn){
      var m = D.fig2[mn], box = tag("div","sm"), d = m.flex[7]-m.pass[7];
      box.appendChild(tag("h4", null, mn));
      box.appendChild(tag("p", null, (d>=0?"+":"")+fmt(d,1)+"pp at k = 8"));
      var svg = el("svg",{role:"img","aria-label":mn+", solve rate against attempt budget"});
      box.appendChild(svg); grid.appendChild(box);
      panel(svg, mn, m, nw);
    });
  }
  build();
  reflow(grid, function(){ build(); animate(); });

  function animate(){
    bands.forEach(function(b){ b.classList.add("in"); });
    if (RM) return;
    lines.forEach(function(pth,i){
      var len; try { len = pth.getTotalLength(); } catch(e){ return; }
      if (!len) return;
      pth.style.setProperty("--len", len);
      pth.classList.remove("draw"); void pth.getBBox();
      pth.style.animationDelay = (Math.floor(i/3)*0.085) + "s";
      pth.classList.add("draw");
    });
  }
  document.getElementById("scale-replay").onclick = animate;
  if (!RM && "IntersectionObserver" in window){
    var io = new IntersectionObserver(function(es){
      es.forEach(function(e){ if (e.isIntersecting){ animate(); io.disconnect(); } });
    }, {threshold:0.12});
    io.observe(document.getElementById("fig-scale"));
  }

  var rows = [];
  D.fig2_models.forEach(function(mn){
    var m = D.fig2[mn];
    [["independent","pass"],["sequential","rev"],["FLEx","flex"]].forEach(function(r,i){
      rows.push({ cls:(i===0?"grp":"")+(r[1]==="flex"?" hl":""),
        cells:[ i===0?mn:"", r[0] ].concat(m[r[1]].map(function(v){ return fmt(v); })) });
    });
  });
  table(document.getElementById("scale-tab"),
    ["model","method"].concat([1,2,3,4,5,6,7,8].map(function(k){ return "k="+k; })), rows);
})();

/* ════════════ 5. Table 1 as a difference plot ════════════ */
(function(){
  var svg = document.getElementById("t1-svg");
  var MI  = [1,2,3,4,5];                         /* every method but independent sampling */
  var COL = {1:"--s2", 2:"--mute", 3:"--mute", 4:"--mute", 5:"--s3"};
  var SHORT = {1:"sequential revision", 2:"interpolation", 3:"CD, fixed prompt",
               4:"CD, online failures", 5:"FLEx"};
  document.getElementById("t1-leg").innerHTML =
    key("vline", css("--s1"), "independent sampling, the zero line")
    + key("dot", css("--s2"), "sequential revision")
    + key("dot", css("--mute"), "the three two-stream variants")
    + key("dot", css("--s3"), "FLEx");

  function draw(){
  /* phone: one column of eight models, the axis repeated above and below */
  var nw = narrowW(svg), NC = nw ? 1 : 2, PER = 8/NC;
  var W=nw||680, colW=nw?W:340, labW=nw?114:104, valW=34, gut=nw?4:30, plotW=colW-labW-valW-gut;
  var xs=[-14,8], T0=nw?22:14, hdr=19, rowH=16.5, gap=nw?11:15;
  var groupH = hdr + MI.length*rowH + gap, H = T0 + PER*groupH + 26;
  clear(svg); svg.setAttribute("viewBox","0 0 "+W+" "+H);
  var fx = function(c,v){ return c*colW + labW + (v-xs[0])/(xs[1]-xs[0])*plotW; };

  for (var c0=0; c0<NC; c0++) (function(c){
    var x0 = c*colW + labW, yTop = T0, yBot = T0 + PER*groupH - gap + 4;
    [-12,-8,-4,0,4,8].forEach(function(v){
      var zero = (v===0);
      svg.appendChild(el("line",{x1:fx(c,v),x2:fx(c,v),y1:yTop,y2:yBot,
        class:zero?null:"gl", stroke:zero?css("--s1"):null,
        "stroke-width":zero?1.5:null, "stroke-opacity":zero?0.65:null}));
      svg.appendChild(el("text",{x:fx(c,v),y:yBot+14,class:"tick","text-anchor":"middle",
        style:"font-size:10px"}, (v>0?"+":"")+v));
      if (nw) svg.appendChild(el("text",{x:fx(c,v),y:yTop-7,class:"tick","text-anchor":"middle",
        style:"font-size:10px"}, (v>0?"+":"")+v));
    });
    svg.appendChild(el("text",{x:x0+plotW/2,y:yBot+26,class:"tick","text-anchor":"middle",
      style:"font-size:10px"}, "solve@8 − independent sampling (pp)"));
  })(c0);

  D.fig2_models.forEach(function(mn,gi){
    var c = Math.floor(gi/PER), r = gi%PER, block = D.table1[mn], base = block[0][6];
    var gy = T0 + r*groupH;
    svg.appendChild(el("text",{x:c*colW+2, y:gy+11, class:"lab",
      style:"font-size:11.5px;fill:var(--ink)"}, mn));
    MI.forEach(function(mi,k){
      var row = block[mi], y = gy + hdr + k*rowH + rowH/2, d = row[6]-base, ci = row[7], col = css(COL[mi]);
      var lead = (mi===5);                       /* FLEx */
      if (lead) svg.appendChild(el("rect",{x:c*colW, y:y-rowH/2+1, width:colW-gut,
        height:rowH-2, rx:4, fill:css("--s3"), "fill-opacity":0.09}));
      svg.appendChild(el("text",{x:c*colW+labW-9, y:y+3.4, class:"tick","text-anchor":"end",
        style:"font-size:10.5px"+(lead?";font-weight:600;fill:var(--ink)":"")}, SHORT[mi]));
      if (ci) svg.appendChild(el("line",{x1:fx(c,Math.max(xs[0],ci[0])), x2:fx(c,Math.min(xs[1],ci[1])),
        y1:y, y2:y, stroke:col, "stroke-width":lead?3.2:2, "stroke-linecap":"round",
        "stroke-opacity":lead?.55:.42}));
      svg.appendChild(el("circle",{cx:fx(c,Math.max(xs[0],Math.min(xs[1],d))), cy:y,
        r:lead?4.6:3.4, fill:col, stroke:"var(--surface)", "stroke-width":1.4}));
      svg.appendChild(el("text",{x:c*colW+labW+plotW+valW+4, y:y+3.4, class:"tick",
        "text-anchor":"end",
        style:"font-size:10px;font-variant-numeric:tabular-nums"
          +(lead?";font-weight:600;fill:var(--ink)":"")}, fmt(row[6],1)));
      var hit = el("rect",{x:c*colW, y:y-rowH/2, width:colW-gut, height:rowH, fill:"transparent"});
      hit.addEventListener("mousemove", function(ev){
        tipShow("<em>"+mn+" &middot; "+SHORT[mi]+"</em><br>"
          + swatch(col)+"solve@8 &nbsp;<b>"+fmt(row[6])+"%</b><br>"
          + "<em>vs independent</em> &nbsp;<b>"+(d>=0?"+":"")+fmt(d)+"pp</b>"
          + (ci ? " &nbsp;<em>95% CI ["+(ci[0]>=0?"+":"")+fmt(ci[0])+", "+(ci[1]>=0?"+":"")+fmt(ci[1])+"]</em>" : ""),
          ev.clientX, ev.clientY);
      });
      hit.addEventListener("mouseleave", tipHide);
      svg.appendChild(hit);
    });
  });
  }
  draw();
  reflow(svg, draw);

  var rows = [];
  D.fig2_models.forEach(function(mn){
    var block = D.table1[mn], base = block[0][6];
    var best = Math.max.apply(null, block.map(function(r){ return r[6]; }));
    block.forEach(function(r,i){
      var d = r[6]-base;
      rows.push({ cls:(i===0?"grp":"")+(i===5?" hl":""),
        cells:[ i===0?mn:"", D.methods[i],
          {v:fmt(r[6]), cls:r[6]===best?"win":null},
          i===0 ? "—" : (d>=0?"+":"")+fmt(d),
          r[7] ? "["+(r[7][0]>=0?"+":"")+fmt(r[7][0])+", "+(r[7][1]>=0?"+":"")+fmt(r[7][1])+"]" : "—" ] });
    });
  });
  table(document.getElementById("t1-tab"),
    ["model","method","Avg solve@8","Δ vs indep.","95% CI"], rows);
})();

/* ════════════ 6. diversity ════════════ */
(function(){
  var f = D.fig3, svg = document.getElementById("div-svg");
  function draw(){
  clear(svg);
  /* phone: each model's name sits above its bars, so the bars get the full width */
  var nw = narrowW(svg);
  var W=nw||680,L=nw?2:138,R=nw?78:66,T0=34,rowH=nw?42:35,by=nw?16:0,n=f.models.length,iw=W-L-R;
  var leg = [["all problems","--s3",1],["problems no method solves","--s3b",1]];
  if (nw) T0 = svgLegend(svg, leg, 0, 0, W) + 24;
  var H=T0+n*rowH+(nw?56:48);
  svg.setAttribute("viewBox","0 0 "+W+" "+H);
  /* the axis keeps a negative stretch, so a bar that clears zero reads as positive */
  var lo = -4, hi = Math.ceil(Math.max.apply(null,f.all.concat(f.failed))+1);
  var fx = function(v){ return L + (v-lo)/(hi-lo)*iw; };
  if (!nw) leg.forEach(function(g,i){
    svg.appendChild(el("rect",{x:L+i*118,y:5,width:10,height:10,rx:3,fill:css(g[1]),"fill-opacity":g[2]}));
    svg.appendChild(el("text",{x:L+i*118+16,y:14,class:"tick"},g[0]));
  });
  var names = [];
  var ticks=[]; for (var v=lo; v<=hi; v+=(nw?4:2)) ticks.push(v);
  ticks.forEach(function(v){
    svg.appendChild(el("line",{x1:fx(v),x2:fx(v),y1:T0-4,y2:T0+n*rowH-6,class:v===0?"ax":"gl"}));
    svg.appendChild(el("text",{x:fx(v),y:T0+n*rowH+14,class:"tick","text-anchor":"middle"},
      (v>0?"+":"")+v));
  });
  if (nw){
    svg.appendChild(el("text",{x:L+iw/2,y:T0+n*rowH+32,class:"tick","text-anchor":"middle"},
      "unique-answer fraction (pp),"));
    svg.appendChild(el("text",{x:L+iw/2,y:T0+n*rowH+47,class:"tick","text-anchor":"middle"},
      "FLEx − independent sampling"));
  } else
  svg.appendChild(el("text",{x:L+iw/2,y:T0+n*rowH+34,class:"tick","text-anchor":"middle"},
    "unique-answer fraction, FLEx − independent sampling (pp)"));
  f.models.forEach(function(mn,i){
    var y = T0+i*rowH;
    if (nw) names.push(el("text",{x:L,y:y+9,class:"tick",
      style:"font-weight:500;fill:var(--ink);paint-order:stroke;stroke:var(--surface);"
           +"stroke-width:5px;stroke-linejoin:round"},mn));
    else svg.appendChild(el("text",{x:L-12,y:y+14,class:"tick","text-anchor":"end"},mn));
    [[f.all[i],"--s3",1],[f.failed[i],"--s3b",1]].forEach(function(p,j){
      var x0 = fx(Math.min(0,p[0])), x1 = fx(Math.max(0,p[0]));
      svg.appendChild(el("rect",{x:x0,y:y+by+j*9.5,width:Math.max(1.2,x1-x0).toFixed(2),height:8,
        rx:2.5,fill:css(p[1]),"fill-opacity":p[2]}));
    });
    svg.appendChild(el("text",{x:L+iw+10,y:y+by+14,class:"tick",
      style:"font-variant-numeric:tabular-nums"},"+"+fmt(f.all[i],1)+" / +"+fmt(f.failed[i],1)));
    var hit = el("rect",{x:0,y:y-2,width:W,height:rowH-3,fill:"transparent"});
    hit.addEventListener("mousemove",function(ev){
      tipShow("<em>"+mn+"</em><br>"+swatch(css("--s3"))+"all problems &nbsp;<b>+"+fmt(f.all[i],1)+"pp</b><br>"
        +swatch(css("--s3b"))+"unsolved only &nbsp;<b>+"+fmt(f.failed[i],1)+"pp</b>", ev.clientX, ev.clientY);
    });
    hit.addEventListener("mouseleave", tipHide);
    svg.appendChild(hit);
  });
  svg.appendChild(el("line",{x1:fx(0),x2:fx(0),y1:T0-4,y2:T0+n*rowH-6,class:"ax"}));
  /* the headline number belongs on the chart, not only in the caption */
  svg.appendChild(el("line",{x1:fx(f.mean_all),x2:fx(f.mean_all),y1:T0-4,y2:T0+n*rowH-6,
    stroke:css("--s3"), "stroke-width":1.5, "stroke-dasharray":"5 4", "stroke-opacity":.6}));
  svg.appendChild(el("text",{x:fx(f.mean_all), y:T0-9, class:"tick","text-anchor":"middle",
    style:"font-size:10.5px;font-weight:600;fill:"+css("--s3")}, "mean +"+fmt(f.mean_all,1)));
  names.forEach(function(t){ svg.appendChild(t); });   /* phone: names above every rule */
  }
  draw();
  reflow(svg, draw);
  table(document.getElementById("div-tab"), ["model","all problems","unsolved problems"],
    f.models.map(function(mn,i){ return [mn,"+"+fmt(f.all[i],1)+"pp","+"+fmt(f.failed[i],1)+"pp"]; })
      .concat([["mean","+"+fmt(f.mean_all,1)+"pp","+"+fmt(f.mean_failed,1)+"pp"]]));
})();

/* ════════════ 7. failure-count ablation ════════════ */
(function(){
  var svg = document.getElementById("nf-svg"), host = document.getElementById("nf-picks");
  var keys=["n0","n1","n2","n4","acc"],
      labs={n0:"n = 0",n1:"n = 1",n2:"n = 2",n4:"n = 4",acc:"all failures"},
      shown={n0:1,n1:1,n2:1,n4:1,acc:1};
  function draw(){
    var pts = function(a){ return a.map(function(y,i){ return [i+1,y]; }); };
    var ser = keys.filter(function(k){return shown[k];}).map(function(k){
      var r = keys.indexOf(k)+1;            /* 1 … 5, light → dark with more failures */
      return {pts:pts(D.fig4[k]), cls:"pr"+r, fill:"fr"+r, label:labs[k],
              dots:(k==="acc"||k==="n0")};
    });
    lineChart(svg,{H:310, xs:[1,8], ys:[15,42], yticks:[15,20,25,30,35,40],
      xticks:[1,2,3,4,5,6,7,8], xlab:"attempts (k)", ylab:"solve@k",
      ytickfmt:function(v){return v+"%";},
      rules:[{y:D.fig4_baseline, label:"pass@8 baseline "+fmt(D.fig4_baseline,1)+"%",
              labelN:"pass@8 "+fmt(D.fig4_baseline,1)+"%"}],
      series:ser, R:126, Rn:94, Hn:270});
  }
  reflow(svg, draw);
  clear(host); host.classList.add("ramp");
  keys.forEach(function(k,ki){
    var b = tag("button",null,null);
    b.innerHTML = '<i class="chip" style="background:'+css("--r"+(ki+1))+'"></i>';
    b.appendChild(document.createTextNode(labs[k]));
    b.setAttribute("aria-pressed","true");
    b.onclick = function(){ shown[k]=!shown[k]; b.setAttribute("aria-pressed",String(!!shown[k])); draw(); };
    host.appendChild(b);
  });
  draw();
  table(document.getElementById("nf-tab"),
    ["retained failures"].concat([1,2,3,4,5,6,7,8].map(function(k){return "k="+k;})),
    keys.map(function(k){ return [labs[k]].concat(D.fig4[k].map(function(v){return fmt(v,1);})); }));
})();

/* ════════════ 8. k = 256 ════════════ */
(function(){
  var f = D.fig5, svg = document.getElementById("k-svg");
  function draw(){
  var g = lineChart(svg,{H:340, xs:[1,256], ys:[15,70], logx:true,
    yticks:[20,30,40,50,60,70], xticks:[1,2,4,8,16,32,64,128,256], xticksN:[1,4,16,64,256],
    xlab:"attempts (k)", ylab:"solve@k", ytickfmt:function(v){return v+"%";},
    series:[
      {pts:f.pass,cls:"p1",fill:"f1",label:"independent"},
      {pts:f.rev, cls:"p2",fill:"f2",label:"sequential"},
      {pts:f.flex,cls:"p3",fill:"f3",label:"FLEx",lead:true}],
    band:{a:0, b:2, color:"--s3"}, R:112, Rn:92, Hn:310, Tn:48});
  var pm = f.pass[f.pass.length-1][1];
  svg.appendChild(el("line",{x1:g.fx(104),x2:g.fx(104),y1:g.fy(pm),y2:g.T+g.ih,class:"gl","stroke-dasharray":"5 5"}));
  svg.appendChild(el("line",{x1:g.fx(104),x2:g.fx(256),y1:g.fy(pm),y2:g.fy(pm),class:"gl","stroke-dasharray":"5 5"}));
  svg.appendChild(el("circle",{cx:g.fx(104),cy:g.fy(pm),r:5,class:"dot f3"}));
  (function(){
    /* phone: the same tag on two lines, so it fits left of the point */
    var px = g.fx(104), py = g.fy(pm), r = px + 16, b = py - 13;
    var lines = !g.nw ? ["k = 104 matches 256 independent attempts"]
              : (r - (g.L-4) >= 168) ? ["k = 104 matches", "256 independent attempts"]
              : ["k = 104 matches", "256 independent", "attempts"];
    var w = !g.nw ? 262 : (lines.length === 2 ? 168 : 108), h = 9 + lines.length*15;
    var x0 = g.nw ? Math.max(r-w, g.L+12) : r-w;     /* phone: clear of the y label */
    var tag = el("g",{class:"tag"});
    tag.appendChild(el("rect",{x:x0, y:b-h, width:w, height:h, rx:4, fill:css("--tag")}));
    tag.appendChild(el("path",{d:"M"+(px-6)+" "+b+" L"+px+" "+(py-6)+" L"+(px+6)+" "+b+" Z",
      fill:css("--tag")}));
    lines.forEach(function(t,i){
      tag.appendChild(el("text",{x:x0+w/2, y:b-h/2+4.2+(i-(lines.length-1)/2)*15, "text-anchor":"middle",
        style:"font-size:11.5px;font-weight:700;fill:#fff"}, t));
    });
    svg.appendChild(tag);
  })();
  }
  draw();
  reflow(svg, draw);
  var marks=[1,2,4,8,16,32,64,128,256];
  var at = function(ser,k){
    for (var i=1;i<ser.length;i++){
      if (ser[i][0]>=k){
        var a=ser[i-1], b=ser[i];
        if (b[0]===a[0]) return fmt(b[1]);
        var w=(Math.log(k)-Math.log(a[0]))/(Math.log(b[0])-Math.log(a[0]));
        return fmt(a[1]+w*(b[1]-a[1]));
      }
    }
    return fmt(ser[ser.length-1][1]);
  };
  table(document.getElementById("k-tab"), ["method"].concat(marks.map(function(k){return "k="+k;})),
    [["independent",f.pass],["sequential",f.rev],["FLEx",f.flex]].map(function(r){
      return [r[0]].concat(marks.map(function(k){ return at(r[1],k); })); }));
})();

/* ════════════ 9. feedback richness ════════════ */
(function(){
  var t = D.table7;
  var rows = t.models.map(function(mn,i){
    var de=t.exec[i]-t.pass[i], db=t.binary[i]-t.pass[i];
    return [ mn, fmt(t.pass[i]), {v:fmt(t.exec[i]),cls:de>0?"win":null}, fmt(t.binary[i]),
             {v:sgn(de), cls:de>=0?"up":"dn"}, {v:sgn(db), cls:db>=0?"up":"dn"} ];
  });
  var sw = t.models.map(function(_,i){ return t.binary[i]-t.exec[i]; });
  var msw = sw.reduce(function(a,b){return a+b;},0)/sw.length;
  rows.push({cls:"grp", cells:["mean swing, execution → bit","","","","",
    {v:sgn(msw), cls:msw>=0?"up":"dn"}]});
  table(document.getElementById("t7"),
    ["model","pass@8","rev@8 execution","rev@8 bit","Δ execution","Δ bit"], rows);
})();

/* ════════════ 9b. hyperparameters ════════════ */
(function(){
  table(document.getElementById("thp"),
    ["family","mathematics (4 evals)","instruction following","coding"], [
    ["Qwen3, all six sizes","λ = 0.8, α = 1e−3","λ = 0.8, α = 1e−5","λ = 0.2, α = 1e−6, reverse"],
    ["Granite 3.3 8B",      "λ = 0.2, α = 1e−4","λ = 0.8, α = 1e−5","λ = 0.1, α = 1e−4"],
    ["Ministral 3 8B",      "λ = 0.2, α = 1e−8","λ = 0.2, α = 1e−2","λ = 0.2, α = 1e−4"]]);
})();

/* ════════════ 10. post-training ════════════ */
(function(){
  var svg = document.getElementById("t2-svg"), OOD = [5,6,7,8];   /* the four held-out evals */
  var mean8 = function(r){
    return OOD.reduce(function(a,c){ return a + r[c][1]; },0) / OOD.length;
  };
  var base = mean8(D.table2[0]);
  var groups = [[1,2],[3,4],[5,6],[7,8]].map(function(ix){
    var a = D.table2[ix[0]], b = D.table2[ix[1]];
    return { lab:[ a[0]==="One" ? "one kept" : "all kept",
                   a[2]==="Token" ? "matched tokens" : "matched epochs" ],
             pass:mean8(a), flex:mean8(b), rows:[a,b] };
  });
  document.getElementById("t2-leg").innerHTML =
    key("sq", css("--mute"), "collected by independent sampling")
    + key("sq", css("--s3"), "collected by FLEx")
    + '<b><i class="dash"></i>base model ' + fmt(base,1) + '%</b>';

  var bars = [], grown = false;
  function draw(){
  /* phone: narrower bars, group labels on three lines */
  var nw = narrowW(svg);
  var W=nw||680,H=nw?326:336,L=nw?34:44,R=nw?4:14,T=52,B=nw?68:56, iw=W-L-R, ih=H-T-B, ymax=60;
  clear(svg); svg.setAttribute("viewBox","0 0 "+W+" "+H); bars.length = 0;
  var fy = function(v){ return T + ih - v/ymax*ih; };
  var clip = el("clipPath",{id:"t2-clip"});
  clip.appendChild(el("rect",{x:L-2,y:T-10,width:iw+4,height:ih+10}));
  svg.appendChild(clip);
  [0,10,20,30,40,50,60].forEach(function(v){
    svg.appendChild(el("line",{x1:L,x2:L+iw,y1:fy(v),y2:fy(v),class:"gl"}));
    svg.appendChild(el("text",{x:L-10,y:fy(v)+4,class:"tick","text-anchor":"end"},v+"%"));
  });
  svg.appendChild(el("line",{x1:L,x2:L+iw,y1:fy(0),y2:fy(0),class:"ax"}));

  var gw = iw/groups.length, bw = nw ? Math.min(28, Math.floor((gw-10)/2)) : 46;
  groups.forEach(function(g,i){
    var cx = L + gw*(i+0.5);
    [["pass","--mute",-1],["flex","--s3",1]].forEach(function(s){
      var x = cx + (s[2]<0 ? -bw-1 : 1), v = g[s[0]];
      var r = el("rect",{x:x, y:fy(0), width:bw, height:0, rx:4, fill:css(s[1]),
        class:"gbar", "clip-path":"url(#t2-clip)"});
      svg.appendChild(r);
      bars.push({r:r, v:v});
      svg.appendChild(el("text",{x:x+bw/2, y:fy(v)-9, class:"tick","text-anchor":"middle",
        style:"font-size:"+(nw?"11px":"12px")+";font-weight:600;font-variant-numeric:tabular-nums;"
               +"fill:var(--ink)"}, fmt(v,1)));
      var hit = el("rect",{x:x,y:T,width:bw,height:ih,fill:"transparent"});
      hit.addEventListener("mousemove", function(ev){
        var row = g.rows[s[2]<0?0:1];
        tipShow("<em>"+g.lab[0]+", "+g.lab[1]+"</em><br>"
          + swatch(css(s[1]))+(s[0]==="pass"?"independent-collected":"FLEx-collected")
          + " &nbsp;<b>"+fmt(v)+"%</b><br><em>"
          + OOD.map(function(c,k){ return D.table2_cols[c-4]+" "+fmt(row[c][1],1); }).join(" &middot; ")
          + "</em>", ev.clientX, ev.clientY);
      });
      hit.addEventListener("mouseleave", tipHide);
      svg.appendChild(hit);
    });
    var d = g.flex-g.pass;
    svg.appendChild(el("text",{x:cx, y:T-30, class:"lab","text-anchor":"middle",
      style:"font-size:13px;fill:"+css("--s3")}, (d>=0?"+":"")+fmt(d,1)+"pp"));
    (nw ? [g.lab[0]].concat(g.lab[1].split(" ")) : g.lab).forEach(function(t,k){
      svg.appendChild(el("text",{x:cx, y:fy(0)+21+k*14, class:"tick","text-anchor":"middle"}, t));
    });
  });

  svg.appendChild(el("line",{x1:L,x2:L+iw,y1:fy(base),y2:fy(base),class:"ax",
    "stroke-dasharray":"5 5"}));
  svg.appendChild(el("text",{x:nw?0:L-10,y:T-17,class:"tick","text-anchor":nw?"start":"end"},"pass@8"));
  draw.fy = fy;
  if (grown) grow();
  }
  draw();
  reflow(svg, draw);

  function grow(){
    grown = true;
    var fy = draw.fy;
    bars.forEach(function(b){
      b.r.setAttribute("y", fy(b.v).toFixed(2));
      b.r.setAttribute("height", (fy(0)-fy(b.v)+4).toFixed(2));
    });
  }
  if (RM || !("IntersectionObserver" in window)) grow();
  else {
    var io = new IntersectionObserver(function(es){
      es.forEach(function(e){ if (e.isIntersecting){ grow(); io.disconnect(); } });
    }, {threshold:0.2});
    io.observe(document.getElementById("fig-t2"));
  }

  var cols = D.table2_cols, rows = [];
  D.table2.forEach(function(r,i){
    var cells = [ r[0]==="–" ? "base model" : (r[0]+" · "+r[1]),
                  r[2]==="–" ? "—" : r[2], r[3]==null ? "—" : String(r[3]) ];
    for (var c=4;c<9;c++) cells.push(fmt(r[c][0],2), {v:fmt(r[c][1],2), cls:r[1]==="FLEx@8"?"win":null});
    rows.push({cls:(r[1]==="FLEx@8"?"hl ":"")+(i===0||i===1||i===5?"grp":""), cells:cells});
  });
  var head = ["collector","budget","steps"];
  cols.forEach(function(c){ head.push(c+" @1", c+" @8"); });
  table(document.getElementById("t2-tab"), head, rows);
})();

/* ════════════ 11. stat counters ════════════ */
(function(){
  var ns = [].slice.call(document.querySelectorAll(".stat b[data-count]"));
  if (RM || !("IntersectionObserver" in window)) return;
  var io = new IntersectionObserver(function(es){
    es.forEach(function(e){
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      var n = e.target, target = parseFloat(n.dataset.count),
          pre = n.dataset.prefix||"", suf = n.dataset.suffix||"", t0 = null;
      function frame(ts){
        if (t0===null) t0 = ts;
        var p = Math.min(1,(ts-t0)/850), e2 = 1-Math.pow(1-p,3);
        n.textContent = pre + (target*e2).toFixed(2) + suf;
        if (p<1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
  }, {threshold:0.5});
  ns.forEach(function(n){ io.observe(n); });
})();


/* ════════════ 12. mark horizontally scrollable tables ════════════ */
(function(){
  function sync(el){
    var over = el.scrollWidth > el.clientWidth + 2;
    el.classList.toggle("ovf", over);
    el.classList.toggle("end", over && el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
    var fig = el.closest("figure") || el.parentElement;
    if (fig) fig.classList.toggle("has-ovf", over);
  }
  var els = [].slice.call(document.querySelectorAll(".scroll"));
  els.forEach(function(el){
    if (!el.querySelector(".scrollnote")){
      var n = document.createElement("div");
      n.className = "scrollnote"; n.textContent = "scroll sideways for the rest of the columns";
      el.parentNode.insertBefore(n, el.nextSibling);
    }
    el.addEventListener("scroll", function(){ sync(el); }, {passive:true});
  });
  var all = function(){ els.forEach(sync); };
  all();
  window.addEventListener("resize", all);
  if (window.ResizeObserver){ var ro = new ResizeObserver(all); els.forEach(function(e){ ro.observe(e); }); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(all);
})();

})();
