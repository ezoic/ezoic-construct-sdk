"""Recreate native project scaffolding from Scirra's official SDK sample ZIP.
Only run when intentionally rebuilding sample JSON; scripts/main.js is retained.
Usage: python3 scripts/create-sample.py /path/to/Construct-Addon-SDK
"""
import json
import sys
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parent.parent
reference = Path(sys.argv[1])
target = root / 'examples/project'
def save(name, data):
    path = target / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + '\n')
with ZipFile(reference / 'plugin-sdk/wrapperExtensionPlugin/Wrapper extension sample project.c3p') as archive:
    load = lambda name: json.loads(archive.read(name))
    project = load('project.c3proj')
    project.update(name='Ezoic Game SDK sample', uniqueId='ezoicgamesdksample1', useWorker='no')
    project['usedAddons'] = [
        dict(type='plugin', id='Text', name='Text', author='Scirra', bundled=False),
        dict(type='plugin', id='Ezoic_GameSDK', name='Ezoic Game SDK', author='Ezoic', bundled=False, version='1.0.0.0', sdkVersion=2)
    ]
    project['objectTypes'] = dict(items=['Text', 'EzoicGameSDK'], subfolders=[])
    project['timelines'] = dict(items=[], subfolders=[])
    project['rootFileFolders']['script'] = dict(items=[
        {'name': 'main.js', 'type': 'application/javascript', 'sid': 100001, 'script-info': {'purpose': 'main'}}
    ], subfolders=[])
    project['properties'].update(description='Explicit test/live ads with owned state restoration.', author='Ezoic', appId='com.ezoic.gamesdk.constructsample')
    save('project.c3proj', project)
    save('objectTypes/Text.json', load('objectTypes\\Text.json'))
    plugin = load('objectTypes\\WrapperExtension.json')
    plugin.update(name='EzoicGameSDK')
    plugin['plugin-id'] = 'Ezoic_GameSDK'
    plugin['singleglobal-inst']['type'] = 'EzoicGameSDK'
    save('objectTypes/EzoicGameSDK.json', plugin)
    layout = load('layouts\\Layout 1.json')
    layout['layers'][0]['instances'] = [layout['layers'][0]['instances'][0]]
    text = layout['layers'][0]['instances'][0]
    text['properties']['text'] = 'Ezoic Game SDK: explicit test/live sample'
    text['world'].update(width=800, height=220)
    save('layouts/Layout 1.json', layout)
    save('eventSheets/Event sheet 1.json', dict(name='Event sheet 1', sid=382889126555835, events=[]))
    for icon in project['rootFileFolders']['icon']['items']:
        path = target / 'icons' / icon['name']
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(archive.read('icons\\' + icon['name']))
print('Native sample scaffold written; main.js retained.')
