"""
Estrae da un file OpenStreetMap .pbf (es. Geofabrik italy/centro) i civici e i tratti di strada
nel riquadro di Roma, per scripts/build-roma-civici.ts (che li filtra sul comune e scrive src/data/roma-civici.json).

Uso:  python scripts/osm-roma-extract.py centro-latest.osm.pbf roma-osm-raw.json
Richiede:  pip install osmium
Dati © OpenStreetMap contributors (ODbL).
"""
import json
import sys

import osmium

S, W, N, E = 41.65, 12.23, 42.11, 12.86


def inside(lat, lon):
    return S <= lat <= N and W <= lon <= E


class Handler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.addr = []
        self.ways = []

    def node(self, n):
        t = n.tags
        if 'addr:housenumber' in t and 'addr:street' in t and n.location.valid():
            lat, lon = n.location.lat, n.location.lon
            if inside(lat, lon):
                self.addr.append([t['addr:street'], t['addr:housenumber'], round(lat, 6), round(lon, 6)])

    def way(self, w):
        t = w.tags
        pts = [(nd.lat, nd.lon) for nd in w.nodes if nd.location.valid()]
        if not pts:
            return
        if 'addr:housenumber' in t and 'addr:street' in t:
            # edificio con l'indirizzo: centro del contorno
            lat = sum(p[0] for p in pts) / len(pts)
            lon = sum(p[1] for p in pts) / len(pts)
            if inside(lat, lon):
                self.addr.append([t['addr:street'], t['addr:housenumber'], round(lat, 6), round(lon, 6)])
        if 'highway' in t and 'name' in t:
            # tratto di strada: un punto ogni ~8 nodi (le vie lunghe ne hanno molti)
            step = max(1, len(pts) // 8)
            for p in pts[::step]:
                if inside(p[0], p[1]):
                    self.ways.append([t['name'], round(p[0], 6), round(p[1], 6)])


def main():
    src, out = sys.argv[1], sys.argv[2]
    h = Handler()
    h.apply_file(src, locations=True, idx='flex_mem')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump({'addr': h.addr, 'ways': h.ways}, f, ensure_ascii=False)
    print(f'civici: {len(h.addr)}, punti di strada: {len(h.ways)} -> {out}')


if __name__ == '__main__':
    main()
