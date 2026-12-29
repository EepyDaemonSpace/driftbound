"""Cuts assets/source/downloaded/tires_squal_loop.wav (Tom Haigh, CC BY 3.0) to the one 1.5 s repeat it holds, at 24 kHz.

Run from the project root: python tools/audio/make_tire_loop.py   (needs numpy)
Resampled as a circle, so the end still meets the start.
"""
import struct
from pathlib import Path

import numpy as np

RATE, SOURCE_RATE, REPEAT = 24000, 96000, 144000
HEADER = 44
source = Path("assets/source/downloaded/tires_squal_loop.wav").read_bytes()
start = source.index(b"data") + 8
raw = np.frombuffer(source, np.uint8, REPEAT * 2 * 3, start).reshape(-1, 3).astype(np.int32)
wave = ((raw[:, 0] | raw[:, 1] << 8 | raw[:, 2] << 16) << 8 >> 8) / 2**23
assert np.abs(wave[:REPEAT] - wave[REPEAT:]).max() < 1e-3, "the source no longer repeats after 1.5 s"
length = REPEAT * RATE // SOURCE_RATE
spectrum = np.fft.rfft(wave[:REPEAT])[: length // 2 + 1]
spectrum[0] = 0
loop = np.fft.irfft(spectrum, length)
data = np.round(loop / np.abs(loop).max() * 32000).astype("<i2").tobytes()
header = b"RIFF" + struct.pack("<I", HEADER - 8 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, RATE, RATE * 2, 2, 16) + b"data" + struct.pack("<I", len(data))
assert len(header) == HEADER
Path("assets/runtime/audio/tire_squeal_loop.wav").write_bytes(header + data)
print("rms", round(float(np.sqrt((loop**2).mean()) / np.abs(loop).max()), 3), "seam", loop[0] - loop[-1], "largest step", np.abs(np.diff(loop)).max())
