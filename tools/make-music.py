# Three original, royalty-free loops for Kviss, synthesized from scratch (no samples).
# Each track is a whole number of bars so it loops without a seam.
import numpy as np, subprocess, sys, os

SR = 44100
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/kviss/music'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
N = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
def m(name):  # 'C4' -> midi
    return N[name[:-1]] + 12 * (int(name[-1]) + 1)

def env(n, a=0.004, d=0.08, s=0.6, r=0.03):
    t = np.arange(n) / SR
    e = np.ones(n) * s
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    na = max(1, min(na, n)); e[:na] = np.linspace(0, 1, na)
    if nd > 0 and na < n:
        k = min(nd, n - na); e[na:na + k] = np.linspace(1, s, k)
    if nr > 0: k = min(nr, n); e[-k:] *= np.linspace(1, 0, k)
    return e

def square(f, n, duty=0.5):
    ph = (np.arange(n) * f / SR) % 1.0
    return np.where(ph < duty, 1.0, -1.0)
def tri(f, n):
    ph = (np.arange(n) * f / SR) % 1.0
    return 4 * np.abs(ph - 0.5) - 1
def saw(f, n):
    ph = (np.arange(n) * f / SR) % 1.0
    return 2 * ph - 1
def sine(f, n): return np.sin(2 * np.pi * f * np.arange(n) / SR)
from scipy.signal import lfilter
def lp(x, a):  # one-pole low-pass
    return lfilter([a], [1, a - 1], x)
def _lp_unused(x, a):
    y = np.empty_like(x); acc = 0.0
    # vectorised enough for short notes
    for i in range(len(x)):
        acc += a * (x[i] - acc); y[i] = acc
    return y

class Track:
    def __init__(self, bpm, bars):
        self.bpm = bpm; self.beat = 60 / bpm
        self.n = int(round(bars * 4 * self.beat * SR))
        self.buf = np.zeros(self.n + SR)
    def add(self, t_beats, sig, gain=1.0):
        i = int(round(t_beats * self.beat * SR))
        j = min(i + len(sig), len(self.buf)); self.buf[i:j] += gain * sig[:j - i]
    def render(self):
        x = self.buf.copy()
        tail = x[self.n:]; x = x[:self.n]; x[:len(tail)] += tail  # wrap tails into the start: seamless loop
        x = np.tanh(1.2 * x) / np.tanh(1.2)
        return 0.89 * x / np.max(np.abs(x))

# ---------- drums
def kick(n=0.32):
    k = int(n * SR); t = np.arange(k) / SR
    f = 50 + 110 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)
def snare(n=0.18):
    k = int(n * SR); t = np.arange(k) / SR
    nz = rng.uniform(-1, 1, k); nz = nz - lp(nz, 0.25)
    return (0.8 * nz + 0.4 * sine(190, k)) * np.exp(-t * 22)
def hat(n=0.05, open_=False):
    k = int((0.16 if open_ else n) * SR); t = np.arange(k) / SR
    nz = rng.uniform(-1, 1, k); nz = nz - lp(nz, 0.6)
    return nz * np.exp(-t * (18 if open_ else 70))
def block(f=1800, n=0.06):
    k = int(n * SR); t = np.arange(k) / SR
    return (sine(f, k) + 0.4 * sine(f * 2.7, k)) * np.exp(-t * 75)
def shaker():
    k = int(0.07 * SR); t = np.arange(k) / SR
    nz = rng.uniform(-1, 1, k); nz = nz - lp(nz, 0.7)
    return nz * np.sin(np.pi * t / t[-1]) ** 2

def note(kind, midi, beats, bpm, gate=0.9, **kw):
    n = int(beats * 60 / bpm * gate * SR); f = hz(midi)
    if kind == 'sq': s = square(f, n, kw.get('duty', 0.5))
    elif kind == 'tri': s = tri(f, n)
    elif kind == 'pluck':
        s = 0.6 * saw(f, n) + 0.4 * square(f * 1.003, n, 0.3)
        s = lp(s, 0.35) * np.exp(-np.arange(n) / SR * kw.get('decay', 9))
        return s * env(n, 0.002, 0, 1, 0.01)
    elif kind == 'pizz':
        s = (tri(f, n) + 0.3 * sine(2 * f, n)) * np.exp(-np.arange(n) / SR * 14)
        return s * env(n, 0.002, 0, 1, 0.01)
    elif kind == 'pad':
        s = sum(saw(f * d, n) for d in (0.997, 1.0, 1.004)) / 3
        s = lp(s, 0.05)
        return s * env(n, 0.25, 0.1, 0.9, 0.3)
    return s * env(n, kw.get('a', 0.004), kw.get('d', 0.06), kw.get('s', 0.55), 0.02)

def chord(root, quality):
    return [root, root + (3 if quality == 'm' else 4), root + 7]

# ======================================================= 1. Nedtelling (bright game-show loop, 124 bpm)
def nedtelling():
    bpm = 124; T = Track(bpm, 16)
    prog = [(m('C3'), ''), (m('G2'), ''), (m('A2'), 'm'), (m('F2'), '')] * 4
    for bar, (root, q) in enumerate(prog):
        b0 = bar * 4
        for beat in range(4):
            T.add(b0 + beat, kick(), 0.9)
            T.add(b0 + beat + 0.5, hat(), 0.18)
            if beat in (1, 3): T.add(b0 + beat, snare(), 0.45)
        # bass: octave bounce in eighths
        for e in range(8):
            T.add(b0 + e * 0.5, note('sq', root - 12 + (12 if e % 2 else 0), 0.5, bpm, 0.7, duty=0.5, s=0.7), 0.16)
        # 16th arpeggio, up and down
        tones = [t + 12 for t in chord(root, q)] + [root + 24]
        pat = [0, 1, 2, 3, 2, 1, 2, 3]
        for s16 in range(16):
            T.add(b0 + s16 * 0.25, note('pluck', tones[pat[s16 % 8]] + 12, 0.25, bpm, 0.95, decay=14), 0.11)
        # pad
        for t in chord(root + 12, q): T.add(b0, note('pad', t, 4, bpm, 1.0), 0.035)
    # lead in the second half: an original hook built on chord tones
    hook = [  # (beat offset within 4 bars, midi, length in beats)
        (0, 'E5', .5), (.5, 'G5', .5), (1, 'C6', 1), (2, 'B5', .5), (2.5, 'G5', 1.5),
        (4, 'D5', .5), (4.5, 'G5', .5), (5, 'B5', 1), (6, 'A5', .5), (6.5, 'G5', 1.5),
        (8, 'C5', .5), (8.5, 'E5', .5), (9, 'A5', 1), (10, 'G5', .5), (10.5, 'E5', 1.5),
        (12, 'F5', .5), (12.5, 'A5', .5), (13, 'C6', .75), (13.75, 'D6', .25), (14, 'C6', 2)]
    for rep in (32, 48):
        for (o, n_, l) in hook:
            T.add(rep + o, note('sq', m(n_), l, bpm, 0.85, duty=0.25, s=0.6), 0.12)
    return T.render()

# ======================================================= 2. Kjelleren (dark, bouncy chiptune, 112 bpm)
def kjelleren():
    bpm = 112; T = Track(bpm, 16)
    # staccato riff, two-bar phrase; an original line in E minor with a chromatic twist
    riffA = [('E4', 0), ('G4', .5), ('A4', 1.5), ('A#4', 2), ('A4', 2.5), ('E4', 3.5),
             ('D4', 4), ('E4', 4.5), ('G4', 5.5), ('F#4', 6), ('D4', 6.5)]
    riffB = [('B4', 0), ('A#4', .5), ('A4', 1), ('G4', 1.5), ('E4', 2.5), ('G4', 3),
             ('A4', 4), ('C5', 4.5), ('B4', 5), ('G4', 5.5), ('E4', 6.5)]
    bassline = ['E2', 'E2', 'G2', 'G2', 'A2', 'A2', 'B2', 'B2']
    for half in range(2):
        for phrase in range(4):
            b0 = half * 32 + phrase * 8
            riff = riffB if phrase == 3 else riffA
            for (n_, o) in riff:
                T.add(b0 + o, note('sq', m(n_), .5, bpm, 0.45, duty=0.5, d=0.04, s=0.3), 0.15)
                if half: T.add(b0 + o + .25, note('sq', m(n_) + 12, .25, bpm, 0.4, duty=0.125, s=0.3), 0.05)  # echo above
            for k, bn in enumerate(bassline):
                T.add(b0 + k, note('tri', m(bn), 1, bpm, 0.55, s=0.8), 0.35)
            for beat in range(8):
                T.add(b0 + beat + .5, hat(), 0.12)
                if beat % 2 == 0: T.add(b0 + beat, kick(0.2), 0.45)
                if half and beat % 2: T.add(b0 + beat, snare(0.1), 0.22)
    return T.render()

# ======================================================= 3. Tikk-takk (thinking music, 140 bpm)
def tikktakk():
    bpm = 140; T = Track(bpm, 16)
    prog = [m('D3'), m('A#2'), m('G2'), m('A2')] * 4
    qual = ['m', '', 'm', '']
    for bar, root in enumerate(prog):
        b0 = bar * 4; q = qual[bar % 4]
        for e in range(8):  # tick-tock
            T.add(b0 + e * .5, block(1900 if e % 2 == 0 else 1350), 0.32)
            T.add(b0 + e * .5 + .25, shaker(), 0.07)
        T.add(b0, kick(0.25), 0.55); T.add(b0 + 2, kick(0.25), 0.45)
        ch = chord(root + 12, q)
        pat = [0, 1, 2, 1, 0, 2, 1, 2]
        for e in range(8):
            T.add(b0 + e * .5, note('pizz', ch[pat[e]] + 12, .5, bpm, 0.9), 0.2)
        T.add(b0, note('tri', root - 12, 4, bpm, 0.95, s=0.8), 0.3)
        if bar >= 8:  # second half: a held line on top builds the tension
            top = [m('A4'), m('A#4'), m('B4'), m('C#5')][bar % 4] if bar % 8 >= 4 else [m('F4'), m('F4'), m('G4'), m('E4')][bar % 4]
            T.add(b0, note('sq', top, 4, bpm, 0.95, duty=0.25, a=0.08, s=0.5), 0.06)
            T.add(b0 + 3.5, snare(0.12), 0.18)
    return T.render()

for name, fn in [('nedtelling', nedtelling), ('kjelleren', kjelleren), ('tikk-takk', tikktakk)]:
    x = fn()
    pcm = (x * 32767).astype('<i2').tobytes()
    out = f'{OUT}/{name}.mp3'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-codec:a', 'libmp3lame', '-b:a', '112k', out], input=pcm, check=True)
    print(name, f'{len(x) / SR:.1f}s', os.path.getsize(out) // 1024, 'KB')
