"""Generate a seamless, physically scaled wool-felt PBR texture set.

The model is intentionally visual rather than atomic: a dense non-woven bed of
short crimped fibers, occasional longer fibers, and very small fiber neps.
Height stamps are shallow and predominantly raised so grazing light reads as
wool rather than cracked stone. All random fields and stamps wrap at tile edges.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

REPOSITORY = Path(__file__).resolve().parents[2]
OUTPUT = REPOSITORY / "public" / "materials" / "felt"
PREVIEW = REPOSITORY / ".work" / "felt-preview"
SIZE = 1024
SCALE = 2
WORK_SIZE = SIZE * SCALE
SEED = 20261220
SHORT_FIBERS = 240000
LONG_FIBERS = 600
NEPS = 700
BASE_RGB = np.array([17.0, 75.0, 43.0], dtype=np.float32)  # #114b2b
REPEAT = 3

rng = np.random.default_rng(SEED)


def normalized_noise(size: int, sigma: float) -> np.ndarray:
    noise = rng.normal(0.0, 1.0, (size, size)).astype(np.float32)
    noise = gaussian_filter(noise, sigma=sigma, mode="wrap")
    noise -= noise.mean()
    noise /= max(float(noise.std()), 1e-6)
    return noise


def periodic_line(draw: ImageDraw.ImageDraw, points: list[tuple[float, float]], fill: tuple[int, ...], width: int) -> None:
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    margin = width + 8
    x_shifts = [0]
    y_shifts = [0]
    if min(xs) < margin:
        x_shifts.append(WORK_SIZE)
    if max(xs) > WORK_SIZE - margin:
        x_shifts.append(-WORK_SIZE)
    if min(ys) < margin:
        y_shifts.append(WORK_SIZE)
    if max(ys) > WORK_SIZE - margin:
        y_shifts.append(-WORK_SIZE)
    for x_shift in x_shifts:
        for y_shift in y_shifts:
            draw.line([(x + x_shift, y + y_shift) for x, y in points], fill=fill, width=width, joint="curve")


def fiber_points(length: float, max_bend: float) -> list[tuple[float, float]]:
    cx = float(rng.uniform(0, WORK_SIZE))
    cy = float(rng.uniform(0, WORK_SIZE))
    angle = float(rng.uniform(0, np.pi * 2))
    direction = np.array([np.cos(angle), np.sin(angle)])
    perpendicular = np.array([-direction[1], direction[0]])
    steps = max(6, int(length / 2))
    t = np.linspace(0.0, 1.0, steps + 1)
    phase = float(rng.uniform(0, np.pi * 2))
    frequency = float(rng.uniform(0.65, 1.8))
    bend = float(rng.uniform(0.25, max_bend))
    crimp = np.sin(t * np.pi * 2 * frequency + phase) * np.sin(t * np.pi) * bend
    center = np.array([cx, cy]) + (t[:, None] - 0.5) * length * direction + crimp[:, None] * perpendicular
    return [(float(x), float(y)) for x, y in center]


def make_base() -> tuple[Image.Image, Image.Image, np.ndarray, np.ndarray]:
    fine = normalized_noise(WORK_SIZE, 0.75)
    middle = normalized_noise(WORK_SIZE, 5.0)
    broad = normalized_noise(WORK_SIZE, 42.0)

    # Keep macro color quiet, but retain enough fine variation to read as wool.
    color = np.empty((WORK_SIZE, WORK_SIZE, 3), dtype=np.float32)
    luminance = fine * 0.55 + middle * 0.55 + broad * 0.18
    color[:] = BASE_RGB
    color += luminance[..., None] * np.array([0.8, 1.25, 0.95], dtype=np.float32)
    # RGB targets let ImageDraw blend every fiber into the existing pile.
    # An RGBA overlay would replace overlapping stamps instead of accumulating.
    color_image = Image.fromarray(np.uint8(np.clip(color, 0, 255)), "RGB")

    height = 128.0 + fine * 2.0 + middle * 1.4 + broad * 0.35
    height_image = Image.fromarray(np.uint8(np.clip(height, 0, 255)), "L").convert("RGB")
    return color_image, height_image, fine, broad


def add_fibers(color_image: Image.Image, height_image: Image.Image) -> tuple[Image.Image, Image.Image]:
    # Blend each stamp directly into RGB. This accumulates overlapping fibers
    # into a dense non-woven bed instead of keeping only the last overlay stamp.
    color_draw = ImageDraw.Draw(color_image, "RGBA")
    height_draw = ImageDraw.Draw(height_image, "RGBA")

    for index in range(SHORT_FIBERS + LONG_FIBERS):
        long_fiber = index >= SHORT_FIBERS
        length = float(rng.uniform(35, 80) if long_fiber else rng.uniform(8, 24))
        points = fiber_points(length, 1.8 if long_fiber else 1.2)
        width = int(rng.choice([1, 1, 2] if long_fiber else [1, 1, 1, 2, 2]))

        # Most fibers are close to the base color; a small minority catch the light.
        selector = float(rng.random())
        if selector < 0.50:
            delta = np.array([-2.5, -4.5, -3.5])
        elif selector < 0.90:
            delta = np.array([2.5, 4.5, 3.5])
        elif selector < 0.985:
            delta = np.array([5.0, 9.0, 7.0])
        else:
            delta = np.array([10.0, 16.0, 12.0])
        delta *= float(rng.uniform(0.65, 1.25))
        rgb = np.clip(BASE_RGB + delta, 0, 255).astype(int)
        alpha = int(rng.uniform(8, 20) if long_fiber else rng.uniform(24, 64))
        periodic_line(color_draw, points, (int(rgb[0]), int(rgb[1]), int(rgb[2]), alpha), width)

        # Almost every stamp is a shallow raised fiber. Deep dark stamps read
        # as cracks in stone under a grazing macro camera, not as wool pile.
        raised = float(rng.random()) < 0.98
        height_value = int(rng.uniform(142, 180) if raised else rng.uniform(124, 127))
        height_alpha = int(rng.uniform(8, 18) if long_fiber else rng.uniform(24, 58))
        periodic_line(height_draw, points, (height_value, height_value, height_value, height_alpha), width)

    # Rare tiny neps add irregularity without becoming dark knots or marble spots.
    for _ in range(NEPS):
        x = float(rng.uniform(0, WORK_SIZE))
        y = float(rng.uniform(0, WORK_SIZE))
        radius = float(rng.uniform(0.4, 0.9))
        value = int(rng.uniform(140, 165))
        alpha = int(rng.uniform(12, 30))
        for x_shift in ([0, WORK_SIZE, -WORK_SIZE] if x < 4 or x > WORK_SIZE - 4 else [0]):
            for y_shift in ([0, WORK_SIZE, -WORK_SIZE] if y < 4 or y > WORK_SIZE - 4 else [0]):
                box = [x + x_shift - radius, y + y_shift - radius, x + x_shift + radius, y + y_shift + radius]
                height_draw.ellipse(box, fill=(value, value, value, alpha))

    return color_image, height_image


def save_jpeg(image: Image.Image, path: Path, quality: int = 92) -> None:
    image.save(path, "JPEG", quality=quality, subsampling=0, optimize=True)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def channel_stats(array: np.ndarray) -> dict[str, float]:
    return {
        "min": float(array.min()),
        "max": float(array.max()),
        "mean": float(array.mean()),
        "std": float(array.std()),
    }


def seam_ratio(array: np.ndarray) -> float:
    vertical_seam = np.abs(array[:, 0].astype(np.float32) - array[:, -1].astype(np.float32)).mean()
    horizontal_seam = np.abs(array[0, :].astype(np.float32) - array[-1, :].astype(np.float32)).mean()
    vertical_internal = np.abs(array[:, 1:].astype(np.float32) - array[:, :-1].astype(np.float32)).mean()
    horizontal_internal = np.abs(array[1:, :].astype(np.float32) - array[:-1, :].astype(np.float32)).mean()
    return float((vertical_seam + horizontal_seam) / (vertical_internal + horizontal_internal))


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    color_image, height_image, _, _ = make_base()
    color_image, height_image = add_fibers(color_image, height_image)

    color_image = color_image.convert("RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    height_image = height_image.convert("L").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    height_image = height_image.filter(ImageFilter.GaussianBlur(0.45))

    color = np.asarray(color_image).astype(np.float32)
    height_u8 = np.asarray(height_image).astype(np.float32)
    height = height_u8 / 255.0

    # Wrap-aware derivatives produce a tangent-space normal map with no seam.
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    strength = 18.0
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack((nx / length, ny / length, nz / length), axis=-1)
    normal_u8 = np.uint8(np.clip((normal * 0.5 + 0.5) * 255.0 + 0.5, 0, 255))

    fine_roughness = normalized_noise(SIZE, 0.65)
    roughness = 230.0 + (height_u8 - 128.0) * 0.025 + fine_roughness * 1.4
    roughness_u8 = np.uint8(np.clip(roughness, 210, 246))

    albedo_path = OUTPUT / "felt-albedo.jpg"
    normal_path = OUTPUT / "felt-normal.webp"
    roughness_path = OUTPUT / "felt-roughness.jpg"
    height_path = OUTPUT / "felt-height.png"
    save_jpeg(color_image, albedo_path, 93)
    Image.fromarray(normal_u8, "RGB").save(normal_path, "WEBP", lossless=True, method=6)
    save_jpeg(Image.fromarray(roughness_u8, "L").convert("RGB"), roughness_path, 92)
    height_image.save(height_path, "PNG", optimize=True)

    # Inspection views: one tile, a 3x3 board-scale tiling, and a close crop.
    tiled = Image.new("RGB", (SIZE * REPEAT, SIZE * REPEAT))
    for y in range(REPEAT):
        for x in range(REPEAT):
            tiled.paste(color_image, (x * SIZE, y * SIZE))
    tiled.resize((1200, 1200), Image.Resampling.LANCZOS).save(PREVIEW / "felt-tiled-preview.jpg", quality=92)
    color_image.crop((192, 192, 704, 704)).resize((1024, 1024), Image.Resampling.NEAREST).save(PREVIEW / "felt-close-preview.png")
    Image.fromarray(normal_u8, "RGB").save(PREVIEW / "felt-normal-preview.png")

    green = color[..., 1]
    manifest = {
        "model": "seamless non-woven crimped-fiber felt",
        "seed": SEED,
        "size": SIZE,
        "repeat": REPEAT,
        "shortFibers": SHORT_FIBERS,
        "longFibers": LONG_FIBERS,
        "neps": NEPS,
        "baseColorSrgb": BASE_RGB.astype(int).tolist(),
        "albedoGreen": channel_stats(green),
        "height": channel_stats(height_u8),
        "roughness": channel_stats(roughness_u8.astype(np.float32)),
        "normalBlueMean": float(normal_u8[..., 2].mean()),
        "albedoSeamRatio": seam_ratio(green),
        "heightSeamRatio": seam_ratio(height_u8),
        "files": {
            path.name: {"bytes": path.stat().st_size, "sha256": sha256(path)}
            for path in (albedo_path, normal_path, roughness_path, height_path)
        },
    }
    (OUTPUT / "felt-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()