"""Prepare aligned game frames directly from a sequence of source PNGs."""

import argparse
from pathlib import Path
from PIL import Image


def prepare(sources: list[Path], output_dir: Path, size: int) -> None:
    images = []
    bounds = []
    for source in sources:
        image = Image.open(source).convert('RGBA')
        alpha = image.getchannel('A').point(lambda value: 255 if value >= 128 else 0)
        box = alpha.getbbox()
        if box is None:
            raise ValueError(f'Empty character: {source}')
        image.putalpha(alpha)
        clean = Image.new('RGBA', image.size)
        clean.paste(image, (0, 0), alpha)
        images.append(clean)
        bounds.append(box)

    top = min(box[1] for box in bounds)
    bottom = max(box[3] for box in bounds)
    source_step = (bottom - top) / size
    anchor_y = min(bottom - 1, round(top + (bottom - top) * 0.29))
    output_dir.mkdir(parents=True, exist_ok=True)

    for index, image in enumerate(images, start=1):
        neck = image.getchannel('A').crop((0, anchor_y, image.width, anchor_y + 1)).getbbox()
        if neck is None:
            raise ValueError(f'No neck anchor: {sources[index - 1]}')
        anchor_x = (neck[0] + neck[2]) / 2
        frame = image.transform(
            (size, size),
            Image.Transform.AFFINE,
            (source_step, 0, anchor_x - size / 2 * source_step, 0, source_step, top),
            resample=Image.Resampling.NEAREST,
            fillcolor=(0, 0, 0, 0),
        )
        output = output_dir / f'{index:02}.png'
        frame.save(output, optimize=True)
        print(f'{sources[index - 1].name} -> {output}: {size}x{size}, anchor={anchor_x:g}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', nargs='+', type=Path, help='Source frames in playback order')
    parser.add_argument('--out', required=True, type=Path, help='Output directory')
    parser.add_argument('--size', type=int, default=64, help='Square game frame size')
    args = parser.parse_args()
    if args.size <= 0:
        parser.error('--size must be positive')
    prepare(args.sources, args.out, args.size)
