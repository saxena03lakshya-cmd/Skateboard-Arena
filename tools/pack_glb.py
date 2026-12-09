"""
Pack a .gltf (external or embedded buffer, external or embedded images) into one binary .glb.

  python3 tools/pack_glb.py in.gltf out.glb [--no-normals]

--no-normals drops normal maps (the nature kit's are ~20 MB each) and embeds a 1x1 pixel in their place.
"""
import base64, json, os, struct, sys

PIXEL = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==')


def read_uri(uri, base):
    if uri.startswith('data:'):
        return base64.b64decode(uri.split(',', 1)[1])
    with open(os.path.join(base, uri), 'rb') as f:
        return f.read()


def pack(src, dst, no_normals=False):
    base = os.path.dirname(src)
    g = json.load(open(src))
    assert len(g['buffers']) == 1, 'one buffer expected'
    blob = bytearray(read_uri(g['buffers'][0]['uri'], base)) if 'uri' in g['buffers'][0] else bytearray()

    if no_normals:
        for m in g.get('materials', []):
            m.pop('normalTexture', None)
    used = set()
    for m in g.get('materials', []):
        pbr = m.get('pbrMetallicRoughness', {})
        for slot in (pbr.get('baseColorTexture'), pbr.get('metallicRoughnessTexture'), m.get('normalTexture'), m.get('emissiveTexture'), m.get('occlusionTexture')):
            if slot:
                used.add(g['textures'][slot['index']]['source'])

    for i, img in enumerate(g.get('images', [])):
        if 'bufferView' in img:
            continue
        data = read_uri(img['uri'], base) if i in used else PIXEL
        mime = 'image/png' if (i not in used or img['uri'].lower().endswith('.png')) else 'image/jpeg'
        while len(blob) % 4:
            blob.append(0)
        g.setdefault('bufferViews', []).append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)})
        blob += data
        img.pop('uri', None)
        img['bufferView'] = len(g['bufferViews']) - 1
        img['mimeType'] = mime

    while len(blob) % 4:
        blob.append(0)
    g['buffers'] = [{'byteLength': len(blob)}]
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


if __name__ == '__main__':
    pack(sys.argv[1], sys.argv[2], '--no-normals' in sys.argv)
