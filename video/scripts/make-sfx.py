"""Synthesises the film's pick sounds into public/sfx/ (standard library only).

hold.wav    - the build-up while the eyes are closed (28 frames at 30 fps): ticks that speed up
              and rise in pitch over a noise swell that opens up, then stops dead.
confirm.wav - the pick: a crisp click with a low thump under it and a short bright two-note ring.
"""
import math, random, struct, wave, os

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "sfx")
random.seed(7)


def write(name, xs, peak=0.9):
    m = max(abs(x) for x in xs) or 1
    xs = [x / m * peak for x in xs]
    with wave.open(os.path.join(OUT, name), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, x)) * 32767)) for x in xs))


def bandpass(xs, f0s, q):
    """Two-pole resonant band-pass whose centre follows f0s (one value per sample)."""
    y1 = y2 = x1 = x2 = 0.0
    out = []
    for x, f0 in zip(xs, f0s):
        w0 = 2 * math.pi * f0 / SR
        a = math.sin(w0) / (2 * q)
        b0, b2 = a, -a
        a0, a1, a2 = 1 + a, -2 * math.cos(w0), 1 - a
        y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0
        x2, x1, y2, y1 = x1, x, y1, y
        out.append(y)
    return out


# ——— hold.wav: 28 frames ———
D = 28 / 30
N = int(D * SR)
hold = [0.0] * N
# 1) Ticks that speed up (gap 150 ms -> 32 ms) and climb in pitch (900 -> 2200 Hz), getting louder.
t = 0.02
while t < D - 0.025:
    u = t / D
    f = 900 * (2200 / 900) ** u
    amp = 0.35 + 0.65 * u ** 1.4
    s0 = int(t * SR)
    for i in range(int(0.018 * SR)):
        k = s0 + i
        if k >= N: break
        e = math.exp(-i / (0.0035 * SR))
        hold[k] += amp * e * (math.sin(2 * math.pi * f * i / SR) + 0.35 * math.sin(2 * math.pi * 2.01 * f * i / SR))
    t += 0.150 * (0.032 / 0.150) ** (u ** 0.8)
# 2) A breathy swell: noise through a band-pass sweeping 350 -> 4200 Hz, rising and opening.
noise = [random.uniform(-1, 1) for _ in range(N)]
f0s = [350 * (4200 / 350) ** ((i / N) ** 1.3) for i in range(N)]
swell = bandpass(noise, f0s, 3.2)
for i in range(N):
    u = i / N
    hold[i] += 0.9 * swell[i] * (u ** 2.2)
# 3) A low hum rising a fifth underneath, with a few harmonics so it isn't a plain sine.
ph = 0.0
for i in range(N):
    u = i / N
    f = 110 * 1.5 ** u
    ph += 2 * math.pi * f / SR
    hold[i] += 0.12 * (0.2 + 0.8 * u) * (math.sin(ph) + 0.5 * math.sin(2 * ph) + 0.25 * math.sin(3 * ph))
# Soft start, then a hard stop in the last 6 ms so the click lands in silence.
for i in range(N):
    hold[i] *= min(1, i / (0.01 * SR)) * min(1, (N - i) / (0.006 * SR))
write("hold.wav", hold, peak=0.7)

# ——— confirm.wav ———
D = 0.55
N = int(D * SR)
conf = [0.0] * N
# Click: 4 ms of bright noise, differentiated so it's crisp, not a thud.
prev = 0.0
for i in range(int(0.004 * SR)):
    n = random.uniform(-1, 1)
    conf[i] += 1.6 * (n - prev) * (1 - i / (0.004 * SR)) ** 2
    prev = n
# Thump: a sine dropping 180 -> 55 Hz over 70 ms.
ph = 0.0
for i in range(int(0.12 * SR)):
    tt = i / SR
    f = 55 + 125 * math.exp(-tt / 0.025)
    ph += 2 * math.pi * f / SR
    conf[i] += 0.9 * math.sin(ph) * math.exp(-tt / 0.045)
# Ring: 1320 then 1980 Hz (a fifth up), bell-ish partials, short decay.
for start, f, a in ((0.0, 1320, 0.32), (0.055, 1980, 0.36)):
    s0 = int(start * SR)
    for i in range(N - s0):
        tt = i / SR
        e = math.exp(-tt / 0.13) * min(1, i / (0.002 * SR))
        conf[s0 + i] += a * e * (math.sin(2 * math.pi * f * tt) + 0.3 * math.sin(2 * math.pi * 2.76 * f * tt) * math.exp(-tt / 0.04))
write("confirm.wav", conf, peak=0.95)
print("wrote hold.wav, confirm.wav")


# ——— Shared helpers for the keyboard and trackpad ———
def lowpass(xs, fc):
    a = math.exp(-2 * math.pi * fc / SR); y = 0.0; out = []
    for x in xs:
        y = (1 - a) * x + a * y; out.append(y)
    return out


def hit(buf, start, *, body_f, body_dec, body_amp, knock_f, knock_dec, knock_amp, noise_fc, noise_q, noise_dec, noise_amp, drop=1.0):
    """One mechanical hit at sample `start`: a low body, a mid knock, a short filtered tick."""
    n = len(buf) - start
    ph = 0.0
    for i in range(int(min(n, body_dec * 8 * SR))):
        tt = i / SR
        f = body_f * (1 + drop * 0.6 * math.exp(-tt / 0.004))
        ph += 2 * math.pi * f / SR
        buf[start + i] += body_amp * math.sin(ph) * math.exp(-tt / body_dec) * min(1, i / 20)
    for i in range(int(min(n, knock_dec * 8 * SR))):
        tt = i / SR
        buf[start + i] += knock_amp * math.sin(2 * math.pi * knock_f * tt) * math.exp(-tt / knock_dec) * min(1, i / 10)
    L = int(min(n, noise_dec * 8 * SR))
    nz = bandpass([random.uniform(-1, 1) for _ in range(L)], [noise_fc] * L, noise_q)
    for i in range(L):
        buf[start + i] += noise_amp * nz[i] * math.exp(-(i / SR) / noise_dec)


def jit(v, k):
    return v * (1 + random.uniform(-k, k))


# ——— Keyboard: MacBook-style low-travel keys. Six letter keys and a space bar, each a press plus a quieter release ———
for k in range(6):
    random.seed(100 + k)
    buf = [0.0] * int(0.16 * SR)
    hit(buf, 0, body_f=jit(230, .15), body_dec=jit(.010, .2), body_amp=.55, knock_f=jit(1150, .2), knock_dec=jit(.006, .2), knock_amp=.30,
        noise_fc=jit(3200, .25), noise_q=1.4, noise_dec=jit(.0035, .2), noise_amp=1.0)
    rel = int(jit(.055, .25) * SR)
    hit(buf, rel, body_f=jit(300, .15), body_dec=.006, body_amp=.14, knock_f=jit(1600, .2), knock_dec=.004, knock_amp=.10,
        noise_fc=jit(4200, .2), noise_q=1.6, noise_dec=.0025, noise_amp=.32)
    write(f"key-{k + 1}.wav", lowpass(buf, 9000), peak=0.8)
random.seed(200)
buf = [0.0] * int(0.22 * SR)
hit(buf, 0, body_f=150, body_dec=.016, body_amp=.7, knock_f=820, knock_dec=.009, knock_amp=.3, noise_fc=2400, noise_q=1.1, noise_dec=.005, noise_amp=.9)
hit(buf, int(.012 * SR), body_f=190, body_dec=.008, body_amp=.15, knock_f=1300, knock_dec=.004, knock_amp=.08, noise_fc=3000, noise_q=1.5, noise_dec=.003, noise_amp=.25)  # the bar's little rattle
hit(buf, int(.075 * SR), body_f=210, body_dec=.008, body_amp=.2, knock_f=1100, knock_dec=.005, knock_amp=.1, noise_fc=3600, noise_q=1.5, noise_dec=.003, noise_amp=.35)
write("key-space.wav", lowpass(buf, 8000), peak=0.85)

# ——— Trackpad: a soft, low Force Touch click. Four variants, each a press and a lighter release ———
for k in range(4):
    random.seed(300 + k)
    buf = [0.0] * int(0.26 * SR)
    hit(buf, 0, body_f=jit(135, .12), body_dec=jit(.016, .2), body_amp=1.0, knock_f=jit(640, .15), knock_dec=jit(.005, .2), knock_amp=.22,
        noise_fc=jit(1500, .2), noise_q=.9, noise_dec=.002, noise_amp=.35, drop=1.6)
    rel = int(jit(.105, .2) * SR)
    hit(buf, rel, body_f=jit(165, .12), body_dec=.010, body_amp=.38, knock_f=jit(760, .15), knock_dec=.004, knock_amp=.09,
        noise_fc=1800, noise_q=.9, noise_dec=.0015, noise_amp=.12, drop=1.2)
    write(f"tap-{k + 1}.wav", lowpass(buf, 3500), peak=0.75)
print("wrote key-1..6, key-space, tap-1..4")
