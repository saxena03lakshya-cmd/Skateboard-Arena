"""
Slim a character .glb: keep only the animations the game plays and drop every byte nothing uses.

  python3 tools/slim_glb.py file.glb [more.glb ...]      (rewrites in place)

The kept clip names match CLIPS in src/skater.js.
"""
import json, re, struct, sys

KEEP = {'Idle', 'Jump', 'Jump_Idle', 'Wave', 'Dance', 'Yes', 'Flying_Idle', 'Fast_Flying', 'Jump_NoHeight'}


def clip_name(n):
    return n.split('|')[-1]


def slim(path):
    data = open(path, 'rb').read()
    jlen = struct.unpack('<I', data[12:16])[0]
    g = json.loads(data[20:20 + jlen])
    blen = struct.unpack('<I', data[20 + jlen:24 + jlen])[0]
    blob = data[28 + jlen:28 + jlen + blen]

    g['animations'] = [a for a in g.get('animations', []) if clip_name(a['name']) in KEEP]

    # props the game never shows (the astronauts' pistols) go entirely
    for node in g['nodes']:
        if re.search(r'pistol|gun', node.get('name', ''), re.I) and 'mesh' in node:
            del node['mesh']
    used_meshes = sorted({n['mesh'] for n in g['nodes'] if 'mesh' in n})
    mesh_map = {old: new for new, old in enumerate(used_meshes)}
    g['meshes'] = [g['meshes'][i] for i in used_meshes]
    for n in g['nodes']:
        if 'mesh' in n:
            n['mesh'] = mesh_map[n['mesh']]

    # compact vertex formats the engine reads natively: weights and UVs as normalized integers
    # (core glTF), normals as normalized bytes (KHR_mesh_quantization)
    extra = []  # new buffer views appended after the original ones: (index, bytes)
    def read_floats(acc):
        v = g['bufferViews'][acc['bufferView']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]
        if v.get('byteStride') not in (None, 4 * n) or acc['componentType'] != 5126:
            return None, n
        start = v.get('byteOffset', 0) + acc.get('byteOffset', 0)
        return struct.unpack_from('<%df' % (acc['count'] * n), blob, start), n
    def replace(acc_index, values, fmt, ctype, size):
        acc = g['accessors'][acc_index]
        data = struct.pack('<%d%s' % (len(values), fmt), *values)
        g['bufferViews'].append({'buffer': 0, 'byteLength': len(data)})
        extra.append((len(g['bufferViews']) - 1, data))
        acc['bufferView'] = len(g['bufferViews']) - 1
        acc['byteOffset'] = 0
        acc['componentType'] = ctype
        acc['normalized'] = True
        acc.pop('min', None) if acc['type'] != 'VEC3' else None
    quantized_normals = False
    done = set()
    for m in g['meshes']:
        for prim in m['primitives']:
            for key, idx in prim['attributes'].items():
                if idx in done:
                    continue
                acc = g['accessors'][idx]
                vals, n = read_floats(acc)
                if vals is None:
                    continue
                if key == 'WEIGHTS_0':
                    q = []
                    for i in range(0, len(vals), 4):
                        w = [max(0.0, x) for x in vals[i:i + 4]]
                        t = sum(w) or 1.0
                        b = [int(round(x / t * 255)) for x in w]
                        b[b.index(max(b))] += 255 - sum(b)  # keep each vertex's weights summing to 1
                        q += b
                    replace(idx, q, 'B', 5121, 1)
                    acc.pop('min', None); acc.pop('max', None)
                    done.add(idx)
                elif key.startswith('TEXCOORD') and min(vals) >= 0 and max(vals) <= 1:
                    replace(idx, [int(round(x * 65535)) for x in vals], 'H', 5123, 2)
                    acc.pop('min', None); acc.pop('max', None)
                    done.add(idx)
                elif key == 'NORMAL':
                    q = [max(-127, min(127, int(round(x * 127)))) for x in vals]
                    # pad each VEC3 to 4 bytes so vertex fetches stay aligned
                    padded = []
                    for i in range(0, len(q), 3):
                        padded += q[i:i + 3] + [0]
                    acc_obj = g['accessors'][idx]
                    data = struct.pack('<%db' % len(padded), *padded)
                    g['bufferViews'].append({'buffer': 0, 'byteLength': len(data), 'byteStride': 4, 'target': 34962})
                    extra.append((len(g['bufferViews']) - 1, data))
                    acc_obj['bufferView'] = len(g['bufferViews']) - 1
                    acc_obj['byteOffset'] = 0
                    acc_obj['componentType'] = 5120
                    acc_obj['normalized'] = True
                    acc_obj.pop('min', None); acc_obj.pop('max', None)
                    quantized_normals = True
                    done.add(idx)
    if quantized_normals:
        for k in ('extensionsUsed', 'extensionsRequired'):
            g[k] = sorted(set(g.get(k, [])) | {'KHR_mesh_quantization'})
    extra_data = dict(extra)

    used_acc = set()
    for m in g.get('meshes', []):
        for p in m['primitives']:
            used_acc.update(p['attributes'].values())
            if 'indices' in p:
                used_acc.add(p['indices'])
            for t in p.get('targets', []):
                used_acc.update(t.values())
    for s in g.get('skins', []):
        if 'inverseBindMatrices' in s:
            used_acc.add(s['inverseBindMatrices'])
    for a in g['animations']:
        for smp in a['samplers']:
            used_acc.add(smp['input'])
            used_acc.add(smp['output'])

    used_views = {g['accessors'][i]['bufferView'] for i in used_acc if 'bufferView' in g['accessors'][i]}
    used_views |= {img['bufferView'] for img in g.get('images', []) if 'bufferView' in img}

    # accessors: keep used ones, renumber
    acc_map = {}
    new_acc = []
    for i, acc in enumerate(g['accessors']):
        if i in used_acc:
            acc_map[i] = len(new_acc)
            new_acc.append(acc)
    # buffer views: copy only the used bytes, renumber
    view_map = {}
    new_views = []
    out = bytearray()
    for i, v in enumerate(g['bufferViews']):
        if i not in used_views:
            continue
        while len(out) % 4:
            out.append(0)
        if i in extra_data:
            chunk = extra_data[i]
        else:
            start = v.get('byteOffset', 0)
            chunk = blob[start:start + v['byteLength']]
        nv = dict(v)
        nv['byteOffset'] = len(out)
        out += chunk
        view_map[i] = len(new_views)
        new_views.append(nv)
    for acc in new_acc:
        if 'bufferView' in acc:
            acc['bufferView'] = view_map[acc['bufferView']]
    for img in g.get('images', []):
        if 'bufferView' in img:
            img['bufferView'] = view_map[img['bufferView']]
    for m in g.get('meshes', []):
        for p in m['primitives']:
            p['attributes'] = {k: acc_map[v] for k, v in p['attributes'].items()}
            if 'indices' in p:
                p['indices'] = acc_map[p['indices']]
            if 'targets' in p:
                p['targets'] = [{k: acc_map[v] for k, v in t.items()} for t in p['targets']]
    for s in g.get('skins', []):
        if 'inverseBindMatrices' in s:
            s['inverseBindMatrices'] = acc_map[s['inverseBindMatrices']]
    for a in g['animations']:
        for smp in a['samplers']:
            smp['input'] = acc_map[smp['input']]
            smp['output'] = acc_map[smp['output']]
    g['accessors'] = new_acc
    g['bufferViews'] = new_views
    while len(out) % 4:
        out.append(0)
    g['buffers'] = [{'byteLength': len(out)}]

    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(out), 0x004E4942) + bytes(out))
    return [clip_name(a['name']) for a in g['animations']]


if __name__ == '__main__':
    for p in sys.argv[1:]:
        print(p.split('/')[-1], sorted(slim(p)))
