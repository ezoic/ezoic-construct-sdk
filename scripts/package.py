import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
addon = root / 'addon'
metadata = json.loads((addon / 'addon.json').read_text())
with ZipFile(root / 'dist/ezoic-gamesdk-1.0.0.0.c3addon', 'w', ZIP_DEFLATED) as archive:
    for name in metadata['file-list']:
        archive.write(addon / name, name)

sample = root / 'examples/project'
project = json.loads((sample / 'project.c3proj').read_text())
files = ['project.c3proj']
for key, folder in [('objectTypes', 'objectTypes'), ('layouts', 'layouts'), ('eventSheets', 'eventSheets')]:
    files += [f'{folder}/{name}.json' for name in project[key]['items']]
files += [f'scripts/{item["name"]}' for item in project['rootFileFolders']['script']['items']]
files += [f'icons/{item["name"]}' for item in project['rootFileFolders']['icon']['items']]
with ZipFile(root / 'dist/ezoic-gamesdk-sample.c3p', 'w', ZIP_DEFLATED) as archive:
    for name in files:
        archive.write(sample / name, name)

for name in ['ezoic-gamesdk-1.0.0.0.c3addon', 'ezoic-gamesdk-sample.c3p']:
    with ZipFile(root / 'dist' / name) as archive:
        assert archive.testzip() is None, name
        for member in archive.namelist():
            if member.endswith(('.json', '.c3proj')):
                json.loads(archive.read(member))
        print(f'ZIP verified: {name} ({len(archive.namelist())} files)')
