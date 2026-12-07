"""模拟行驶路线：上海市区的几条闭合环线（经纬度为示意坐标，不对应真实道路）。"""
from __future__ import annotations

import math

# (纬度, 经度)
ROUTES: dict[str, list[tuple[float, float]]] = {
    "内环": [(31.2304, 121.4737), (31.2460, 121.4990), (31.2385, 121.5270), (31.2120, 121.5330),
           (31.1930, 121.5050), (31.1905, 121.4680), (31.2050, 121.4420), (31.2260, 121.4400)],
    "浦东": [(31.2200, 121.5440), (31.2380, 121.5800), (31.2250, 121.6200), (31.1950, 121.6300),
           (31.1780, 121.5950), (31.1880, 121.5600)],
    "虹桥": [(31.1970, 121.3360), (31.2150, 121.3600), (31.2100, 121.4000), (31.1850, 121.4100),
           (31.1700, 121.3800), (31.1760, 121.3450)],
    "北线": [(31.2700, 121.4500), (31.2950, 121.4800), (31.3050, 121.5200), (31.2850, 121.5450),
           (31.2600, 121.5200), (31.2550, 121.4800)],
}


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


class RouteCursor:
    """沿环线按里程前进，返回当前位置。"""

    def __init__(self, name: str, offset_ratio: float = 0.0) -> None:
        self.name = name
        pts = ROUTES[name]
        self.points = pts + [pts[0]]
        self.seg_len = [haversine_m(self.points[i], self.points[i + 1]) for i in range(len(pts))]
        self.total = sum(self.seg_len)
        self.s = self.total * (offset_ratio % 1.0)

    def advance(self, meters: float) -> tuple[float, float]:
        self.s = (self.s + meters) % self.total
        rest = self.s
        for i, seg in enumerate(self.seg_len):
            if rest <= seg:
                t = rest / seg if seg else 0.0
                a, b = self.points[i], self.points[i + 1]
                return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            rest -= seg
        return self.points[0]
