"""Studio 2.0 -> Page MCP. Only for the reviewed two-space install.

No compose, policy, user data, credentials or Core changes. 'ui' stages a
backwards-compatible client. Page mode stays hidden on the previous server.
"""
import argparse
import fcntl
import io
import json
import os
from pathlib import Path
import re
import runpy
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
from uuid import uuid4

HERE = Path(__file__).resolve().parent
base = runpy.run_path(str(HERE / 'activate.py'))
ROOT, HOST, SERVICES = base['ROOT'], base['HOST'], base['SERVICES']
Stop, require, read, digest = (base[k] for k in ('Stop', 'require', 'read', 'digest'))
docker, collect, image, ref = (base[k] for k in ('docker', 'collect', 'image', 'ref'))
authenticate, save = base['authenticate'], base['write_file']
RECOVERY = HERE.parent / 'page-recovery'
UI = '2ce48cdf2f259572febfed3efd9f436c8820d507c3377ac45d412b6c391447bb'
TASKS = '5f0aa09c3c4686318f2546b452995c95eccbe86c778c8cc53652cb39bec350c8'
BLOCKS = '09fadd604775db62a4ee43f5476f76c713655a5132c049eca8f708367999b4fe'
SERVER = '0a50af4ed016ee450a2a97fa8436ecb7ac299e7764162e2c4d29c3fed5bed023'
PINNED = '9a137414d2fa9187c96cf7aa59ff5d97b6d9fd0c75ccc7a75526dc37543aa6cc'
PACKS = {'jonas-notes': 'KnowledgeBase', 'clay-notes': 'CorgiSpace'}
ACL = Path('/usr/syno/bin/synoacltool')


def private(path, new=False):
    if new:
        path.mkdir(mode=0o700)
        path.chmod(0o700)
    require(path.is_dir() and path.resolve() == path.absolute() and
            path.stat().st_uid == os.geteuid() and stat.S_IMODE(path.stat().st_mode) == 0o700,
            'Private directory required')


def mode(path):
    require(path.resolve() == path.absolute() and not os.listxattr(path), 'Unexpected link or file attributes')
    info = path.stat()
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.geteuid() and
            stat.S_IMODE(info.st_mode) == 0o644, 'Unexpected owner or mode')
    if ACL.exists():
        result = subprocess.run([str(ACL), '-get', str(path)], stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, timeout=10)
        require(b"Linux mode" in result.stdout and b'allow:' not in result.stdout, 'Unexpected Synology ACL')
    return info.st_uid, info.st_gid, info.st_mode


def registration(data, slug):
    pattern = rb'^const profiles=(.+)$'
    matches = re.findall(pattern, data, re.M)
    require(len(matches) == 1, 'Invalid panel')
    row = json.loads(matches[0])
    key = '/' + slug + '/'
    require(set(row) == {key} and all(row[key].get(k) for k in ('clientId', 'id', 'name', 'origin')),
            'Unexpected space registration')
    return matches[0], re.sub(pattern, b'const profiles={}', data, flags=re.M)


def review():
    runpy.run_path(str(HERE / 'prepare.py'))['verify']()
    require(ROOT.resolve() == ROOT and HOST.resolve() == HOST, 'Unexpected installation root')
    for name, checksum in base['APP_FILES'].items():
        read(ROOT / name, checksum)
    read(ROOT / 'Dockerfile', PINNED)
    read(ROOT / 'images.yaml', digest(read(HERE / 'images.yaml')))
    template = read(HERE / 'page-template.js')
    require(template.count(b'const profiles={}') == 1, 'Expected an empty template')
    entries = []
    for slug, theme in PACKS.items():
        folder = HOST / 'data/spaces' / slug / 'Library/Jonas'
        require(folder.resolve() == folder and (folder / theme).resolve() == folder / theme, 'Unexpected space path')
        read(folder / theme / 'block-drag.js', BLOCKS)
        panel = folder / 'codex-studio.js'
        mode(panel)
        profile, neutral = registration(read(panel), slug)
        require(digest(neutral) == UI or neutral == template, 'Panel drift')
        candidate = template.replace(b'const profiles={}', b'const profiles=' + profile)
        require(registration(candidate, slug) == (profile, template), 'Registration changed')
        entries += [(slug + '.projects', folder / theme / 'projects.js', TASKS, read(HERE / 'library/projects.js')),
                    (slug + '.panel', panel, UI, candidate)]
    entries.append(('worker', ROOT / 'server.mjs', SERVER, read(HERE / 'server.mjs')))
    for key, path, old, new in entries:
        mode(path)
        normal = lambda data: registration(data, key.split('.')[0])[1] if key.endswith('.panel') else data
        current = read(path)
        require(digest(normal(current)) == old or current == new, 'Program drift: ' + key)
        if RECOVERY.exists():
            private(RECOVERY)
            if (RECOVERY / key).exists():
                prior = read(RECOVERY / key)
                require(digest(normal(prior)) == old and current in (prior, new), 'Rollback baseline differs')
                if key.endswith('.panel'):
                    require(registration(prior, key.split('.')[0])[0] == registration(new, key.split('.')[0])[0],
                            'Space registration drift')
    return entries


def snapshot(entries):
    if not RECOVERY.exists():
        private(RECOVERY, True)
    private(RECOVERY)
    for key, path, old, new in entries:
        backup = RECOVERY / key
        if not backup.exists():
            original = read(path)
            normal = registration(original, key.split('.')[0])[1] if key.endswith('.panel') else original
            require(digest(normal) == old, 'No matching rollback: ' + key)
            save(backup, original, 0o600)
        require(stat.S_IMODE(backup.stat().st_mode) == 0o600 and
                backup.stat().st_uid == os.geteuid(), 'Unsafe backup permissions')
    review()


def replace(path, expected, data):
    before = mode(path)
    # Home and Docker shares can be separate Btrfs subvolumes. Keep the
    # rollback copy private at home. Only stage on the target volume and
    # outside data/spaces so a temporary program is never indexed.
    parent = ROOT if path == ROOT / 'server.mjs' else HOST
    require(parent in path.parents and path.stat().st_dev == parent.stat().st_dev,
            'No safe staging directory on target filesystem')
    with tempfile.TemporaryDirectory(dir=str(parent), prefix='.studio-page-') as folder:
        stage = Path(folder)
        stage.chmod(0o700)
        private(stage)
        require(not os.listxattr(stage), 'Unexpected staging attributes')
        tmp = stage / 'candidate'
        save(tmp, data, 0o644)
        require(mode(tmp) == before and read(path) == expected and mode(path) == before, 'Changed before switch')
        os.replace(tmp, path)
    require(mode(path) == before and read(path) == data, 'Verification failed')


def programs(entries, reverse=False):
    done = []
    try:
        for key, path, _, new in (reversed(entries) if reverse else entries):
            old = read(RECOVERY / key)
            before, after = (new, old) if reverse else (old, new)
            if read(path) == after:
                continue
            done.append((path, before, after))
            replace(path, before, after)
        for key, path, _, new in entries:
            require(read(path) == (read(RECOVERY / key) if reverse else new), 'Program read-back failed')
    except BaseException:
        for path, before, after in reversed(done):
            if read(path) == after:
                replace(path, after, before)
        raise


def build(iid, run, payload):
    tag = 'codex-studio-local:page-base-' + run
    docker('tag', iid, tag)
    require(image(tag) == iid, 'Base tag drift')
    blob = io.BytesIO()
    with tarfile.open(mode='w', fileobj=blob) as tar:
        for name, body in [('Dockerfile', ('FROM ' + tag + '\nCOPY server.mjs /server.mjs\n').encode()),
                           ('server.mjs', payload)]:
            info = tarfile.TarInfo(name)
            info.mode = 0o444
            info.size = len(body)
            tar.addfile(info, io.BytesIO(body))
    target = 'codex-studio-local:page-' + run
    docker('build', '--network=none', '--force-rm', '-t', target, '-', data=blob.getvalue(), timeout=300)
    candidate = image(target)
    opts = ['run', '--rm', '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
            '--tmpfs', '/tmp:rw,nosuid,nodev,noexec,size=32m', '--user=node', candidate]
    require(docker(*opts, 'codex', '--version') == 'codex-cli 0.180.0', 'CLI version drift')
    require(docker(*opts, 'sha256sum', '/server.mjs').split()[0] == digest(payload), 'Candidate checksum')
    script = """import('/server.mjs').then(async m=>{
      if(process.getuid()===0||!require('node:fs').statSync('/etc/ssl/certs/ca-certificates.crt').size||
         !await m.pageSelfCheck())throw Error()
      console.log('OK')
    }).catch(()=>process.exitCode=1)"""
    require(docker(*opts, 'node', '-e', script) == 'OK', 'Offline MCP probe failed')
    print('Offline CLI, MCP outline, read and proposal verified', candidate[7:19], flush=True)
    return candidate


# No notes, tokens, identities or account details leave the worker. pageCheck
# performs CLI discovery and two calls against a built-in synthetic string.
PROBE = base['CHECK_JS'].replace("action:'status',base:", "action:'status',studio:2,base:").replace(
    'result.bound=data.ready', """
    result.bound=data.ready
    result.page=data.pageTools===1
    if(result.page&&data.ready){
      const check=await request('http://127.0.0.1:8080/',{method:'POST',headers:{authorization:secret,'Content-Type':'application/json'},
        body:JSON.stringify({action:'pageCheck',binding:data.binding,base:'/fixture/',user:'local-check'})})
      assert.equal(check.status,200)
      assert.equal((await check.json()).verified,true)
      result.probed=true
    }""").replace('AbortSignal.timeout(10000)', 'AbortSignal.timeout(30000)')


def probe(service, row, new):
    health = json.loads(docker('exec', '--user', 'node', '-i', row['id'], 'node', '-', data=PROBE.encode(), timeout=100))
    if service == 'codex-router':
        require(health.get('reachable'), 'Router not ready')
    else:
        require(health['version'] == 2 and health['images'] and health['page'] == new and
                (not new or not health['bound'] or health.get('probed')), 'Unexpected worker health')
    return health


def switch(service, saved, target):
    config = saved['files']
    require(config[-1] == str(ROOT / 'images.yaml') and len(config) >= 2, 'Expected image-enabled compose')
    base['switch'](service, dict(saved, files=config[:-1]), target, True)


def verify_service(service, state, new=True):
    prior = state['original'][service]
    row = collect(service)
    expected = state['image'] if new else prior['image']
    require(row['source'] == (state['server'] if new else SERVER) and row['image'] == expected and
            all(row[k] == prior[k] for k in ('networks', 'volume', 'ports', 'files')),
            'Unexpected network, program, storage or ports: ' + service)
    for attempt in range(4):
        try:
            health = probe(service, row, new)
            break
        except Stop:
            if attempt == 3:
                raise
            time.sleep(1)
    require(health.get('bound') == prior['health'].get('bound'), 'Account binding status changed')
    print('Verified', service, expected[7:19], 'bound', health.get('bound', '-'),
          'MCP probe', health.get('probed', '-'), flush=True)
    return health


def tag_for(service, run):
    return base['PROJECT'] + '-' + service + ':pre-page-' + run


def rollback_workers(state):
    pending = [s for s in SERVICES if (RECOVERY / ('changing-' + s)).exists()]
    require(re.fullmatch('[a-f0-9]{32}', state['run']) and
            state['server'] == digest(read(HERE / 'server.mjs')), 'Unknown rollback version')
    for service in pending:
        prior = state['original'][service]
        require(image(tag_for(service, state['run'])) == prior['image'] and
                image(ref(service)) in (prior['image'], state['image']), 'Image drift before rollback')
    for service in reversed(pending):
        saved = state['original'][service]
        switch(service, saved, saved['image'])
        verify_service(service, state, False)
        (RECOVERY / ('changing-' + service)).rename(RECOVERY / ('restored-' + service))


def install(entries):
    snapshot(entries)
    file = RECOVERY / 'state.json'
    payload = entries[-1][3]
    if file.exists():
        require((RECOVERY / 'complete').exists(), 'Previous install stopped. Verify or roll back before retrying')
        verify(entries, True)
        return
    original = {}
    run = uuid4().hex
    for service in SERVICES:
        row = collect(service)
        require(row['source'] == SERVER and row['files'][-1] == str(ROOT / 'images.yaml'),
                'Unexpected running program or compose: ' + service)
        row['health'] = probe(service, row, False)
        original[service] = row
        print('Preflight', service, row['image'][7:19], flush=True)
    require(len({row['image'] for row in original.values()}) == 1, 'Different base images')
    candidate = build(original[SERVICES[0]]['image'], run, payload)
    authenticate()
    require(review() == entries, 'Input changed during build')
    for service, row in original.items():
        require(collect(service)['id'] == row['id'], 'Container changed during build')
        docker('tag', row['image'], tag_for(service, run))
    state = dict(original=original, run=run, image=candidate, server=digest(payload))
    save(file, json.dumps(state).encode(), 0o600)
    try:
        for service, row in original.items():
            require(collect(service)['id'] == row['id'], 'Concurrent change')
            save(RECOVERY / ('changing-' + service), b'pending', 0o600)
            switch(service, row, candidate)
            verify_service(service, state)
        programs(entries)
        verify(entries, False)
        save(RECOVERY / 'complete', b'page-mcp-1', 0o600)
    except BaseException:
        print('Verification failed. Restoring Studio from', RECOVERY, flush=True)
        rollback_workers(state)
        programs(entries, True)
        file.rename(RECOVERY / ('failed-' + run + '.json'))
        raise
    print('Studio Page MCP activated. Rollback location', RECOVERY, flush=True)


def verify(entries, containers):
    require(review() == entries, 'Registration or program changed')
    for key, path, _, new in entries:
        require(read(path) == new, 'Not activated: ' + key)
    if containers:
        state = json.loads(read(RECOVERY / 'state.json'))
        require(state['server'] == digest(entries[-1][3]), 'Wrong recovery release')
        for service in SERVICES:
            verify_service(service, state)
    print('Both panel registrations, project forms, ACLs and server source verified.')


def rollback(entries):
    private(RECOVERY)
    file = RECOVERY / 'state.json'
    if file.exists():
        authenticate()
        state = json.loads(read(file))
        rollback_workers(state)
    programs(entries, True)
    if file.exists():
        file.rename(RECOVERY / ('restored-' + state['run'] + '.json'))
    if (RECOVERY / 'complete').exists():
        (RECOVERY / 'complete').rename(RECOVERY / 'rolled-back')
    print('Restored pre-Page Studio programs. User data and volumes retained.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', nargs='?', default='check', choices=['check', 'ui', 'install', 'verify', 'rollback'])
    args = parser.parse_args()
    os.umask(0o077)
    require(os.geteuid() != 0, 'Run as the normal project owner')
    if args.action in ('install', 'verify'):
        authenticate()
    folder = Path.home().resolve() / 'compatibility-lab/sessions'
    private(folder)
    with (folder / 'repository.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        entries = review()
        if args.action == 'check':
            for key, path, _, new in entries:
                print(key, 'current' if read(path) == new else 'ready for upgrade')
            return
        if args.action == 'ui':
            snapshot(entries)
            programs(entries[:-1])
            print('Both panels staged. Page mode requires the new private worker.')
        elif args.action == 'install':
            install(entries)
        elif args.action == 'rollback':
            rollback(entries)
        else:
            verify(entries, True)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Stopped:', str(exc) if isinstance(exc, Stop) else type(exc).__name__, file=sys.stderr)
        sys.exit(1)
