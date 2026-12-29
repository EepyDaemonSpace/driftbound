"""Normal and roughness maps for Driftbound materials, made from height patterns. Same output every run."""
import bpy
import numpy as np


def noise(size, low, high, seed):
    """Tileable noise with between `low` and `high` waves across the image; mean 0, spread 1."""
    wave = np.fft.fftfreq(size) * size
    r = np.hypot(wave[:, None], wave[None])
    n = np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).normal(size=(size, size))) * ((r >= low) & (r <= high))).real
    return n / n.std()


def blur(h, times=1):
    for _ in range(times):
        h = (h * 4 + np.roll(h, 1, 0) + np.roll(h, -1, 0) + np.roll(h, 1, 1) + np.roll(h, -1, 1)) / 8
    return h


def image(name, pixels, color=False):
    """An image from rows of values 0 to 1, first row at the bottom. Data stays linear unless `color`."""
    if pixels.ndim == 2:
        pixels = np.repeat(pixels[:, :, None], 3, 2)
    height, width = pixels.shape[:2]
    made = bpy.data.images.new(name, width, height)
    made.colorspace_settings.name = "sRGB" if color else "Non-Color"
    made.pixels.foreach_set(np.dstack([np.clip(pixels, 0, 1), np.ones((height, width))]).astype(np.float32).ravel())
    made.pack()
    return made


def normal_image(name, height, strength):
    """Turns a tileable height pattern into a tangent-space normal map (green up, as glTF wants)."""
    du = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength / 2
    dv = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength / 2
    n = np.dstack([-du, -dv, np.ones_like(height)])
    return image(name, n / np.linalg.norm(n, axis=2, keepdims=True) * 0.5 + 0.5)


def luminance(picture):
    """An image's brightness as rows of values, first row at the bottom."""
    width, height = picture.size
    values = np.empty(width * height * picture.channels, np.float32)
    picture.pixels.foreach_get(values)
    return values.reshape(height, width, -1)[:, :, :3].mean(2)


def add_maps(mat, normal=None, rough=None, tiles=None):
    """Connects maps to a material. `rough` holds roughness in green and metalness in blue; `tiles` repeats them."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")

    def texture(picture):
        node = nodes.new("ShaderNodeTexImage")
        node.image = picture
        if tiles:
            mapping = nodes.new("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = (tiles, tiles, 1)
            links.new(nodes.new("ShaderNodeTexCoord").outputs["UV"], mapping.inputs["Vector"])
            links.new(mapping.outputs["Vector"], node.inputs["Vector"])
        return node.outputs["Color"]

    if normal:
        bump = nodes.new("ShaderNodeNormalMap")
        links.new(texture(normal), bump.inputs["Color"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    if rough:
        split = nodes.new("ShaderNodeSeparateColor")
        links.new(texture(rough), split.inputs["Color"])
        links.new(split.outputs["Green"], shader.inputs["Roughness"])
        links.new(split.outputs["Blue"], shader.inputs["Metallic"])
    return mat


def roughness_image(name, rough, metal=0.0):
    return image(name, np.dstack([np.ones_like(rough), rough, np.full_like(rough, metal)]))


def tire_maps():
    """One pitch of a plain tread (lower 62%) and sidewall ribs (upper 34%): color, normal and roughness."""
    size = 512
    v, u = np.mgrid[0:size, 0:size] / size
    height = np.ones((size, size))
    across = v / 0.62
    tread = across <= 1
    for groove in (0.2, 0.4, 0.6, 0.8):
        height[tread & (abs(across - groove) < 0.022)] = 0
    shoulder = tread & (abs(across - 0.5) > 0.32)
    slant = (u + across * 0.9) % 1
    height[shoulder & (abs((u * 2) % 1 - 0.5) < 0.09)] = 0
    height[tread & ~shoulder & (abs(slant - 0.5) < 0.035)] = 0.35
    up = (v - 0.66) / 0.34  # 0 at the rim, 1 at the shoulder
    wall = up >= 0
    height[wall] = 0.6
    for rib in (0.08, 0.14, 0.62, 0.9):
        height[wall & (abs(up - rib) < 0.014)] = 1
    band = wall & (up > 0.68) & (up < 0.85)
    height[band] = 0.6 + 0.12 * np.sin(u[band] * 2 * np.pi * 12)
    height = blur(height, 3)
    grain = noise(size, 60, 160, 5)
    shade = np.where(tread, 0.055 + 0.075 * height, 0.13)
    return (image("tire_color", shade, color=True), normal_image("tire_normal", height * 5 + grain * 0.06, 1.0),
            roughness_image("tire_rough", np.clip(0.86 - 0.1 * height + grain * 0.02, 0, 1)))
