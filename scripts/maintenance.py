#!/usr/bin/env python3
"""Operator-side release deployer, metrics collector, encrypted backup uploader and app log importer (GitHub commits, App Store Connect, Google Play). No credentials enter the image."""
import base64,datetime,fcntl,hashlib,json,os,pathlib,re,shutil,subprocess,tarfile,tempfile,time,urllib.error,urllib.parse,urllib.request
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
CHANGES_EVERY=600
CHANGES_BACKFILL=3*86400
CHANGES_OVERLAP=3*86400
HINT_FETCHES=200
def path_hints(files):
 """Reduce a commit's changed paths to platform hints; the panel combines them with the title and repository."""
 hints=set()
 for name in files:
  low=name.lower();parts=low.split('/');wrapped='/'+low
  if '/src/commonmain/' in wrapped or ('shared' in parts[:-1] and low.endswith(('.kt','.kts'))):hints.add('shared')
  elif '/src/androidmain/' in wrapped or {'androidapp','android'}&set(parts[:-1]) or '/src/main/' in wrapped or low.endswith('androidmanifest.xml'):hints.add('android')
  elif '/src/iosmain/' in wrapped or {'iosapp','ios'}&set(parts[:-1]):hints.add('ios')
  elif re.search(r'(^|/|[^A-Za-z])(Mac|macOS|AppKit)(?![a-z])',name) or 'macos' in parts[:-1]:hints.add('mac')
  elif low.endswith(('.swift','.xib','.storyboard','.plist','.xcstrings','.entitlements','.metal','.m','.h')) or '.xcodeproj/' in low:hints.add('apple')
  else:hints.add('other')
 return sorted(hints)
def changes(state,now=None):
 """Import default-branch commits of every repository linked to an app into its daily change log."""
 now=time.time() if now is None else now
 if now-state.get('changes_at',0)<CHANGES_EVERY:return
 cursors=state.setdefault('changes_since',{});failed=[]
 cache={sha:value for sha,value in state.get('commit_hints',{}).items() if value[0]>now-14*86400};state['commit_hints']=cache
 fetches=0
 for repo in json.loads(cli('--app-repos'))['repos']:
  if not re.fullmatch(r'[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}',repo):continue
  # Commits pushed late keep their original date, so look back past the previous run; the panel ignores known commits.
  since=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime(cursors[repo]-CHANGES_OVERLAP if repo in cursors else now-CHANGES_BACKFILL))
  try:
   out=gh('api','--paginate','repos/'+repo+'/commits?per_page=100&since='+since,'--jq','.[] | {sha, message: .commit.message, date: .commit.committer.date, parents: (.parents | length), author: (.author.login // .commit.author.name)}')
   commits=[json.loads(line) for line in out.splitlines() if line.strip()][:2000]
   for commit in commits:
    sha=commit.get('sha','')
    if sha not in cache and fetches<HINT_FETCHES and re.fullmatch(r'[a-f0-9]{40}',sha):
     fetches+=1
     try:cache[sha]=[now,path_hints(json.loads(gh('api','repos/'+repo+'/commits/'+sha,'--jq','[.files[].filename]')))]
     except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ValueError):pass
    commit['hints']=cache.get(sha,[0,[]])[1]
   cli('--changes-import',data=json.dumps({'repo':repo,'commits':commits}))
   cursors[repo]=now
  except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ValueError):failed.append(repo)
 state['changes_at']=now
 if failed:raise RuntimeError('Commit import failed for '+', '.join(failed))
RELEASES_EVERY=900
STORES=pathlib.Path.home()/'.config/smashy-control/stores.json'
APPLE={'IOS':'ios','MAC_OS':'mac'}
def epoch_ms(value):return int(datetime.datetime.fromisoformat(value.replace('Z','+00:00')).timestamp()*1000) if value else 0
def http_json(url,headers,data=None,method=None):
 request=urllib.request.Request(url,data=data,method=method,headers={'Accept':'application/json',**headers})
 with urllib.request.urlopen(request,timeout=30) as response:
  body=response.read();return json.loads(body) if body else {}
def store_release_dates(asc):
 """When the current App Store version went live, per platform, from the public lookup (App Store Connect has no release date)."""
 dates={}
 for query,platform in (('','ios'),('&entity=desktopSoftware','mac')):
  results=[]
  # Apps missing from the US storefront are looked up in other storefronts.
  for country in ('us','gb','ua','de'):
   try:results=json.loads(download('https://itunes.apple.com/lookup?id='+asc+query+'&country='+country)).get('results',[])
   except (urllib.error.URLError,ValueError,OSError):results=[]
   if any(str(r.get('trackId'))==asc for r in results):break
  for result in results:
   if str(result.get('trackId'))!=asc or not result.get('version') or not result.get('currentVersionReleaseDate'):continue
   kind='mac' if result.get('kind')=='mac-software' else platform
   dates.setdefault((kind,result['version']),epoch_ms(result['currentVersionReleaseDate']))
 return dates
def asc_releases(config,asc):
 """App Store versions (with their review state) and recent TestFlight builds of one App Store Connect app."""
 import jwt
 now=int(time.time())
 token=jwt.encode({'iss':config['issuer_id'],'iat':now,'exp':now+1200,'aud':'appstoreconnect-v1'},pathlib.Path(config['key_path']).expanduser().read_text(),algorithm='ES256',headers={'kid':config['key_id'],'typ':'JWT'})
 get=lambda path:http_json('https://api.appstoreconnect.apple.com'+path,{'Authorization':'Bearer '+token})
 items=[]
 for version in get('/v1/apps/'+asc+'/appStoreVersions?limit=50&fields[appStoreVersions]=platform,versionString,appStoreState,appVersionState,createdDate')['data']:
  a=version['attributes'];platform=APPLE.get(a.get('platform'))
  if platform:items.append({'key':'asv:'+version['id'],'platform':platform,'store':'app_store','track':'App Store','version':a.get('versionString') or '','build':'','status':a.get('appVersionState') or a.get('appStoreState') or 'UNKNOWN','at':epoch_ms(a.get('createdDate')),'url':'https://appstoreconnect.apple.com/apps/'+asc+'/distribution'})
 released=store_release_dates(asc)
 for item in items:
  if item['status'] in ('READY_FOR_DISTRIBUTION','READY_FOR_SALE') and (item['platform'],item['version']) in released:item['releasedAt']=released[(item['platform'],item['version'])]
 builds=get('/v1/builds?filter[app]='+asc+'&sort=-uploadedDate&limit=50&include=preReleaseVersion&fields[builds]=version,uploadedDate,processingState,expired,preReleaseVersion&fields[preReleaseVersions]=version,platform')
 versions={i['id']:i['attributes'] for i in builds.get('included',[]) if i.get('type')=='preReleaseVersions'}
 for build in builds['data']:
  a=build['attributes'];link=((build.get('relationships') or {}).get('preReleaseVersion') or {}).get('data') or {};pre=versions.get(link.get('id'),{});platform=APPLE.get(pre.get('platform'))
  if platform:items.append({'key':'build:'+build['id'],'platform':platform,'store':'testflight','track':'TestFlight','version':pre.get('version') or '','build':a.get('version') or '','status':'EXPIRED' if a.get('expired') else a.get('processingState') or 'UNKNOWN','at':epoch_ms(a.get('uploadedDate')),'url':'https://appstoreconnect.apple.com/apps/'+asc+'/testflight/'+('ios' if platform=='ios' else 'macos')})
 return items
def play_token(config):
 import jwt
 account=json.loads(pathlib.Path(config['service_account_path']).expanduser().read_text());now=int(time.time())
 assertion=jwt.encode({'iss':account['client_email'],'scope':'https://www.googleapis.com/auth/androidpublisher','aud':account['token_uri'],'iat':now,'exp':now+1200},account['private_key'],algorithm='RS256')
 return http_json(account['token_uri'],{'Content-Type':'application/x-www-form-urlencoded'},data=urllib.parse.urlencode({'grant_type':'urn:ietf:params:oauth:grant-type:jwt-bearer','assertion':assertion}).encode())['access_token']
def play_releases(token,package):
 """The current release on every Google Play track. A temporary read-only edit is opened and always discarded."""
 base='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+package;auth={'Authorization':'Bearer '+token}
 edit=http_json(base+'/edits',auth,data=b'',method='POST')
 try:tracks=http_json(base+'/edits/'+edit['id']+'/tracks',auth).get('tracks',[])
 finally:
  try:http_json(base+'/edits/'+edit['id'],auth,method='DELETE')
  except (urllib.error.URLError,ValueError):pass
 items=[]
 for track in tracks:
  for release in track.get('releases',[]):
   codes=[str(c) for c in release.get('versionCodes') or []];status=release.get('status') or 'unknown'
   if release.get('userFraction'):status+=' '+str(round(float(release['userFraction'])*100))+'%'
   items.append({'key':'play:'+track['track']+':'+('-'.join(codes) or release.get('name') or 'draft'),'platform':'android','store':'play','track':track['track'],'version':release.get('name') or '','build':','.join(codes),'status':status,'at':0,'url':'https://play.google.com/store/apps/details?id='+package if track['track']=='production' else ''})
 return items
def gh_search_commits(query):
 out=gh('api','-X','GET','search/commits','-f','q='+query,'-f','sort=committer-date','-f','order=asc','-f','per_page=100','--jq','.items[] | {date: .commit.committer.date, message: .commit.message}')
 return [json.loads(line) for line in out.splitlines() if line.strip()]
def bump_date(repos,version,code):
 """When an Android version was bumped in a linked repo: Google Play publishes no release dates, so this dates releases found on the first import."""
 if not version:return None
 v=re.escape(version);c=re.escape(code) if code else None
 named=re.compile(r'android[^\n]{0,60}?(?<![\d.])'+v+r'(?![\d.])',re.I)
 coded=re.compile(r'android[^\n]{0,80}?(?<![\d.])'+v+r'(?![\d.])[^\n]{0,30}?(\(|versioncode\s*|build\s*)'+c+r'\b',re.I) if c else None
 code_only=re.compile(r'android[^\n]{0,60}?versioncode\s*'+c+r'\b',re.I) if c else None
 best=None
 for repo in repos:
  if not re.fullmatch(r'[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}',repo):continue
  for query in ['repo:'+repo+' "'+version+'"']+(['repo:'+repo+' versionCode '+code] if c else []):
   for item in gh_search_commits(query):
    message=item.get('message','');score=3 if coded and coded.search(message) else 2 if named.search(message) else 1 if code_only and code_only.search(message) else 0
    if score and (best is None or score>best[0] or (score==best[0] and item['date']<best[1])):best=(score,item['date'])
 return epoch_ms(best[1]) if best else None
def date_play_releases(state,app,items,now):
 """Attach approximate dates to Play releases from their version-bump commits; results are cached, misses retried daily."""
 cache=state.setdefault('play_dates',{})
 for item in items:
  if item.get('store')!='play':continue
  key=app.get('playPackage','')+':'+item['key'];hit=cache.get(key)
  if hit is None or (hit[0] is None and now-hit[1]>86400):
   try:hit=[bump_date(app.get('repos') or [],item.get('version',''),(item.get('build') or '').split(',')[0]),now]
   except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ValueError):continue
   cache[key]=hit
  if hit[0]:item['approxAt']=hit[0]
def releases(state,now=None):
 """Record App Store Connect and Google Play release state for every app with store IDs."""
 now=time.time() if now is None else now
 if now-state.get('releases_at',0)<RELEASES_EVERY or not STORES.exists():return
 config=json.loads(STORES.read_text());failed=[];token=None
 for app in json.loads(cli('--app-stores'))['apps']:
  items=[]
  if app.get('ascId') and 'asc' in config and re.fullmatch(r'[0-9]{1,15}',app['ascId']):
   try:items+=asc_releases(config['asc'],app['ascId'])
   except (urllib.error.URLError,ValueError,KeyError,OSError):failed.append('App Store '+app['ascId'])
  if app.get('playPackage') and 'play' in config and re.fullmatch(r'[A-Za-z0-9_.]{1,150}',app['playPackage']):
   try:
    token=token or play_token(config['play']);play=play_releases(token,app['playPackage']);date_play_releases(state,app,play,now);items+=play
   except (urllib.error.URLError,ValueError,KeyError,OSError):failed.append('Google Play '+app['playPackage'])
  if items:cli('--releases-import',data=json.dumps({'app':app['id'],'releases':items}))
 state['releases_at']=now
 if failed:raise RuntimeError('Release import failed for '+', '.join(failed))
ICONS_EVERY=86400
def download(url,limit=1_000_000):
 request=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) SmashyControl/1.0'})
 with urllib.request.urlopen(request,timeout=30) as response:
  data=response.read(limit+1)
  if len(data)>limit:raise ValueError('Download too large')
  return data
def icon_url(app):
 """A small icon from the public App Store listing, or the Google Play listing's preview image."""
 if app.get('ascId') and re.fullmatch(r'[0-9]{1,15}',app['ascId']):
  for country in ('us','gb','ua'):
   results=json.loads(download('https://itunes.apple.com/lookup?id='+app['ascId']+'&country='+country)).get('results',[])
   if results and results[0].get('artworkUrl512'):return re.sub(r'/\d+x\d+bb\.\w+$','/160x160bb.jpg',results[0]['artworkUrl512'])
 if app.get('playPackage') and re.fullmatch(r'[A-Za-z0-9_.]{1,150}',app['playPackage']):
  page=download('https://play.google.com/store/apps/details?id='+app['playPackage']+'&hl=en',3_000_000).decode('utf-8','replace')
  found=re.search(r'<meta property="og:image" content="(https://play-lh\.googleusercontent\.com/[^"]+)"',page)
  if found:return re.sub(r'=[^/=]*$','',found.group(1))+'=s160'
 return None
def icons(state,now=None):
 """Refresh every app's icon once a day."""
 now=time.time() if now is None else now
 if now-state.get('icons_at',0)<ICONS_EVERY:return
 failed=[]
 for app in json.loads(cli('--app-stores'))['apps']:
  try:
   url=icon_url(app)
   if not url:continue
   data=download(url,150_000)
   kind='png' if data.startswith(b'\x89PNG') else 'jpeg' if data.startswith(b'\xff\xd8') else 'webp' if data[8:12]==b'WEBP' else None
   if not kind:raise ValueError('Not an image')
   cli('--app-icon',data=json.dumps({'app':app['id'],'icon':'data:image/'+kind+';base64,'+base64.b64encode(data).decode()}))
  except (urllib.error.URLError,ValueError,KeyError,OSError,subprocess.CalledProcessError):failed.append(str(app.get('id')))
 state['icons_at']=now
 if failed:raise RuntimeError('Icon refresh failed for apps '+', '.join(failed))
PURCHASES_EVERY=3600
RC_KEYS=pathlib.Path.home()/'.secrets/project-admin'
RC_CHARTS={'revenue':{'Revenue':'revenue','Transactions':'transactions'},'trials_new':{'New Trials':'trials'},'actives_new':{'Total Paid Subscriptions':'subscriptions'},'refund_rate':{'Refunded Transactions':'refunds'},'churn':{'Churned Actives':'expired'}}
def rc_get(key,path):return http_json('https://api.revenuecat.com/v2'+path,{'Authorization':'Bearer '+key})
def purchase_days(key,project,start,end):
 """Daily revenue, transactions, new paid subscriptions, trials and refunds from RevenueCat charts."""
 days={};currency='USD'
 for chart,measures in RC_CHARTS.items():
  data=rc_get(key,'/projects/'+project+'/charts/'+chart+'?resolution=day&start_date='+start+'&end_date='+end)
  currency=data.get('yaxis_currency') or currency
  names=[m.get('display_name') for m in data.get('measures',[])]
  for v in data.get('values',[]):
   if 'cohort' not in v or v.get('measure') is None or v['measure']>=len(names):continue
   field=measures.get(names[v['measure']])
   if not field:continue
   day=time.strftime('%Y-%m-%d',time.gmtime(int(v['cohort'])))
   entry=days.setdefault(day,{'day':day,'incomplete':False});entry[field]=max(0,float(v.get('value') or 0));entry['incomplete']=entry['incomplete'] or bool(v.get('incomplete'))
 return currency,sorted(days.values(),key=lambda d:d['day'])
def purchases(state,now=None):
 """Import daily purchase figures for every app with a RevenueCat key (~/.secrets/project-admin/revenuecat-<slug>.secret)."""
 now=time.time() if now is None else now
 if now-state.get('purchases_at',0)<PURCHASES_EVERY:return
 projects=state.setdefault('rc_projects',{});failed=[]
 for app in json.loads(cli('--app-stores'))['apps']:
  slug=app.get('slug','')
  if not re.fullmatch(r'[a-z0-9-]{1,80}',slug):continue
  path=RC_KEYS/('revenuecat-'+slug+'.secret')
  if not path.exists():continue
  try:
   key=path.read_text().strip()
   if slug not in projects:projects[slug]=rc_get(key,'/projects')['items'][0]['id']
   start=time.strftime('%Y-%m-%d',time.gmtime(now-(14 if state.get('purchases_at') else 60)*86400));end=time.strftime('%Y-%m-%d',time.gmtime(now))
   currency,days=purchase_days(key,projects[slug],start,end)
   # RevenueCat only reports the current "set to cancel" count; keep one snapshot per day so the panel can derive cancellations.
   status=rc_get(key,'/projects/'+projects[slug]+'/charts/subscription_status')
   names=[m.get('display_name') for m in status.get('measures',[])]
   cancel=next((v.get('value') for v in status.get('values',[]) if v.get('measure') is not None and v['measure']<len(names) and names[v['measure']]=='Active Subscriptions Set to Cancel'),None)
   if cancel is not None:
    today=time.strftime('%Y-%m-%d',time.gmtime(now));entry=next((d for d in days if d['day']==today),None)
    if entry is None:entry={'day':today,'incomplete':True};days.append(entry)
    entry['setToCancel']=int(cancel)
   if days:cli('--purchases-import',data=json.dumps({'app':app['id'],'currency':currency,'days':days}))
  except (urllib.error.URLError,ValueError,KeyError,IndexError,OSError,subprocess.CalledProcessError):failed.append(slug)
 state['purchases_at']=now
 if failed:raise RuntimeError('Purchase import failed for '+', '.join(failed))
def main():
 with (STATE/'lock').open('w') as lock:
  try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  except BlockingIOError:return
  state_path=STATE/'maintenance.json';state=json.loads(state_path.read_text()) if state_path.exists() else {}
  errors=[]
  for label,task in [('deployment',lambda:deploy(state)),('metrics',metrics),('backup-upload',backups),('commit-import',lambda:changes(state)),('release-import',lambda:releases(state)),('icons',lambda:icons(state)),('purchases',lambda:purchases(state))]:
   try:task()
   except Exception as error:errors.append(label+': '+type(error).__name__)
  temp=STATE/'state.tmp';temp.write_text(json.dumps(state));temp.replace(state_path)
  if errors:raise SystemExit('; '.join(errors)+' (credentials and upstream response bodies suppressed)')
  print('Release check, metrics collection, encrypted backup synchronization and app log import complete.')
if __name__=='__main__':main()
