"""Small geometry helpers."""
from __future__ import annotations

import math
from collections import defaultdict


class Grid:
    """Hash grid for fast 'is there already a point near here' checks."""

    def __init__(self, cell: float):
        self.cell = cell
        self.cells = defaultdict(list)

    def _key(self, p):
        return (math.floor(p[0] / self.cell), math.floor(p[1] / self.cell))

    def add(self, p, item=None):
        self.cells[self._key(p)].append((p, item))

    def near(self, p, r):
        kx, ky = self._key(p)
        n = int(math.ceil(r / self.cell))
        best = None
        for dx in range(-n, n + 1):
            for dy in range(-n, n + 1):
                for q, item in self.cells.get((kx + dx, ky + dy), ()):
                    d = math.dist(p, q)
                    if d <= r and (best is None or d < best[0]):
                        best = (d, q, item)
        return best


def unit(v):
    L = math.hypot(v[0], v[1]) or 1.0
    return (v[0] / L, v[1] / L)


def angle_deg(v):
    return math.degrees(math.atan2(v[1], v[0]))


def turn_angle(t_in, t_out):
    """Signed turn in degrees, left positive."""
    a = math.degrees(math.atan2(t_in[0] * t_out[1] - t_in[1] * t_out[0], t_in[0] * t_out[0] + t_in[1] * t_out[1]))
    return a
