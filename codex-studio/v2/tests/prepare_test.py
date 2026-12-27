"""Simulate staging and rollback using only fixture registrations."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
import hashlib
import os
import sys

kit = Path(sys.argv[1]).resolve()
lab = Path(os.environ['LAB'])
with TemporaryDirectory(prefix='studio-test-', dir='/tmp') as d:
    root = Path(d)
    spaces = root / 'spaces'
    for slug, theme, code in [('jonas-notes', 'pixel', 'a'), ('clay-notes', 'corgi', 'b')]:
        folder = spaces / slug / 'Library/Jonas'
        folder.mkdir(parents=True, exist_ok=False)
        src = (lab / 'private' / (theme + '.mjs')).read_bytes()
        assert ('fake-client-' + code).encode() in src
        (folder / 'codex-studio.js').write_bytes(src)
    output = root / 'stage'
    cmd = [sys.executable, '-I', '-B', str(kit / 'prepare.py'), '--spaces', str(spaces), '--out', str(output)]
    if os.environ.get('V1_BACKEND'):
        cmd[4:4] = ['--studio', os.environ['V1_BACKEND']]
    run(cmd, check=True)
    for stage in ['candidate', 'rollback']:
        directory = output / stage
        assert (directory / 'studio/Dockerfile').exists()
        for line in (directory / 'SHA256SUMS').read_text().splitlines():
            digest, name = line.split('  ')
            assert hashlib.sha256((directory / name).read_bytes()).hexdigest() == digest
    assert b'@openai/codex@0.180.0' in (output / 'candidate/studio/Dockerfile').read_bytes()
    for slug, theme in [('jonas-notes', 'pixel'), ('clay-notes', 'corgi')]:
        rel = Path('spaces') / slug / 'Library/Jonas/codex-studio.js'
        dst = root / rel
        original = dst.read_bytes()
        assert original == (output / 'rollback' / rel).read_bytes()
        replacement = (output / 'candidate' / rel).read_bytes()
        assert replacement == (lab / 'private' / (theme + '-v2.mjs')).read_bytes()
        dst.write_bytes(replacement)
        dst.write_bytes((output / 'rollback' / rel).read_bytes())
        assert dst.read_bytes() == original
    assert run(cmd, stderr=-3, stdout=-3).returncode != 0
    dst.write_bytes(original + b'\n// another version\n')
    assert run(cmd[:-2], stderr=-3, stdout=-3).returncode != 0
print('PASS sidebars assembled, private rollback matches, version and output guard')
