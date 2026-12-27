"""Verified in-place upgrade of Studio UI and retirement of the old AI Library.

Run as the ordinary NAS owner. No credentials or note content on stdout.
Backups stay on the same filesystem outside the SilverBullet data mount.
"""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import runpy
import stat
import sys
from uuid import uuid4

HERE = Path(__file__).resolve().parent
HOST = Path('/volume1/docker/silverbullet')
STUDIO = HOST.parent / 'codex-studio'
PACKS = {'jonas-notes':'KnowledgeBase','clay-notes':'CorgiSpace'}
PLUGIN = {'silverbullet-ai-library.md','silverbullet-ai.plug.js','silverbullet-ai.md',
          'AIModels.md','AISettings.md','AINativeTools.md','README.md','AIInstructions.md','AIPolicy.md'}
# Program fingerprints only. No fingerprints of credentials, settings or notes.
OLD = {
  'KnowledgeBase.md':'f59c4051460e596eed50f2dc9b39d2b8c7a3cd5d25a328e554d4730009054426',
  'CorgiSpace.md':'3f5738d9768122dd807fdec25aea210e9cf9332834d753781ebc9bb071c2db8f',
  'KnowledgeBase/AI.md':'bee62ba760dcc20525f5be7442b0cbcd3a3f78f2572d1732c1bcd1b53002229c',
  'CorgiSpace/AI.md':'dbdd0bad66cf8d24260a2d80eddd6db2026f641423d86b0d5f0726942c5696c1',
  'KnowledgeBase/Core.md':'4c642eacffa3eea5f8618b2ed2cd3914c55e87ae37f55d8a18b2f30d8518f381',
  'CorgiSpace/Core.md':'7c7f599314c442fb5e31e48cd20e2589c3dd3e9368ddcdae050085b98bc0ed57',
  'KnowledgeBase/Workspace.md':'99066909177dc7be4b11e462b76185d640e9385b54c278f01d4eab04f86bf9a7',
  'CorgiSpace/Workspace.md':'9ae45400389733e25ce947a66384f4e3cb2b106c621f9a6b9fdaa811a6ad841e',
  'KnowledgeBase/Editor.md':'d482612440c41805d8ddd3e1fa0810c66d70a169555c951fb306c0e4af679d24',
  'CorgiSpace/Editor.md':'9ef60cba84cfe631c9f12d70139c3e3efff4925601c430b0dd393656f14848fc',
  'study-desk.js':'3b78b1da040465f6db627ac803e2c681925a881d3afeecb77112eb8a531fe07c',
  'image-tools.js':'7579a681825dc9748e61917a504867e81a77b3515a182875b36ec2221078830b',
}

def check(cond):
    if not cond:
        raise ValueError('Unexpected file, configuration, owner or state')

def digest(data):
    return sha256(data).hexdigest()

def private(folder):
    folder.mkdir(mode=0o700)
    folder.chmod(0o700)
    check(folder.stat().st_uid==os.geteuid() and stat.S_IMODE(folder.stat().st_mode)==0o700 and not folder.is_symlink())

def regular(file):
    check(file.is_file() and not file.is_symlink() and file.stat().st_nlink==1)
    return file

def clean_root(data):
    # This legacy file has a heading unrelated to the provider. Keep it.
    # Refuse to edit any file with unexpected sections or additional content.
    rows=data.decode().splitlines(keepends=True)
    check(len(rows)==22 and rows[0].startswith('#') and not any(rows[i].strip() for i in (1,2,16,19,20)))
    check(rows[3].strip()=='```space-lua' and rows[18].strip()=='```')
    check('config.set("ai.providers"' in rows[4] and 'config.set("ai.defaultTextModel"' in rows[17])
    check('ai.' in rows[21] and 'openrouter' in rows[21].lower())
    check(sum('config.set' in line for line in rows)==2)
    check(not re.search(r'(?i)apikey|openrouter|sk-|authorization', rows[0]))
    return rows[0].encode()

def paths(spaces, slug):
    root=spaces/slug
    for p in (spaces,root,root/'Library',root/'Library/Jonas',root/'Library/Jonas'/PACKS[slug]):
        check(p.is_dir() and p.resolve()==p.absolute())
    return root

def assert_legacy(folder):
    check(folder.is_dir() and not folder.is_symlink())
    check({p.name for p in folder.iterdir()}==PLUGIN)
    for name in PLUGIN:
        regular(folder/name)

def theme_files(folder,theme):
    helpers=runpy.run_path(str(HERE/'theme.py'))
    changes={}
    for name in helpers['files'](theme):
        path=folder/name
        if name=='codex-tools.js':
            check(not os.path.lexists(path))
            old=None
        else:
            old=regular(path).read_bytes()
            check(digest(old)==OLD.get(name,OLD.get(path.name)))
        new=helpers['adapt'](theme,name,(old or b'').decode()).encode()
        check(new and b'silverbullet-ai' not in new and b'Library/justyns' not in new)
        changes[name]=(old,new)
    return changes

def plan(host,studio):
    tools=runpy.run_path(str(HERE/'prepare.py'))
    spaces=host/'data/spaces'
    registry=tools['candidate'](studio,spaces)
    programs={}
    for slug,theme in PACKS.items():
        root=paths(spaces,slug)
        check(root.stat().st_dev==host.stat().st_dev)
        check(not re.search(rb'(?i)justyns|openrouter|silverbullet-ai|["\x27]ai\.',regular(root/'Library/Config.md').read_bytes()))
        assert_legacy(root/'Library/justyns')
        rel=Path(slug)/'Library/Jonas'
        changes=theme_files(root/'Library/Jonas',theme)
        # Make the shared tool and fallback-capable panel available before
        # switching individual entry points. Retire the old plug last.
        programs[rel/'codex-tools.js']=changes.pop('codex-tools.js')
        programs[rel/'codex-studio.js']=registry[Path('spaces')/rel/'codex-studio.js']
        for name,files in changes.items():
            programs[rel/name]=files
    check(not os.path.lexists(spaces/'clay-notes/CONFIG.md'))
    rel=Path('jonas-notes/CONFIG.md')
    old=regular(spaces/rel).read_bytes()
    programs[rel]=(old,clean_root(old))
    return programs

def allow():
    helpers=runpy.run_path(str(HERE/'theme.py'))
    return {'jonas-notes/CONFIG.md'} | {
        slug+'/Library/Jonas/'+name for slug,theme in PACKS.items()
        for name in helpers['files'](theme)+['codex-studio.js']
    }

def fresh_file(p,body,mode):
    with p.open('xb') as out:
        out.write(body)
        out.flush()
        os.fsync(out.fileno())
    p.chmod(mode)
    check(regular(p).read_bytes()==body)

def verify_site(host,backup):
    spaces=host/'data/spaces'
    meta=read_meta(host,backup)
    for rel,info in meta.items():
        check(digest(regular(spaces/rel).read_bytes())==info['after'])
    for slug in PACKS:
        root=paths(spaces,slug)
        check(not os.path.lexists(root/'Library/justyns'))
        assert_legacy(backup/'removed'/slug)
        check(regular(root/'Library/Jonas/codex-studio.js').read_bytes().count(b'function createStudioPanel()')==1)
    check(clean_root((backup/'before/jonas-notes/CONFIG.md').read_bytes())==(spaces/'jonas-notes/CONFIG.md').read_bytes())

def read_meta(host,backup):
    check(backup.parent==host and re.fullmatch(r'\.studio-v2-[a-f0-9]{32}',backup.name))
    check(backup.is_dir() and not backup.is_symlink() and backup.stat().st_uid==os.geteuid()
          and stat.S_IMODE(backup.stat().st_mode)==0o700)
    meta=json.loads(regular(backup/'state.json').read_text())
    check(set(meta)==allow())
    for slug in PACKS:
        paths(host/'data/spaces',slug)
    return meta

def restore(host,backup):
    meta=read_meta(host,backup)
    spaces=host/'data/spaces'
    changes=[]
    retired=[]
    # Check the whole set before making changes. Do not overwrite new edits.
    for slug in PACKS:
        active=spaces/slug/'Library/justyns'
        saved=backup/'removed'/slug
        if saved.exists():
            assert_legacy(saved)
            check(not os.path.lexists(active))
            retired.append((saved,active))
        else:
            assert_legacy(active)
    for rel,info in meta.items():
        target=spaces/rel
        old=backup/'before'/rel
        if info['existing']:
            regular(old)
            if rel=='jonas-notes/CONFIG.md':
                check(digest(clean_root(old.read_bytes()))==info['after'])
            else:
                check(digest(old.read_bytes())==info['before'])
            if regular(target).read_bytes()==old.read_bytes():
                continue
        elif not os.path.lexists(target):
            continue
        check(digest(regular(target).read_bytes())==info['after'])
        changes.append((target,old if info['existing'] else None))
    for src,dst in retired:
        src.rename(dst)
    for target,src in reversed(changes):
        temp=backup/uuid4().hex
        if src:
            fresh_file(temp,src.read_bytes(),0o644 if target.name!='CONFIG.md' else 0o600)
            os.replace(temp,target)
            check(target.read_bytes()==src.read_bytes())
        else:
            target.rename(temp)
    print('Previous Studio programs and AI library restored.')

def install(host,studio,progress=lambda _:None):
    programs=plan(host,studio)
    spaces=host/'data/spaces'
    backup=host/('.studio-v2-'+uuid4().hex)
    private(backup)
    private(backup/'removed')
    meta={}
    for rel,(before,after) in programs.items():
        for sub,data in [('before',before),('after',after)]:
            if data is None:
                continue
            p=backup/sub/rel
            p.parent.mkdir(parents=True,exist_ok=True)
            fresh_file(p,data,0o600 if sub=='before' else 0o644)
        meta[str(rel)]=dict(existing=before is not None,
            before=digest(before) if before and rel.name!='CONFIG.md' else None,after=digest(after))
    fresh_file(backup/'state.json',json.dumps(meta).encode(),0o600)
    read_meta(host,backup)
    print('Private rollback location',backup,flush=True)
    try:
        for rel,(before,after) in programs.items():
            target=spaces/rel
            if before is None:
                check(not os.path.lexists(target))
                os.link(backup/'after'/rel,target)
                (backup/'after'/rel).unlink()
            else:
                check(regular(target).read_bytes()==before)
                os.replace(backup/'after'/rel,target)
            check(regular(target).read_bytes()==after)
            progress(str(rel))
        for slug in PACKS:
            directory=spaces/slug/'Library/justyns'
            assert_legacy(directory)
            directory.rename(backup/'removed'/slug)
            progress(slug)
        verify_site(host,backup)
    except BaseException:
        restore(host,backup)
        raise
    print('Both Space frontends verified. Former plug and settings are outside the mounted data directory.')
    return backup

def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['check','install','verify','rollback'],nargs='?',default='check')
    parser.add_argument('--backup',type=Path)
    args=parser.parse_args()
    runpy.run_path(str(HERE/'prepare.py'))['verify']()
    check(os.geteuid()!=0)
    if args.action=='check':
        pending=plan(HOST,STUDIO)
        print('Read-only checks passed. Pending files',len(pending),'AI libraries to remove',len(PACKS))
    elif args.action=='install':
        install(HOST,STUDIO)
    else:
        check(args.backup is not None)
        if args.action=='verify':
            verify_site(HOST,args.backup)
            print('Verified Studio source and absence of old library in both Spaces.')
        else:
            restore(HOST,args.backup)

if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        print('Site operation stopped. Check the installation revision, file ownership and rollback state.',type(exc).__name__,file=sys.stderr)
        sys.exit(1)
