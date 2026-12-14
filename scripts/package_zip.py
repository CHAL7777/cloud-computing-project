"""Create a deterministic zip for a Lambda deployment package.

Same input files -> byte-identical zip -> same hash. Terraform's `source_code_hash` then
changes only when code really changed, so unchanged functions are not redeployed.
Unix permission bits are preserved: the bundled FFmpeg binary must stay executable,
because /var/task is read-only inside Lambda and cannot be chmod'ed at runtime.

Usage: python3 package_zip.py <source_dir> <output.zip>
"""

import os
import sys
import zipfile
from pathlib import Path

FIXED_TIME = (1980, 1, 1, 0, 0, 0)


def package(source: Path, output: Path) -> None:
    files = sorted(p for p in source.rglob("*") if p.is_file())
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in files:
            info = zipfile.ZipInfo(path.relative_to(source).as_posix(), FIXED_TIME)
            mode = 0o755 if os.access(path, os.X_OK) else 0o644
            info.external_attr = (0o100000 | mode) << 16  # regular file + permissions
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, path.read_bytes())


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    package(Path(sys.argv[1]), Path(sys.argv[2]))
