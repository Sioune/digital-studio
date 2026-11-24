"""Create a small display copy on stdout; never write to the source image."""
import io
import sys
from PIL import Image, ImageOps

source = Image.open(io.BytesIO(sys.stdin.buffer.read()))
source = ImageOps.exif_transpose(source)
source.thumbnail((640, 480), Image.Resampling.LANCZOS)
output = io.BytesIO()
source.save(output, format="WEBP", quality=78, method=4)
sys.stdout.buffer.write(output.getvalue())
