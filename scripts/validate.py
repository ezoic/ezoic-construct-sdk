"""Validate addon JSON against unmodified official Scirra schemas."""
import json
from pathlib import Path
from zipfile import ZipFile
from jsonschema import Draft202012Validator, FormatChecker

root = Path(__file__).resolve().parent.parent
for filename, schema_name in [
    ('addon.json', 'plugin.addon.schema.json'),
    ('aces.json', 'aces.schema.json'),
    ('lang/en-US.json', 'plugin.lang.schema.json')
]:
    schema = json.loads((root / 'test/schemas' / schema_name).read_text(encoding='utf-8-sig'))
    value = json.loads((root / 'addon' / filename).read_text())
    Draft202012Validator.check_schema(schema)
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(value)
    print(f'Official schema passed: {filename}')
with ZipFile(root / 'dist/ezoic-gamesdk-1.0.0.0.c3addon') as archive:
    for name in archive.namelist():
        assert archive.read(name) == (root / 'addon' / name).read_bytes(), name
    assert archive.testzip() is None
with ZipFile(root / 'dist/ezoic-gamesdk-sample.c3p') as archive:
    assert archive.testzip() is None
    project = json.loads(archive.read('project.c3proj'))
    for entry in project['rootFileFolders']['script']['items']:
        assert archive.read('scripts/' + entry['name']) == (root / 'examples/project/scripts' / entry['name']).read_bytes()
print('Both package archives match source bytes.')
