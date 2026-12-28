#!/usr/bin/env python3
"""Draws src/marble.webp: seamless gray marbled paper, tinted by CSS. Needs numpy and Pillow."""
from pathlib import Path
import numpy as np
from PIL import Image

N, T = 1120, 2 * np.pi
y, x = np.mgrid[0:N, 0:N] / N
rng = np.random.default_rng(7)

def swirl(terms, high):
    """Smooth noise that repeats at the edges (whole-number frequencies only)."""
    out = np.zeros_like(x)
    for _ in range(terms):
        a, b = rng.integers(-high, high + 1, 2)
        out += np.sin(T * (a * x + b * y) + rng.uniform(0, T)) / (1 + np.hypot(a, b))
    return out

u = x + 0.055 * swirl(14, 4)
v = y + 0.055 * swirl(14, 4)
# Drops of ink in bands, then a comb drawn up and down through them.
comb = 0.050 * np.abs(np.sin(T * 4 * u)) ** 0.7 * np.sign(np.sin(T * 4 * u))
bands = 9 * (v + comb) + 0.55 * swirl(10, 3)
ink = np.sin(T * bands) + 0.35 * np.sin(T * 3 * bands + 1)
veins = np.exp(-(np.sin(T * bands * 0.5) / 0.10) ** 2)
gray = 0.44 + 0.13 * np.tanh(2.2 * ink) + 0.24 * veins
Image.fromarray((np.clip(gray, 0, 1) * 255).astype("uint8")).convert("RGB").save(Path(__file__).parent / "src/marble.webp", quality=62)
