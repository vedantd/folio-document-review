"""Build the source download from an explicit allowlist. Exclude all local state."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
ROOT=Path(__file__).resolve().parents[1]
dest=ROOT/'dist'/'folio-source.zip'
paths=[ROOT/name for name in ('README.md','MODEL.md','WALKTHROUGH.md','requirements.txt','package.json','.gitignore')]
for folder in ['scripts','tests','dist']:
    paths.extend(sorted((ROOT/folder).rglob('*')))
with ZipFile(dest,'w',ZIP_DEFLATED,compresslevel=9) as out:
    for path in paths:
        if not path.is_file() or path == dest or path.suffix in ('.pyc','.zip') or path.is_symlink():
            continue
        rel=path.relative_to(ROOT).as_posix()
        data=path.read_bytes()
        if rel=='dist/views.mjs' and b'./folio-source.zip' in data:
            text=data.decode()
            start=text.index("  '<a class=\"btn primary\" href=\"./folio-source.zip")
            data=(text[:start]+"""  '<p class="support">This local copy includes the full project. See README.md and WALKTHROUGH.md in the project root.</p>';\n""").encode()
        out.writestr('folio/'+rel,data)
print(dest.name,dest.stat().st_size)
