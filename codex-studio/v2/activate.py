"""Upgrade only the three existing Codex Studio containers, preserving their volumes."""
import argparse
from hashlib import sha256
import io
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tarfile
import time
from uuid import uuid4

HERE=Path(__file__).resolve().parent
PROJECT='codex-studio'
ROOT=Path('/volume1/docker/codex-studio')
HOST=ROOT.parent/'silverbullet'
DOCKER='/usr/local/bin/docker'
SERVICES=('jonas-private','clay-private','codex-router')
APP='f196c33ca5d56416dce5ed9357372342873128228178a8c14c9f85db9168d0ac'
ORIGINAL='fb8cd556d2335058956bc5649de4c30e1f9b36d280eabb3654d04c52f9064832'
BUILD='4189ec2846ba1efe6df46a5181dd8691ede44d1afb30c982a8df235a72193653'
APP_FILES={
    'compose.yaml':'8203ae7f303b4f85179f98034e3fcba9e7a1f7fc62ad3b1caf5eaa623613369c',
    'bridge.yaml':'a87297fad8803195aad2ef0b957bfb60736fea7a77733ffdfe0011344a6bf795',
    'test.mjs':'6823695ca721106cc5137bc624f405d47117064412415e8d29c763763fea7f95',
    '.dockerignore':'602df7466eda85960a5f2dc0c58dd148e5df39819a54cc2d9070f46640362aad'}
class Stop(RuntimeError):
    pass

def require(value,reason):
    if not value:
        raise Stop(reason)

def digest(data):
    return sha256(data).hexdigest()

def read(p,expected=None):
    require(p.is_file() and not p.is_symlink() and p.stat().st_nlink==1,'Unexpected file type: '+p.name)
    data=p.read_bytes()
    require(not expected or digest(data)==expected,'Unexpected version: '+p.name)
    return data

def invoke(binary,*args,data=None,timeout=120):
    try:
        result=subprocess.run(['/bin/sudo','-n',binary,*args],cwd=ROOT,input=data,
                              stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Stop('Timeout in '+Path(binary).name+' '+args[0])
    if result.returncode:
        code=' (local sudo authentication required)' if b'password is required' in result.stderr else ''
        raise Stop('Failed: '+Path(binary).name+' '+args[0]+code)
    return result.stdout.decode().strip()

def docker(*args,**kwargs):
    return invoke(DOCKER,*args,**kwargs)

def ref(service):
    return PROJECT+'-'+service+':latest'

def image(tag):
    return docker('image','inspect','--format','{{.Id}}',tag)

def collect(service):
    ids=docker('ps','-q','--no-trunc','--filter','label=com.docker.compose.project='+PROJECT,
               '--filter','label=com.docker.compose.service='+service).split()
    require(len(ids)==1 and re.fullmatch('[a-f0-9]{64}',ids[0]),'Expected one running container: '+service)
    cid=ids[0]
    labels='index .Config.Labels "com.docker.compose.'
    template='['+','.join('{{json ('+s+')}}' for s in [
        '.Image','.Config.Image','.Config.User','.HostConfig.ReadonlyRootfs','.HostConfig.Privileged',
        '.NetworkSettings.Ports','.NetworkSettings.Networks','.Mounts',
        labels+'container-number"',labels+'project.config_files"'])+']'
    row=json.loads(docker('inspect','--format',template,cid))
    iid,tag,user,ro,priv,ports,nets,mounts,num,configs=row
    require(tag in (ref(service),ref(service)[:-7]) and user in ('node','1000','1000:1000') and
            ro and not priv and num=='1' and nets,'Unexpected container profile: '+service)
    require(image(ref(service))==iid,'Image tag differs from active container: '+service)
    files=configs.split(',')
    require(files and all(x in [str(ROOT/n) for n in ('compose.yaml','bridge.yaml','images.yaml')] for x in files),
            'Unknown compose project files')
    require(len(set(files))==len(files) and files[0]!=str(ROOT/'images.yaml'),'Invalid compose selection')
    actual=docker('exec','--user','node',cid,'sha256sum','/server.mjs').split()[0]
    name=service.split('-')[0]
    data=None
    if service!='codex-router':
        require(not any((ports or {}).values()) and len(mounts)==1 and set(nets)=={PROJECT+'_'+name+'_net'},
                'Worker is not isolated: '+service)
        mount=mounts[0]
        require(mount['Type']=='volume' and mount.get('Name')==PROJECT+'_'+service and
                mount['Destination']=='/data' and mount['RW'],'Unexpected worker volume')
        data=docker('exec','--user','node',cid,'stat','-c','%d:%i','/data')
        require(re.fullmatch(r'\d+:\d+',data),'Volume identity check failed')
    else:
        require(not mounts and {PROJECT+'_jonas_net',PROJECT+'_clay_net'}<=set(nets),'Unexpected router mounts or networks')
        bindings={k:v for k,v in (ports or {}).items() if v}
        require(not bindings or bindings=={'8080/tcp':[{'HostIp':'127.0.0.1','HostPort':'18188'}]},
                'Unexpected external port')
    return dict(id=cid,image=iid,source=actual,files=files,volume=data,ports=ports,
                networks={k:[v['NetworkID'],v['IPAddress']] for k,v in nets.items()})

# The request stays on loopback. Read only the readiness flag and capability
# version. The secret stays inside the original worker process environment.
CHECK_JS=r"""
const role=process.env.ROLE
const assert=require('node:assert/strict')
const request=(url,opt={})=>fetch(url,{...opt,redirect:'manual',signal:AbortSignal.timeout(10000)})
;(async()=>{
  const result={}
  if(role==='worker'){
    const secret=process.env.SECRET
    assert(secret?.length>=40)
    assert(require('node:fs').statSync('/etc/ssl/certs/ca-certificates.crt').size>0)
    const reply=await request('http://127.0.0.1:8080/',{method:'POST',headers:{authorization:secret,'Content-Type':'application/json'},
      body:JSON.stringify({action:'status',base:'/fixture/',user:'local-check'})})
    assert.equal(reply.status,200)
    const data=await reply.json()
    assert.equal(typeof data.ready,'boolean')
    result.bound=data.ready
    result.version=data.version||1
    result.images=process.env.STUDIO_IMAGES==='1'
    for(const host of ['auth.openai.com','chatgpt.com']){
      const response=await request('https://'+host+'/')
      assert(response.status>=200&&response.status<500)
      await response.body?.cancel()
    }
  }else{
    assert.equal(role,'router')
    assert(process.env.JONAS_SECRET?.length>=40&&process.env.CLAY_SECRET?.length>=40)
    const routes=JSON.parse(process.env.ROUTES)
    assert.equal(routes.length,2)
    for(const route of routes){
      assert(['jonas-private','clay-private'].includes(route.host))
      assert.equal(route.base,'/'+route.host.split('-')[0]+'-notes/')
      const reply=await request('http://'+route.host+':8080/')
      assert.equal(reply.status,403)
      const response=await request(process.env.ORIGIN+route.base+'.accounts')
      assert([200,301,302,303,307,308,401,403].includes(response.status))
      await response.body?.cancel()
      const denied=await request('http://127.0.0.1:8080/'+route.base+'.codex-studio')
      assert.equal(denied.status,403)
    }
    result.reachable=true
  }
  console.log(JSON.stringify(result))
})().catch(()=>{process.exitCode=1})
"""

def readiness(cid):
    return json.loads(docker('exec','--user','node','-i',cid,'node','-',data=CHECK_JS.encode(),timeout=60))

def files():
    meta=runpy.run_path(str(HERE/'prepare.py'))
    meta['verify']()
    for name,sha in APP_FILES.items():
        read(ROOT/name,sha)
    require(not ROOT.is_symlink(),'Unexpected project path')
    return meta

def make_candidates():
    original=read(ROOT/'Dockerfile',BUILD)
    require(read(ROOT/'server.mjs',APP),'Missing program')
    new=original.replace(b'npm install -g @openai/codex &&',b'npm install -g @openai/codex@0.180.0 &&')
    require(original!=new and b'ca-certificates.crt' in new,'Build pin unavailable')
    return {'Dockerfile':new,'server.mjs':read(HERE/'server.mjs'),'images.yaml':read(HERE/'images.yaml')}

def build(candidate,run,hostnet):
    data={key:candidate[key] for key in ('server.mjs','Dockerfile')}
    data.update({n:read(ROOT/n,APP_FILES[n]) for n in ['.dockerignore','test.mjs']})
    blob=io.BytesIO()
    with tarfile.open(mode='w',fileobj=blob) as tar:
        for name,body in data.items():
            info=tarfile.TarInfo(name)
            info.mode=0o644
            info.size=len(body)
            tar.addfile(info,io.BytesIO(body))
    tag='codex-studio-local:verified-'+run
    print('Building isolated Docker image. Existing services stay online.',flush=True)
    docker('build','--network='+('host' if hostnet else 'default'),'-t',tag,'-',data=blob.getvalue(),timeout=900)
    iid=image(tag)
    args=['run','--rm','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
          '--tmpfs','/tmp:rw,nosuid,nodev,noexec,size=32m','--user=node']
    require(docker(*args,iid,'codex','--version')=='codex-cli 0.180.0','Wrong CLI version')
    script="import('/server.mjs').then(m=>{if(process.getuid()===0||typeof m.runtime!=='function')process.exit(1)})"
    docker(*args,iid,'node','-e',script)
    require(docker(*args,iid,'sha256sum','/server.mjs').split()[0]==digest(candidate['server.mjs']),'Unexpected build')
    return iid

def write_file(p,body,mode):
    with p.open('xb') as stream:
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())
    p.chmod(mode)
    require(read(p)==body,'Copy failed')

def replace(p,body,stage):
    tmp=stage/uuid4().hex
    write_file(tmp,body,0o644)
    os.replace(tmp,p)
    require(read(p)==body,'Replace failed')

def switch(service,saved,iid,enable_images):
    require(service in SERVICES and re.fullmatch(r'sha256:[0-9a-f]{64}',iid),'Invalid image or service')
    args=['-p',PROJECT]
    for path in saved['files']:
        require(path in [str(ROOT/'compose.yaml'),str(ROOT/'bridge.yaml')],'Invalid compose path')
        args+=['-f',path]
    if enable_images:
        args+=['-f',str(ROOT/'images.yaml')]
    docker('tag',iid,ref(service))
    invoke(DOCKER+'-compose',*args,'up','-d','--no-build','--no-deps','--force-recreate',service,timeout=240)

def validate(service,saved,iid,source,images=False):
    current=collect(service)
    require(current['image']==iid and current['source']==source and current['volume']==saved['volume']
            and current['ports']==saved['ports'] and current['networks']==saved['networks'],
            'Image, volume, network or port changed: '+service)
    for attempt in range(5):
        try:
            health=readiness(current['id'])
            break
        except Stop:
            if attempt==4:
                raise
            time.sleep(1)
    if service!='codex-router':
        require(health['bound']==saved['health']['bound'],'Account state changed: '+service)
        require(health['version']==(1 if source==saved['source'] else 2) and health['images']==images,'Wrong service version')
    print('Verified',service,'image',iid[7:19],'storage, network and status OK',flush=True)

def rollback(stage):
    require(stage.parent==ROOT and re.fullmatch(r'\.studio-backend-[a-f0-9]{32}',stage.name)
            and not stage.is_symlink() and stage.stat().st_uid==os.geteuid()
            and stage.stat().st_mode&0o777==0o700,'Invalid rollback location')
    state=json.loads(read(stage/'rollback.json'))
    original=state['original']
    require(set(original)==set(SERVICES),'Missing rollback records')
    read(stage/'server.mjs',APP)
    read(stage/'Dockerfile',BUILD)
    require(state['outputs']['server.mjs']==digest(read(HERE/'server.mjs')),'Wrong rollback release')
    pending=[s for s in SERVICES if (stage/('changing-'+s)).is_file()]
    for service in pending:
        saved=original[service]
        require(image(PROJECT+'-'+service+':pre-'+state['run'])==saved['image'],'Rollback tag mismatch')
        require(image(ref(service)) in (saved['image'],state['image']),'An image was replaced after this install')
    for name,before in [('Dockerfile',BUILD),('server.mjs',APP)]:
        require(digest(read(ROOT/name)) in (before,state['outputs'][name]),'Project files changed')
    override=ROOT/'images.yaml'
    if override.exists():read(override,state['outputs']['images.yaml'])
    for service in reversed(pending):
        saved=original[service]
        switch(service,saved,saved['image'],False)
        validate(service,saved,saved['image'],saved['source'])
        (stage/('changing-'+service)).rename(stage/('restored-'+service))
    for name in ('Dockerfile','server.mjs'):
        if read(ROOT/name)!=read(stage/name):replace(ROOT/name,read(stage/name),stage)
    if override.exists():override.rename(stage/'images.yaml')
    print('Original programs and Docker images restored. Volumes preserved.')

def install(hostnet,images):
    candidate=make_candidates()
    require(not os.path.lexists(ROOT/'images.yaml'),'Existing override: refusing to replace')
    run=uuid4().hex
    original={}
    for service in SERVICES:
        instance=collect(service)
        require(instance['source'] in (APP,ORIGINAL),'Unreviewed running program: '+service)
        require(str(ROOT/'images.yaml') not in instance['files'],'Already configured images override')
        instance['health']=readiness(instance['id'])
        original[service]=instance
        print('Preflight OK',service,'image',instance['image'][7:19],flush=True)
    iid=build(candidate,run,hostnet)
    # The prior build can outlive DSM's sudo credential cache.
    authenticate()
    stage=ROOT/('.studio-backend-'+run)
    stage.mkdir(mode=0o700)
    stage.chmod(0o700)
    require(stage.stat().st_mode&0o777==0o700,'Private rollback directory required')
    for service,saved in original.items():
        require(collect(service)['id']==saved['id'],'Container changed during build')
        docker('tag',saved['image'],PROJECT+'-'+service+':pre-'+run)
    for name,sha in [('server.mjs',APP),('Dockerfile',BUILD)]:
        write_file(stage/name,read(ROOT/name,sha),0o600)
    state={'original':original,'run':run,'image':iid,'outputs':{k:digest(v) for k,v in candidate.items()}}
    write_file(stage/'rollback.json',json.dumps(state).encode(),0o600)
    print('Backend rollback location',stage,flush=True)
    try:
        if images:replace(ROOT/'images.yaml',candidate['images.yaml'],stage)
        for service in SERVICES:
            write_file(stage/('changing-'+service),b'pending',0o600)
            switch(service,original[service],iid,images)
            validate(service,original[service],iid,digest(candidate['server.mjs']),images)
        for name in ('server.mjs','Dockerfile'):replace(ROOT/name,candidate[name],stage)
        write_file(stage/'complete',b'OK',0o600)
    except BaseException:
        print('Verification failed. Restoring only the affected Codex containers.',flush=True)
        rollback(stage)
        raise
    print('Studio 2.0 activated. Reload each Space.')

def authenticate():
    if sys.stdin.isatty():
        require(subprocess.run(['/bin/sudo','-v']).returncode==0,'sudo authentication required')
    else:
        require(subprocess.run(['/bin/sudo','-n','-v'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0,
                'Run from an interactive NAS terminal for local sudo authentication')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['check','install','rollback'],nargs='?',default='check')
    parser.add_argument('--build-host',action='store_true')
    parser.add_argument('--images',action='store_true')
    parser.add_argument('--backup',type=Path)
    args=parser.parse_args()
    os.umask(0o077)
    require(os.geteuid()!=0,'Run as the normal project owner')
    files()
    if args.action=='check':
        make_candidates()
        print('Build inputs and package verified. No Docker changes.')
        return
    if args.action=='rollback':require(args.backup,'Specify the original backend backup path')
    authenticate()
    if args.action=='install':install(args.build_host,args.images)
    else:rollback(args.backup)

if __name__=='__main__':
    try:
        main()
    except Exception as e:
        print('Stopped:',str(e) if isinstance(e,Stop) else type(e).__name__,file=sys.stderr)
        sys.exit(1)
