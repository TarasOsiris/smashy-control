#!/usr/bin/env python3
"""Operator-side release deployer, metrics collector and encrypted backup uploader. No credentials enter the image."""
import fcntl,hashlib,json,os,pathlib,re,shutil,subprocess,tarfile,tempfile,time,urllib.request
ROOT=pathlib.Path(__file__).resolve().parent.parent
DEPLOY=json.loads((ROOT/'deployment.json').read_text())
REPO='TarasOsiris/smashy-control'
CONTAINER='project-admin-'+DEPLOY['service_uuid']
STATE=pathlib.Path.home()/'.local/state/smashy-control'
STATE.mkdir(mode=0o700,parents=True,exist_ok=True)
def run(args,**kwargs):return subprocess.run(args,check=True,capture_output=True,timeout=600,**kwargs).stdout
def gh(*args):return run(['gh',*args],text=True)
def api(path):return json.loads(gh('api','repos/'+REPO+'/'+path))
def coolify(action):
 token=(pathlib.Path.home()/'.secrets/app-stores/coolify-api-token.txt').read_text().strip()
 request=urllib.request.Request('http://localhost:8000/api/v1/services/'+DEPLOY['service_uuid']+'/'+action,method='POST',headers={'Authorization':'Bearer '+token,'Accept':'application/json'})
 with urllib.request.urlopen(request,timeout=60) as response:response.read()
def cli(*args,data=None):return run(['docker','exec',*(['-i'] if data is not None else []),CONTAINER,'/app/bin/project-admin',*args],input=data,text=True)
def healthy(image,timeout=120):
 deadline=time.monotonic()+timeout
 while time.monotonic()<deadline:
  try:
   d=json.loads(run(['docker','inspect',CONTAINER],text=True))[0]
   if d['Image']==image:
    run(['docker','exec',CONTAINER,'curl','--max-time','5','-fsS','http://127.0.0.1:8080/healthz'])
    check=json.loads(run(['curl','--max-time','10','-fsS',DEPLOY['url']+'/api/session'],text=True))
    if 'authenticated' in check:return True
  except Exception:pass
  time.sleep(2)
 return False
def record(commit,status,detail):
 try:cli('--release-result',data=json.dumps({'commit':commit,'status':status,'detail':detail}))
 except Exception:pass
def metrics():
 def cpu():
  n=list(map(int,pathlib.Path('/proc/stat').read_text().splitlines()[0].split()[1:]));return sum(n[:8]),n[3]+n[4]
 a=cpu();time.sleep(1);b=cpu();cpu_percent=100*(1-(b[1]-a[1])/max(1,b[0]-a[0]))
 mem={line.split(':')[0]:int(line.split()[1]) for line in pathlib.Path('/proc/meminfo').read_text().splitlines()}
 usage=shutil.disk_usage('/');value={'cpu':round(cpu_percent,2),'memory':round(100*(1-mem['MemAvailable']/mem['MemTotal']),2),'disk':round(100*usage.used/usage.total,2)}
 cli('--metric',data=json.dumps(value))
def deploy(state):
 head=api('commits/main')['sha'];tag='build-'+head
 if state.get('deployed')==head or state.get('blocked')==head:return
 releases=api('releases?per_page=100');release=next((r for r in releases if r['tag_name']==tag and not r['draft']),None)
 if not release:return
 with tempfile.TemporaryDirectory(dir=STATE) as directory:
  gh('release','download',tag,'--repo',REPO,'--dir',directory,'--pattern','image.*')
  directory=pathlib.Path(directory);archive=directory/'image.tar.gz'
  expected=(directory/'image.sha256').read_text().split()[0]
  with archive.open('rb') as stream:actual=hashlib.file_digest(stream,'sha256').hexdigest()
  if actual!=expected:raise RuntimeError('Release image checksum does not match')
  with tarfile.open(archive,'r:gz') as tar:
   manifest=json.load(tar.extractfile('manifest.json'))
   if len(manifest)!=1 or manifest[0].get('RepoTags')!=['project-admin:ci-'+head]:raise RuntimeError('Unexpected image tags in release')
  previous=run(['docker','image','inspect','project-admin:local','--format','{{.Id}}'],text=True).strip()
  run(['docker','load','-i',str(archive)])
  image=json.loads(run(['docker','image','inspect','project-admin:ci-'+head],text=True))[0]
  if (image['Config'].get('Labels') or {}).get('org.opencontainers.image.revision')!=head:raise RuntimeError('Image source revision does not match release')
  if api('commits/main')['sha']!=head:return
  run(['docker','tag',previous,'project-admin:previous'])
  run(['docker','tag',image['Id'],'project-admin:local'])
  try:
   coolify('restart');passed=healthy(image['Id'])
  except Exception:passed=False
  if passed:state['deployed']=head;record(head,'succeeded','Automatic release deployed; local and public health checks passed')
  else:
   run(['docker','tag',previous,'project-admin:local']);coolify('restart')
   recovered=healthy(previous);state['blocked']=head
   record(head,'failed','Release failed health verification; previous image '+('restored' if recovered else 'also needs operator attention'))
   if not recovered:raise RuntimeError('Deployment and automatic rollback failed')
def backups():
 value=json.loads(cli('--backup-list'));items=value['backups'];keep=int(value['keep'])
 if not items:return
 try:gh('release','view','encrypted-backups','--repo',REPO)
 except subprocess.CalledProcessError:gh('release','create','encrypted-backups','--repo',REPO,'--prerelease','--title','Encrypted database backups','--notes','AES-256-GCM snapshots. The recovery key is stored separately and is required to restore.')
 for item in items:
  if item['uploaded']:continue
  name=item['name']
  if not re.fullmatch(r'admin-\d+-[a-f0-9-]{36}\.sqlite\.aes',name):raise RuntimeError('Invalid backup filename')
  with tempfile.TemporaryDirectory(dir=STATE) as directory:
   target=pathlib.Path(directory)/name;run(['docker','cp',CONTAINER+':/data/backups/'+name,str(target)]);target.chmod(0o600)
   gh('release','upload','encrypted-backups',str(target),'--repo',REPO,'--clobber')
  cli('--backup-uploaded',name)
 release=api('releases/tags/encrypted-backups')
 owned=sorted([a for a in release['assets'] if re.fullmatch(r'admin-\d+-[a-f0-9-]{36}\.sqlite\.aes',a['name'])],key=lambda a:int(a['name'].split('-')[1]),reverse=True)
 for asset in owned[keep:]:gh('api','--method','DELETE','repos/'+REPO+'/releases/assets/'+str(asset['id']))
def main():
 with (STATE/'lock').open('w') as lock:
  try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  except BlockingIOError:return
  state_path=STATE/'maintenance.json';state=json.loads(state_path.read_text()) if state_path.exists() else {}
  errors=[]
  for label,task in [('deployment',lambda:deploy(state)),('metrics',metrics),('backup-upload',backups)]:
   try:task()
   except Exception as error:errors.append(label+': '+type(error).__name__)
  temp=STATE/'state.tmp';temp.write_text(json.dumps(state));temp.replace(state_path)
  if errors:raise SystemExit('; '.join(errors)+' (credentials and upstream response bodies suppressed)')
  print('Release check, metrics collection and encrypted backup synchronization complete.')
if __name__=='__main__':main()
