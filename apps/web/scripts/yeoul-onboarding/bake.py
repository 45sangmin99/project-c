"""Rebuild the static room and its diffuse irradiance atlas with Blender Cycles.
From the repo root: Python 3.11 with bpy==4.5.3, numpy<2 and Pillow.
Run python apps/web/scripts/yeoul-onboarding/bake.py. Set BAKE_DIR for a staging directory.
PROPS optionally points to unpacked (uncompressed GLB) versions of the two
tevy assets in apps/web/public/yeoul-onboarding. Otherwise proxy meshes cast shadows.
Regenerate exam-room.glb and irradiance.webp as a pair. The moving chair
and hand are lit at runtime. All dimensions are in metres with +Y up.
"""

import math
import os
from pathlib import Path

import bpy
import numpy as np
from PIL import Image, ImageFilter
from mathutils import Matrix, Vector

OUT = Path(os.getenv("BAKE_DIR", "apps/web/public/yeoul-onboarding"))
SIZE = int(os.getenv("BAKE_SIZE", "1792"))
SAMPLES = int(os.getenv("BAKE_SAMPLES", "64"))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 3
scene.cycles.use_denoising = True
scene.cycles.sample_clamp_indirect = 6
scene.world = bpy.data.worlds.new("Sky")
scene.world.color = (0.1, 0.13, 0.18)
scene.render.threads_mode = "FIXED"
scene.render.threads = 5


def xyz(v):
    return Vector((v[0], -v[2], v[1]))


def material(name, rgb):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = mat.diffuse_color
    bsdf.inputs["Roughness"].default_value = 0.78
    return mat


surfaces = {
    "plaster": (0.73, 0.712, 0.648),
    "ceiling": (0.76, 0.76, 0.738),
    "carpet": (0.11, 0.118, 0.127),
    "wood": (0.47, 0.299, 0.171),
    "felt": (0.41, 0.385, 0.33),
    "back": (0.28, 0.288, 0.284),
    "post": (0.295, 0.31, 0.32),
    "graphite": (0.046, 0.052, 0.059),
    "porcelain": (0.72, 0.709, 0.68),
    "door": (0.255, 0.156, 0.083),
}
mats = {name: material(name, color) for name, color in surfaces.items()}
faces = []
origin = Vector((0, 0, 0))
angle = 0


def transform(v):
    x, y, z = v
    c, s = math.cos(angle), math.sin(angle)
    return xyz(origin + Vector((c * x + s * z, y, c * z - s * x)))


def box(mat, center, dimensions, density=1, only=None):
    # Face tangent frames, matching BoxGeometry's projection and winding.
    for axis, u, v in [(0, 2, 1), (1, 0, 2), (2, 0, 1)]:
        for sign in (-1, 1):
            if only and (axis, sign) not in only:
                continue
            points = []
            for a, b in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
                p = Vector(center)
                p[axis] += sign * dimensions[axis] / 2
                p[u] += (
                    a
                    * dimensions[u]
                    / 2
                    * (-sign if axis == 0 else sign if axis == 2 else 1)
                )
                p[v] += b * dimensions[v] / 2 * (-sign if axis == 1 else 1)
                points.append(transform(p))
            faces.append(
                (mat, points, dimensions[u] * density, dimensions[v] * density)
            )


def area(name, pos, aim, w, h, power, color):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.shape = "RECTANGLE"
    lamp.size = w
    lamp.size_y = h
    lamp.energy = power
    lamp.color = color
    obj = bpy.data.objects.new(name, lamp)
    scene.collection.objects.link(obj)
    obj.location = xyz(pos)
    obj.rotation_euler = (xyz(aim) - obj.location).to_track_quat("-Z", "Y").to_euler()


# A shaded aisle crossed by diffuse daylight from the high side windows.
box("carpet", (0, -0.02, 1), (5, 0.04, 10), 1.19, [(1, 1)])
box("ceiling", (0, 3.02, 0.8), (4.8, 0.04, 9.6), 0.73, [(1, -1)])
box("plaster", (0, 1.5, -3.98), (4.5, 3, 0.04), 1, [(2, 1)])
for side in [-1, 1]:
    if side == 1:
        box("plaster", (2.25, 1.5, 0.55), (0.04, 3, 9), 0.8, [(0, -1)])
    else:
        box("plaster", (-2.25, 0.86, 0.55), (0.04, 1.72, 9), 0.52, [(0, 1)])
        box("plaster", (-2.25, 2.79, 0.55), (0.04, 0.42, 9), 0.72, [(0, 1)])
        for i in range(-3, 3):
            box(
                "porcelain",
                (-2.21, 2.16, 0.55 + 0.84 + i * 1.68),
                (0.05, 0.92, 0.105),
                0.5,
            )
        sun = bpy.data.lights.new("Morning", "SUN")
        sun.energy = 5.4
        sun.color = (1, 0.833, 0.61)
        sun.angle = 0.043
        obj = bpy.data.objects.new("Morning", sun)
        scene.collection.objects.link(obj)
        obj.rotation_euler = xyz((1, -0.707, -0.53)).to_track_quat("-Z", "Y").to_euler()

    box("graphite", (2.218 * side, 0.055, 0.55), (0.024, 0.11, 9), 0.32, [(0, -side)])
    box("plaster", (side * 1.51, 1.5, 5), (1.6, 3, 0.16), 0.62)
    box("graphite", (side * 0.72, 1.19, 5), (0.093, 2.38, 0.23), 0.6)
box("plaster", (0, 2.695, 5), (1.6, 0.61, 0.16), 0.4)
box("graphite", (0, 2.345, 5), (1.53, 0.09, 0.23), 0.45)
for i in range(-2, 3):
    z = 0.55 - i * 1.68
    area(
        "Window",
        (-2.06, 2.18, z),
        (1, 0.84, z - 0.36),
        1.61,
        0.91,
        112,
        (0.74, 0.855, 1),
    )
for i in range(-1, 3):
    for x in (-0.9, 0.9):
        area(
            "Panel",
            (x, 2.945, 0.8 + i * 2.4),
            (x, 0, 0.8 + i * 2.4),
            0.54,
            1.16,
            23,
            (1, 0.929, 0.796),
        )
area("Clock", (0, 2.92, -3.31), (0, 2, -3.97), 1.17, 0.22, 12, (1, 0.875, 0.716))
area("Hall", (-0.15, 2.82, 5.68), (0, 0.4, 4.3), 1.6, 0.7, 31, (1, 0.839, 0.662))
# Glazed proctor booth between the entrance and the first row.
box("wood", (1.648, 1.006, 4.21), (1.174, 0.039, 1.38), 0.8)
box("plaster", (1.675, 0.49, 4.22), (1.1, 0.98, 1.33), 0.78)
box("graphite", (1.675, 0.061, 4.22), (1.107, 0.122, 1.341), 0.48)
for z in (3.57, 4.86):
    box("post", (1.12, 2, z), (0.035, 2, 0.035), 0.52)
for y in (1.04, 2.96):
    box("post", (1.12, y, 4.21), (0.035, 0.035, 1.33), 0.58)
    box("post", (1.685, y, 3.57), (1.13, 0.035, 0.035), 0.58)
origin = Vector((-0.66, 0, 4.89))
angle = 1.705
box("door", (0.663, 1.15, 0), (1.325, 2.28, 0.056), 1.3)
stations = [(i + 2, i * 1.32, -3.55, 0) for i in range(-1, 2)]
for i in range(-1, 3):
    stations.extend(
        [(7 + i, 1.92, i * 1.32, -math.pi / 2), (13 - i, -1.92, i * 1.32, math.pi / 2)]
    )
for number, x, z, angle in stations:
    origin = Vector((x, 0, z))
    detail = 1.85 if number == 7 else 1
    box("wood", (0, 0.723, 0.12), (1.3, 0.032, 0.74), detail)
    box("post", (0, 0.68, 0.39), (1.27, 0.04, 0.05), 0.36)
    box(
        "back",
        (0, 0.762, -0.248),
        (1.32, 1.45, 0.045),
        detail,
        [(2, 1), (2, -1), (0, -1), (0, 1)],
    )
    box("post", (0, 1.487, -0.248), (1.32, 0.014, 0.049), 0.38)
    sides = [0.66]
    if number in [1, 6, 11]:
        sides.append(-0.66)
    for offset in sides:
        box(
            "felt",
            (offset, 0.759, 0.264),
            (0.039, 1.372, 1.035),
            1.48 if number in [6, 7] else 0.94,
        )
        box("post", (offset, 0.746, 0.79), (0.044, 1.405, 0.026), 0.57)
        box("post", (offset, 1.451, 0.27), (0.044, 0.018, 1.07), 0.4)
        box("graphite", (offset, 0.043, 0.274), (0.055, 0.081, 1.05), 0.4)
    for side in [-1, 1]:
        box("post", (side * 0.607, 0.358, 0.406), (0.052, 0.68, 0.057), 0.47)
        box("graphite", (side * 0.607, 0.012, 0.406), (0.056, 0.024, 0.061), 0.4)


# Deterministic shelf packing, with a dilation gutter for the bilinear sampler.
def pack(scale):
    x = y = row = 0
    result = []
    for _, _, w, h in faces:
        width = max(3, math.ceil(w * scale))
        height = max(3, math.ceil(h * scale))
        if x + width + 8 > SIZE:
            x = 0
            y += row
            row = 0
        if y + height + 8 > SIZE:
            return []
        result.append(
            [
                ((x + 4 + u * width) / SIZE, (y + 4 + v * height) / SIZE)
                for u, v in [(0, 0), (1, 0), (1, 1), (0, 1)]
            ]
        )
        x += width + 8
        row = max(row, height + 8)
    return result


faces.sort(key=lambda f: -f[3])
for scale in range(SIZE // 14, 5, -1):
    atlas = pack(scale)
    if atlas:
        break
assert atlas
print("Atlas", len(faces), scale, flush=True)


def create_mesh(name, items, uvs=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(
        [p for _, pts, _, _ in items for p in pts],
        [],
        [tuple(range(i * 4, i * 4 + 4)) for i in range(len(items))],
    )
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    for m in mats.values():
        mesh.materials.append(m)
    for poly, (mat, *_) in zip(mesh.polygons, items):
        poly.material_index = list(mats).index(mat)
    if uvs:
        uv = mesh.uv_layers.new(name="surface")
        for i in range(len(mesh.loops)):
            uv.data[i].uv = [(0, 0), (1, 0), (1, 1), (0, 1)][i % 4]
        light = mesh.uv_layers.new(name="lighting")
        for i, pair in enumerate([p for rect in uvs for p in rect]):
            light.data[i].uv = pair
        mesh.uv_layers.active_index = 1
    mesh.update()
    return obj


room = create_mesh("Testing room", faces, atlas)
room.select_set(True)
bpy.context.view_layer.objects.active = room
bpy.ops.export_scene.gltf(
    filepath=str((OUT / "exam-room.glb").resolve()),
    use_selection=True,
    export_yup=True,
    export_apply=True,
)
room.select_set(False)


# Optional dequantized GLBs for exact occlusion at the feet and stand.
def props(file):
    if not os.getenv("PROPS"):
        return []
    bpy.ops.import_scene.gltf(filepath=str(Path(os.getenv("PROPS")) / file))
    items = [
        (o.data, o.matrix_world.copy())
        for o in bpy.context.selected_objects
        if o.type == "MESH"
    ]
    for o in list(bpy.context.selected_objects):
        bpy.data.objects.remove(o, do_unlink=True)
    return items


chair = props("office-chair.glb")
display = props("desktop-monitor.glb")


def place(items, center, yaw):
    for data, world in items:
        obj = bpy.data.objects.new("Prop", data)
        scene.collection.objects.link(obj)
        obj.matrix_world = (
            Matrix.Translation(transform(center))
            @ Matrix.Rotation(angle + yaw, 4, "Z")
            @ world
        )


faces = []
for number, x, z, angle in stations:
    origin = Vector((x, 0, z))
    if display:
        place(display, (0, 1.107, 0), 0)
    else:
        box("graphite", (0, 1.102, -0.023), (0.612, 0.365, 0.04))
        box("graphite", (0, 0.75, -0.01), (0.244, 0.021, 0.184))
        box("graphite", (0, 0.89, -0.06), (0.066, 0.29, 0.04))
    box("graphite", (0, 0.746, 0.33), (0.44, 0.014, 0.137))
    box("graphite", (0.34, 0.741, 0.325), (0.208, 0.004, 0.212))
    if number != 7 and chair:
        place(
            chair, (0, 0, 0.82 + 0.065 * math.sin(number * 4)), 0.18 * math.sin(number)
        )
    elif number != 7:
        box("graphite", (0, 0.435, 0.82), (0.46, 0.071, 0.45))
        box("graphite", (0, 0.80, 1.064), (0.4, 0.58, 0.027))
        box("graphite", (0, 0.23, 0.82), (0.065, 0.44, 0.065))
    pos = transform((0, 1.11, 0.01))
    aim = transform((0, 0.77, 0.27))
    area(
        "LCD",
        (pos.x, pos.z, -pos.y),
        (aim.x, aim.z, -aim.y),
        0.57,
        0.31,
        2.3,
        (0.1, 0.29, 1),
    )
create_mesh("Occluders", faces)
if os.getenv("PREVIEW"):
    cam = bpy.data.cameras.new("Entry")
    cam.lens = 19
    camera = bpy.data.objects.new("Entry", cam)
    scene.collection.objects.link(camera)
    camera.location = xyz((0.04, 1.61, 5.95))
    camera.rotation_euler = (
        (xyz((0, 1, -1)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    )
    scene.camera = camera
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 625
    scene.render.resolution_percentage = 100
    scene.render.filepath = os.getenv("PREVIEW")
    scene.cycles.samples = 12
    bpy.ops.render.render(write_still=True)
    scene.cycles.samples = SAMPLES

image = bpy.data.images.new("Irradiance", SIZE, SIZE, float_buffer=True)
for mat in mats.values():
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    mat.node_tree.nodes.active = node
room.select_set(True)
bpy.context.view_layer.objects.active = room
bpy.ops.object.bake(
    type="DIFFUSE",
    pass_filter={"DIRECT", "INDIRECT"},
    margin=4,
    margin_type="EXTEND",
    uv_layer="lighting",
)
pixels = np.empty(SIZE * SIZE * 4, dtype=np.float32)
image.pixels.foreach_get(pixels)
rgb = pixels.reshape(SIZE, SIZE, 4)[::-1, :, :3]
print("Range", np.percentile(rgb, [5, 25, 50, 75, 95, 99, 100]), flush=True)
encoded = np.clip((np.maximum(rgb, 0) / 4.0) ** (1 / 2.2) * 255, 0, 255).astype(
    np.uint8
)
Image.fromarray(encoded).filter(ImageFilter.GaussianBlur(1.35)).save(
    OUT / "irradiance.webp", quality=83
)
