"""Upgrade/rollback drills with fixture registrations, live Docker replaced by a stub."""
from pathlib import Path
import io
import json
import os
import runpy
import subprocess
import sys
import tarfile
import tempfile

kit = Path(sys.argv[1]).resolve()
old = Path(os.environ['STUDIO_PREV_KIT']).resolve()
fixtures = Path(os.environ['V1_PROGRAMS']).resolve()
lab = Path(os.environ['LAB']).resolve()
api = runpy.run_path(str(kit / 'page_upgrade.py'))
glob = api['review'].__globals__
legacy = api['base']['collect'].__globals__
original_root = api['ROOT']
subprocess.run(['node', str(Path(__file__).with_name('page-probe.mjs')), str(old), str(kit)],
               input=api['PROBE'].encode(), check=True)
prior_panel = runpy.run_path(str(old / 'build.py'))['assemble']
names = api['SERVICES']
sha = api['digest']
rejected = api['Stop']


def expect_stop(action):
    try:
        action()
    except rejected:
        return
    raise AssertionError('Expected version or integrity refusal')


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    path.chmod(0o644)


def drill(root, failure=None, recovery_root=None):
    host = root / 'silverbullet'
    backend = root / 'backend'
    recovery = (recovery_root or root) / 'recovery'
    backend.mkdir()
    legacy.update(ROOT=backend)
    glob.update(ROOT=backend, HOST=host, RECOVERY=recovery)
    for key in api['base']['APP_FILES']:
        write(backend / key, (original_root / key).read_bytes())
    for key, src in [('server.mjs', old / 'server.mjs'), ('images.yaml', old / 'images.yaml'),
                     ('Dockerfile', original_root / 'Dockerfile')]:
        write(backend / key, src.read_bytes())
    for slug, name in api['PACKS'].items():
        dest = host / 'data/spaces' / slug / 'Library/Jonas'
        src = fixtures / slug / 'Library/Jonas' / name
        theme = 'pixel' if name == 'KnowledgeBase' else 'corgi'
        program = (lab / 'private' / (theme + '.mjs')).read_text()
        assert 'fake-client-' in program and 'https://test.invalid' in program
        write(dest / 'codex-studio.js', prior_panel(program).encode())
        for file in ['projects.js', 'block-drag.js']:
            source = Path(__file__).resolve().parents[3] / 'Library/Jonas' / name if file == 'block-drag.js' else src
            write(dest / name / file, (source / file).read_bytes())

    current = 'sha256:' + 'a' * 64
    candidate = 'sha256:' + 'b' * 64
    active = {s: current for s in names}
    tags = {api['ref'](s): current for s in names}
    switches = []
    new_sha = sha((kit / 'server.mjs').read_bytes())

    def docker(op, *args, **kwargs):
        if op == 'tag':
            tags[args[1]] = args[0]
            return ''
        if op == 'image':
            return tags[args[-1]]
        if op == 'build':
            assert '--network=none' in args and '--force-rm' in args
            with tarfile.open(fileobj=io.BytesIO(kwargs['data'])) as archive:
                assert set(archive.getnames()) == {'Dockerfile', 'server.mjs'}
                assert sha(archive.extractfile('server.mjs').read()) == new_sha
            tags[args[args.index('-t') + 1]] = candidate
            return ''
        if op == 'run':
            assert '--network=none' in args and '--read-only' in args and '--user=node' in args
            assert not any('volume' in s or '/data' in s for s in args)
            if '--version' in args:
                return 'codex-cli 0.180.0'
            if 'sha256sum' in args:
                return new_sha
            assert 'pageSelfCheck' in args[-1]
            return 'OK'
        if op == 'ps':
            return str(names.index(args[-1].split('=')[-1]) + 1) * 64
        idx = int(next(s[0] for s in args if len(s) == 64)) - 1
        service = names[idx]
        router = service == 'codex-router'
        changed = active[service] == candidate
        if op == 'inspect':
            links = ['jonas', 'clay'] if router else [service.split('-')[0]]
            nets = {'codex-studio_' + link + '_net': {'NetworkID': 'demo', 'IPAddress': '172.21.0.2'} for link in links}
            mounts = [] if router else [dict(Type='volume', Name='codex-studio_' + service, Destination='/data', RW=True)]
            ports = {'8080/tcp': [dict(HostIp='127.0.0.1', HostPort='18188')]} if router else {}
            config = ','.join(str(backend / n) for n in ['compose.yaml', 'bridge.yaml', 'images.yaml'])
            return json.dumps([active[service], api['ref'](service), 'node', True, False, ports, nets, mounts, '1', config])
        assert op == 'exec'
        if 'sha256sum' in args:
            if failure == service and changed:
                return 'drift'
            return new_sha if changed else api['SERVER']
        if 'stat' in args:
            return '1:' + str(idx)
        assert kwargs['data'] == api['PROBE'].encode()
        bound = service == 'jonas-private'
        return json.dumps(dict(bound=bound, images=True, page=changed, probed=bound and changed, version=2, reachable=router))

    def compose(binary, *args, **kwargs):
        assert binary.endswith('docker-compose') and '--no-build' in args and '--no-deps' in args
        assert args.count(str(backend / 'images.yaml')) == 1
        service = args[-1]
        switches.append(service)
        active[service] = tags[api['ref'](service)]

    glob.update(docker=docker, authenticate=lambda: None)
    legacy.update(invoke=compose, docker=docker)
    info = api['review']()
    initial = {path: path.read_bytes() for key, path, _, _ in info}
    api['snapshot'](info)
    api['programs'](info[:-1])
    assert all(path.read_bytes() == candidate_bytes for _, path, _, candidate_bytes in info[:-1])
    api['rollback'](info)
    assert all(path.read_bytes() == data for path, data in initial.items())
    if failure is None:
        api['install'](info)
        api['verify'](info, True)
        assert all(value == candidate for value in active.values())
        assert all(path.read_bytes() == data for _, path, _, data in info)
        api['install'](api['review']())
        api['rollback'](api['review']())
        touched = list(names)
    else:
        expect_stop(lambda: api['install'](info))
        touched = list(names[:names.index(failure) + 1])
    assert switches == touched + touched[::-1]
    assert all(value == current for value in active.values())
    assert all(path.read_bytes() == data for path, data in initial.items())
    original_replace = api['replace']
    count = [0]

    def fail_once(*args):
        count[0] += 1
        if count[0] == 3:
            raise rejected('simulated UI interruption')
        original_replace(*args)

    glob['replace'] = fail_once
    expect_stop(lambda: api['programs'](info))
    glob['replace'] = original_replace
    assert all(path.read_bytes() == data for path, data in initial.items())
    assert not list(root.rglob('.studio-page-*'))
    selected = info[1][1]
    write(selected, initial[selected] + b'// unrelated change')
    expect_stop(api['review'])
    assert selected.read_bytes().endswith(b'// unrelated change')


for name in [None, *names]:
    with tempfile.TemporaryDirectory(dir=lab, prefix='page-drill-') as dest:
        drill(Path(dest), name)
# On a NAS the release (home share) and the programs (Docker share)
# can be on different Btrfs subvolumes. Use /tmp with fixtures only.
with tempfile.TemporaryDirectory(dir=lab, prefix='recovery-') as stash:
    with tempfile.TemporaryDirectory(dir='/tmp', prefix='page-drill-') as dest:
        if os.stat(stash).st_dev != os.stat(dest).st_dev:
            drill(Path(dest), recovery_root=Path(stash))
            print('PASS cross-filesystem rollback and temporary staging')
        else:
            print('SKIP cross-filesystem drill: same device')
print('PASS staged UI, registration preservation, offline build, 3 rollback drills, UI interruption and drift refusal')
