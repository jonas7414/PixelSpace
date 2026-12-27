"""Dry-run every rollback path with an in-memory substitute for Docker.
Only read the four reviewed NAS program/build files. No real docker or sudo."""
from pathlib import Path
import json
import os
import runpy
import subprocess
import sys
import tempfile

kit=Path(sys.argv[1]).resolve()
api=runpy.run_path(str(kit/'activate.py'))
api['files']()
glob=api['install'].__globals__
workdir=api['ROOT']
program_root=Path(os.environ.get('V1_BACKEND',workdir))
names=api['SERVICES']
probe=api['CHECK_JS']
subprocess.run(['node','--check','-'],input=probe.encode(),check=True)
with tempfile.TemporaryDirectory(dir='/tmp',prefix='studio-activation-') as root:
    for failure in [None,*names]:
        original={}
        path=Path(root)/(failure or 'success')
        path.mkdir()
        for f in [*api['APP_FILES'],'Dockerfile','server.mjs']:
            src=workdir if f in api['APP_FILES'] else program_root
            (path/f).write_bytes((src/f).read_bytes())
        glob['ROOT']=path
        glob['authenticate']=lambda:None
        active={}
        tagged={}
        staged='sha256:'+'b'*64
        new=api['make_candidates']()
        digest=api['digest'](new['server.mjs'])
        switches=[]
        for n,name in enumerate(names):
            active[name]=original[name]='sha256:'+str(n+1)*64
            tagged[api['ref'](name)]=active[name]
        def fake_docker(op,*args,**kw):
            if op=='tag':
                tagged[args[1]]=args[0]
                return ''
            if op=='ps':
                return str(names.index(args[-1].split('=')[-1])+1)*64
            if op=='image':
                return tagged[args[-1]]
            if op=='build':
                assert args[-1]=='-' and args[0]=='--network=host' and kw['data']
                tagged[args[2]]=staged
                return ''
            if op=='run':
                assert '--network=none' in args and '--read-only' in args
                return 'codex-cli 0.180.0' if '--version' in args else digest if 'sha256sum' in args else ''
            if op=='inspect':
                idx=int(args[-1][0])-1
                s=names[idx]
                obj={'NetworkID':'sample','IPAddress':'172.20.0.2'}
                router=s==names[-1]
                nets={'codex-studio_'+k+'_net':obj for k in (['clay','jonas'] if router else [s.split('-')[0]])}
                mounts=[] if router else [{'Type':'volume','Name':'codex-studio_'+s,'RW':True,'Destination':'/data'}]
                ports={'8080/tcp':[{'HostIp':'127.0.0.1','HostPort':'18188'}]} if router else {}
                files=str(path/'compose.yaml')
                if active[s]==staged:files+=','+str(path/'images.yaml')
                return json.dumps([active[s],api['ref'](s)[:-7],'node',True,False,ports,nets,mounts,'1',files])
            assert op=='exec'
            idx=int(next(s[0] for s in args if len(s)==64))-1
            s=names[idx]
            if 'sha256sum' in args:
                if s==failure and active[s]==staged:return 'incorrect-digest'
                return digest if active[s]==staged else api['APP']
            if 'stat' in args:return '42:'+str(idx)
            assert kw['data']==probe.encode()
            if s==names[-1]:return '{"reachable":true}'
            return json.dumps({'bound':True,'version':2 if active[s]==staged else 1,'images':active[s]==staged})
        def invoke(tool,*args,**kw):
            assert tool.endswith('docker-compose') and '--no-build' in args and '--no-deps' in args
            s=args[-1]
            switches.append(s)
            active[s]=tagged[api['ref'](s)]
        glob['docker']=fake_docker
        glob['invoke']=invoke
        try:
            api['install'](True,True)
            assert failure is None
            assert all(v==staged for v in active.values())
            for k,v in new.items():assert (path/k).read_bytes()==v
            api['rollback'](next(path.glob('.studio-backend-*')))
        except api['Stop']:
            assert failure and failure in switches
        assert active==original
        changed=list(names[:names.index(failure)+1] if failure else names)
        assert switches==changed+changed[::-1]
        assert not (path/'images.yaml').exists()
        for f in ('server.mjs','Dockerfile'):
            assert (path/f).read_bytes()==(program_root/f).read_bytes()
print('PASS simulated Docker activation, image pin, volume checks, manual rollback and three induced failures')
