"""Shrinks a GLB's vertices with KHR_mesh_quantization: 16-bit positions, normals and texture coordinates.

    python tools/blender/quantize_glb.py model.glb

Each mesh node gets one uniform scale, the only leftover transform design/art/asset-standards.md allows.
A 2.3 m half-length leaves steps of 0.07 mm. Texture coordinates outside -1 to 1 stay as they are.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

FLOAT, SHORT, USHORT = 5126, 5122, 5123
EXTENSION = "KHR_mesh_quantization"


def quantize(path):
    data = Path(path).read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    gltf, blob = json.loads(data[20:20 + size]), data[28 + size:]
    if EXTENSION in gltf.get("extensionsUsed", []):
        print(f"{path} is already quantized")
        return
    accessors, old_views = gltf["accessors"], gltf["bufferViews"]
    views, out, moved = [], bytearray(), {}

    def store(raw, **more):
        out.extend(b"\0" * (-len(out) % 4))
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(raw), **more})
        out.extend(raw)
        return len(views) - 1

    def read(accessor, width):
        view = old_views[accessor["bufferView"]]
        assert accessor["componentType"] == FLOAT and "byteStride" not in view, "expected Blender's own export"
        start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        return np.frombuffer(blob, "<f4", accessor["count"] * width, start).reshape(-1, width)

    def write(accessor, values, kind, stride):
        top = 32767 if kind == SHORT else 65535
        whole = np.rint(np.clip(values, -1, 1) * top).astype("<i2" if kind == SHORT else "<u2")
        rows = np.zeros((len(whole), stride // 2), whole.dtype)
        rows[:, :whole.shape[1]] = whole
        accessor.update(componentType=kind, normalized=True, bufferView=store(rows.tobytes(), byteStride=stride, target=34962))
        accessor.pop("byteOffset", None)
        if "min" in accessor:
            accessor.update(min=whole.min(0).tolist(), max=whole.max(0).tolist())

    done = set()
    for node in gltf["nodes"]:
        if "mesh" not in node:
            continue
        primitives = gltf["meshes"][node["mesh"]]["primitives"]
        positions = {p["attributes"]["POSITION"] for p in primitives}
        assert not positions & done and "scale" not in node, "a mesh used twice or already scaled needs its own handling"
        scale = float(max(np.abs(read(accessors[i], 3)).max() for i in positions))
        node["scale"] = [scale] * 3
        for i in positions:
            write(accessors[i], read(accessors[i], 3) / scale, SHORT, 8)
        for i in {p["attributes"]["NORMAL"] for p in primitives} - done:
            write(accessors[i], read(accessors[i], 3), SHORT, 8)
        for i in {i for p in primitives for name, i in p["attributes"].items() if name.startswith("TEXCOORD")} - done:
            uv = read(accessors[i], 2)
            if np.abs(uv).max() <= 1:
                write(accessors[i], uv, USHORT if uv.min() >= 0 else SHORT, 4)
        done |= {i for p in primitives for i in p["attributes"].values()}

    changed = {i for i in done if accessors[i]["componentType"] != FLOAT}
    for holder in [a for i, a in enumerate(accessors) if i not in changed] + gltf.get("images", []):
        view = holder.get("bufferView")
        if view is None:
            continue
        if view not in moved:
            v = old_views[view]
            start = v.get("byteOffset", 0)
            moved[view] = store(blob[start:start + v["byteLength"]], **{k: v[k] for k in ("byteStride", "target") if k in v})
        holder["bufferView"] = moved[view]
    out.extend(b"\0" * (-len(out) % 4))
    gltf.update(bufferViews=views, buffers=[{"byteLength": len(out)}])
    for key in ("extensionsUsed", "extensionsRequired"):
        gltf[key] = [*gltf.get(key, []), EXTENSION]
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    Path(path).write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + out)
    print(f"{path}: {len(data) / 1e6:.2f} MB -> {Path(path).stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    quantize(sys.argv[1])
