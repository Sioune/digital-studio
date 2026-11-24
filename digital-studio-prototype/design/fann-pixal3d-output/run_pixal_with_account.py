"""Continue the existing Pixal3D result with the export recovery client."""
from pathlib import Path
import runpy

runpy.run_path(str(Path(__file__).with_name('resume_pixal_export.py')), run_name='__main__')
