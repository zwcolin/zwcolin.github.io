#!/usr/bin/env python3
"""Build the beat/section timeline that drives the FLEx page's music visuals.

    python3 _make_flex_timeline.py            # flex/media/FLEx.mp3 -> flex/media/FLEx.timeline.json

Re-run this whenever the track changes. Needs ffmpeg on PATH; pure Python otherwise.
(The leading underscore keeps Jekyll from publishing this script.)

Output: every beat time (generated audio wobbles, so no fixed grid), which beat
starts a bar, and per 4-beat bar:
  mode  - one char per bar: d = drop (full bass), g = groove, b = breakdown
  build - 0..1 ramp over the breakdown bars that lead into a drop (0 elsewhere)
  bass, high - normalised energy, two decimals
"""
import array, json, math, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "flex", "media", "FLEx.mp3")
OUT = os.path.join(HERE, "flex", "media", "FLEx.timeline.json")
HOP = 0.01  # envelope frame, seconds


def decode(af, sr):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", SRC, "-ac", "1", "-af",
                          "%s,aresample=%d" % (af, sr), "-f", "s16le", "-"],
                         check=True, capture_output=True).stdout
    a = array.array("h"); a.frombytes(raw)
    return a


def envelope(a, sr):
    hop = int(sr * HOP); out = []
    for i in range(0, len(a) - hop, hop):
        s = 0
        for v in a[i:i + hop]:
            s += v * v
        out.append(math.sqrt(s / hop))
    return out


def grid_score(on, bpm, phase=None):
    """Sum of onset strength on a beat grid; best phase if phase is None."""
    per = 60.0 / bpm / HOP
    n = int((len(on) - per) / per)
    phases = [phase] if phase is not None else [p * 0.5 for p in range(int(per * 2))]
    best = (-1.0, 0.0)
    for p in phases:
        s = 0.0
        for k in range(n):
            j = p + k * per; j0 = int(j); f = j - j0
            s += on[j0] * (1 - f) + on[j0 + 1] * f
        if s > best[0]:
            best = (s, p)
    return best


def main():
    print("decoding", SRC)
    low = envelope(decode("lowpass=f=150", 2000), 2000)
    high = envelope(decode("highpass=f=2500", 8000), 8000)
    dur = len(low) * HOP
    on = [max(0.0, low[i] - low[i - 1]) for i in range(1, len(low))] + [0.0, 0.0]

    # tempo: coarse autocorrelation 110-140 BPM, then refine on the beat grid
    def ac(bpm):
        lag = 60.0 / bpm / HOP; s = 0.0
        for i in range(0, len(on) - int(lag) - 2, 2):
            j = i + lag; j0 = int(j); f = j - j0
            s += on[i] * (on[j0] * (1 - f) + on[j0 + 1] * f)
        return s
    coarse = max((b / 10.0 for b in range(1100, 1401)), key=ac)
    bpm = max((coarse + d / 100.0 for d in range(-60, 61)), key=lambda b: grid_score(on, b)[0])
    per = 60.0 / bpm / HOP

    # Beat tracking by dynamic programming (Ellis 2007): pick onset-rich frames
    # spaced close to the tempo period. Generated audio does not hold a rigid
    # grid, so this follows small tempo wobble; through kick-free breakdowns the
    # spacing penalty keeps the beats steady.
    mu = sum(on) / len(on)
    sd = math.sqrt(sum((x - mu) ** 2 for x in on) / len(on)) or 1.0
    o = [x / sd for x in on]
    TIGHT = 100.0
    lo, hi = int(per * 0.75), int(per * 1.33) + 1
    pen = {d: -TIGHT * math.log(d / per) ** 2 for d in range(lo, hi + 1)}
    score = o[:]; back = [-1] * len(o)
    for t in range(lo, len(o)):
        best, arg = 0.0, -1
        for d in range(lo, min(hi, t) + 1):
            v = score[t - d] + pen[d]
            if v > best:
                best, arg = v, t - d
        score[t] = o[t] + best; back[t] = arg
    t = max(range(len(o) - hi, len(o)), key=lambda i: score[i])
    frames = []
    while t >= 0:
        frames.append(t); t = back[t]
    frames.reverse()
    beats = [f * HOP for f in frames]
    ibi = sorted(b - a for a, b in zip(beats, beats[1:]))
    med = ibi[len(ibi) // 2]
    print("tempo %.2f BPM (grid fit), %.2f BPM (median beat); beat interval %d-%d ms; %d beats" %
          (bpm, 60 / med, ibi[0] * 1000, ibi[-1] * 1000, len(beats)))

    def mean(e, a, b):
        seg = e[max(0, int(a / HOP)):max(1, int(b / HOP))]
        return sum(seg) / len(seg) if seg else 0.0
    nb = len(beats)
    ends = beats[1:] + [beats[-1] + med]
    ebeat = [mean(low, beats[i], ends[i]) for i in range(nb)]

    # downbeat: bar starts are where the bass most often steps up (drops land on beat 1)
    def bar_e(i):
        seg = ebeat[i:i + 4]; return sum(seg) / len(seg)
    off = max(range(4), key=lambda q: sum(max(0.0, bar_e(i) - bar_e(i - 4)) for i in range(q + 4, nb - 4, 4)))
    starts = list(range(off, nb, 4))
    nbars = len(starts)
    bt = [beats[i] for i in starts]
    be = [beats[i + 4] if i + 4 < nb else ends[-1] for i in starts]
    B = [mean(low, a, b) for a, b in zip(bt, be)]
    Hh = [mean(high, a, b) for a, b in zip(bt, be)]
    def norm(v):
        top = sorted(v)[int(len(v) * 0.95)] or 1.0
        return [min(1.0, x / top) for x in v]
    B, Hh = norm(B), norm(Hh)

    mode = ["d" if b >= 0.62 else ("g" if b >= 0.40 else "b") for b in B]
    # a lone bar of a different mode inside a run is usually a fill; absorb it
    for k in range(1, nbars - 1):
        if mode[k - 1] == mode[k + 1] != mode[k]:
            mode[k] = mode[k - 1]
    # build: the run of breakdown bars (up to 16) right before a drop/groove
    build = [0.0] * nbars
    k = 0
    while k < nbars:
        if mode[k] == "b":
            j = k
            while j < nbars and mode[j] == "b":
                j += 1
            if j < nbars:  # the breakdown ends in music, not the end of the track
                s0 = max(k, j - 16)
                for i in range(s0, j):
                    build[i] = round((i - s0 + 1) / (j - s0), 2)
            k = j
        else:
            k += 1

    # sanity check: in kick sections, a tracked beat should sit on a bass onset peak
    hit = tot = 0
    for k, i in enumerate(starts):
        if mode[k] != "d":
            continue
        for f in frames[i:i + 4]:
            tot += 1
            w = on[max(0, f - 3):f + 4]
            hit += max(w) > 0 and max(w) >= 0.5 * max(on[max(0, f - 20):f + 21])
    print("beats on a kick in drop bars: %d/%d (%.0f%%); downbeat offset %d" %
          (hit, tot, 100.0 * hit / max(1, tot), off))

    # beats as centisecond deltas (first one absolute) to keep the file small
    cs = [int(round(b * 100)) for b in beats]
    data = {"v": 2, "src": "FLEx.mp3", "dur": round(dur, 2), "bpm": round(60 / med, 2), "off": off,
            "beats": [cs[0]] + [b - a for a, b in zip(cs, cs[1:])],
            "mode": "".join(mode), "build": build,
            "bass": [round(x, 2) for x in B], "high": [round(x, 2) for x in Hh]}
    with open(OUT, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    print("wrote %s (%d bars, %d bytes)" % (OUT, nbars, os.path.getsize(OUT)))
    for i in range(0, nbars, 8):
        t = bt[i]
        print("  %d:%02d  %s" % (t // 60, t % 60, "".join(mode[i:i + 8])))


if __name__ == "__main__":
    main()
