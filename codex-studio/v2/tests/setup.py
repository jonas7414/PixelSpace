"""Create disposable, account-free fixtures from program files only."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy

ROOT = Path(__file__).resolve().parents[1]
ANIMATION = '12d315b924c229b029b25748bce36527e556e03b409b34d72f9542f4fbf0829b'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('lab', type=Path)
    parser.add_argument('--spaces', type=Path, default=Path('/volume1/docker/silverbullet/data/spaces'))
    args = parser.parse_args()
    os.umask(0o077)
    private = args.lab / 'private'
    private.mkdir(parents=True, exist_ok=False)
    (args.lab / 'scratch').mkdir(exist_ok=True)
    tools = runpy.run_path(str(ROOT / 'build.py'))
    for i, (slug, theme) in enumerate([('jonas-notes', 'pixel'), ('clay-notes', 'corgi')]):
        directory = args.spaces / slug / 'Library' / 'Jonas'
        source = (directory / 'codex-studio.js').read_text(encoding='utf-8')
        profile = {'/' + slug + '/': {'name': 'Notebook ' + str(i), 'origin': 'https://test.invalid',
                                      'clientId': 'fake-client-' + 'ab'[i], 'id': 'example-' + 'ab'[i]}}
        clean = re.sub(r'^const profiles=.+$', 'const profiles=' + json.dumps(profile), source, flags=re.M)
        upgraded = tools['assemble'](clean)
        (private / (theme + '.mjs')).write_text(clean, encoding='utf-8')
        (private / (theme + '-v2.mjs')).write_text(upgraded, encoding='utf-8')
        animation = (directory / 'animation.js').read_bytes()
        if hashlib.sha256(animation).hexdigest() != ANIMATION:
            raise ValueError('Unexpected animation module')
        if not i:
            (private / 'animation.js').write_bytes(animation)
    print('Created synthetic single-space registrations. No site settings copied.')


if __name__ == '__main__':
    main()
