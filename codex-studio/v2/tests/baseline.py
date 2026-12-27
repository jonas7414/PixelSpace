"""Save only the exact approved v1 source programs for offline retesting.
No Compose files, user registrations, keys, original config, notes or plug.
Run once after setup.py and before retiring the previous programs.
"""
from pathlib import Path
import os
import re
import runpy
import sys

kit = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve()
lab = Path(os.environ['LAB']).resolve()
os.umask(0o077)
out.mkdir(exist_ok=False)
out.chmod(0o700)
activation = runpy.run_path(str(kit / 'activate.py'))
activation['files']()
site = runpy.run_path(str(kit / 'site.py'))
space_root = site['HOST'] / 'data/spaces'
patterns = [b'const profiles={"/', b'-----BEGIN PRIVATE', b'@gmail.com', b'CF_Authorization=']


def save(relative, data):
    assert not any(m in data for m in patterns)
    dest = out / relative
    dest.parent.mkdir(exist_ok=True, parents=True)
    with dest.open('xb') as f:
        f.write(data)
    dest.chmod(0o600)


for key, digest in [('Dockerfile', 'BUILD'), ('server.mjs', 'APP')]:
    save('backend/' + key, activation['read'](activation['ROOT'] / key, activation[digest]))
for slug, theme in site['PACKS'].items():
    rel = Path(slug) / 'Library/Jonas'
    folder = space_root / rel
    # The manifests are pinned to individual SHA-256 values in site.py.
    site['theme_files'](folder, theme)
    manifest = theme + '.md'
    raw = (folder / manifest).read_text()
    names = set(re.findall(r'^- (\S+)$', raw.split('---')[1], re.M)) | {manifest}
    for name in names:
        assert re.fullmatch(r'[\w.-]+(/[\w.-]+)?', name) and '..' not in name
        assert name != 'codex-studio.js'
        file = site['regular'](folder / name)
        assert folder.resolve() in file.resolve().parents
        save(rel / name, file.read_bytes())
    if 'animation.js' not in names:
        save(rel / 'animation.js', (lab / 'private/animation.js').read_bytes())
    src = 'pixel' if slug == 'jonas-notes' else 'corgi'
    js = (lab / 'private' / (src + '.mjs')).read_bytes()
    assert b'fake-client-' in js and b'https://test.invalid' in js
    # A later setup.py run will inject fresh synthetic registrations.
    assert len(re.findall(rb'^const profiles=.+$', js, re.M)) == 1
    save(rel / 'codex-studio.js', re.sub(rb'^const profiles=.+$', b'const profiles={}', js, flags=re.M))
print('Original theme and backend programs saved privately with no registrations.')
