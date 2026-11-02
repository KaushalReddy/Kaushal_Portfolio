"""Bakes a tree model into impostor atlases: the tree rendered from AZ directions round it at each of ELEVATIONS.

Run headless: Blender --background --python bake-impostor.py -- <model.gltf> <out-prefix> [frame px] [only]
(`only`: bake just the object whose name contains it, moved to the origin: a file of several trees side by side.)
Writes <out-prefix>_color.png (sRGB albedo darkened by ambient occlusion, alpha = coverage) and <out-prefix>_normal.png
(the normal in that view's camera frame, x right, y up, z towards the viewer, packed n*0.5+0.5, opaque: the input
`toktx --normal_mode` expects), columns = azimuth (0 at +Z, counter-clockwise seen from above),
rows = elevation (top row lowest), plus <out-prefix>.json (sphere centre and radius in model units, the grid).
Every frame is an orthographic view of the bounding sphere, so a quad 2r wide at the sphere's centre, facing the camera,
lines up with the model seen from the same direction (scene/ports/impostor.ts).
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
src, out = argv[0], argv[1]
SIZE = int(argv[2]) if len(argv) > 2 else 256
ONLY = argv[3] if len(argv) > 3 else None
AZ = 8
ELEVATIONS = [5, 30, 55, 80]  # degrees: side-on to nearly overhead (the island orbit allows up to ~77°)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if ONLY:
    keep = [o for o in meshes if ONLY in o.name]
    for o in [o for o in meshes if o not in keep]:
        bpy.data.objects.remove(o, do_unlink=True)
    meshes = keep
    for o in meshes:
        o.location.x = o.location.y = 0  # stand it at the origin (glTF x, z)
    bpy.context.view_layer.update()

# Some models stand on a slab of soil or rock: drop every face lying wholly in the bottom 5 % of the height (the trunk
# carries on above it; on the island the tree stands a little sunk into the ground).
import bmesh

z_lo = min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
z_hi = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
cut = z_lo + 0.05 * (z_hi - z_lo)
for o in meshes:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    low = [f for f in bm.faces if all((o.matrix_world @ v.co).z < cut for v in f.verts)]
    bmesh.ops.delete(bm, geom=low, context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    print(f"{o.name}: dropped {len(low)} faces below {cut:.3f}")

# Bounding sphere after the cut (world space, the model as imported: Y up in glTF is Z up here).
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
centre = (lo + hi) / 2
radius = max((Vector(c) - centre).length for o in meshes for v in o.data.vertices for c in [o.matrix_world @ v.co])

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = False
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception:
    pass
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.render.film_transparent = True
scene.world = bpy.data.worlds.new("w")
layer = scene.view_layers[0]
layer.use_pass_diffuse_color = True
layer.use_pass_normal = True
layer.use_pass_ambient_occlusion = True
scene.world.light_settings.distance = radius * 0.35  # AO reach: about a third of the crown

cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = radius * 2
cam_data.clip_start, cam_data.clip_end = 0.01, radius * 4
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam

# Compositor: write each pass to its own EXR per frame.
scene.use_nodes = True
tree = scene.node_tree
tree.nodes.clear()
rl = tree.nodes.new("CompositorNodeRLayers")
fo = tree.nodes.new("CompositorNodeOutputFile")
fo.format.file_format = "OPEN_EXR"
fo.format.color_depth = "32"
tmp = out + "_frames"
os.makedirs(tmp, exist_ok=True)
fo.base_path = tmp
fo.file_slots.clear()
for name, socket in [("alpha", "Alpha"), ("diff", "DiffCol"), ("normal", "Normal"), ("ao", "AO")]:
    fo.file_slots.new(name)
    tree.links.new(rl.outputs[socket], fo.inputs[name])


def read(path):
    img = bpy.data.images.load(path)
    a = np.array(img.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)[::-1]  # top row first
    bpy.data.images.remove(img)
    return a


color = np.zeros((SIZE * len(ELEVATIONS), SIZE * AZ, 4), np.float32)
normal = np.zeros_like(color)
for row, el_deg in enumerate(ELEVATIONS):
    el = math.radians(el_deg)
    for col in range(AZ):
        az = col / AZ * 2 * math.pi
        # glTF +Z (towards the viewer in three) is Blender -Y; azimuth turns counter-clockwise seen from above.
        d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
        cam.location = centre + d * radius * 2
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()  # camera up (local Y) stays towards world up
        scene.frame_set(1)
        bpy.ops.render.render(write_still=False)
        f = lambda n: read(os.path.join(tmp, f"{n}0001.exr"))
        alpha, diff, nrm, ao = f("alpha")[..., 0], f("diff")[..., :3], f("normal")[..., :3], f("ao")[..., 0]
        lin = diff * (0.35 + 0.65 * ao[..., None])
        srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.clip(lin, 0, 1), 1 / 2.4) - 0.055)
        # World normals into this view's camera frame (rotation only, so the inverse is the transpose).
        rot = np.array(cam.matrix_world.to_3x3(), dtype=np.float32)
        n = nrm @ rot
        n[..., 2] = np.maximum(n[..., 2], 0.0)  # what the view sees faces it
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
        n = np.where(alpha[..., None] > 0.01, n, np.array([0.0, 0.0, 1.0], np.float32))
        y0, x0 = row * SIZE, col * SIZE
        color[y0 : y0 + SIZE, x0 : x0 + SIZE] = np.concatenate([srgb, alpha[..., None]], -1)
        normal[y0 : y0 + SIZE, x0 : x0 + SIZE] = np.concatenate([n * 0.5 + 0.5, np.ones_like(alpha)[..., None]], -1)
        print(f"frame el {el_deg} az {col}: coverage {alpha.mean():.2f}")


def save(a, path):
    h, w = a.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    img.colorspace_settings.name = "Non-Color"  # values are written as they are (already sRGB or packed)
    img.pixels[:] = np.clip(a[::-1], 0, 1).ravel()
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()


save(color, out + "_color.png")
save(normal, out + "_normal.png")
# Sphere in glTF axes (Y up): Blender (x, y, z) is glTF (x, z, -y).
meta = {"centre": [centre.x, centre.z, -centre.y], "radius": radius, "az": AZ, "elevations": ELEVATIONS, "frame": SIZE}
with open(out + ".json", "w") as fh:
    json.dump(meta, fh)
print("baked", out, meta)
