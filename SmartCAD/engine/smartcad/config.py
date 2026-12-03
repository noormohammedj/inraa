"""Defaults and layer conventions. Everything here can be overridden with a JSON file (--config)."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field, asdict


@dataclass
class Config:
    # Layer-name patterns (case-insensitive regex) that give an entity a role.
    layer_roles: dict = field(default_factory=lambda: {
        "ignore": r"DIM|GRID|ANNO|FURN|TITLE|BORDER|HATCH|DEFPOINTS|LANDSCAPE|TREE",
        "ramp": r"RAMP",
        "centerline": r"CENT|(^|[-_ ])CL([-_ ]|$)|AXIS|C-ROAD-CNTR|DRIVE.?LINE|ROUTE",
        "arrow": r"ARROW|DIRECTION|FLOW|(^|[-_ ])DIR([-_ ]|$)",
        "boundary": r"KERB|CURB|EDGE|WALL|BOUND|ROAD|COLUMN|COL($|[-_ ])|STRUCT",
        "bay": r"PARK|BAY|STALL|CAR|SPACE|LOT",
    })
    # Words in block names, layer names or text inside a bay that give its type.
    type_keywords: dict = field(default_factory=lambda: {
        "Accessible": r"ACCESS|DISAB|HANDI|PWD|PRM|WHEEL|ADA|\bHC\b|\bDA\b|♿",
        "EV": r"\bEV\b|ELECTRIC|CHARG|E-?V\b",
        "VIP": r"\bVIP\b",
        "Reserved": r"RESERV|\bRES\b|STAFF|PRIVATE",
        "Motorcycle": r"MOTOR|M/?C\b|BIKE",
    })
    # Bay size window in metres.
    bay_width: tuple = (2.2, 4.3)
    bay_depth: tuple = (4.3, 6.6)
    accessible_min_width: float = 3.3       # wider than this and untyped -> Accessible (flagged)
    default_aisle_width: float = 6.0
    default_road_width: float = 6.5
    default_ramp_width: float = 3.65
    snap_tolerance: float = 6.0              # dangling ends within this are joined
    drive_side: str = "right"                # "right" (UAE, US, EU) or "left" (India, UK)
    floor_height: float = 3.5                # metres between floors
    speed_aisle: int = 10                    # km/h, written to link names only
    min_lane_width: float = 2.5
    max_lane_width: float = 4.5
    pdf_scale: float | None = None           # metres per PDF point; None = auto from bay widths
    units: str | None = None                 # force drawing units: mm, cm, m, in, ft

    @classmethod
    def load(cls, path: str | None) -> "Config":
        cfg = cls()
        if path:
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
            for k, v in data.items():
                if k == "layer_roles" or k == "type_keywords":
                    getattr(cfg, k).update(v)
                elif hasattr(cfg, k):
                    setattr(cfg, k, tuple(v) if isinstance(getattr(cfg, k), tuple) else v)
        return cfg

    def role_of(self, layer: str) -> tuple[str | None, bool]:
        """(role, is_ramp). Ramp layers are centrelines unless they are also edges/kerbs/walls."""
        name = layer or ""
        R = self.layer_roles
        is_ramp = bool(re.search(R["ramp"], name, re.I))
        if re.search(R["ignore"], name, re.I):
            return "ignore", is_ramp
        if re.search(R["arrow"], name, re.I):
            return "arrow", is_ramp
        if re.search(R["centerline"], name, re.I):
            return "centerline", is_ramp
        if re.search(R["boundary"], name, re.I):
            return "boundary", is_ramp
        if is_ramp:
            return "centerline", True
        if re.search(R["bay"], name, re.I):
            return "bay", False
        return None, False

    def type_of(self, *texts: str) -> str | None:
        blob = " ".join(t for t in texts if t)
        for t, pat in self.type_keywords.items():
            if re.search(pat, blob, re.I):
                return t
        return None

    def to_dict(self):
        return asdict(self)
