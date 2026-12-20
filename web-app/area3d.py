"""
Real buildings and streets around a place, for the 3D view.

Data: OpenStreetMap, served free (no API key) as "vector tiles" by OpenFreeMap
(https://openfreemap.org). A vector tile is a small binary file (Mapbox Vector Tile /
protobuf format); the tiny decoder below reads the two layers we need:
  building        -> footprint polygon + render_height (metres)
  transportation  -> street centre lines + class (motorway, primary, minor, ...)
"""
import gzip
import json
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor

TILEJSON = "https://tiles.openfreemap.org/planet"
ZOOM = 14                     # the most detailed zoom that has buildings
RADIUS = 450                  # metres around the accident to keep
HEADERS = {"User-Agent": "accident-severity-student-project/1.0"}
_tile_url = None
FALLBACK_TILES = "https://tiles.openfreemap.org/planet/20261214_190122_pt/{z}/{x}/{y}.pbf"
_tiles: dict = {}


def _get(url: str, tries: int = 2) -> bytes:
    for attempt in range(tries):   # try again once if the service is slow
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=6) as r:
                data = r.read()
            return gzip.decompress(data) if data[:2] == b"\x1f\x8b" else data
        except Exception:
            if attempt == tries - 1:
                raise


# ---------- minimal protobuf reader ----------
def _varint(b, i):
    shift = result = 0
    while True:
        byte = b[i]
        i += 1
        result |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return result, i
        shift += 7


def _fields(b):
    """Yield (field_number, wire_type, value) for every field in a protobuf message."""
    i = 0
    while i < len(b):
        key, i = _varint(b, i)
        num, wt = key >> 3, key & 7
        if wt == 0:
            v, i = _varint(b, i)
        elif wt == 1:
            v, i = b[i:i + 8], i + 8
        elif wt == 2:
            n, i = _varint(b, i)
            v, i = b[i:i + n], i + n
        elif wt == 5:
            v, i = b[i:i + 4], i + 4
        else:
            raise ValueError("bad wire type")
        yield num, wt, v


def _packed(b):
    out, i = [], 0
    while i < len(b):
        v, i = _varint(b, i)
        out.append(v)
    return out


def _zigzag(n):
    return (n >> 1) ^ -(n & 1)


def _value(b):
    import struct
    for num, _, v in _fields(b):
        if num == 1: return v.decode()
        if num == 2: return struct.unpack("<f", v)[0]
        if num == 3: return struct.unpack("<d", v)[0]
        if num in (4, 5): return v
        if num == 6: return _zigzag(v)
        if num == 7: return bool(v)


def _geometry(cmds):
    """Decode MVT geometry commands into a list of rings/lines (tile pixel coordinates)."""
    parts, cur, x, y, i = [], [], 0, 0, 0
    while i < len(cmds):
        cmd, count = cmds[i] & 7, cmds[i] >> 3
        i += 1
        if cmd == 7:            # ClosePath
            continue
        for _ in range(count):
            x += _zigzag(cmds[i]); y += _zigzag(cmds[i + 1]); i += 2
            if cmd == 1:        # MoveTo starts a new part
                if cur: parts.append(cur)
                cur = [(x, y)]
            else:               # LineTo
                cur.append((x, y))
    if cur: parts.append(cur)
    return parts


def _layers(tile_bytes, wanted):
    out = {}
    for num, _, layer in _fields(tile_bytes):
        if num != 3:
            continue
        name, feats, keys, vals, extent = None, [], [], [], 4096
        for n, _, v in _fields(layer):
            if n == 1: name = v.decode()
            elif n == 2: feats.append(v)
            elif n == 3: keys.append(v.decode())
            elif n == 4: vals.append(_value(v))
            elif n == 5: extent = v
        if name not in wanted:
            continue
        items = []
        for f in feats:
            tags, gtype, geom = [], 0, []
            for n, _, v in _fields(f):
                if n == 2: tags = _packed(v)
                elif n == 3: gtype = v
                elif n == 4: geom = _packed(v)
            props = {keys[tags[k]]: vals[tags[k + 1]] for k in range(0, len(tags), 2)}
            items.append((gtype, props, _geometry(geom)))
        out[name] = (extent, items)
    return out


# ---------- tiles around a point ----------
def _tile_xy(lat, lng, z):
    n = 2 ** z
    x = (lng + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def _load_tile(z, x, y):
    global _tile_url
    if (z, x, y) not in _tiles:
        if not _tile_url:
            try:
                _tile_url = json.loads(_get(TILEJSON, tries=1))["tiles"][0]   # newest map data
            except Exception:
                _tile_url = FALLBACK_TILES
        _tiles[(z, x, y)] = _get(_tile_url.format(z=z, x=x, y=y))
    return _tiles[(z, x, y)]


def area(lat: float, lng: float) -> dict:
    """Buildings and streets within RADIUS metres, as metres east/north of (lat, lng)."""
    n = 2 ** ZOOM
    m_lat = 111_320.0
    m_lng = 111_320.0 * math.cos(math.radians(lat))
    dlat, dlng = RADIUS / m_lat, RADIUS / m_lng
    x0, y0 = _tile_xy(lat + dlat, lng - dlng, ZOOM)
    x1, y1 = _tile_xy(lat - dlat, lng + dlng, ZOOM)
    tiles = [(int(x), int(y)) for x in range(int(x0), int(x1) + 1) for y in range(int(y0), int(y1) + 1)]
    with ThreadPoolExecutor(4) as pool:
        raw = list(pool.map(lambda t: _load_tile(ZOOM, *t), tiles))

    buildings, roads, seen = [], [], set()
    for (tx, ty), data in zip(tiles, raw):
        layers = _layers(data, {"building", "transportation"})

        def to_m(px, py, extent):
            wx, wy = (tx + px / extent) / n, (ty + py / extent) / n
            ln = wx * 360 - 180
            la = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * wy))))
            return round((ln - lng) * m_lng, 1), round((la - lat) * m_lat, 1)

        def near(pts):
            return any(abs(e) < RADIUS and abs(nn) < RADIUS for e, nn in pts)

        extent, feats = layers.get("building", (4096, []))
        for gtype, props, parts in feats:
            if gtype != 3 or props.get("hide_3d"):
                continue
            for ring in parts:
                # exterior rings have positive area in tile coordinates (y points down)
                a = sum(ring[i][0] * ring[i - 1][1] - ring[i - 1][0] * ring[i][1] for i in range(len(ring)))
                if a >= 0 or len(ring) < 3:
                    continue
                pts = [to_m(px, py, extent) for px, py in ring]
                key = (round(pts[0][0]), round(pts[0][1]), len(pts))
                if key in seen or not near(pts):     # the same building can be in two tiles
                    continue
                seen.add(key)
                buildings.append({"h": float(props.get("render_height") or 6),
                                  "min_h": float(props.get("render_min_height") or 0),
                                  "pts": pts})
        extent, feats = layers.get("transportation", (4096, []))
        for gtype, props, parts in feats:
            if gtype != 2:
                continue
            cls = props.get("class", "minor")
            if cls in ("path", "track", "rail", "transit", "ferry", "aerialway", "bridleway", "pier"):
                continue
            for line in parts:
                pts = [to_m(px, py, extent) for px, py in line]
                if near(pts):
                    roads.append({"cls": cls, "bridge": props.get("brunnel") == "bridge", "pts": pts})
    return {"buildings": buildings, "roads": roads}


if __name__ == "__main__":
    import sys, time
    t = time.time()
    a = area(float(sys.argv[1]), float(sys.argv[2]))
    print(len(a["buildings"]), "buildings", len(a["roads"]), "roads", round(time.time() - t, 1), "s")
    print(a["buildings"][:1], a["roads"][:1])
