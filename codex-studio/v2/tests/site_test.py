"""Use only verified program inputs and synthetic settings, registrations and files."""
from pathlib import Path
import argparse
import hashlib
import os
import re
import runpy
import tempfile

parser=argparse.ArgumentParser()
parser.add_argument('kit',type=Path)
args=parser.parse_args()
kit=args.kit.resolve()
programs=runpy.run_path(str(kit/'site.py'))
lab=Path(os.environ['LAB']).resolve()
assets=lab/'installed'
source_root=Path(os.environ.get('V1_PROGRAMS',programs['HOST']/'data/spaces'))
backend=Path(os.environ.get('V1_BACKEND',programs['STUDIO']))
sources=Path(__file__).resolve().parents[3]/'Library/Jonas'
assert not assets.exists()
assets.mkdir()
with tempfile.TemporaryDirectory(prefix='studio-cutover-',dir='/tmp') as data:
    fixture=Path(data)/'silverbullet'
    spaces=fixture/'data/spaces'
    for slug,theme in programs['PACKS'].items():
        name='pixel' if theme=='KnowledgeBase' else 'corgi'
        # No source from the live spaces outside the known program paths.
        current=source_root/slug/'Library/Jonas'
        root=spaces/slug
        folder=root/'Library/Jonas'
        folder.mkdir(parents=True)
        manifest=theme+'.md'
        approved=set(re.findall(r'^- (\S+)$',(sources/manifest).read_text().split('---')[1],re.M))
        old=(current/manifest).read_text()
        files=set(re.findall(r'^- (\S+)$',old.split('---')[1],re.M))
        assert files<=approved
        for f in files|{manifest}:
            assert re.fullmatch(r'[\w.-]+(/[\w.-]+)?',f) and '..' not in f
            source=current/f
            assert not source.is_symlink() and current.resolve() in source.resolve().parents
            raw=source.read_bytes()
            assert b'const profiles={"/' not in raw and b'-----BEGIN PRIVATE' not in raw
            path=folder/f
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(raw)
        (folder/'codex-studio.js').write_bytes((lab/'private'/(name+'.mjs')).read_bytes())
        (root/'Library/Config.md').write_text('theme only')
        legacy=root/'Library/justyns'
        legacy.mkdir()
        for f in programs['PLUGIN']:
            (legacy/f).write_text('fixture only '+slug+f)
        (root/'Demo.md').write_text('This must stay unchanged '+slug)
    rootcfg=spaces/'jonas-notes/CONFIG.md'
    rows=['# Old','','','```space-lua','config.set("ai.providers", {']+['-- synthetic']*10+['})','','config.set("ai.defaultTextModel", "old")','```','','','old ai.field and openrouter']
    rootcfg.write_text('\n'.join(rows))
    def snapshot():
        return {f.relative_to(spaces):f.read_bytes() for f in spaces.rglob('*') if f.is_file()}
    old=snapshot()
    def install(callback=lambda _:None):
        return programs['install'](fixture,backend,callback)
    # An unexpected file or a concurrent change must stop the migration.
    unknown=spaces/'clay-notes/Library/justyns/Keep.md'
    unknown.write_text('other')
    try:
        install()
        raise AssertionError('unknown file not protected')
    except ValueError:
        pass
    unknown.unlink()
    assert snapshot()==old
    def interrupt(s):
        if s=='jonas-notes':
            raise InterruptedError('test')
    try:
        install(interrupt)
        raise AssertionError('expected interruption')
    except InterruptedError:
        pass
    assert snapshot()==old
    backup=install()
    assert backup.stat().st_mode&0o777==0o700
    assert rootcfg.read_text()=='# Old\n'
    for slug,theme in programs['PACKS'].items():
        root=spaces/slug
        folder=root/'Library/Jonas'
        assert (root/'Library/Config.md').read_text()=='theme only'
        assert (root/'Demo.md').read_text().endswith(slug)
        assert not (root/'Library/justyns').exists()
        name='pixel' if theme=='KnowledgeBase' else 'corgi'
        assert (folder/'codex-studio.js').read_bytes()==(lab/'private'/(name+'-v2.mjs')).read_bytes()
        for file in folder.rglob('*'):
            if not file.is_file() or file.name=='codex-studio.js':continue
            out=assets/file.relative_to(folder)
            out.parent.mkdir(parents=True,exist_ok=True)
            raw=file.read_bytes()
            if out.exists():assert out.read_bytes()==raw
            else:out.write_bytes(raw)
    updated=snapshot()
    rootcfg.write_text('new content')
    try:
        programs['restore'](fixture,backup)
        raise AssertionError('rollback should protect edits')
    except ValueError:
        pass
    assert rootcfg.read_text()=='new content'
    rootcfg.write_bytes(updated[Path('jonas-notes/CONFIG.md')])
    assert updated==snapshot()
    programs['restore'](fixture,backup)
    assert old==snapshot()
print('PASS exact site adapters, isolated backup, refusal, interrupted cutover and complete restore')
