"""Print the world-space bounding box of each .glb (from node transforms + accessor min/max)."""
import json, struct, sys


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def trs(node):
    if 'matrix' in node:
        m = node['matrix']
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = node.get('translation', [0, 0, 0])
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    s = node.get('scale', [1, 1, 1])
    r = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    return [[r[i][0] * s[0], r[i][1] * s[1], r[i][2] * s[2], t[i]] for i in range(3)] + [[0, 0, 0, 1]]


def bounds(path):
    data = open(path, 'rb').read()
    jlen = struct.unpack('<I', data[12:16])[0]
    g = json.loads(data[20:20 + jlen])
    lo = [1e9] * 3
    hi = [-1e9] * 3

    def walk(i, parent):
        node = g['nodes'][i]
        m = mat_mul(parent, trs(node))
        if 'mesh' in node:
            for prim in g['meshes'][node['mesh']]['primitives']:
                acc = g['accessors'][prim['attributes']['POSITION']]
                a, b = acc['min'], acc['max']
                for cx in (a[0], b[0]):
                    for cy in (a[1], b[1]):
                        for cz in (a[2], b[2]):
                            p = [m[r][0] * cx + m[r][1] * cy + m[r][2] * cz + m[r][3] for r in range(3)]
                            for k in range(3):
                                lo[k] = min(lo[k], p[k])
                                hi[k] = max(hi[k], p[k])
        for c in node.get('children', []):
            walk(c, m)

    ident = [[1 if r == c else 0 for c in range(4)] for r in range(4)]
    for root in g['scenes'][g.get('scene', 0)]['nodes']:
        walk(root, ident)
    return lo, hi


for p in sys.argv[1:]:
    lo, hi = bounds(p)
    size = [hi[k] - lo[k] for k in range(3)]
    print(f"{p.split('/')[-1]:34} x,y,z {size[0]:6.2f} {size[1]:6.2f} {size[2]:6.2f} | minY {lo[1]:6.2f}")
