"""Read-only preflight or offline staging for this installation, never deploy."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import stat
import sys

ROOT = Path(__file__).resolve().parent
SPACES = ('jonas-notes', 'clay-notes')
SERVER = 'f196c33ca5d56416dce5ed9357372342873128228178a8c14c9f85db9168d0ac'
DOCKER = '4189ec2846ba1efe6df46a5181dd8691ede44d1afb30c982a8df235a72193653'
CLI = '0.180.0'


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read(directory, name):
    path = directory / name
    check(path.is_file() and not path.is_symlink() and directory.resolve() in path.resolve().parents,
          'Missing file or unexpected link')
    return path.read_bytes()


def verify():
    entries = {}
    for line in read(ROOT, 'SHA256SUMS').decode().splitlines():
        wanted, name = line.split('  ', 1)
        check(re.fullmatch('[0-9a-f]{64}', wanted) and name not in entries, 'Invalid manifest')
        check(sha(read(ROOT, name)) == wanted, 'Release checksum changed')
        entries[name] = wanted
    expected = {str(p.relative_to(ROOT)) for p in ROOT.rglob('*') if p.is_file() and p.name != 'SHA256SUMS'}
    check(set(entries) == expected and {'server.mjs', 'build.py', 'figure.inc.js', 'prepare.py'} <= expected,
          'Incomplete release')


def candidate(studio, spaces):
    tool = runpy.run_path(str(ROOT / 'build.py'))
    outputs = {}
    for slug in SPACES:
        folder = spaces / slug
        rel = Path('Library/Jonas/codex-studio.js')
        check(not folder.is_symlink(), 'The space directory must not be a symbolic link')
        data = read(folder, rel)
        src = data.decode()
        result = tool['assemble'](src)
        profile = re.search(r'^const profiles=(.+)$', src, re.M)
        data_map = json.loads(profile[1])
        base = '/' + slug + '/'
        check(set(data_map) == {base}, 'Space registration mismatch')
        check(all(data_map[base].get(field) for field in ('name', 'clientId', 'id', 'origin')),
              'Incomplete MCP registration')
        dest = Path('spaces') / slug / rel
        outputs[dest] = (data, result.encode())
    original = read(studio, 'server.mjs')
    dockerfile = read(studio, 'Dockerfile')
    check(sha(original) == SERVER and sha(dockerfile) == DOCKER, 'Unreviewed worker version')
    pinned = dockerfile.replace(b'npm install -g @openai/codex &&',
                                ('npm install -g @openai/codex@' + CLI + ' &&').encode())
    check(pinned != dockerfile and b'ca-certificates.crt' in pinned, 'Unexpected Dockerfile')
    outputs[Path('studio/server.mjs')] = (original, read(ROOT, 'server.mjs'))
    outputs[Path('studio/Dockerfile')] = (dockerfile, pinned)
    return outputs


def stage(directory, files, protected):
    directory = directory.resolve()
    for p in protected:
        p = p.resolve()
        check(directory != p and p not in directory.parents, 'Choose a directory outside the install and kit')
    directory.mkdir(mode=0o700, parents=False, exist_ok=False)
    check(stat.S_IMODE(directory.stat().st_mode) == 0o700, 'Private permissions required. Choose a new local directory under /tmp.')
    for i, part in enumerate(['rollback', 'candidate']):
        manifest = []
        for key, pair in files.items():
            path = directory / part / key
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with path.open('xb') as out:
                out.write(pair[i])
            check(sha(path.read_bytes()) == sha(pair[i]), 'Staging verification failed')
            manifest.append(sha(pair[i]) + '  ' + str(key))
        (directory / part / 'SHA256SUMS').write_text('\n'.join(manifest) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--studio', type=Path, default=Path('/volume1/docker/codex-studio'))
    parser.add_argument('--spaces', type=Path, default=Path('/volume1/docker/silverbullet/data/spaces'))
    parser.add_argument('--out', type=Path, help='A fresh, private directory. Omit to use read-only preflight.')
    args = parser.parse_args()
    os.umask(0o077)
    verify()
    files = candidate(args.studio, args.spaces)
    print('Verified kit, two single-space registrations, worker source and CA setup')
    if args.out:
        stage(args.out, files, [ROOT, args.studio, args.spaces])
        print('Private candidate and rollback files prepared. No services changed.')
    else:
        print('Read-only preflight complete. No files or services changed.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as error:
        # Do not print profiles, paths, tokens or unexpected JSON input.
        print('Preflight failed:', str(error) if type(error) is ValueError else type(error).__name__, file=sys.stderr)
        sys.exit(1)
