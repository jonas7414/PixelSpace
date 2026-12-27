"""Build a reproducible offline kit. No site files, users or credentials."""
import argparse
import gzip
import hashlib
import io
import os
from pathlib import Path
import runpy
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parent


def sha(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--esbuild', default='esbuild')
    parser.add_argument('--page-template', type=Path, help='Optional verified v1 source with empty registration')
    args = parser.parse_args()
    os.umask(0o077)
    out = args.out
    out.mkdir(exist_ok=False, parents=True)
    out.chmod(0o700)
    kit = out / 'codex-studio-2'
    kit.mkdir()
    kit.chmod(0o700)
    bundle = kit / 'server.mjs'
    version = subprocess.check_output([args.esbuild, '--version']).decode().strip()
    if version != '0.28.2':
        raise ValueError('Expected esbuild 0.28.2')
    subprocess.run([args.esbuild, '--log-level=warning', 'server/main.mjs', '--bundle', '--target=node24', '--platform=node',
                    '--format=esm', '--outfile=' + str(bundle.resolve())], cwd=ROOT, check=True)
    subprocess.run(['node', '--check', str(bundle)], check=True)
    files = ['build.py', 'prepare.py', 'images.yaml', 'README.md', 'ROLLBACK.md', 'PAGE-MCP.md', 'TESTING.md', 'site.py', 'theme.py', 'activate.py']
    files.extend('browser/' + name for name in (
        'cards.js', 'edit.js', 'generation.js', 'history.js', 'language.js', 'panel.js',
        'page.html', 'page-blocks.js', 'page-scope.js', 'page-review.js', 'review.js', 'transport.js', 'composer.html', 'shell.html', 'panel.css'))
    for name in files:
        dest = kit / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes((ROOT / name).read_bytes())
    library = ROOT.parents[1] / 'Library' / 'Jonas'
    if (library / 'KnowledgeBase/image-tools.js').read_bytes() != (library / 'CorgiSpace/image-tools.js').read_bytes():
        raise ValueError('Mismatched chart tools')
    for name in ('KnowledgeBase/AI.md', 'CorgiSpace/AI.md', 'codex-tools.js',
                 'study-desk.js', 'KnowledgeBase/image-tools.js'):
        dest = kit / 'library' / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes((library / name).read_bytes())
    helper = runpy.run_path(str(ROOT / 'build.py'))['figure_helpers']()
    (kit / 'figure.inc.js').write_text(helper, encoding='utf-8')
    if args.page_template:
        base = args.page_template.read_bytes()
        build = runpy.run_path(str(ROOT / 'build.py'))
        if sha(base) != build['BASE'] or b'const profiles={}' not in base:
            raise ValueError('Expected a reviewed, registration-free template')
        panel = build['assemble'](base.decode()).encode()
        (kit / 'page-template.js').write_bytes(panel)
        project = (library / 'KnowledgeBase/projects.js').read_bytes()
        if project != (library / 'CorgiSpace/projects.js').read_bytes():
            raise ValueError('Mismatched project forms')
        (kit / 'library/projects.js').write_bytes(project)
        (kit / 'page_upgrade.py').write_bytes((ROOT / 'page_upgrade.py').read_bytes())
    members = sorted(p for p in kit.rglob('*') if p.is_file())
    manifest = []
    for item in members:
        body = item.read_bytes()
        if any(marker in body for marker in [b'const profiles={"/', b'-----BEGIN PRIVATE', b'@gmail.com', b'CF_Authorization=']):
            raise ValueError('Refusing to package installation data')
        manifest.append(sha(body) + '  ' + item.relative_to(kit).as_posix())
    checks = kit / 'SHA256SUMS'
    checks.write_text('\n'.join(manifest) + '\n')
    archive = out / 'codex-studio-2.tar.gz'
    with archive.open('xb') as raw, gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode='w') as tar:
            for item in members + [checks]:
                data = item.read_bytes()
                info = tarfile.TarInfo(item.relative_to(out).as_posix())
                info.mode = 0o600
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
    checksum = sha(archive.read_bytes()) + '  ' + archive.name
    (out / 'SHA256SUMS').write_text(checksum + '\n')
    for path in [*members, checks, archive, out / 'SHA256SUMS']:
        path.chmod(0o600)
    print(checksum)


if __name__ == '__main__':
    main()
