"""Reduce the screenshots to 256-colour palette PNG files so the repository stays small.
Run after tools/shots.js:  python3 docs/rc9/ux/mockups/tools/compress.py   (needs Pillow)
The files are for reading. Measure colour and contrast from js/tokens.js, never from a screenshot."""
import os
from PIL import Image

folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'screenshots')
before = after = 0
for name in sorted(os.listdir(folder)):
    if not name.endswith('.png'):
        continue
    path = os.path.join(folder, name)
    before += os.path.getsize(path)
    image = Image.open(path)
    if image.mode != 'P':
        image = image.convert('RGB').quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        image.save(path, optimize=True)
    after += os.path.getsize(path)
print('screenshots: %.1f MB before, %.1f MB after' % (before / 1e6, after / 1e6))
