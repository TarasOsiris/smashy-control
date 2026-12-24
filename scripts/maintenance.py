#!/usr/bin/env python3
"""Operator-side release deployer, metrics collector, encrypted backup uploader and app log importer (GitHub commits, App Store Connect, Google Play, Sparkle appcasts, RevenueCat, PostHog, Sentry, store reviews and ratings, Apple Ads, Google Analytics, Pumf.it ASO reports) and website uptime checker. No credentials enter the image."""
import base64,concurrent.futures,datetime,fcntl,hashlib,http.client,itertools,json,os,pathlib,re,shutil,socket,ssl,subprocess,sys,tarfile,tempfile,threading,time,urllib.error,urllib.parse,urllib.request
ROOT=pathlib.Path(__file__).resolve().parent.parent
DEPLOYMENT_FILE=ROOT/'deployment.json'
DEPLOY=json.loads(DEPLOYMENT_FILE.read_text()) if DEPLOYMENT_FILE.is_file() else {}
REPO=DEPLOY.get('source_repo','TarasOsiris/smashy-control')
CONTAINER='project-admin-'+DEPLOY.get('service_uuid','')
STATE=pathlib.Path.home()/'.local/state/smashy-control'
STATE.mkdir(mode=0o700,parents=True,exist_ok=True)
def run(args,timeout=600,**kwargs):return subprocess.run(args,check=True,capture_output=True,timeout=timeout,**kwargs).stdout
def gh(*args):return run(['gh',*args],text=True)
def api(path):return json.loads(gh('api','repos/'+REPO+'/'+path))
COOLIFY_API='http://localhost:8000/api/v1'
def coolify_token():return (pathlib.Path.home()/'.secrets/app-stores/coolify-api-token.txt').read_text().strip()
def coolify(action):
 request=urllib.request.Request(COOLIFY_API+'/services/'+DEPLOY['service_uuid']+'/'+action,method='POST',headers={'Authorization':'Bearer '+coolify_token(),'Accept':'application/json'})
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
UPTIME_TIMEOUT=10
def coolify_get(path):return http_json(COOLIFY_API+path,{'Authorization':'Bearer '+coolify_token()},timeout=60)
def public_urls():
 """The first public https URL of every Coolify resource that has one (an fqdn may list several, comma-separated; a service's are on its applications). Resources Coolify reports stopped are left to the panel's runtime monitoring."""
 services={s.get('uuid'):s for s in coolify_get('/services')};found=[]
 for r in coolify_get('/resources'):
  uuid=str(r.get('uuid') or '')
  if not re.fullmatch(r'[a-zA-Z0-9]{1,64}',uuid) or str(r.get('status') or '').startswith(('exited','stopped')):continue
  fqdns=[r.get('fqdn') or '']+[a.get('fqdn') or '' for a in (services.get(uuid) or {}).get('applications') or []]
  url=next((u.strip() for f in fqdns for u in str(f).split(',') if u.strip().startswith('https://') and len(u.strip())<=300),None)
  if url:found.append({'uuid':uuid,'name':str(r.get('name') or '')[:100],'url':url})
 return found
def certificate_expiry(host,port):
 """When a server's certificate expires, read without trusting it: used when verification fails, to tell an expired certificate from another problem."""
 from cryptography import x509
 context=ssl.create_default_context();context.check_hostname=False;context.verify_mode=ssl.CERT_NONE
 with socket.create_connection((host,port),timeout=UPTIME_TIMEOUT) as raw,context.wrap_socket(raw,server_hostname=host) as tls:cert=x509.load_der_x509_certificate(tls.getpeercert(binary_form=True))
 return (getattr(cert,'not_valid_after_utc',None) or cert.not_valid_after.replace(tzinfo=datetime.timezone.utc)).timestamp()
def days_left(expires,now):return max(-3650,min(3650,int((expires-now)//86400)))
def check_url(url,now=None):
 """GET one public URL with a 10-second timeout: whether it answered below HTTP 400 (a redirect counts as up), the status, the response time in ms (headers and up to 1 MB of body), the days until its TLS certificate expires and why it failed."""
 now=time.time() if now is None else now
 parts=urllib.parse.urlsplit(url);host=parts.hostname or '';port=parts.port or 443
 result={'at':int(now*1000),'ok':False,'status':0,'ms':0,'certDays':None,'error':''}
 started=time.monotonic();connection=http.client.HTTPSConnection(host,port,timeout=UPTIME_TIMEOUT,context=ssl.create_default_context())
 try:
  connection.request('GET',(parts.path or '/')+('?'+parts.query if parts.query else ''),headers={'User-Agent':'SmashyControl-Uptime/1.0','Accept':'*/*'})
  expires=(connection.sock.getpeercert() or {}).get('notAfter')
  if expires:result['certDays']=days_left(ssl.cert_time_to_seconds(expires),now)
  response=connection.getresponse();size=0
  while size<1_000_000:
   chunk=response.read(65536)
   if not chunk:break
   size+=len(chunk)
   if time.monotonic()-started>UPTIME_TIMEOUT:raise TimeoutError('slow body')
  result.update(ok=response.status<400,status=response.status)
  if response.status>=400:result['error']='HTTP '+str(response.status)
 except ssl.SSLCertVerificationError as error:
  result['error']='Certificate: '+str(error.verify_message or 'not trusted')
  try:result['certDays']=days_left(certificate_expiry(host,port),now)
  except (OSError,ValueError,ImportError):pass
 except TimeoutError:result['error']='No answer within '+str(UPTIME_TIMEOUT)+' s'
 except ssl.SSLError as error:result['error']='TLS: '+str(error.reason or type(error).__name__)
 except socket.gaierror:result['error']='DNS lookup failed'
 except ConnectionRefusedError:result['error']='Connection refused'
 except (OSError,http.client.HTTPException) as error:result['error']=(type(error).__name__+': '+str(error)).strip(': ')
 finally:connection.close()
 result['ms']=round((time.monotonic()-started)*1000);result['error']=result['error'][:200]
 return result
def uptime(now=None):
 """Check every public Coolify URL on each run (every two minutes), eight at a time, and hand the results to the panel, which keeps them seven days and opens incidents."""
 now=time.time() if now is None else now
 resources=public_urls()
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:checks=list(pool.map(lambda r:{**r,**check_url(r['url'],now)},resources))
 if checks:cli('--uptime-import',data=json.dumps({'checks':checks}))
def source(head,directory):
 """Trusted main at `head`, as GitHub serves it (never a local checkout someone may have edited), unpacked in `directory`."""
 archive=directory/'source.tar.gz'
 with archive.open('wb') as out:subprocess.run(['gh','api','repos/'+REPO+'/tarball/'+head],stdout=out,check=True,timeout=600)
 with tarfile.open(archive,'r:gz') as tar:tar.extractall(directory/'source',filter='data')
 return next((directory/'source').iterdir())
def deploy(state):
 head=api('commits/main')['sha']
 if state.get('deployed')==head or state.get('blocked')==head:return
 with tempfile.TemporaryDirectory(dir=STATE) as directory:
  # The image build runs the UI and Ktor tests; a revision that fails them is never retried.
  try:run(['docker','build','--build-arg','GIT_COMMIT='+head,'-t','project-admin:ci-'+head,str(source(head,pathlib.Path(directory)))],timeout=1500)
  except subprocess.CalledProcessError as error:
   state['blocked']=head;tail=(error.stderr or b'').decode(errors='replace').strip().splitlines()[-3:]
   print('Build of '+head[:12]+' failed: '+' | '.join(tail),file=sys.stderr,flush=True)
   record(head,'failed','Build or tests failed on the host; the running version was kept');return
  image=json.loads(run(['docker','image','inspect','project-admin:ci-'+head],text=True))[0]
  if (image['Config'].get('Labels') or {}).get('org.opencontainers.image.revision')!=head:raise RuntimeError('Image source revision does not match main')
  if api('commits/main')['sha']!=head:return
  previous=run(['docker','image','inspect','project-admin:local','--format','{{.Id}}'],text=True).strip()
  run(['docker','tag',previous,'project-admin:previous'])
  run(['docker','tag',image['Id'],'project-admin:local'])
  try:
   coolify('restart');passed=healthy(image['Id'])
  except Exception:passed=False
  if passed:state['deployed']=head;record(head,'succeeded','Built on the host from main; local and public health checks passed')
  else:
   run(['docker','tag',previous,'project-admin:local']);coolify('restart')
   recovered=healthy(previous);state['blocked']=head
   record(head,'failed','Release failed health verification; previous image '+('restored' if recovered else 'also needs operator attention'))
   if not recovered:raise RuntimeError('Deployment and automatic rollback failed')
def backups():
 backup_repo=DEPLOY.get('backup_repo')
 if not backup_repo:return
 if backup_repo.lower()==REPO.lower() or gh('repo','view',backup_repo,'--json','visibility','--jq','.visibility').strip()!='PRIVATE':
  raise RuntimeError('Backups require a separate private GitHub repository')
 value=json.loads(cli('--backup-list'));items=value['backups'];keep=int(value['keep'])
 if not items:return
 try:gh('release','view','encrypted-backups','--repo',backup_repo)
 except subprocess.CalledProcessError:gh('release','create','encrypted-backups','--repo',backup_repo,'--prerelease','--title','Encrypted database backups','--notes','AES-256-GCM snapshots. The recovery key is stored separately and is required to restore.')
 for item in items:
  if item['uploaded']:continue
  name=item['name']
  if not re.fullmatch(r'admin-\d+-[a-f0-9-]{36}\.sqlite\.aes',name):raise RuntimeError('Invalid backup filename')
  with tempfile.TemporaryDirectory(dir=STATE) as directory:
   target=pathlib.Path(directory)/name;run(['docker','cp',CONTAINER+':/data/backups/'+name,str(target)]);target.chmod(0o600)
   gh('release','upload','encrypted-backups',str(target),'--repo',backup_repo,'--clobber')
  cli('--backup-uploaded',name)
 release=json.loads(gh('api','repos/'+backup_repo+'/releases/tags/encrypted-backups'))
 owned=sorted([a for a in release['assets'] if re.fullmatch(r'admin-\d+-[a-f0-9-]{36}\.sqlite\.aes',a['name'])],key=lambda a:int(a['name'].split('-')[1]),reverse=True)
 for asset in owned[keep:]:gh('api','--method','DELETE','repos/'+backup_repo+'/releases/assets/'+str(asset['id']))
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
def changes(state,now=None,container_cli=None):
 """Import default-branch commits of every repository linked to an app into its daily change log."""
 container_cli=container_cli or cli
 now=time.time() if now is None else now
 if now-state.get('changes_at',0)<CHANGES_EVERY:return
 cursors=state.setdefault('changes_since',{});failed=[]
 cache={sha:value for sha,value in state.get('commit_hints',{}).items() if value[0]>now-14*86400};state['commit_hints']=cache
 fetches=0
 for repo in json.loads(container_cli('--app-repos'))['repos']:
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
   container_cli('--changes-import',data=json.dumps({'repo':repo,'commits':commits}))
   cursors[repo]=now
  except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ValueError):failed.append(repo)
 state['changes_at']=now
 if failed:raise RuntimeError('Commit import failed for '+', '.join(failed))
RELEASES_EVERY=900
STORES=pathlib.Path.home()/'.config/smashy-control/stores.json'
APPLE={'IOS':'ios','MAC_OS':'mac'}
def epoch_ms(value):return int(datetime.datetime.fromisoformat(value.replace('Z','+00:00')).timestamp()*1000) if value else 0
def http_json(url,headers,data=None,method=None,timeout=30):
 request=urllib.request.Request(url,data=data,method=method,headers={'Accept':'application/json',**headers})
 with urllib.request.urlopen(request,timeout=timeout) as response:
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
def asc_token(config):
 """A 20-minute App Store Connect API token signed with the team key (ES256)."""
 import jwt
 now=int(time.time())
 return jwt.encode({'iss':config['issuer_id'],'iat':now,'exp':now+1200,'aud':'appstoreconnect-v1'},pathlib.Path(config['key_path']).expanduser().read_text(),algorithm='ES256',headers={'kid':config['key_id'],'typ':'JWT'})
WHATS_NEW_STATES={'PREPARE_FOR_SUBMISSION','READY_FOR_REVIEW','WAITING_FOR_EXPORT_COMPLIANCE','WAITING_FOR_REVIEW','IN_REVIEW','DEVELOPER_REJECTED','REJECTED','METADATA_REJECTED','INVALID_BINARY','PENDING_DEVELOPER_RELEASE','PENDING_APPLE_RELEASE','ACCEPTED','PROCESSING_FOR_DISTRIBUTION'}
def pick_notes(notes):
 """Release notes by language: US English, then any English, then the first written."""
 for pick in [notes.get('en-US')]+[v for k,v in notes.items() if k.startswith('en')]+list(notes.values()):
  if pick:return pick[:4000]
 return ''
def whats_new(localizations):
 """A version's App Store "What's New"."""
 return pick_notes({(l.get('attributes') or {}).get('locale') or '':((l.get('attributes') or {}).get('whatsNew') or '').strip() for l in localizations})
def play_notes(release):
 """A Play release's notes."""
 return pick_notes({n.get('language') or '':(n.get('text') or '').strip() for n in release.get('releaseNotes') or []})
def asc_releases(config,asc):
 """App Store versions (with their review state) and recent TestFlight builds of one App Store Connect app."""
 token=asc_token(config)
 get=lambda path:http_json('https://api.appstoreconnect.apple.com'+path,{'Authorization':'Bearer '+token})
 items=[]
 for version in get('/v1/apps/'+asc+'/appStoreVersions?limit=50&fields[appStoreVersions]=platform,versionString,appStoreState,appVersionState,createdDate')['data']:
  a=version['attributes'];platform=APPLE.get(a.get('platform'))
  if platform:items.append({'key':'asv:'+version['id'],'platform':platform,'store':'app_store','track':'App Store','version':a.get('versionString') or '','build':'','status':a.get('appVersionState') or a.get('appStoreState') or 'UNKNOWN','at':epoch_ms(a.get('createdDate')),'url':'https://appstoreconnect.apple.com/apps/'+asc+'/distribution'})
 # "What's New" is read only for versions still on their way (one request each): live ones keep the notes read before.
 for version in items:
  if version['status'] in WHATS_NEW_STATES:
   try:version['notes']=whats_new(get('/v1/appStoreVersions/'+version['key'][4:]+'/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,whatsNew&limit=50').get('data',[]))
   except (urllib.error.URLError,ValueError,KeyError):pass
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
   items.append({'key':'play:'+track['track']+':'+('-'.join(codes) or release.get('name') or 'draft'),'platform':'android','store':'play','track':track['track'],'version':release.get('name') or '','build':','.join(codes),'status':status,'at':0,'url':'https://play.google.com/store/apps/details?id='+package if track['track']=='production' else '','notes':play_notes(release)})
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
SPARKLE='{http://www.andymatuschak.org/xml-namespaces/sparkle}'
def release_notes(markup):
 """Plain-text release notes from an appcast's HTML description: one line per list item or paragraph."""
 import html
 text=re.sub(r'(?is)<(script|style)\b.*?</\1>','',markup or '')
 text=re.sub(r'(?i)<li[^>]*>','\n• ',text);text=re.sub(r'(?i)<(br|/p|/li|/h\d|/div)[^>]*>','\n',text)
 text=html.unescape(re.sub(r'<[^>]+>','',text))
 return '\n'.join(line.strip() for line in text.splitlines() if line.strip())[:4000]
def appcast_releases(url):
 """Direct-download Mac releases from a Sparkle appcast, with their publish dates and release notes."""
 import email.utils,xml.etree.ElementTree as ET
 root=ET.fromstring(download(url,5_000_000))
 items=[]
 for item in root.iter('item'):
  enclosure=item.find('enclosure');attr=enclosure.attrib if enclosure is not None else {}
  version=(item.findtext(SPARKLE+'shortVersionString') or attr.get(SPARKLE+'shortVersionString') or item.findtext('title') or '').strip()[:60]
  build=(item.findtext(SPARKLE+'version') or attr.get(SPARKLE+'version') or '').strip()[:60]
  if not version and not build:continue
  try:at=int(email.utils.parsedate_to_datetime(item.findtext('pubDate') or '').timestamp()*1000)
  except (TypeError,ValueError):at=0
  channel=(item.findtext(SPARKLE+'channel') or '').strip()[:40]
  link=next((l.strip() for l in (item.findtext(SPARKLE+'fullReleaseNotesLink'),item.findtext(SPARKLE+'releaseNotesLink'),attr.get('url')) if l and l.strip().startswith('https://')),'')
  items.append({'key':'direct:'+re.sub(r'[^A-Za-z0-9._-]','',build or version)[:80],'platform':'mac','store':'direct','track':channel,'version':version,'build':build,'status':'beta' if channel else 'published','at':at,'url':link,'notes':release_notes(item.findtext('description') or '')})
 return items
def releases(state,now=None,container_cli=None):
 """Record App Store Connect, Google Play and appcast release state for every app with store IDs."""
 container_cli=container_cli or cli
 now=time.time() if now is None else now
 if now-state.get('releases_at',0)<RELEASES_EVERY:return
 config=json.loads(STORES.read_text()) if STORES.exists() else {};failed=[];token=None
 for app in json.loads(container_cli('--app-stores'))['apps']:
  items=[]
  if (app.get('appcast') or '').startswith('https://'):
   try:items+=appcast_releases(app['appcast'])
   except (urllib.error.URLError,ValueError,OSError,SyntaxError):failed.append('appcast of '+str(app.get('slug')))
  if app.get('ascId') and 'asc' in config and re.fullmatch(r'[0-9]{1,15}',app['ascId']):
   try:items+=asc_releases(config['asc'],app['ascId'])
   except (urllib.error.URLError,ValueError,KeyError,OSError):failed.append('App Store '+app['ascId'])
  if app.get('playPackage') and 'play' in config and re.fullmatch(r'[A-Za-z0-9_.]{1,150}',app['playPackage']):
   try:
    token=token or play_token(config['play']);play=play_releases(token,app['playPackage']);date_play_releases(state,app,play,now);items+=play
   except (urllib.error.URLError,ValueError,KeyError,OSError):failed.append('Google Play '+app['playPackage'])
  if items:container_cli('--releases-import',data=json.dumps({'app':app['id'],'releases':items}))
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
def icons(state,now=None,container_cli=None):
 """Refresh every app's icon once a day."""
 container_cli=container_cli or cli
 now=time.time() if now is None else now
 if now-state.get('icons_at',0)<ICONS_EVERY:return
 failed=[]
 for app in json.loads(container_cli('--app-stores'))['apps']:
  try:
   url=icon_url(app)
   if not url:continue
   data=download(url,150_000)
   kind='png' if data.startswith(b'\x89PNG') else 'jpeg' if data.startswith(b'\xff\xd8') else 'webp' if data[8:12]==b'WEBP' else None
   if not kind:raise ValueError('Not an image')
   container_cli('--app-icon',data=json.dumps({'app':app['id'],'icon':'data:image/'+kind+';base64,'+base64.b64encode(data).decode()}))
  except (urllib.error.URLError,ValueError,KeyError,OSError,subprocess.CalledProcessError):failed.append(str(app.get('id')))
 state['icons_at']=now
 if failed:raise RuntimeError('Icon refresh failed for apps '+', '.join(failed))
REVIEWS_EVERY=3*3600
# Ratings are per storefront; these are where the apps' ratings and reviews come from.
RATING_STOREFRONTS=('us','ua','gb','de')
REVIEW_PAGES=5
def asc_reviews(config,asc):
 """An App Store app's customer reviews, newest first (up to 1000): stars, title, text, territory and whether a developer response exists. The reviewer's nickname stays out; version-specific review lists supply platform and version."""
 token=asc_token(config);url='https://api.appstoreconnect.apple.com/v1/apps/'+asc+'/customerReviews?sort=-createdDate&limit=200&include=response';items=[]
 for _ in range(REVIEW_PAGES):
  data=http_json(url,{'Authorization':'Bearer '+token})
  for r in data.get('data',[]):
   a=r.get('attributes') or {};answer=((r.get('relationships') or {}).get('response') or {}).get('data')
   items.append({'store':'app_store','id':str(r.get('id') or ''),'at':epoch_ms(a.get('createdDate')),'rating':int(a.get('rating') or 0),'title':(a.get('title') or '')[:300],'body':(a.get('body') or '')[:6000],
                 'territory':(a.get('territory') or '')[:3],'language':'','version':'','responded':bool(answer)})
  url=(data.get('links') or {}).get('next') or ''
  if not url.startswith('https://api.appstoreconnect.apple.com/'):break
 if items:
  try:asc_review_details(token,asc,items)
  except (urllib.error.URLError,ValueError,KeyError,TypeError,OSError) as error:
   print('App Store review details unavailable for '+asc+': '+str(error),file=sys.stderr)
 return items
def asc_review_details(token,asc,items):
 """Enrich recent reviews without losing the base import when version lookup fails."""
 # Match review IDs against Apple's version-specific lists; never infer platform from the review text.
 pending={r['id']:r for r in items}
 headers={'Authorization':'Bearer '+token}
 versions_url='https://api.appstoreconnect.apple.com/v1/apps/'+asc+'/appStoreVersions?limit=200&fields[appStoreVersions]=platform,versionString'
 for _ in range(REVIEW_PAGES):
  if not pending:break
  versions=http_json(versions_url,headers)
  for v in versions.get('data',[]):
   a=v.get('attributes') or {};platform={'IOS':'ios','MAC_OS':'mac','TV_OS':'tvos','VISION_OS':'visionos'}.get(a.get('platform'))
   if not platform or not v.get('id'):continue
   url='https://api.appstoreconnect.apple.com/v1/appStoreVersions/'+urllib.parse.quote(str(v['id']),safe='')+'/customerReviews?limit=200&sort=-createdDate'
   for _ in range(REVIEW_PAGES):
    if not pending:break
    data=http_json(url,headers)
    for r in data.get('data',[]):
     match=pending.pop(str(r.get('id') or ''),None)
     if match is not None:match.update(platform=platform,version=(a.get('versionString') or '')[:60])
    url=(data.get('links') or {}).get('next') or ''
    if not url.startswith('https://api.appstoreconnect.apple.com/'):break
  versions_url=(versions.get('links') or {}).get('next') or ''
  if not versions_url.startswith('https://api.appstoreconnect.apple.com/'):break
def play_reviews(token,package):
 """Google Play reviews with text from the last week, which is all the API lists: stars, text, app version, language and whether a developer reply exists. The author's name stays out."""
 base='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+package+'/reviews?maxResults=100';items=[];page=''
 for _ in range(REVIEW_PAGES):
  data=http_json(base+('&token='+urllib.parse.quote(page,safe='') if page else ''),{'Authorization':'Bearer '+token})
  for r in data.get('reviews',[]):
   comments=r.get('comments') or [];user=next((c['userComment'] for c in comments if c.get('userComment')),None)
   if not user or not r.get('reviewId'):continue
   items.append({'store':'play','id':str(r['reviewId']),'at':int((user.get('lastModified') or {}).get('seconds') or 0)*1000,'rating':int(user.get('starRating') or 0),'title':'','body':(user.get('text') or '').strip()[:6000],
                 'platform':'android','territory':'','language':(user.get('reviewerLanguage') or '')[:20],'version':(user.get('appVersionName') or '')[:60],'responded':any(c.get('developerComment') for c in comments)})
  page=(data.get('tokenPagination') or {}).get('nextPageToken') or ''
  if not page:break
 return items
def app_store_ratings(asc,day):
 """Today's App Store ratings of one app per platform (iPhone and iPad, Mac) and storefront, from the public lookup: average and count overall and for the current version."""
 items=[]
 for query,platform in (('','ios'),('&entity=desktopSoftware','mac')):
  for country in RATING_STOREFRONTS:
   r=next((r for r in json.loads(download('https://itunes.apple.com/lookup?id='+asc+query+'&country='+country)).get('results',[]) if str(r.get('trackId'))==asc),None)
   time.sleep(0.2)
   if r is None or 'userRatingCount' not in r:continue
   count=int(r.get('userRatingCount') or 0);current=int(r.get('userRatingCountForCurrentVersion') or 0)
   items.append({'platform':platform,'country':country,'day':day,'rating':float(r.get('averageUserRating') or 0) if count else None,'count':count,'version':str(r.get('version') or '')[:60],
                 'versionRating':float(r.get('averageUserRatingForCurrentVersion') or 0) if current else None,'versionCount':current})
 return items
def reviews(state,now=None):
 """Import App Store and Google Play reviews and App Store rating snapshots every 3 hours for every app with store IDs. Ratings come from the public lookup; reviews need stores.json."""
 now=time.time() if now is None else now
 if now-state.get('reviews_at',0)<REVIEWS_EVERY:return
 state['reviews_at']=now
 config=json.loads(STORES.read_text()) if STORES.exists() else {};failed=[];token=None;day=time.strftime('%Y-%m-%d',time.gmtime(now))
 for app in json.loads(cli('--app-stores'))['apps']:
  items=[];ratings=[];asc=app.get('ascId') or '';package=app.get('playPackage') or ''
  if re.fullmatch(r'[0-9]{1,15}',asc):
   try:ratings=app_store_ratings(asc,day)
   except (urllib.error.URLError,ValueError,OSError):failed.append('ratings of '+asc)
   if 'asc' in config:
    try:items+=asc_reviews(config['asc'],asc)
    except (urllib.error.URLError,ValueError,KeyError,TypeError,OSError):failed.append('App Store '+asc)
  if package and 'play' in config and re.fullmatch(r'[A-Za-z0-9_.]{1,150}',package):
   try:token=token or play_token(config['play']);items+=play_reviews(token,package)
   except (urllib.error.URLError,ValueError,KeyError,TypeError,OSError):failed.append('Google Play '+package)
  if items or ratings:cli('--reviews-import',data=json.dumps({'app':app['id'],'reviews':items,'ratings':ratings}))
 if failed:raise RuntimeError('Review import failed for '+', '.join(failed))
ADS_EVERY=6*3600
ADS_CONFIG=pathlib.Path.home()/'.config/smashy-control/apple-ads.json'
ADS_API='https://api.ads.apple.com/v1'
# Per campaign, the ad group and keyword lists and reports of the Apple Ads Platform API.
ADS_LEVELS=(('adgroup','adgroups'),('keyword','keywords'))
# Days handed to the panel in one import: each import must stay under its 50,000-row limit.
ADS_CHUNK_DAYS=30
def ads_token(config,now):
 """An Apple Ads API access token (one hour): OAuth client credentials whose client secret is an ES256 JWT signed with the API private key."""
 import jwt
 secret=jwt.encode({'iss':config['team_id'],'sub':config['client_id'],'aud':'https://appleid.apple.com','iat':int(now),'exp':int(now)+3600},pathlib.Path(config['private_key_path']).expanduser().read_text(),algorithm='ES256',headers={'kid':config['key_id']})
 body=urllib.parse.urlencode({'grant_type':'client_credentials','client_id':config['client_id'],'client_secret':secret,'scope':'searchadsorg'}).encode()
 return http_json('https://appleid.apple.com/auth/oauth2/token',{'Content-Type':'application/x-www-form-urlencoded'},data=body,method='POST')['access_token']
def ads_query(token,account,path,body):
 """Every item of one Apple Ads Platform API query, 1000 per page: report rows (`result.rows`) or objects (`result`). An answer without a result, or that stops before its total, raises: the import replaces stored data, so a partial answer must not reach it."""
 items=[];offset=0
 while True:
  data=http_json(ADS_API+path,{'Authorization':'Bearer '+token,'X-AP-Context':'adAccountId='+str(account),'Content-Type':'application/json'},
                 data=json.dumps({**body,'pagination':{'offset':offset,'pageSize':1000}}).encode(),method='POST',timeout=60)
  result=data.get('result')
  page=result.get('rows') if isinstance(result,dict) else result
  if not isinstance(page,list):raise RuntimeError('Apple Ads '+path+' answered without a result')
  total=int((data.get('pagination') or {}).get('totalCount') or 0)
  items+=page;offset+=len(page)
  if offset>=total or offset>=20000:return items
  if not page:raise RuntimeError('Apple Ads '+path+' stopped at '+str(offset)+' of '+str(total))
def ads_report(token,account,level,start,end,campaign=None):
 """Daily rows of a campaign, ad group or keyword report in UTC days; ad group and keyword reports are of one campaign."""
 body={'timeRange':{'start':start,'end':end,'timeZone':'UTC','granularity':'DAILY'}}
 if campaign:body['filters']=[{'field':'campaignId','operator':'EQUALS','value':[str(campaign)]}]
 return ads_query(token,account,'/reports/apps/'+level+'/query',body)
def ads_amount(value):
 """An Apple Ads money object ({"amount": "1.5", "currency": "USD"}) as (amount, currency)."""
 value=value if isinstance(value,dict) else {}
 try:amount=round(float(value.get('amount') or 0),4)
 except (TypeError,ValueError):amount=0.0
 return amount,str(value.get('currency') or '')[:3]
def ads_ids(level,meta,campaign=None):
 """The campaign, ad group and keyword IDs of a report row's metadata or a list item; ad groups and keywords take a missing campaign ID from their campaign."""
 own=int(meta.get('id') or 0)
 if level=='campaign':return {'campaignId':own,'adGroupId':0,'keywordId':0}
 return {'campaignId':int(meta.get('campaignId') or (campaign or {}).get('campaignId') or 0),'adGroupId':own if level=='adgroup' else int(meta.get('adGroupId') or 0),'keywordId':own if level=='keyword' else 0}
def ads_rows(report,level,campaign=None):
 """Daily rows of an Apple Ads report: spend in the campaign's currency, impressions, taps, tap-through installs (installs) and all installs (totalInstalls). The rows do not include days without delivery. Ad group and keyword rows take their campaign from the campaign report."""
 campaign=campaign or {};out=[]
 for row in report:
  meta=row.get('metadata') or {}
  source=meta if level=='campaign' else {'name':campaign.get('campaign'),'promotedObjectId':campaign.get('adamId')}
  ids={**ads_ids(level,meta,campaign),'campaign':str(source.get('name') or '')[:200],'adamId':str(source.get('promotedObjectId') or ''),'adGroup':'','keyword':'','matchType':''}
  if level=='adgroup':ids['adGroup']=str(meta.get('name') or '')[:200]
  if level=='keyword':ids.update({'adGroup':str((meta.get('adGroup') or {}).get('name') or '')[:200],'keyword':str(meta.get('text') or '')[:200],'matchType':str(meta.get('matchType') or '')[:20]})
  for g in row.get('granularMetrics') or []:
   spend,currency=ads_amount(g.get('localSpend'));taps=g.get('tapInstalls',0)
   if not spend and not any(g.get(k) for k in ('impressions','taps','tapInstalls','totalInstalls')):continue
   out.append({'level':level,**ids,'day':str(g.get('date') or '')[:10],'spend':round(spend,2),'currency':currency,'impressions':int(g.get('impressions') or 0),'taps':int(g.get('taps') or 0),
               'installs':int(taps or 0),'totalInstalls':int(g.get('totalInstalls',taps) or 0)})
 return out
def ads_state(level,meta,campaign=None):
 """What an Apple Ads campaign, ad group or keyword is now: its status as Apple Ads shows it, its daily budget (campaign) or bid, a campaign's countries and a keyword's match type."""
 status=re.sub(r'[^A-Z_]','',str(meta.get('displayStatus') or meta.get('status') or '').upper().replace(' ','_'))[:30]
 if meta.get('deleted'):status='DELETED'
 if level=='campaign':
  amount,currency=ads_amount((meta.get('dailyBudget') or {}).get('value'))
  countries=[str(c)[:2] for c in ((meta.get('targeting') or {}).get('countryOrRegion') or {}).get('include') or []][:100]
  return {'level':level,**ads_ids(level,meta),'name':str(meta.get('name') or '')[:200],'status':status,'amount':amount,'currency':currency,'countries':countries,'matchType':''}
 bid=(meta.get('bidStrategy') or {}).get('bid') if level=='adgroup' else meta.get('bid')
 amount,currency=ads_amount(bid)
 return {'level':level,**ads_ids(level,meta,campaign),'name':str(meta.get('text') or meta.get('name') or '')[:200],'status':status,'amount':amount,'currency':currency,'countries':[],
         'matchType':str(meta.get('matchType') or '')[:20] if level=='keyword' else ''}
def ads(state,now=None):
 """Import Apple Ads every 6 hours once ~/.config/smashy-control/apple-ads.json exists, through the Apple Ads Platform API: daily campaign, ad group and keyword reports (the last 90 days on the first import, the last 14 after that) and, from the campaign, ad group and keyword lists, what each is now (status, daily budget or bid, countries). Campaigns belong to the app whose App Store ID they promote."""
 now=time.time() if now is None else now
 if not ADS_CONFIG.exists() or now-state.get('ads_at',0)<ADS_EVERY:return
 state['ads_at']=now
 if ADS_CONFIG.stat().st_mode&0o077:raise RuntimeError('apple-ads.json must be readable only by its owner (chmod 600)')
 config=json.loads(ADS_CONFIG.read_text())
 apps={str(a['ascId']):a['id'] for a in json.loads(cli('--app-stores'))['apps'] if re.fullmatch(r'[0-9]{1,15}',str(a.get('ascId') or ''))}
 start=time.strftime('%Y-%m-%d',time.gmtime(now-(14 if state.get('ads_v1') else 90)*86400));end=time.strftime('%Y-%m-%d',time.gmtime(now))
 token=ads_token(config,now);account=int(config.get('ad_account_id') or config['org_id'])
 # The campaign list holds every campaign, also those that did not spend in the window, with its budget and countries.
 states=[{**ads_state('campaign',c),'adamId':str(c.get('promotedObjectId'))} for c in ads_query(token,account,'/campaigns/query',{}) if str(c.get('promotedObjectId') or '') in apps and not c.get('deleted')]
 rows=[r for r in ads_rows(ads_report(token,account,'campaigns',start,end),'campaign') if r['adamId'] in apps]
 delivered={r['campaignId'] for r in rows}
 campaigns={s['campaignId']:{'campaignId':s['campaignId'],'campaign':s['name'],'adamId':s['adamId']} for s in states}
 for r in rows:campaigns.setdefault(r['campaignId'],r)
 for campaign in campaigns.values():
  if campaign['campaignId']<=0:continue
  for level,path in ADS_LEVELS:
   # A campaign that did not deliver in the window has no ad group or keyword rows either.
   if campaign['campaignId'] in delivered:rows+=ads_rows(ads_report(token,account,path,start,end,campaign['campaignId']),level,campaign)
   items=ads_query(token,account,'/'+path+'/query',{'filters':[{'field':'campaignId','operator':'EQUALS','value':[campaign['campaignId']]}]})
   states+=[{**ads_state(level,item,campaign),'adamId':campaign['adamId']} for item in items if not item.get('deleted')]
 # Every app with an App Store ID gets the whole window, so days a campaign stopped spending are cleared too. The window goes
 # over in pieces of ADS_CHUNK_DAYS; the last piece also replaces what each campaign, ad group and keyword is now.
 first=datetime.date.fromisoformat(start);last=datetime.date.fromisoformat(end)
 for adam,app in apps.items():
  piece=first
  while piece<=last:
   until=min(last,piece+datetime.timedelta(days=ADS_CHUNK_DAYS-1));lo,hi=piece.isoformat(),until.isoformat()
   value={'app':app,'from':lo,'to':hi,'rows':[{k:v for k,v in r.items() if k!='adamId'} for r in rows if r['adamId']==adam and lo<=r['day']<=hi]}
   if until==last:value['entities']=[{k:v for k,v in s.items() if k!='adamId'} for s in states if s['adamId']==adam]
   cli('--ads-import',data=json.dumps(value))
   piece=until+datetime.timedelta(days=1)
 state['ads_v1']=True
GA_EVERY=3600
GA_CONFIG=pathlib.Path.home()/'.config/smashy-control/ga.json'
GA_DATA_API='https://analyticsdata.googleapis.com/v1beta'
GA_ADMIN_API='https://analyticsadmin.googleapis.com/v1beta'
def ga_service_account():
 """The Google service account key file for GA4: ~/.config/smashy-control/ga.json, or the existing Google Play key in stores.json."""
 if GA_CONFIG.exists():
  if GA_CONFIG.stat().st_mode&0o077:raise RuntimeError('ga.json must be readable only by its owner (chmod 600)')
  path=(json.loads(GA_CONFIG.read_text()).get('service_account_path') or '').strip()
  return (pathlib.Path(path).expanduser(),True) if path else (None,True)
 if STORES.exists():
  path=((json.loads(STORES.read_text()).get('play') or {}).get('service_account_path') or '').strip()
  return (pathlib.Path(path).expanduser(),False) if path else (None,False)
 return None,False
def ga_token(service_account_path):
 """A 20-minute read-only Google Analytics access token signed with the service account private key (RS256)."""
 import jwt
 account=json.loads(pathlib.Path(service_account_path).read_text());now=int(time.time())
 assertion=jwt.encode({'iss':account['client_email'],'scope':'https://www.googleapis.com/auth/analytics.readonly','aud':account['token_uri'],'iat':now,'exp':now+1200},account['private_key'],algorithm='RS256')
 return http_json(account['token_uri'],{'Content-Type':'application/x-www-form-urlencoded'},data=urllib.parse.urlencode({'grant_type':'urn:ietf:params:oauth:grant-type:jwt-bearer','assertion':assertion}).encode())['access_token']
def ga_host(url):
 """Normalized lowercase hostname of an https URL without leading www., for matching apps to GA4 web streams."""
 host=(urllib.parse.urlsplit(str(url or '').strip()).hostname or '').lower()
 return host[4:] if host.startswith('www.') else host
def ga_http(url,headers,data=None,method=None,timeout=30):
 """Google Analytics API call with brief retry on transient 429/5xx responses."""
 for attempt in range(3):
  try:return http_json(url,headers,data=data,method=method,timeout=timeout)
  except urllib.error.HTTPError as error:
   if error.code not in (429,500,502,503,504) or attempt==2:raise
   time.sleep(1+attempt)
def ga_discover_properties(token):
 """Map normalized web stream hostnames to GA4 numeric property IDs via the GA4 Admin API."""
 headers={'Authorization':'Bearer '+token};props=[];page=''
 for _ in range(10):
  url=GA_ADMIN_API+'/accountSummaries?pageSize=200'+('&pageToken='+urllib.parse.quote(page,safe='') if page else '')
  data=ga_http(url,headers,timeout=30)
  for acct in data.get('accountSummaries') or []:
   for ps in acct.get('propertySummaries') or []:
    pid=str(ps.get('property') or '').removeprefix('properties/')
    if re.fullmatch(r'[0-9]{1,20}',pid):props.append(pid)
  page=data.get('nextPageToken') or ''
  if not page:break
 hosts={}
 for pid in props:
  streams=ga_http(GA_ADMIN_API+'/properties/'+pid+'/dataStreams?pageSize=200',headers,timeout=30).get('dataStreams') or []
  for s in streams:
   if s.get('type')!='WEB_DATA_STREAM':continue
   host=ga_host((s.get('webStreamData') or {}).get('defaultUri'))
   if host and host not in hosts:hosts[host]=pid
 return hosts
def ga_batch(token,property_id,requests):
 return ga_http(GA_DATA_API+'/properties/'+property_id+':batchRunReports',{'Authorization':'Bearer '+token,'Content-Type':'application/json'},data=json.dumps({'requests':requests}).encode(),method='POST',timeout=60).get('reports') or []
def store_link_pattern(app=None):
 """A GA4 regular expression for the links to this app's store pages and installers, as storeLinkKind in web/src/lib/insights.ts reads them."""
 app=app or {};asc=re.escape(str(app.get('ascId') or ''));package=re.escape(str(app.get('playPackage') or ''))
 return '|'.join((r'^https?://(apps|itunes)\.apple\.com/'+(r'.*id'+asc+r'([^0-9]|$)' if asc else ''),r'^https?://play\.google\.com/'+(r'.*[?&]id='+package+r'(&|#|$)' if package else ''),
                  r'^https?://[^/?#]+/[^?#]*\.(dmg|pkg|zip|exe|msi|apk)([?#]|$)',r'^https?://[^/?#]+(/[^?#]*)?/download'))
# Bots that run a whole browser reach Google Analytics too. They open the address directly and leave at once. Thus a group of
# direct visits (one country, one source) is probably automated when it is large enough to judge and almost never engages.
AUTOMATED_CHANNELS=('Direct','Unassigned')
AUTOMATED_MIN_SESSIONS=30
AUTOMATED_MAX_ENGAGED=.1
GA_GROUP=('countryId','sessionDefaultChannelGroup','sessionSourceMedium')
GA_TRAFFIC=('users','newUsers','sessions','engagedSessions','pageviews')
def idle(t):return t['engagedSessions']<AUTOMATED_MAX_ENGAGED*t['sessions']
def automated_parts(last30,last90):
 """The traffic of the groups that look automated, for the last 30 days and for the 60 days before. Each part is judged on its own, so an old
 burst of bots does not hide the people who come from there now. A part that is too small to judge follows the whole 90 days, if it does not engage."""
 def before(group,t):
  r=last30.get(group)
  if not r:return t
  rest={k:max(0,t[k]-r[k]) for k in GA_TRAFFIC}
  return {**rest,'avgDuration':round(max(0,t['avgDuration']*t['sessions']-r['avgDuration']*r['sessions'])/rest['sessions'],1) if rest['sessions'] else 0.0}
 whole={g for g,t in last90.items() if t['sessions']>=AUTOMATED_MIN_SESSIONS and idle(t)}
 def judged(part):return {g:t for g,t in part.items() if t['sessions'] and idle(t) and (t['sessions']>=AUTOMATED_MIN_SESSIONS or g in whole)}
 return judged(last30),judged({g:before(g,t) for g,t in last90.items()})
def add_traffic(rows):
 """The counts of several rows added up, with the average duration weighted by sessions."""
 total={k:sum(r[k] for r in rows) for k,v in rows[0].items() if isinstance(v,int)}
 if 'avgDuration' in rows[0]:total['avgDuration']=round(sum(r['avgDuration']*r['sessions'] for r in rows)/total['sessions'],1) if total['sessions'] else 0.0
 return total
def only_groups(request,groups):
 """The same report for some (country, channel, source/medium) groups only."""
 # An empty value needs its own filter. Without caseSensitive, "news / Email" would also take the visits of "news / email".
 def match(group):return {'andGroup':{'expressions':[{'filter':{'fieldName':n,**({'stringFilter':{'value':v,'caseSensitive':True}} if v else {'emptyFilter':{}})}} for n,v in zip(GA_GROUP,group)]}}
 those={'orGroup':{'expressions':[match(g) for g in sorted(groups)]}};own=request.get('dimensionFilter')
 return {**request,'dimensionFilter':{'andGroup':{'expressions':[own,those]}} if own else those,'limit':10000}
def ga_report(token,property_id,app=None):
 """Pull 7d/prev7d/30d/90d summaries, 90-day daily traffic, and 30d/90d breakdowns of sources, pages, countries, devices and outbound clicks from GA4 Data API v1beta.
 7d and prev7d are full days that end yesterday, so a comparison never sets a part of today against a whole day. The 30d and 90d summaries also count the
 people who clicked a link to the app's store pages once each, which the clicks per link cannot do. Every figure stays as Google
 Analytics counts it; `automated` next to it says how much of it is probably not people (automated_parts)."""
 overview_metrics=[{'name':m} for m in ('activeUsers','newUsers','sessions','engagedSessions','screenPageViews','averageSessionDuration')]
 ranges_2=[{'startDate':'29daysAgo','endDate':'today','name':'30d'},{'startDate':'89daysAgo','endDate':'today','name':'90d'}]
 ranges_4=[{'startDate':'7daysAgo','endDate':'yesterday','name':'7d'},{'startDate':'14daysAgo','endDate':'8daysAgo','name':'prev7d'},*ranges_2]
 group_dimensions=[{'name':n} for n in GA_GROUP]
 direct={'filter':{'fieldName':'sessionDefaultChannelGroup','inListFilter':{'values':list(AUTOMATED_CHANNELS)}}}
 def split_requests(ranges):
  """Pages, devices, clicked links and store links: the parts of a report that carry neither country nor source."""
  return [{'dateRanges':ranges,'dimensions':[{'name':'pagePath'}],'metrics':[{'name':'activeUsers'},{'name':'screenPageViews'},{'name':'sessions'},{'name':'engagedSessions'},{'name':'averageSessionDuration'}],'orderBys':[{'metric':{'metricName':'screenPageViews'},'desc':True}],'limit':100},
          {'dateRanges':ranges,'dimensions':[{'name':'deviceCategory'}],'metrics':[{'name':'activeUsers'},{'name':'sessions'}],'orderBys':[{'metric':{'metricName':'activeUsers'},'desc':True}],'limit':20},
          {'dateRanges':ranges,'dimensions':[{'name':'linkUrl'}],'metrics':[{'name':'eventCount'},{'name':'activeUsers'}],'dimensionFilter':{'filter':{'fieldName':'eventName','stringFilter':{'value':'click'}}},'orderBys':[{'metric':{'metricName':'eventCount'},'desc':True}],'limit':60},
          {'dateRanges':ranges,'metrics':[{'name':'eventCount'},{'name':'activeUsers'}],'dimensionFilter':{'andGroup':{'expressions':[{'filter':{'fieldName':'eventName','stringFilter':{'value':'click'}}},{'filter':{'fieldName':'linkUrl','stringFilter':{'matchType':'PARTIAL_REGEXP','value':store_link_pattern(app)}}}]}}}]
 batch1=ga_batch(token,property_id,[
  {'dateRanges':ranges_4,'metrics':overview_metrics},
  {'dateRanges':[{'startDate':'90daysAgo','endDate':'today'}],'dimensions':[{'name':'date'}],'metrics':overview_metrics,'orderBys':[{'dimension':{'dimensionName':'date'}}],'limit':120},
  {'dateRanges':ranges_2,'dimensions':[{'name':'sessionDefaultChannelGroup'},{'name':'sessionSourceMedium'}],'metrics':[{'name':'activeUsers'},{'name':'sessions'},{'name':'engagedSessions'}],'orderBys':[{'metric':{'metricName':'sessions'},'desc':True}],'limit':100},
  {'dateRanges':ranges_2,'dimensions':[{'name':'countryId'}],'metrics':[{'name':'activeUsers'},{'name':'sessions'}],'orderBys':[{'metric':{'metricName':'activeUsers'},'desc':True}],'limit':60},
  {'dateRanges':[{'startDate':'90daysAgo','endDate':'today'}],'dimensions':[*group_dimensions,{'name':'date'}],'metrics':overview_metrics,'dimensionFilter':direct,'orderBys':[{'metric':{'metricName':'sessions'},'desc':True}],'limit':50000},
 ])
 batch2=ga_batch(token,property_id,[
  *split_requests(ranges_2),
  {'dateRanges':ranges_4,'dimensions':group_dimensions,'metrics':overview_metrics,'dimensionFilter':direct,'orderBys':[{'metric':{'metricName':'sessions'},'desc':True}],'limit':50000},
 ])
 def iv(row,i):return max(0,int(float((row.get('metricValues') or [])[i].get('value') or 0)))
 def fv(row,i):return max(0.0,round(float((row.get('metricValues') or [])[i].get('value') or 0),1))
 def dv(row,i):return str((row.get('dimensionValues') or [])[i].get('value') or '')
 def range_idx(rep):
  headers=[h.get('name') for h in rep.get('dimensionHeaders') or []]
  return headers.index('dateRange') if 'dateRange' in headers else -1
 zero=lambda:{'users':0,'newUsers':0,'sessions':0,'engagedSessions':0,'pageviews':0,'avgDuration':0.0}
 def period(row):return {'users':iv(row,0),'newUsers':iv(row,1),'sessions':iv(row,2),'engagedSessions':iv(row,3),'pageviews':iv(row,4),'avgDuration':fv(row,5)}
 summary={k:zero() for k in ('7d','prev7d','30d','90d')}
 r0=batch1[0] if len(batch1)>0 else {};idx0=range_idx(r0)
 for row in r0.get('rows') or []:
  key=dv(row,idx0) if idx0>=0 else '7d'
  if key in summary:summary[key]=period(row)
 days=[]
 for row in (batch1[1].get('rows') if len(batch1)>1 else None) or []:
  raw=dv(row,0)
  if re.fullmatch(r'\d{8}',raw):days.append({'day':raw[:4]+'-'+raw[4:6]+'-'+raw[6:8],**period(row)})
 def split_ranges(rep,limit,shape):
  out={'30d':[],'90d':[]};ri=range_idx(rep)
  for row in rep.get('rows') or []:
   rk=dv(row,ri) if ri>=0 else '30d'
   if rk not in out or len(out[rk])>=limit:continue
   item=shape(row)
   if item is not None:out[rk].append(item)
  return out
 store_shape=lambda r:{'storeClicks':iv(r,0),'storeClickUsers':iv(r,1)}
 if len(batch2)>3:
  # A range without a row had no clicks.
  for key,rows in split_ranges(batch2[3],1,store_shape).items():summary[key].update(rows[0] if rows else {'storeClicks':0,'storeClickUsers':0})
 sources=split_ranges(batch1[2] if len(batch1)>2 else {},50,lambda r:{'channel':dv(r,0)[:80],'sourceMedium':dv(r,1)[:160],'users':iv(r,0),'sessions':iv(r,1),'engagedSessions':iv(r,2)})
 page_shape=lambda r:{'path':dv(r,0)[:240],'users':iv(r,0),'pageviews':iv(r,1),'sessions':iv(r,2),'engagedSessions':iv(r,3),'avgDuration':fv(r,4)}
 pages=split_ranges(batch2[0] if len(batch2)>0 else {},50,page_shape)
 countries=split_ranges(batch1[3] if len(batch1)>3 else {},30,lambda r:{'country':dv(r,0).upper()[:12],'users':iv(r,0),'sessions':iv(r,1)} if dv(r,0) and dv(r,0)!='(not set)' else None)
 device_shape=lambda r:{'device':dv(r,0).lower()[:40],'users':iv(r,0),'sessions':iv(r,1)} if dv(r,0) and dv(r,0)!='(not set)' else None
 devices=split_ranges(batch2[1] if len(batch2)>1 else {},10,device_shape)
 click_shape=lambda r:{'url':dv(r,0)[:300],'clicks':iv(r,0),'users':iv(r,1)} if dv(r,0).startswith(('https://','http://')) else None
 clicks=split_ranges(batch2[2] if len(batch2)>2 else {},30,click_shape)
 def grouped(rep,last):
  # {period or day: {(country, channel, source/medium): traffic}}
  out={}
  for row in rep.get('rows') or []:
   out.setdefault(dv(row,last),{})[tuple(dv(row,i) for i in range(3))]=period(row)
  return out
 groups=grouped(batch2[4],range_idx(batch2[4])) if len(batch2)>4 else {}
 recent,older=automated_parts(groups.get('30d',{}),groups.get('90d',{}))
 # What each period leaves out. 90 days are the two parts together, so the periods agree.
 left_out={k:[(g,t) for g,t in groups.get(k,{}).items() if g in recent] for k in ('7d','prev7d')}
 left_out['30d']=list(recent.items());left_out['90d']=[*recent.items(),*older.items()]
 def mark(item,rows):
  # People are counted once per row, so the parts can add up to a little more than the total.
  if rows:item['automated']={**item.get('automated',{}),**{k:v if k=='avgDuration' else min(v,item[k]) for k,v in add_traffic(rows).items() if k in item}}
 for key,item in summary.items():mark(item,[t for _,t in left_out[key]])
 by_day=grouped(batch1[4],3) if len(batch1)>4 else {}
 first=(datetime.date.fromisoformat(days[-1]['day'])-datetime.timedelta(days=29)).isoformat() if days else ''
 for item in days:
  automated=recent if item['day']>=first else older
  mark(item,[t for g,t in by_day.get(item['day'].replace('-',''),{}).items() if g in automated])
 for key in ('30d','90d'):
  for item in countries[key]:mark(item,[t for g,t in left_out[key] if g[0].upper()[:12]==item['country']])
  for item in sources[key]:mark(item,[t for g,t in left_out[key] if (g[1][:80],g[2][:160])==(item['channel'],item['sourceMedium'])])
 # The other parts carry no group, so Google Analytics counts them again for the automated groups of each part of the 90 days.
 def split(groups,start,end):
  if not groups:return [[],[],[],[]]
  reports=ga_batch(token,property_id,[only_groups(r,groups) for r in split_requests([{'startDate':start,'endDate':end}])])
  return [[item for item in map(shape,rep.get('rows') or []) if item] for rep,shape in zip(reports,(page_shape,device_shape,click_shape,store_shape))]
 parts30=split(recent,'29daysAgo','today');parts90=[a+b for a,b in zip(parts30,split(older,'89daysAgo','30daysAgo'))]
 for key,parts in (('30d',parts30),('90d',parts90)):
  for items,name,rows in zip((pages[key],devices[key],clicks[key]),('path','device','url'),parts):
   for item in items:mark(item,[r for r in rows if r[name]==item[name]])
  mark(summary[key],parts[3])
 return {'summary':summary,'days':days,'sources':sources,'pages':pages,'countries':countries,'devices':devices,'clicks':clicks}
STANDALONE_GA_SITES=(('tennis-bot','https://tt.smashyapps.com'),)
def website(state,now=None,force=False):
 """Import Google Analytics 4 landing page traffic hourly for every app with a GA4 property ID or matching web stream hostname, plus standalone sites like tt.smashyapps.com."""
 now=time.time() if now is None else now
 if not force and now-state.get('website_at',0)<GA_EVERY:return 0
 sa_path,explicit=ga_service_account()
 if not sa_path or not sa_path.exists():return 0
 apps=json.loads(cli('--app-stores'))['apps']
 has_manual=any(re.fullmatch(r'[0-9]{1,20}',str(a.get('gaPropertyId') or '')) for a in apps)
 needs_discovery=bool(STANDALONE_GA_SITES) or any(not re.fullmatch(r'[0-9]{1,20}',str(a.get('gaPropertyId') or '')) and ga_host(a.get('website')) for a in apps)
 token=ga_token(sa_path)
 if needs_discovery and (force or 'ga_properties' not in state or now-state.get('ga_properties_at',0)>86400):
  try:state['ga_properties']=ga_discover_properties(token);state['ga_properties_at']=now
  except urllib.error.HTTPError as error:
   if error.code==403 and not has_manual and not explicit:state['website_at']=now;return 0
   if error.code!=403:raise
 discovered=state.get('ga_properties') or {};failed=[];imported=0
 for app in apps:
  pid=str(app.get('gaPropertyId') or '').strip()
  if not re.fullmatch(r'[0-9]{1,20}',pid):pid=discovered.get(ga_host(app.get('website')),'')
  if not pid:continue
  try:
   cli('--website-import',data=json.dumps({'app':app['id'],'propertyId':pid,**ga_report(token,pid,app)}))
   imported+=1
  except (urllib.error.URLError,ValueError,KeyError,IndexError,TypeError,OSError,subprocess.CalledProcessError):failed.append(app.get('slug') or str(app['id']))
 for site_key,site_url in STANDALONE_GA_SITES:
  pid=discovered.get(ga_host(site_url),'')
  if not pid:continue
  try:
   cli('--site-website-import',data=json.dumps({'site':site_key,'propertyId':pid,**ga_report(token,pid)}))
   imported+=1
  except (urllib.error.URLError,ValueError,KeyError,IndexError,TypeError,OSError,subprocess.CalledProcessError):failed.append(site_key)
 state['website_at']=now
 if failed:raise RuntimeError('Website analytics import failed for '+', '.join(failed))
 return imported
PUMF_API='https://pumf.it/api/v1'
PUMF_TOKEN=pathlib.Path.home()/'.secrets/project-admin/pumf-api-token.secret'
ASO_EVERY=3600
# Report runs per market kept for trends (Pumf runs weekly), and the history entries cached across runs. The panel (Aso.kt)
# owns the size limits: it cuts long histories and drops optional report parts rather than refusing an import.
ASO_HISTORY=12
ASO_CACHE=150
ASO_POTENTIAL={'high':0,'medium':1,'low':2}
class PumfThrottled(RuntimeError):"""Pumf answered 429 twice: stop Pumf work for this run and try again next hour."""
def retry_after(error,default=10):
 try:return min(60,max(1,int((error.headers or {}).get('Retry-After') or default)))
 except (TypeError,ValueError):return default
def pumf(token,path):
 """A Pumf.it API call, paced to stay under its 60 requests a minute per token; waits out one 429 (Retry-After)."""
 for attempt in range(2):
  try:
   result=http_json(PUMF_API+path,{'Authorization':'Bearer '+token},timeout=60);time.sleep(1);return result
  except urllib.error.HTTPError as error:
   if error.code!=429:raise
   if attempt:raise PumfThrottled('Pumf.it rate limit') from None
   time.sleep(retry_after(error))
def aso_run(run,report):
 """One report run for a market's trend: verdict, metrics and every keyword's rank per country."""
 return {'runId':int(run['run_id']),'dataDate':run['data_date'],'verdict':str((report.get('summary') or {}).get('verdict') or ''),
         'metrics':[m for m in report.get('metrics') or [] if isinstance(m,dict)],
         'ranks':{str(k['keyword']):k['ranks'] for k in report.get('keywords') or [] if isinstance(k,dict) and k.get('keyword') and isinstance(k.get('ranks'),dict)}}
def aso_theme(theme):
 return {**{k:theme.get(k) for k in ('id','label','kind','count','share','avg_rating','trend','last')},'quotes':[{k:q.get(k) for k in ('text','rating','date')} for q in (theme.get('quotes') or []) if isinstance(q,dict) and isinstance(q.get('text'),str)][:2]}
def aso_report(report):
 """The latest report without its bulk: raw review texts, n-grams, keyword trend series and long-tail unused phrases."""
 r={k:v for k,v in report.items() if k not in ('voices','unused','keyword_trends')}
 voices=report.get('voices')
 if isinstance(voices,dict):
  r['voices']={'actions':[a for a in voices.get('actions') or [] if isinstance(a,dict) and isinstance(a.get('action'),str)],
               'apps':[{**{k:a.get(k) for k in ('id','name','role','n','avg_rating')},'themes':[aso_theme(t) for t in (a.get('themes') or [])[:8] if isinstance(t,dict)]} for a in (voices.get('apps') or [])[:8] if isinstance(a,dict)]}
 unused=report.get('unused')
 if isinstance(unused,dict):
  items=[i for i in unused.get('items') or [] if isinstance(i,dict) and isinstance(i.get('phrase'),str)]
  r['unused']={'total':len(items),'items':[{'phrase':i['phrase'],'potential':i.get('potential'),'reason':i.get('reason'),'google_volume':(i.get('evidence') or {}).get('google_volume')} for i in sorted(items,key=lambda i:ASO_POTENTIAL.get(i.get('potential'),3))[:25]]}
 kt=report.get('keyword_trends')
 if isinstance(kt,dict) and isinstance(kt.get('items'),dict):r['keyword_trends']={'items':{k.lower():{'stats':v.get('stats')} for k,v in kt['items'].items() if isinstance(v,dict)}}
 return r
def aso_market_ok(m):
 try:return isinstance(m,dict) and int(m['id'])>0 and int(m['last_run']['run_id'])>0 and bool(str(m.get('app_id') or ''))
 except (KeyError,TypeError,ValueError):return False
def aso_markets(markets,app):
 """The Pumf markets of a panel app with a report: App Store apps (ios, mac) by App Store ID, Google Play apps by package."""
 asc=str(app.get('ascId') or '');package=str(app.get('playPackage') or '')
 return sorted((m for m in markets if str(m['app_id'])==(package if m.get('platform')=='android' else asc)),key=lambda m:int(m['id']))
def aso_history(token,market,run,report,cache):
 """The market's runs newest first, starting with the run just read; older runs come from the cache or are read once.
 Runs without a report (still running or failed) are skipped and never cached."""
 history=[aso_run(run,report)];cache[str(int(run['run_id']))]=history[0]
 for item in pumf(token,f"/apps/{int(market['id'])}/reports?limit={ASO_HISTORY-1}&before={int(run['run_id'])}").get('reports') or []:
  try:rid=str(int(item['run_id']))
  except (KeyError,TypeError,ValueError):continue
  if int(rid)>=int(run['run_id']) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',str(item.get('data_date') or '')):continue
  if rid not in cache:
   try:older=pumf(token,'/reports/'+rid).get('report')
   except urllib.error.HTTPError as error:
    if error.code!=404:raise
    continue
   if not isinstance(older,dict) or not older:continue
   cache[rid]=aso_run(item,older)
  history.append(cache[rid])
 return history[:ASO_HISTORY]
def aso(state,now=None,force=False,container_cli=None):
 """Import Pumf.it App Review reports hourly for every app followed in Pumf. An app is read again only when its markets or
 their latest runs differ from what the panel holds, so a restored panel database catches up on the next run."""
 now=time.time() if now is None else now
 if not PUMF_TOKEN.exists() or (not force and now-state.get('aso_at',0)<ASO_EVERY):return 0
 call=container_cli or cli
 token=PUMF_TOKEN.read_text().strip()
 listed=pumf(token,'/apps').get('apps')
 if not isinstance(listed,list):raise ValueError('Pumf.it /apps returned no market list')
 markets=[m for m in listed if aso_market_ok(m)]
 held=json.loads(call('--aso-runs')).get('apps') or {}
 cache=state.setdefault('aso_runs',{});failed=[];imported=0
 for app in json.loads(call('--app-stores'))['apps']:
  key=str(app['id']);mine=aso_markets(markets,app)
  if ','.join(f"{int(m['id'])}:{int(m['last_run']['run_id'])}" for m in mine)==held.get(key,''):continue
  try:
   out=[]
   for m in mine:
    full=pumf(token,f"/reports/{int(m['last_run']['run_id'])}");run=full['run'];report=full.get('report')
    if not isinstance(report,dict) or int(run.get('app') or m['id'])!=int(m['id']):raise ValueError('Pumf.it report does not match its market')
    out.append({'market':int(m['id']),'platform':str(m.get('platform') or ''),'storeId':str(m['app_id']),'country':str(m.get('country') or ''),'name':str(m.get('name') or ''),
                'runId':int(run['run_id']),'dataDate':run['data_date'],'finishedAt':int(run.get('finished_at') or 0),'schemaVersion':int(run.get('schema_version') or 0),
                'report':aso_report(report),'history':aso_history(token,m,run,report,cache)})
   call('--aso-import',data=json.dumps({'app':app['id'],'markets':out}))
   imported+=1
  except PumfThrottled:raise
  except (urllib.error.URLError,ValueError,KeyError,TypeError,OSError,subprocess.CalledProcessError):failed.append(app.get('slug') or key)
 for rid in sorted(cache,key=int)[:-ASO_CACHE]:del cache[rid]
 state['aso_at']=now
 if failed:raise RuntimeError('Pumf.it report import failed for '+', '.join(failed))
 return imported
PURCHASES_EVERY=3600
RC_KEYS=pathlib.Path.home()/'.secrets/project-admin'
# Chart → measure display name → field. MRR, actives and active trials are each day's snapshot, not a sum; trial conversions
# and completed trials belong to the day the trials started (RevenueCat's trial conversion chart is a cohort chart). Refunds
# belong to the day the store processed them; RevenueCat's refund rate chart puts them on the day of the purchase.
RC_CHARTS={'revenue':{'Revenue':'revenue','Transactions':'transactions'},'trials_new':{'New Trials':'trials'},'actives_new':{'Total Paid Subscriptions':'subscriptions'},'refunds':{'Refunded Transactions':'refunds'},'churn':{'Churned Actives':'expired'},
           'mrr':{'MRR':'mrr'},'actives':{'Actives':'actives'},'trials':{'Active Trials':'activeTrials'},'trial_conversion_rate':{'Conversions':'trialConversions','Completed Trials':'completedTrials'},'customers_new':{'New Customers':'newCustomers'}}
# Trials convert up to weeks after they start and late refunds change past days, so every run reads this many days again. The first
# run of an app reads about as much as the panel takes in one import (400 days): a full year, and a period before it for up to half a year.
PURCHASE_DAYS=90
PURCHASE_HISTORY=398
def rc_get(key,path):return http_json('https://api.revenuecat.com/v2'+path,{'Authorization':'Bearer '+key})
def purchase_days(key,project,start,end):
 """Daily revenue, transactions, new paid subscriptions, trials, refunds and expirations, MRR, active subscriptions and trials, trial conversions and new customers from RevenueCat charts."""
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
 projects=state.setdefault('rc_projects',{});history=state.setdefault('purchase_history',[]);failed=[]
 for app in json.loads(cli('--app-stores'))['apps']:
  slug=app.get('slug','')
  if not re.fullmatch(r'[a-z0-9-]{1,80}',slug):continue
  path=RC_KEYS/('revenuecat-'+slug+'.secret')
  if not path.exists():continue
  try:
   key=path.read_text().strip()
   if slug not in projects:projects[slug]=rc_get(key,'/projects')['items'][0]['id']
   start=time.strftime('%Y-%m-%d',time.gmtime(now-(PURCHASE_DAYS if slug in history else PURCHASE_HISTORY)*86400));end=time.strftime('%Y-%m-%d',time.gmtime(now))
   currency,days=purchase_days(key,projects[slug],start,end)
   # RevenueCat only reports the current "set to cancel" count; keep one snapshot per day so the panel can derive cancellations.
   status=rc_get(key,'/projects/'+projects[slug]+'/charts/subscription_status')
   names=[m.get('display_name') for m in status.get('measures',[])]
   cancel=next((v.get('value') for v in status.get('values',[]) if v.get('measure') is not None and v['measure']<len(names) and names[v['measure']]=='Active Subscriptions Set to Cancel'),None)
   if cancel is not None:
    today=time.strftime('%Y-%m-%d',time.gmtime(now));entry=next((d for d in days if d['day']==today),None)
    if entry is None:entry={'day':today,'incomplete':True};days.append(entry)
    entry['setToCancel']=int(cancel)
   if days:
    cli('--purchases-import',data=json.dumps({'app':app['id'],'currency':currency,'days':days}))
    if slug not in history:history.append(slug)
  except (urllib.error.URLError,ValueError,KeyError,IndexError,OSError,subprocess.CalledProcessError):failed.append(slug)
 state['purchases_at']=now
 if failed:raise RuntimeError('Purchase import failed for '+', '.join(failed))
CUSTOMERS_EVERY=1800
CUSTOMER_STATUSES=('active','trialing','in_grace_period','in_billing_retry','expired')
LIVE_SUBSCRIPTION={'active','trialing','in_grace_period','in_billing_retry'}
PERIODS={'P1W':'week','P1M':'month','P2M':'2 months','P3M':'3 months','P6M':'6 months','P1Y':'year'}
def rc_list(key,path,limit=2000,before_request=None):
 """Every item of a paginated RevenueCat v2 list."""
 items=[];url='https://api.revenuecat.com/v2'+path
 while url and len(items)<limit:
  if not url.startswith('https://api.revenuecat.com/v2/'):raise ValueError('Unexpected RevenueCat page link')
  for attempt in range(4):
   if before_request:before_request()
   try:data=http_json(url,{'Authorization':'Bearer '+key});break
   except urllib.error.HTTPError as error:
    if not before_request or error.code not in (429,502,503,504) or attempt==3:raise
    retry=(error.headers or {}).get('Retry-After','')
    time.sleep(min(60,float(retry)) if re.fullmatch(r'\d+(\.\d+)?',retry) else 2**attempt)
  items+=data.get('items',[])
  url=urllib.parse.urljoin('https://api.revenuecat.com',data['next_page']) if data.get('next_page') else None
  time.sleep(0.12)
 return items
def rc_preview(key,project,status,sort,direction):
 condition={'field':'hasMadeNonSubscriptionPurchase','operator':'is','value':'true'} if status=='purchase' else {'field':'status','operator':'is','value':status}
 body=json.dumps({'rules':{'groups':[{'conditions':[condition]}]}}).encode()
 data=http_json('https://api.revenuecat.com/v2/projects/'+project+'/audiences/actions/preview?sort_by='+sort+'&sort_direction='+direction,{'Authorization':'Bearer '+key,'Content-Type':'application/json'},data=body,method='POST')
 time.sleep(0.12)
 return data.get('customer_sample',[]),int((data.get('stats') or {}).get('total_customers') or 0)
def rc_customers(key,project):
 """Customers who ever had a trial, subscription or one-time purchase, keyed by ID with their status and total spend. Audience
 previews return at most 50 customers each, so a status with more customers is also read in other sort orders; new
 buyers are always among the most recently seen or first seen."""
 found={}
 # One-time buyers (lifetime unlocks, tips) have no subscription status, so they are found by their purchase instead.
 for status in CUSTOMER_STATUSES+('purchase',):
  sample,total=rc_preview(key,project,status,'last_seen_at','desc');seen=list(sample)
  if total>len(sample):
   for sort,direction in (('first_seen_at','desc'),('last_seen_at','asc'),('first_seen_at','asc'),('total_spent','desc')):seen+=rc_preview(key,project,status,sort,direction)[0]
  for c in seen:
   # A subscriber who also bought something keeps their subscription status.
   if c.get('app_user_id') and (status!='purchase' or c['app_user_id'] not in found):found[c['app_user_id']]=[c.get('status') or status,round(float(c.get('total_spent') or 0),2)]
 return found
def product_label(store_id):
 """A readable name for a product without a display name: "xyz.tleskiv.tt.pro.lifetime" → "Pro Lifetime"."""
 parts=store_id.split('.')
 if len(parts)>3:parts=parts[3:]
 words=re.split(r'[._:\-\s]+',' '.join(parts))
 return ' '.join(w[:1].upper()+w[1:] for w in words if w)
def rc_products(key,project):
 products={}
 for p in rc_list(key,'/projects/'+project+'/products?limit=100&expand=items.indicative_price&expand=items.app'):
  duration=(p.get('subscription') or {}).get('duration')
  one_time=p.get('type')!='subscription'
  price=p.get('indicative_price') or {}
  price_usd=None
  if price.get('currency')=='USD' and price.get('amount_micros') is not None:
   try:
    value=float(price['amount_micros'])/1_000_000
    if 0<value<=1_000_000:price_usd=round(value,2)
   except (ValueError,TypeError,OverflowError):pass
  products[p.get('id')]={'priceUsd':price_usd,'name':(p.get('display_name') or product_label(p.get('store_identifier') or ''))[:120],'period':PERIODS.get(duration,duration or ('lifetime' if one_time and p.get('type')!='consumable' else '')),'store_id':p.get('store_identifier') or '','one_time':one_time,'store':(p.get('app') or {}).get('type') or ''}
 # RevenueCat gives no indicative price for Google Play products. A Play subscription ID is "<subscription>:<base plan>",
 # so it gets the USD price of the App Store subscription with the same ID and period as `otherStoreUsd`. The panel uses it
 # for an upcoming charge only when the customer's own and regional charges give no price.
 priced={(v['store_id'],v['period']):v['priceUsd'] for v in products.values() if v['store']=='app_store' and v['priceUsd'] and v['period']}
 for v in products.values():
  if v['store']=='play_store' and not v['priceUsd'] and not v['one_time'] and ':' in v['store_id']:v['otherStoreUsd']=priced.get((v['store_id'].split(':',1)[0],v['period']))
 return products
def gross(revenue):
 return round(float((revenue or {}).get('gross') or 0),2),((revenue or {}).get('currency') or '')[:3]
def free_offer(sub,previous=None):
 """A long free period from an offer code that never renews ("1 year free"): RevenueCat lists it as a cancelled trial, but nobody
 cancelled anything (freeOffer in Portrait.kt and isFreeOffer in web/src/lib/customers.ts use the same rule).
 With the remembered signature, an offer that was set to renew and no longer is counts as cancelled."""
 start=sub.get('current_period_starts_at') or 0;end=sub.get('current_period_ends_at') or sub.get('ends_at') or 0
 if previous and previous[1]=='will_renew' or gross(sub.get('total_revenue_in_usd'))[0]>0:return False
 return sub.get('status')=='trialing' and sub.get('auto_renewal_status')=='will_not_renew' and start>0 and end-start>90*86400000
def trial_cancelled_at(key,project,customer,sub):
 """When RevenueCat recorded the cancellation of this subscription's current trial (epoch milliseconds), or None.
 A failed request fails the import, so the next run tries again instead of keeping a wrong date."""
 items=rc_list(key,'/projects/'+project+'/customers/'+urllib.parse.quote(customer,safe='')+'/events?environment=production')
 start=sub.get('current_period_starts_at') or 0
 times=[e.get('occurred_at') for e in items if e.get('type')=='PURCHASES_CANCELLATION' and (e.get('body') or {}).get('original_transaction_id')==sub.get('store_subscription_identifier')]
 times=[int(t) for t in times if isinstance(t,(int,float)) and t>=start]
 return max(times) if times else None
def subscription_events(key,project,customer,sub,products,previous,now,known,resend_trial_cancel):
 """Events of one subscription: trial start, first payment (new or converted trial), renewals and expiry from its
 transactions, plus cancellations, resumptions and billing problems noticed between imports. Returns events and the
 state signature to remember. resend_trial_cancel sends an open trial cancellation again, dated when RevenueCat recorded it."""
 sid=sub['id'];product=products.get(sub.get('product_id'),{})
 base={'customer':customer,'product':product.get('name',''),'period':product.get('period',''),'store':(sub.get('store') or '')[:40],'country':(sub.get('country') or '')[:2],'ownership':(sub.get('ownership') or '')[:30]}
 status=sub.get('status');renew=sub.get('auto_renewal_status')
 signature=[status,renew,sub.get('current_period_starts_at'),sub.get('ends_at'),sub.get('ownership')]
 shared=sub.get('ownership')=='family_shared'
 events=[];paid=bool(float((sub.get('total_revenue_in_usd') or {}).get('gross') or 0))
 if previous is None or previous!=signature:
  # RevenueCat lists transactions only for App Store and Play subscriptions; others count as one payment from their start.
  if sub.get('store') in ('app_store','mac_app_store','play_store'):transactions=sorted(rc_list(key,'/projects/'+project+'/subscriptions/'+urllib.parse.quote(sid,safe='')+'/transactions'),key=lambda t:t.get('purchased_at') or 0)
  else:transactions=[{'id':'start','purchased_at':sub.get('starts_at'),'revenue_in_usd':sub.get('total_revenue_in_usd'),'revenue_in_local_currency':sub.get('total_revenue_in_usd')}]
  if shared and not transactions:transactions=[{'id':'start','purchased_at':sub.get('starts_at') or sub.get('current_period_starts_at')}]
  had_trial=False;paid=False
  for t in transactions:
   usd,_=gross(t.get('revenue_in_usd'));amount,currency=gross(t.get('revenue_in_local_currency'))
   if shared:kind='family_share'
   elif not usd and not amount and not paid:kind='trial';had_trial=True
   elif not paid:kind='conversion' if had_trial else 'new';paid=True
   else:kind='renewal'
   if t.get('purchased_at'):events.append({**base,'key':'txn:'+sid+':'+str(t.get('id'))[:60],'at':int(t['purchased_at']),'kind':kind,'usd':usd,'amount':amount,'currency':currency})
  if status=='expired' and sub.get('ends_at'):events.append({**base,'key':'end:'+sid+':'+str(sub['ends_at']),'at':int(sub['ends_at']),'kind':'family_end' if shared else 'expire' if paid else 'trial_end'})
 # Cancelling, resuming and billing trouble carry no date in RevenueCat: they are dated when an import first notices them.
 if known and not shared and not free_offer(sub,previous):
  was=previous or [None,'will_renew',None,None]
  cancelled_at=None
  if status in LIVE_SUBSCRIPTION and renew=='will_not_renew' and was[1]!='will_not_renew':cancelled_at=int(now*1000)
  # Without RevenueCat's record the date is unknown, so nothing is sent (the first-import rule).
  elif resend_trial_cancel and status=='trialing' and renew=='will_not_renew':cancelled_at=trial_cancelled_at(key,project,customer,sub)
  if cancelled_at:events.append({**base,'key':'cancel:'+sid+':'+str(sub.get('current_period_starts_at')),'at':cancelled_at,'kind':'cancel' if status!='trialing' else 'trial_cancel'})
  if previous and status in LIVE_SUBSCRIPTION and renew=='will_renew' and was[1]=='will_not_renew':events.append({**base,'key':'resume:'+sid+':'+str(int(now)),'at':int(now*1000),'kind':'resume'})
  if status in ('in_grace_period','in_billing_retry') and was[0] not in ('in_grace_period','in_billing_retry'):events.append({**base,'key':'billing:'+sid+':'+str(sub.get('current_period_starts_at')),'at':int(now*1000),'kind':'billing'})
 return events,signature
def customer_events(key,project,products,cache,now):
 """New customer events of one RevenueCat project. The cache remembers each subscription's last state, so only changed
 subscriptions are read again; a project's first import records history without guessing when past cancellations happened."""
 known=bool(cache.get('ready'));subs=cache.setdefault('subs',{});spend=cache.setdefault('customers',{})
 events=[];one_time=any(p['one_time'] for p in products.values());refresh_ownership=cache.get('ownershipVersion')!=1
 # Until December 2026 the panel dropped trial cancellations, so the first import after the fix sends the open ones again.
 resend=cache.get('trialCancelVersion')!=1
 found=rc_customers(key,project)
 def queue():
  yield from found.items()
  # A preview returns at most 50 customers for each sort order, so a large group has people that no preview lists. Everyone whose
  # last known subscription still ran is read again, or their renewal or cancellation would stay unseen.
  for customer in sorted(set(live_signatures(subs))-set(found)):yield customer,spend.get(customer,['active',0])
 for customer,(status,total) in queue():
  live=any(v['customer']==customer and v['signature'][0] in LIVE_SUBSCRIPTION for v in subs.values())
  # Lapsed subscribers and one-time buyers whose spend has not changed have nothing new.
  if not refresh_ownership and status not in LIVE_SUBSCRIPTION and not live and spend.get(customer)==[status,total]:continue
  q=urllib.parse.quote(customer,safe='')
  try:owned=rc_list(key,'/projects/'+project+'/customers/'+q+'/subscriptions')
  except urllib.error.HTTPError as error:
   if error.code!=404 or customer in found:raise
   # Deleted in RevenueCat: nothing more can happen to them.
   for sid in [sid for sid,v in subs.items() if v['customer']==customer]:del subs[sid]
   continue
  for sub in owned:
   if sub.get('environment')!='production' or not sub.get('id') or sub.get('store')=='promotional':continue
   changes,signature=subscription_events(key,project,customer,sub,products,(subs.get(sub['id']) or {}).get('signature'),now,known,resend)
   events+=changes;subs[sub['id']]={'customer':customer,'signature':signature}
  bought=[]
  if one_time or status=='purchase':
   for p in rc_list(key,'/projects/'+project+'/customers/'+q+'/purchases'):
    if p.get('environment')!='production' or not p.get('purchased_at'):continue
    product=products.get(p.get('product_id'),{});usd,_=gross(p.get('revenue_in_usd'));bought.append(usd)
    events.append({'key':'buy:'+str(p.get('id'))[:80],'at':int(p['purchased_at']),'kind':'refund' if p.get('status')=='refunded' else 'purchase','customer':customer,'product':product.get('name',''),'period':product.get('period',''),'store':(p.get('store') or '')[:40],'country':(p.get('country') or '')[:2],'usd':usd,'amount':usd,'currency':'USD'})
  if customer not in found:
   # Without a preview, the status and the spend come from what was just read; the old ones would keep an ended plan active.
   mine=[s for s in owned if s.get('environment')=='production' and s.get('id') and s.get('store')!='promotional']
   plan=next((s for s in mine if s.get('status') in LIVE_SUBSCRIPTION),None) or next(iter(mine),None)
   status=plan['status'] if plan else 'purchase' if bought else 'free'
   total=max(0,round(sum(gross(s.get('total_revenue_in_usd'))[0] for s in mine)+sum(bought),2))
  spend[customer]=[status,total]
 cache['ready']=True;cache['ownershipVersion']=1;cache['trialCancelVersion']=1
 return events
def customers(state,now=None):
 """Import what happened to each RevenueCat customer (trials, subscriptions, renewals, cancellations, expiries, one-time purchases)."""
 now=time.time() if now is None else now
 if now-state.get('customers_at',0)<CUSTOMERS_EVERY:return
 projects=state.setdefault('rc_projects',{});caches=state.setdefault('rc_customers',{});failed=[]
 for app in json.loads(cli('--app-stores'))['apps']:
  slug=app.get('slug','')
  if not re.fullmatch(r'[a-z0-9-]{1,80}',slug):continue
  path=RC_KEYS/('revenuecat-'+slug+'.secret')
  if not path.exists():continue
  try:
   key=path.read_text().strip()
   if slug not in projects:projects[slug]=rc_get(key,'/projects')['items'][0]['id']
   # Work on a copy so a failed import is retried in full next time.
   cache=json.loads(json.dumps(caches.get(slug,{})))
   events=customer_events(key,projects[slug],rc_products(key,projects[slug]),cache,now)
   for start in range(0,len(events),2000):cli('--customers-import',data=json.dumps({'app':app['id'],'project':projects[slug],'events':events[start:start+2000]}))
   caches[slug]=cache
  except (urllib.error.URLError,ValueError,KeyError,IndexError,TypeError,OSError,subprocess.CalledProcessError):failed.append(slug)
 state['customers_at']=now
 if failed:raise RuntimeError('Customer import failed for '+', '.join(failed))
ANALYTICS_EVERY=3600
POSTHOG='https://us.posthog.com'
POSTHOG_KEY=RC_KEYS/'posthog-personal-api-key.secret'
# The apps name failures X_failed or X_timed_out (export_failed, entitlement_resolve_timed_out); X_started counts the attempts of X.
FAILURE=re.compile(r'(_failed|_timed_out)$|^\$exception$')
EVENT_NAME=re.compile(r'\$?[A-Za-z0-9_.:-]{1,80}')
# Paywall and purchase events the apps send (PostHog, November 2026): Captions Bro paywall_viewed and purchase_completed
# (is_trial marks trial starts), Screenshot Bro paywall_shown and purchase_completed, Checklist Routines paywall_shown and
# paywall_purchased, Tennis Tracker paywall_shown and pro_purchased. "$paywall" counts the people who saw any paywall and
# "$purchase" the people who started a trial or bought; people are counted once however many of the events they sent.
PAYWALL_EVENTS=('paywall_viewed','paywall_shown')
PURCHASE_EVENTS=('purchase_completed','paywall_purchased','pro_purchased')
CONVERSION_EVENTS=PAYWALL_EVENTS+PURCHASE_EVENTS
# Results that an Analytics tab counts per day and platform, all versions together: Captions Bro sends transcription_completed
# when it generated captions and video_exported when it saved a video.
OUTCOME_EVENTS=('transcription_completed','video_exported')
# How long a result took, as (event, property in seconds): per day and platform the median and the 90th percentile in
# milliseconds go under "<event>.<property>:p50" and ":p90", with the number of events that had the property as the people.
# The rows of platform 'all' hold the quantiles of all platforms together.
TIMINGS=(('transcription_completed','seconds'),)
def timing_name(event,prop,quantile):return event+'.'+prop+':'+quantile
TIMING_NAMES=tuple(timing_name(e,p,q) for e,p in TIMINGS for q in ('p50','p90'))
# The result that makes a new person "activated" when it happens in the 24 hours after the install, per app.
ACTIVATION={'captions-bro':'video_exported'}
INSTALL_EVENT='Application Installed'
PH_PLATFORM="multiIf(properties.$os IN ('iOS', 'iPadOS'), 'ios', properties.$os = 'macOS', 'mac', properties.$os = 'Android', 'android', properties.$os = 'Windows', 'windows', properties.$os = 'Linux', 'linux', '')"
def ph_text(prop):return "ifNull(toString(properties."+prop+"), '')"
PH_VERSION=ph_text('$app_version')
def ph_query(key,project,sql):return http_json(POSTHOG+'/api/projects/'+str(int(project))+'/query/',{'Authorization':'Bearer '+key,'Content-Type':'application/json'},data=json.dumps({'query':{'kind':'HogQLQuery','query':sql}}).encode(),method='POST',timeout=120)['results']
def ph_projects(key):
 """PostHog projects by app slug: each app's project carries the app's name ("Captions Bro" is captions-bro)."""
 data=http_json(POSTHOG+'/api/projects/?limit=200',{'Authorization':'Bearer '+key})
 return {re.sub(r'[^a-z0-9]+','-',str(p.get('name') or '').lower()).strip('-'):int(p['id']) for p in data.get('results',[]) if p.get('id')}
def failure_events(names):
 """The failure events among some event names, and the attempt events (X_started) of those failures."""
 failures={n for n in names if FAILURE.search(n) and EVENT_NAME.fullmatch(n)}
 bases={re.sub(r'(_failed|_timed_out)$','',n) for n in failures}
 return failures,{n for n in names if n.endswith('_started') and n[:-len('_started')] in bases and EVENT_NAME.fullmatch(n)}
def sql_list(names):return ', '.join("'"+n+"'" for n in sorted(names))
def usage(key,project,days):
 """One app's PostHog usage over 90 days: people per platform and version (all versions under ''), each version's failure, attempt and conversion events with the people who saw a paywall ($paywall) or started a trial or bought ($purchase), and for the last `days` days the daily failures and conversions, and per platform the active, paywall and purchase people and the outcome events."""
 q=lambda sql:ph_query(key,project,sql)
 window="FROM events WHERE timestamp >= now() - INTERVAL 90 DAY"
 paywall="event IN ("+sql_list(PAYWALL_EVENTS)+")";purchase="event IN ("+sql_list(PURCHASE_EVENTS)+")"
 funnel="countIf("+paywall+"), uniqIf(person_id, "+paywall+"), countIf("+purchase+"), uniqIf(person_id, "+purchase+")"
 people="min(timestamp), max(timestamp), uniq(person_id), uniqIf(person_id, timestamp >= now() - INTERVAL 7 DAY), "+funnel
 versions={}
 for platform,version,first,last,users,week,seen,seen_by,bought,bought_by in q("SELECT "+PH_PLATFORM+" AS platform, "+PH_VERSION+" AS version, "+people+" "+window+" GROUP BY platform, version HAVING platform != '' AND version != '' ORDER BY count() DESC LIMIT 1000")+[[p,'',*rest] for p,*rest in q("SELECT "+PH_PLATFORM+" AS platform, "+people+" "+window+" GROUP BY platform HAVING platform != ''")]:
  versions[(platform,version)]={'platform':platform,'version':version,'firstSeen':epoch_ms(first),'lastSeen':epoch_ms(last),'users':users,'weekUsers':week,
                                'events':{k:[n,u] for k,n,u in (('$paywall',seen,seen_by),('$purchase',bought,bought_by)) if n}}
 counts=q("SELECT "+PH_PLATFORM+" AS platform, "+PH_VERSION+" AS version, event, count(), uniq(person_id) "+window+" AND (match(event, '(_failed|_timed_out|_started)$') OR event = '$exception' OR event IN ("+sql_list(CONVERSION_EVENTS)+")) GROUP BY platform, version, event HAVING platform != '' LIMIT 10000")
 failures,attempts=failure_events({row[2] for row in counts})
 conversions={row[2] for row in counts if row[2] in CONVERSION_EVENTS}
 for platform,version,event,n,users in counts:
  if event in failures|attempts|conversions and (platform,version) in versions:versions[(platform,version)]['events'][event]=[n,users]
 # Per day: the people each failure and conversion event happened to by platform and version, and per platform the people
 # active ($active), who saw a paywall ($paywall) and who started a trial or bought ($purchase), and each outcome event.
 since="FROM events WHERE timestamp >= toStartOfDay(now()) - INTERVAL "+str(int(days)-1)+" DAY"
 rows=q("SELECT toString(toDate(timestamp)) AS day, "+PH_PLATFORM+" AS platform, "+PH_VERSION+" AS version, event, count(), uniq(person_id) "+since+" AND event IN ("+sql_list(failures|conversions)+") GROUP BY day, platform, version, event HAVING platform != '' LIMIT 50000") if failures or conversions else []
 outcomes=''.join(", countIf(event = '"+e+"'), uniqIf(person_id, event = '"+e+"')" for e in OUTCOME_EVENTS)
 # A value that is not a number of seconds from 0 to a day is left out, so one bad event cannot stop the import.
 seconds=lambda p:"toFloatOrNull(toString(properties."+p+"))"
 timed=lambda e,p:"event = '"+e+"' AND "+seconds(p)+" >= 0 AND "+seconds(p)+" < 86400"
 quantiles=''.join(", quantileIf(0.5)("+seconds(p)+", "+timed(e,p)+"), quantileIf(0.9)("+seconds(p)+", "+timed(e,p)+"), countIf("+timed(e,p)+")" for e,p in TIMINGS)
 def timing_rows(day,platform,timings):
  out=[]
  for i,(e,p) in enumerate(TIMINGS):
   p50,p90,samples=timings[3*i:3*i+3]
   if samples:out+=[[day,platform,'',timing_name(e,p,name),round(value*1000),samples] for name,value in (('p50',p50),('p90',p90))]
  return out
 for day,platform,n,users,seen,seen_by,bought,bought_by,*results in q("SELECT toString(toDate(timestamp)) AS day, "+PH_PLATFORM+" AS platform, count(), uniq(person_id), "+funnel+outcomes+quantiles+" "+since+" GROUP BY day, platform HAVING platform != '' LIMIT 5000"):
  counts=results[:2*len(OUTCOME_EVENTS)]
  rows+=[[day,platform,'',event,n,u] for event,n,u in (('$active',n,users),('$paywall',seen,seen_by),('$purchase',bought,bought_by),*zip(OUTCOME_EVENTS,counts[::2],counts[1::2])) if event=='$active' or n]
  rows+=timing_rows(day,platform,results[2*len(OUTCOME_EVENTS):])
 # A mean of the platforms' quantiles is not the quantile of all of them, so the import reads that too.
 if TIMINGS:
  for day,*timings in q("SELECT toString(toDate(timestamp)) AS day"+quantiles+" "+since+" AND "+PH_PLATFORM+" != '' GROUP BY day LIMIT 1000"):rows+=timing_rows(day,'all',timings)
 daily=[{'day':day,'platform':platform,'version':version,'event':event,'count':n,'users':users} for day,platform,version,event,n,users in rows]
 return {'versions':list(versions.values()),'days':daily}
# HogQL returns at most 50,000 rows, so the person-days are read in short windows; a full window fails the import, not the figures.
AUDIENCE_DAYS=90
AUDIENCE_WINDOW=10
PH_ROWS=50000
def ad_source(media,attributed=None):
 """Where a person came from: 'ads', 'organic' or 'unknown'. RevenueCat's media source decides, then the app's own Apple Ads lookup (Portrait.attribution and acquisition() in customers.ts have the same rule)."""
 if media and media!='null':return 'organic' if 'organic' in media.lower() else 'ads'
 return {'true':'ads','false':'organic'}.get(str(attributed).lower(),'unknown')
def paid_spans(detail,payments):
 """When a customer had something they paid for, as (start, end) in epoch ms. `payments` are the dates of their subscription
 payments: a subscription counts from the first one since it started (an hour's tolerance), so its trial does not count.
 Grants, Family Sharing and refunded purchases never count. One-time purchases last for good: the apps sell only unlocks."""
 spans=[(min((p for p in payments if p>=s['startsAt']-3600000),default=s['startsAt']),float('inf') if s['access'] else s['endsAt'] or s['periodEndsAt']) for s in detail.get('subscriptions') or [] if s['usd']>0 and s['store']!='promotional' and s.get('ownership')!='family_shared']
 return spans+[(b['at'],float('inf')) for b in detail.get('purchases') or [] if b['usd']>0 and b['status']!='refunded']
def window_rows(key,project,sql,error='Too many rows in one query'):
 """A HogQL query that must return all its rows: at PH_ROWS rows some can be missing, so the import fails."""
 rows=ph_query(key,project,sql+" LIMIT "+str(PH_ROWS))
 if len(rows)>=PH_ROWS:raise ValueError(error)
 return rows
def ph_day(d):return "toDateTime('"+str(d)+" 00:00:00')"
def installs(key,project,start,end,persons,activation=None):
 """The people whose first install ever came on a day from `start` to `end`, as {person: (day, epoch ms, platform, activated)}:
 `activated` when their `activation` event came in the 24 hours after it. Several installs of one person count once, the first
 one, also when the person has more PostHog IDs (`persons`). The day is the day of the events table, as for the active people."""
 first="SELECT person_id AS pid, min(timestamp) AS at, toString(toDate(at)) AS day, argMin("+PH_PLATFORM+", timestamp) AS platform FROM events WHERE event = '"+INSTALL_EVENT+"' AND "+PH_PLATFORM+" != '' GROUP BY person_id HAVING at >= "+ph_day(start)+" AND at < "+ph_day(end+datetime.timedelta(days=1))
 if activation:
  done="SELECT person_id AS pid, timestamp FROM events WHERE event = '"+activation+"' AND timestamp >= "+ph_day(start)+" AND timestamp < "+ph_day(end+datetime.timedelta(days=2))
  sql="SELECT toString(i.pid), i.day, i.at, i.platform, max(e.timestamp >= i.at AND e.timestamp < i.at + INTERVAL 1 DAY) FROM ("+first+") AS i LEFT JOIN ("+done+") AS e ON e.pid = i.pid GROUP BY i.pid, i.day, i.at, i.platform"
 else:sql="SELECT toString(i.pid), i.day, i.at, i.platform, 0 FROM ("+first+") AS i"
 out={}
 for pid,day,at,platform,activated in window_rows(key,project,sql):
  who=persons.get(pid,pid);at=epoch_ms(at)
  if who not in out or at<out[who][1]:out[who]=(day,at,platform,bool(activated))
 # A person with another PostHog ID that installed before `start` is not new.
 others=sorted({p for p,who in persons.items() if who in out})
 for i in range(0,len(others),500):
  for (pid,) in window_rows(key,project,"SELECT DISTINCT toString(person_id) FROM events WHERE event = '"+INSTALL_EVENT+"' AND timestamp < "+ph_day(start)+" AND toString(person_id) IN ("+sql_list(others[i:i+500])+")"):out.pop(persons[pid],None)
 return out
def audience(key,project,days,details,payments,now,activation=None):
 """People active per UTC day, platform and source over the last `days` days, and how many of them were paying customers that day.
 A person counts once a day, on the platform they used last, so the parts add up to the day's total. `details` holds the app's
 RevenueCat customers; without it (None) the paying customers are unknown.
 The people whose first install ever came on a day count on the platform and day of that install: `installs`, the ones among them
 whose `activation` event came in the 24 hours after the install (`activated`), and the ones active again 1, 7 and 30 days later
 (`d1`, `d7`, `d30`; a later day that has not come yet counts 0). When the installs cannot be read, they are not known (None)
 and the people still import."""
 today=datetime.datetime.fromtimestamp(now,datetime.timezone.utc).date();start=today-datetime.timedelta(days=days-1)
 spans={};media={}
 for c,detail in (details or {}).items():
  paid=paid_spans(detail,payments.get(c,()));source=ad_source((detail.get('attributes') or {}).get('$mediaSource'))
  if paid:spans[c]=paid
  if source!='unknown':media[c]=source
 # Every customer is matched, free ones too: several installs of one customer are one person.
 persons=ph_persons(key,project,rc_owners(details or {}))
 source_text=ph_text('$mediaSource');asa_text=ph_text('asa_attributed')
 known=window_rows(key,project,"SELECT toString(id), "+source_text+", "+asa_text+" FROM persons WHERE "+source_text+" != '' OR "+asa_text+" != ''",'Too many attributed people')
 sources={}
 for pid,m,attributed in known:
  who=persons.get(pid,pid);source=ad_source(m,attributed)
  if source=='ads' or sources.get(who,'unknown')=='unknown':sources[who]=source
 sources.update(media)
 seen={};first=start
 while first<=today:
  last=min(today,first+datetime.timedelta(days=AUDIENCE_WINDOW-1))
  rows=window_rows(key,project,"SELECT toString(toDate(timestamp)) AS day, toString(person_id) AS person, argMax("+PH_PLATFORM+", timestamp) AS platform, max(timestamp) AS latest FROM events WHERE timestamp >= "+ph_day(first)+" AND timestamp < "+ph_day(last+datetime.timedelta(days=1))+" AND "+PH_PLATFORM+" != '' GROUP BY day, person",'Too many people in one window')
  for day,pid,platform,latest in rows:
   who=(day,persons.get(pid,pid))
   if who not in seen or latest>seen[who][1]:seen[who]=(platform,latest)
  first=last+datetime.timedelta(days=1)
 out={}
 for (day,who),(platform,_) in seen.items():
  begins=epoch_ms(day+'T00:00:00Z');row=out.setdefault((day,platform,sources.get(who,'unknown')),[0]*7);row[0]+=1
  if any(a<begins+86400000 and b>begins for a,b in spans.get(who,())):row[1]+=1
 try:new=installs(key,project,start,today,persons,activation)
 except Exception as error:
  print('Installs of PostHog project '+str(project)+' unavailable: '+str(error),file=sys.stderr);new=None
 for who,(day,_,platform,activated) in (new or {}).items():
  row=out.setdefault((day,platform,sources.get(who,'unknown')),[0]*7);row[2]+=1;row[3]+=activated
  day=datetime.date.fromisoformat(day)
  for i,n in enumerate((1,7,30)):
   if (str(day+datetime.timedelta(days=n)),who) in seen:row[4+i]+=1
 return {'from':str(start),'to':str(today),'days':[{'day':d,'platform':p,'source':s,'users':u,'customers':None if details is None else n,'installs':None if new is None else i,'activated':a,'d1':d1,'d7':d7,'d30':d30}
                                                    for (d,p,s),(u,n,i,a,d1,d7,d30) in sorted(out.items())]}
def analytics(state,now=None):
 """Import PostHog usage for every app with a PostHog project of the same name (key: ~/.secrets/project-admin/posthog-personal-api-key.secret). The first import reaches back 90 days; later runs refresh the last 3. The first run of each UTC day reads all 90 days again, because phones send events days late, and a source, a linked ID or a refund can become known later."""
 now=time.time() if now is None else now
 if now-state.get('analytics_at',0)<ANALYTICS_EVERY or not POSTHOG_KEY.exists():return
 state['analytics_at']=now
 key=POSTHOG_KEY.read_text().strip()
 if 'ph_projects' not in state or now-state.get('ph_projects_at',0)>86400:state['ph_projects']=ph_projects(key);state['ph_projects_at']=now
 # When the events the import counts change, the next run reads the full 90 days again, as for a new app.
 counted=[*CONVERSION_EVENTS,*OUTCOME_EVENTS,*TIMING_NAMES,INSTALL_EVENT,*(slug+':'+e for slug,e in sorted(ACTIVATION.items()))]
 if state.get('ph_events')!=counted:state['ph_audience_day']={};state['ph_events']=counted
 state.pop('ph_imported',None);audiences=state.setdefault('ph_audience_day',{});today=int(now//86400);failed=[];customers=None
 for app in json.loads(cli('--app-stores'))['apps']:
  slug=app.get('slug','');project=state['ph_projects'].get(slug)
  if not project:continue
  try:
   recent=audiences.get(slug)==today
   cli('--analytics-import',data=json.dumps({'app':app['id'],'project':project,**usage(key,project,3 if recent else 90)}))
   if customers is None:customers=(json.loads(PORTRAITS.read_text()) if PORTRAITS.exists() else {},json.loads(cli('--subscription-payments'))['apps'])
   portraits,payments=customers
   details={c:v['detail'] for c,v in portraits[slug].items() if v.get('detail')} if slug in portraits else None
   cli('--audience-import',data=json.dumps({'app':app['id'],**audience(key,project,3 if recent else AUDIENCE_DAYS,details,payments.get(str(app['id']),{}),now,ACTIVATION.get(slug))}))
   audiences[slug]=today
  except (urllib.error.URLError,ValueError,KeyError,IndexError,TypeError,OSError,subprocess.CalledProcessError):failed.append(slug)
 if failed:raise RuntimeError('Analytics import failed for '+', '.join(failed))
SENTRY_EVERY=3600
SENTRY_API='https://us.sentry.io/api/0'
SENTRY_ORG='nineva-studios'
SENTRY_KEY=RC_KEYS/'sentry-read.secret'
def sentry_get(key,path):return http_json(SENTRY_API+path,{'Authorization':'Bearer '+key},timeout=60)
def sentry_platform(name):
 """The log platform of a Sentry project platform: android, apple-ios, apple-macos, cocoa, ..."""
 name=(name or '').lower()
 return 'android' if 'android' in name else 'mac' if 'macos' in name else 'ios' if name.startswith(('apple','cocoa','ios')) else ''
def release_version(name):
 """The app version in a Sentry release name: com.smashyapps.captionsbro@0.1.18+27 is 0.1.18."""
 return (name or '').split('@',1)[-1].split('+',1)[0].strip()
def sentry_project(key,project,first_releases):
 """One Sentry project: per release its sessions, users, crash-free rates and new issues, and the errors and crashes first seen in the last 90 days that hit at least two people. Issues found in the project's first three days predate Sentry, not a release, and are left out."""
 pid=str(project['id']);platform=sentry_platform(project.get('platform'));base='/organizations/'+SENTRY_ORG
 if not platform:return [],[]
 new={r.get('version'):int(r.get('newGroups') or 0) for r in sentry_get(key,base+'/releases/?project='+pid+'&per_page=100')}
 sessions=sentry_get(key,base+'/sessions/?project='+pid+'&field=sum(session)&field=count_unique(user)&field=crash_free_rate(session)&field=crash_free_rate(user)&groupBy=release&statsPeriod=90d&interval=1d&per_page=100')
 releases=[]
 for group in sessions.get('groups',[]):
  name=(group.get('by') or {}).get('release') or '';totals=group.get('totals') or {}
  if not name or not release_version(name):continue
  releases.append({'platform':platform,'version':release_version(name),'release':name,'sessions':int(totals.get('sum(session)') or 0),'users':int(totals.get('count_unique(user)') or 0),
                   'crashFreeUsers':totals.get('crash_free_rate(user)'),'crashFreeSessions':totals.get('crash_free_rate(session)'),'newIssues':new.get(name,0),
                   'url':'https://'+SENTRY_ORG+'.sentry.io/issues/?'+urllib.parse.urlencode({'project':pid,'query':'firstRelease:"'+name+'"'})})
 started=epoch_ms(project.get('firstEvent'));issues=[]
 for issue in sentry_get(key,base+'/issues/?'+urllib.parse.urlencode({'project':pid,'query':'firstSeen:-90d level:[error,fatal]','sort':'user','statsPeriod':'90d','limit':100})):
  first=epoch_ms(issue.get('firstSeen'))
  if not first or (started and first<started+3*86400000) or int(issue.get('userCount') or 0)<2 or not re.fullmatch(r'[0-9]{1,20}',str(issue.get('id'))):continue
  # The release an issue first appeared in never changes, so it is read once.
  if issue['id'] not in first_releases:first_releases[issue['id']]=release_version(((sentry_get(key,base+'/issues/'+issue['id']+'/').get('firstRelease')) or {}).get('version'))
  issues.append({'id':issue['id'],'shortId':issue.get('shortId') or '','platform':platform,'title':issue.get('title') or '','culprit':issue.get('culprit') or '','level':issue.get('level') or 'error','unhandled':bool(issue.get('isUnhandled')),
                 'status':issue.get('status') or '','substatus':issue.get('substatus') or '','firstSeen':first,'lastSeen':epoch_ms(issue.get('lastSeen')) or first,'events':int(issue.get('count') or 0),'users':int(issue.get('userCount') or 0),
                 'version':first_releases[issue['id']],'url':issue.get('permalink') or ''})
 return releases,issues
def merge_releases(rows):
 """One row per platform and version when several Sentry projects report the same app: people and sessions add up, rates are weighted by them."""
 merged={}
 for r in rows:
  key=(r['platform'],r['version']);a=merged.get(key)
  if a is None:merged[key]=dict(r);continue
  def weighted(field,weight):
   pairs=[(x[field],x[weight]) for x in (a,r) if x[field] is not None and x[weight]];total=sum(w for _,w in pairs)
   return sum(v*w for v,w in pairs)/total if total else None
  keep=a if a['sessions']>=r['sessions'] else r
  merged[key]={**keep,'sessions':a['sessions']+r['sessions'],'users':a['users']+r['users'],'crashFreeUsers':weighted('crashFreeUsers','users'),'crashFreeSessions':weighted('crashFreeSessions','sessions'),'newIssues':a['newIssues']+r['newIssues']}
 return list(merged.values())
def sentry(state,now=None):
 """Import Sentry crash-free releases and new issues for every app linked to Sentry projects in its Edit dialog (read-only key: ~/.secrets/project-admin/sentry-read.secret)."""
 now=time.time() if now is None else now
 if now-state.get('sentry_at',0)<SENTRY_EVERY or not SENTRY_KEY.exists():return
 state['sentry_at']=now
 key=SENTRY_KEY.read_text().strip()
 projects={p['slug']:p for p in sentry_get(key,'/organizations/'+SENTRY_ORG+'/projects/')}
 first_releases=state.setdefault('sentry_first_releases',{});failed=[]
 for app in json.loads(cli('--app-stores'))['apps']:
  slugs=[s for s in app.get('sentry') or [] if s in projects]
  if not slugs:continue
  try:
   releases=[];issues=[]
   for slug in slugs:
    r,i=sentry_project(key,projects[slug],first_releases);releases+=r;issues+=i
   cli('--sentry-import',data=json.dumps({'app':app['id'],'releases':merge_releases(releases),'issues':issues}))
  except (urllib.error.URLError,ValueError,KeyError,IndexError,TypeError,AttributeError,OSError,subprocess.CalledProcessError):failed.append(app.get('slug',''))
 if failed:raise RuntimeError('Sentry import failed for '+', '.join(failed))
PORTRAITS_EVERY=3600
RC_DETAIL_EVERY=6*3600
RC_DETAIL_BATCH=40
RC_DISCOVERY_BATCH=40
PORTRAIT_ACTIVITY_BATCH=100
# The panel accepts the same number (PORTRAIT_LIMIT in AppLog.kt). An app above it gets no customer updates at all.
PORTRAIT_LIMIT=20000
# Raised when rc_detail keeps something new, so every cached customer is read again (RC_DETAIL_BATCH at a time).
RC_DETAIL_VERSION=4
PORTRAITS=STATE/'portraits.json'
CUSTOMER_ID=re.compile(r'[A-Za-z0-9$:._@+-]{1,200}')
PERSON_ID=re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')
OPAQUE_ID=re.compile(r'(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{20,}')
# Device and advertising IDs, IP addresses, push tokens and precise location identify a person and say nothing the owner needs:
# they stay out of the panel. Contact details (name, email, phone) are kept only as RevenueCat attributes, where the apps set them
# so the owner knows who a customer is; PostHog properties and event properties drop them too.
CONTACT=r'e-?mail\w*|\w*_email|(first_|last_|full_|display_?|user_?)?name|phone\w*|\w*phone_?number'
TRACKING=r'ip|ip_?address|idfa|idfv|gps_?ad_?id|android_?id|amazon_?ad_?id|device_?id|\w*tokens?|geoip_(latitude|longitude|postal_code|accuracy_radius|city_confidence|subdivision_2_code|subdivision_2_name)|raw_user_agent|creator_event_uuid'
IDENTIFIERS=re.compile(r'(?i)^\$?(initial_)?('+TRACKING+r')$')
PRIVATE=re.compile(r'(?i)^\$?(initial_)?('+CONTACT+'|'+TRACKING+r')$')
# Bookkeeping events say nothing about what someone did; app opens and closes are already sessions.
PH_NOISE=('$set','$identify','$create_alias','$groupidentify','$feature_flag_called','$feature_view','$feature_interaction','$pageleave','Application Opened','Application Backgrounded')
PH_SESSION_BOUNDARIES=('$pageleave','Application Opened','Application Backgrounded')
PH_TRAIL_LIMIT=400
def sql_text(value):return "'"+str(value).replace('\\','\\\\').replace("'","\\'")+"'"
def plain(value,limit=120):
 """A short display value of a JSON property value."""
 text=value if isinstance(value,str) else json.dumps(value,separators=(',',':'))
 return text[:limit]
def rc_detail(key,project,customer,products,entitlements,base_customer=None,full=True,before_request=None):
 """What RevenueCat knows about one customer: when and where they were last seen, active entitlements, attribution and other attributes, their other IDs, subscriptions and one-time purchases."""
 base='/projects/'+project+'/customers/'+urllib.parse.quote(customer,safe='')
 c=base_customer if base_customer is not None else rc_get(key,base);time.sleep(0.12)
 listing=lambda path,limit:rc_list(key,path,limit,**({'before_request':before_request} if before_request else {}))
 attributes={str(a['name'])[:80]:plain(a.get('value'),200) for a in listing(base+'/attributes?limit=100',300) if a.get('name') and a.get('value') not in (None,'') and not IDENTIFIERS.match(str(a['name']))} if full else {}
 aliases=[a['id'] for a in listing(base+'/aliases?limit=100',50) if a.get('id') and a['id']!=customer][:20] if full else []
 subs=[]
 for s in listing(base+'/subscriptions?limit=100',100):
  if s.get('environment')!='production':continue
  p=products.get(s.get('product_id'),{})
  subs.append({'product':p.get('name',''),'period':p.get('period',''),'store':(s.get('store') or '')[:40],'status':(s.get('status') or '')[:30],'autoRenew':(s.get('auto_renewal_status') or '')[:30],'ownership':(s.get('ownership') or '')[:30],
               'startsAt':int(s.get('starts_at') or 0),'periodStartsAt':int(s.get('current_period_starts_at') or 0),'periodEndsAt':int(s.get('current_period_ends_at') or 0),'endsAt':int(s.get('ends_at') or 0),
               'priceUsd':p.get('priceUsd'),**({'otherStoreUsd':p['otherStoreUsd']} if p.get('otherStoreUsd') else {}),'access':bool(s.get('gives_access')),'usd':gross(s.get('total_revenue_in_usd'))[0],'country':(s.get('country') or '')[:2],'offering':(s.get('presented_offering_id') or '')[:80]})
 buys=[]
 for b in listing(base+'/purchases?limit=100',100):
  if b.get('environment')!='production':continue
  p=products.get(b.get('product_id'),{})
  buys.append({'product':p.get('name',''),'store':(b.get('store') or '')[:40],'at':int(b.get('purchased_at') or 0),'usd':gross(b.get('revenue_in_usd'))[0],'status':(b.get('status') or '')[:30],'country':(b.get('country') or '')[:2],'offering':(b.get('presented_offering_id') or '')[:80]})
 active=[entitlements.get(e.get('entitlement_id'),e.get('entitlement_id') or '') for e in ((c.get('active_entitlements') or {}).get('items') or [])]
 experiment=c.get('experiment') if isinstance(c.get('experiment'),dict) else {}
 return {'firstSeen':int(c.get('first_seen_at') or 0),'lastSeen':int(c.get('last_seen_at') or 0),'appVersion':(c.get('last_seen_app_version') or '')[:40],'country':(c.get('last_seen_country') or '')[:2],
         'platform':(c.get('last_seen_platform') or '')[:20],'platformVersion':(c.get('last_seen_platform_version') or '')[:60],'entitlements':[e for e in active if e][:10],'attributes':attributes,'aliases':aliases,
         'subscriptions':sorted(subs,key=lambda s:-s['startsAt'])[:30],'purchases':sorted(buys,key=lambda b:-b['at'])[:50],
         'experiment':{'name':plain(experiment.get('name') or experiment.get('id') or '',80),'variant':plain(experiment.get('variant') or '',40)} if experiment else None}
def rc_portrait_state(detail):
 """Classify directory customers from production history, never from the absence of an audience-preview match."""
 subs=detail.get('subscriptions') or [];buys=detail.get('purchases') or []
 plan=next((s for s in subs if s['access'] and s['store']!='promotional'),None) or next((s for s in subs if s['access']),None) or next(iter(subs),None)
 status=plan['status'] if plan else 'purchase' if buys else 'free'
 spent=round(sum(s['usd'] for s in subs)+sum(b['usd'] for b in buys),2)
 return [status,max(0,spent)]
def live_signatures(subs):
 """Each customer's live subscription states from the event import. A cancellation changes neither the status nor the spend,
 so the portrait import compares these too; otherwise a cancelled trial waits for the slow rotation and counts as a charge."""
 out={}
 for sub in subs.values():
  if sub['signature'][0] in LIVE_SUBSCRIPTION:out.setdefault(sub['customer'],[]).append(sub['signature'])
 return out
class RcPacer:
 """At most six customer-information requests per second per project, shared by its workers."""
 def __init__(self):self.lock=threading.Lock();self.next=0
 def __call__(self):
  with self.lock:
   now=time.monotonic();slot=max(now,self.next);self.next=slot+1/6
  if slot>now:time.sleep(slot-now)
def merge_customers(key,project,directory,known):
 """RevenueCat joins a person's IDs: its directory lists only the newest ID, but the billing import keeps the ID that bought.
 Without this step, that person is two customers with one subscription. Keeps the billing ID, which the events also use.
 Returns the directory, the billing customers and, for each joined customer, the directory ID that they replace."""
 directory=dict(directory);known=dict(known);joined={}
 for c in sorted(set(known)-set(directory)):
  try:current=rc_get(key,'/projects/'+project+'/customers/'+urllib.parse.quote(c,safe='')).get('id')
  except urllib.error.HTTPError as error:
   if error.code!=404:raise
   continue
  time.sleep(0.12)
  if not current or current==c:continue
  # The billing import can hold two IDs of one person after a merge: keep only one of them.
  if current in known or current in joined.values():del known[c]
  elif current in directory:directory[c]=directory.pop(current);joined[c]=current
 return directory,known,joined
def backfill_customers(state):
 """Complete the directory now with production billing summaries. Resume from committed batches; full profile enrichment
 remains the hourly portrait import's job. The caller holds the maintenance lock."""
 cache=json.loads(PORTRAITS.read_text()) if PORTRAITS.exists() else {};apps=[];failed=[]
 for app in json.loads(cli('--app-stores'))['apps']:
  slug=app.get('slug','');project=state.get('rc_projects',{}).get(slug);path=RC_KEYS/('revenuecat-'+slug+'.secret')
  if not re.fullmatch(r'[a-z0-9-]{1,80}',slug) or not project or not path.exists():continue
  key=path.read_text().strip();listed=rc_list(key,'/projects/'+project+'/customers?limit=100',PORTRAIT_LIMIT+1)
  if len(listed)>PORTRAIT_LIMIT:raise ValueError('Customer directory exceeds portrait limit')
  directory={c['id']:c for c in listed if CUSTOMER_ID.fullmatch(c.get('id',''))}
  known={c:v for c,v in ((state.get('rc_customers',{}).get(slug) or {}).get('customers') or {}).items() if CUSTOMER_ID.fullmatch(c)}
  directory,known,_=merge_customers(key,project,directory,known)
  discovered=len(set(directory)|set(known))
  if discovered>PORTRAIT_LIMIT:raise ValueError('Customer directory exceeds portrait limit')
  details=cache.setdefault(slug,{})
  todo=sorted((c for c in directory if c not in details),key=lambda c:-(directory[c].get('last_seen_at') or 0))
  apps.append({'app':app['id'],'slug':slug,'project':project,'key':key,'directory':directory,'known':known,'todo':todo,
               'products':rc_products(key,project) if todo else {},'pacer':RcPacer(),'buffer':[],'done':0,'discovered':discovered})
 def read(job):
  app,c=job
  try:
   detail=rc_detail(app['key'],app['project'],c,app['products'],{},base_customer=app['directory'][c],full=False,before_request=app['pacer'])
   status,spent=app['known'].get(c) or rc_portrait_state(detail)
   return app,{'id':c,'status':status,'spent':spent,'revenuecat':detail},None
  except (urllib.error.URLError,ValueError,KeyError,TypeError,OSError) as error:return app,None,type(error).__name__
 def flush(app):
  rows=app['buffer']
  if not rows:return
  pending=len(app['todo'])-app['done']-len(rows)
  result=json.loads(cli('--portraits-import',data=json.dumps({'app':app['app'],'project':app['project'],
   'links':{'discovered':app['discovered'],'pending':pending},'customers':rows})))
  if result.get('customers')!=len(rows):raise RuntimeError('Backfill batch was not fully imported')
  for c in rows:cache[app['slug']][c['id']]={'at':time.time(),'v':0,'sig':[c['status'],c['spent']],'detail':c['revenuecat']}
  temp=STATE/'portraits.tmp';temp.write_text(json.dumps(cache));temp.chmod(0o600);temp.replace(PORTRAITS)
  app['done']+=len(rows);app['buffer']=[]
  print(json.dumps({'app':app['slug'],'imported':app['discovered']-pending,'discovered':app['discovered'],'pending':pending}),flush=True)
 # Interleave apps so smaller apps and their users do not wait behind Captions Bro.
 jobs=[job for group in itertools.zip_longest(*[[(a,c) for c in a['todo']] for a in apps]) for job in group if job]
 with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
  futures=[pool.submit(read,job) for job in jobs]
  for future in concurrent.futures.as_completed(futures):
   app,customer,error=future.result()
   if error:failed.append(app['slug']+': '+error);continue
   app['buffer'].append(customer)
   if len(app['buffer'])>=20:flush(app)
 for app in apps:flush(app)
 if failed:raise RuntimeError('Some billing summaries failed: '+', '.join(sorted(set(failed))))
 return {a['slug']:a['discovered'] for a in apps}
# Any name HogQL can quote: no backticks, backslashes or control characters.
PROPERTY_NAME=re.compile(r'[^`\\\x00-\x1f]{1,200}')
PH_PROPERTY_LIMIT=300
def ph_custom_properties(key,project):
 """The app's own (not $-prefixed, not private) event property names. PostHog refuses queries that compute on the whole
 properties column, so the event trail names each property it reads. When PostHog won't list them, the trail goes without
 event properties rather than failing the app's import."""
 base=POSTHOG+'/api/projects/%d/property_definitions/'%int(project);url=base+'?type=event&limit=500';names=[]
 keep=lambda n:not n.startswith('$') and PROPERTY_NAME.fullmatch(n) and not PRIVATE.match(n)
 try:
  while url.startswith(base) and len(names)<PH_PROPERTY_LIMIT:
   data=http_json(url,{'Authorization':'Bearer '+key},timeout=60)
   names+=[n for n in (str(r.get('name') or '') for r in data.get('results') or []) if keep(n)]
   url=data.get('next') or ''
 except (urllib.error.URLError,ValueError,TypeError,OSError):return []
 return names[:PH_PROPERTY_LIMIT]
def rc_owners(details):
 """Every RevenueCat ID, aliases included, by its customer. A customer's own ID wins over another customer's alias."""
 owners={c:c for c in details}
 for c,detail in details.items():
  for alias in (detail or {}).get('aliases') or []:
   if CUSTOMER_ID.fullmatch(alias):owners.setdefault(alias,c)
 return owners
def ph_persons(key,project,owners):
 """The PostHog persons of RevenueCat customers, by person ID. `owners` maps every RevenueCat ID, aliases included, to its customer."""
 if not owners:return {}
 # Each half needs its own LIMIT: HogQL cuts a SELECT without one to 100 rows. Batches keep a large directory under that limit.
 every=list(owners);persons={}
 for start in range(0,len(every),1000):
  ids=', '.join(sql_text(i) for i in every[start:start+1000])
  for rc,pid in ph_query(key,project,"SELECT distinct_id, toString(person_id) FROM person_distinct_ids WHERE distinct_id IN ("+ids+") LIMIT 10000 UNION ALL SELECT toString(properties.rc_user_id), toString(id) FROM persons WHERE toString(properties.rc_user_id) IN ("+ids+") LIMIT 10000"):
   if rc in owners and PERSON_ID.fullmatch(str(pid)):persons[str(pid)]=owners[rc]
 return persons
def ph_people(key,project,owners,names=()):
 """PostHog activity of RevenueCat customers over 180 days. Apps identify people by their RevenueCat ID (the distinct_id) or keep it in
 the rc_user_id person property; `owners` maps every RevenueCat ID, aliases included, to its customer. A customer seen on several
 devices or installs counts as one person."""
 q=lambda sql:ph_query(key,project,sql)
 persons=ph_persons(key,project,owners)
 if not persons:return {}
 pids=', '.join(sql_text(p) for p in persons)
 who="transform(toString(person_id), ["+pids+"], ["+', '.join(sql_text(c) for c in persons.values())+"], '') AS customer"
 scope="FROM events WHERE person_id IN ("+pids+") AND timestamp >= now() - INTERVAL 180 DAY"
 text=ph_text
 out={}
 # The device's language: $locale ("uk-UA") from the mobile SDKs, $browser_language from posthog-js. PostHog iOS SDKs before
 # 4.0 put the app's own language in $locale (a bare "en" for an English-only app on a French phone), so those are skipped.
 locale="if("+text('$lib')+" = 'posthog-ios' AND toInt64OrZero(splitByChar('.', "+text('$lib_version')+")[1]) < 4, '', coalesce(nullIf("+text('$locale')+", ''), nullIf("+text('$browser_language')+", ''), ''))"
 for c,first,last,events,days,sessions,versions,device,os_name,os_version,version,first_version,locale in q("SELECT "+who+", min(timestamp), max(timestamp), count(), uniq(toDate(timestamp)), uniq(properties.$session_id), arraySlice(groupUniqArray("+text('$app_version')+"), 1, 12), argMax("+text('$device_model')+", timestamp), argMax("+text('$os')+", timestamp), argMax("+text('$os_version')+", timestamp), argMax("+text('$app_version')+", timestamp), argMin("+text('$app_version')+", timestamp), argMaxIf("+locale+", timestamp, "+locale+" != '') "+scope+" GROUP BY customer"):
  if c:out[c]={'persons':[p for p,o in persons.items() if o==c][:10],'firstSeen':epoch_ms(first),'lastSeen':epoch_ms(last),'events':events,'days':days,'sessions':sessions,'versions':[v[:40] for v in versions if v],
               'device':device[:60],'os':os_name[:30],'osVersion':os_version[:30],'appVersion':version[:40],'firstVersion':first_version[:40],'locale':locale.split('@')[0].split('.')[0].replace('_','-')[:20],'properties':{},'daily':[],'top':[],'recent':[]}
 for pid,props in q("SELECT toString(id), properties FROM persons WHERE id IN ("+pids+")"):
  props=json.loads(props) if isinstance(props,str) else props or {}
  if persons.get(pid) in out:out[persons[pid]]['properties'].update({str(k)[:80]:plain(v,200) for k,v in list(props.items())[:300] if not PRIVATE.match(str(k)) and v not in (None,'')})
 for c,day,events,sessions in q("SELECT "+who+", toString(toDate(timestamp)) AS day, count(), uniq(properties.$session_id) "+scope+" GROUP BY customer, day ORDER BY day LIMIT 50000"):
  if c in out:out[c]['daily'].append([day,events,sessions])
 for c,event,n,last in q("SELECT "+who+", event, count() AS n, max(timestamp) "+scope+" GROUP BY customer, event ORDER BY n DESC LIMIT 40 BY customer LIMIT 50000"):
  if c in out and EVENT_NAME.fullmatch(event):out[c]['top'].append([event,n,epoch_ms(last)])
 noise=', '.join(sql_text(e) for e in PH_NOISE)
 in_trail="event NOT IN ("+noise+")"
 session_id=text('$session_id')
 # Use all activity in the window to time sessions, including lifecycle events omitted from the trail.
 # Keep only the newest timings that could overlap the bounded trail, ordered by the last visible action.
 timing_noise=sql_list(set(PH_NOISE)-set(PH_SESSION_BOUNDARIES))
 session_spans=("SELECT "+who+", "+session_id+" AS session_key, "
  "dateDiff('millisecond', min(timestamp), max(timestamp)) AS duration_ms, "
  "maxIf(timestamp, "+in_trail+") AS last_action, countIf("+in_trail+") AS trail_events "+scope+
  " AND "+session_id+" != '' AND event NOT IN ("+timing_noise+") GROUP BY customer, session_key")
 timings={}
 for p in out.values():p['sessionUsage']={'totalMs':0,'count':0,'longestMs':0}
 for c,total,count,longest,latest in q("SELECT customer, sum(duration_ms), countIf(duration_ms > 0), max(duration_ms), "
   "arraySlice(arrayReverseSort(groupArrayIf(tuple(last_action, session_key, duration_ms), trail_events > 0)), 1, "+str(PH_TRAIL_LIMIT)+") "
   "FROM ("+session_spans+") GROUP BY customer"):
  if c in out:
   out[c]['sessionUsage']={'totalMs':total,'count':count,'longestMs':longest}
   timings[c]={session:duration for _,session,duration in latest}
 # Each kept event's own properties (`names`) as [name, value] pairs, read only for the rows the trail keeps; properties the
 # event doesn't have (NULL) are left out.
 pairs=', '.join("tuple(%s, toString(properties.`%s`))"%(sql_text(n),n) for n in names)
 custom="toJSONString(arrayFilter(x -> x.2 IS NOT NULL, [%s]))"%pairs if names else "'[]'"
 trail=("SELECT "+who+", timestamp, event, "+session_id+" AS session, "+text('$app_version')+" AS version, "+text('$screen_name')+" AS screen, "+text('$os')+" AS os_name, properties "
  +scope+" AND "+in_trail+" ORDER BY timestamp DESC LIMIT "+str(PH_TRAIL_LIMIT)+" BY customer")
 # HogQL caps a query without its own LIMIT at 100 rows, so the outer query carries it.
 rows=q("SELECT customer, timestamp, event, session, version, screen, "+custom+", os_name FROM ("+trail+") ORDER BY timestamp DESC LIMIT 50000")
 # Properties sent with most kinds of event (app version, build, distribution, ...) describe the app, not the action, and IDs
 # (session and request IDs) say nothing to a reader: both are left out.
 seen={};parsed=[]
 for row in rows:
  try:pairs=[(str(k),v) for k,v in json.loads(row[6])]
  except (ValueError,TypeError):pairs=[]
  parsed.append(pairs)
  for k,_ in pairs:seen.setdefault(k,set()).add(row[2])
 kinds=len({row[2] for row in rows})
 context={k for k,events in seen.items() if len(events)>=max(4,0.6*kinds)}
 for row,pairs in zip(rows,parsed):
  c,at,event,session,version,screen=row[:6];os_name=row[7] if len(row)>7 else ''
  if c not in out or not EVENT_NAME.fullmatch(event):continue
  detail={k[:40]:plain(v,80) for k,v in pairs if k not in context and not PRIVATE.match(k) and v not in (None,'') and not OPAQUE_ID.fullmatch(plain(v,80))}
  out[c]['recent'].append([epoch_ms(at),event,session[:80],version[:40],screen[:80],dict(list(detail.items())[:8]),os_name[:30]])
  if session in timings.get(c,{}):out[c].setdefault('sessionDurations',{})[session[:80]]=timings[c][session]
 return out
def sentry_pages(key,path,pages=10):
 """Rows of a paginated Sentry list, following its Link header."""
 url=SENTRY_API+path;rows=[]
 for _ in range(pages):
  request=urllib.request.Request(url,headers={'Accept':'application/json','Authorization':'Bearer '+key})
  with urllib.request.urlopen(request,timeout=60) as response:body=json.loads(response.read() or b'{}');link=response.headers.get('Link') or ''
  rows+=body.get('data',[]) if isinstance(body,dict) else body
  following=re.search(r'<([^>]+)>;\s*rel="next";\s*results="true"',link)
  if not following or not re.match(r'https://([a-z]+\.)?sentry\.io/api/0/',following.group(1)):break
  url=following.group(1)
 return rows
def sentry_people(key,projects,owners):
 """Errors and crashes of RevenueCat customers in the last 90 days, per issue with the days they happened. Apps set the Sentry user ID
 to the RevenueCat ID or tag events with rc_user_id."""
 out={};ids=list(owners)
 for project in projects:
  platform=sentry_platform(project.get('platform'))
  for start in range(0,len(ids),40):
   chunk=', '.join(json.dumps(i) for i in ids[start:start+40])
   params=[('dataset','errors'),*[('field',f) for f in ('user.id','tags[rc_user_id]','issue.id','issue','title','level','error.handled','release','timestamp.to_day','count()','min(timestamp)','max(timestamp)')],
           ('query','user.id:['+chunk+'] OR rc_user_id:['+chunk+']'),('statsPeriod','90d'),('per_page','100'),('sort','-max(timestamp)'),('project',str(project['id']))]
   for row in sentry_pages(key,'/organizations/'+SENTRY_ORG+'/events/?'+urllib.parse.urlencode(params)):
    c=owners.get(row.get('user.id')) or owners.get(row.get('tags[rc_user_id]'));issue=str(row.get('issue.id') or '')
    if not c or not re.fullmatch(r'[0-9]{1,20}',issue):continue
    n=int(row.get('count()') or 0);first=epoch_ms(row.get('min(timestamp)'));last=epoch_ms(row.get('max(timestamp)'))
    person=out.setdefault(c,{'issues':{},'days':[]})
    i=person['issues'].setdefault(issue,{'id':issue,'shortId':str(row.get('issue') or '')[:60],'title':str(row.get('title') or '')[:200],'level':str(row.get('level') or 'error')[:10],'unhandled':False,'platform':platform,'events':0,'firstSeen':first,'lastSeen':last,'versions':[]})
    i['events']+=n;i['firstSeen']=min(i['firstSeen'],first);i['lastSeen']=max(i['lastSeen'],last);i['unhandled']=i['unhandled'] or str(row.get('error.handled'))=='0'
    version=release_version(row.get('release'))
    if version and version not in i['versions']:i['versions'].append(version[:40])
    person['days'].append([str(row.get('timestamp.to_day') or '')[:10],issue,n])
 return {c:{'issues':sorted(p['issues'].values(),key=lambda i:-i['lastSeen'])[:100],'days':p['days'][:1000]} for c,p in out.items()}
def portraits(state,now=None):
 """Import RevenueCat customers including free users, with linked PostHog activity and Sentry errors. The complete directory
 is paginated; new directory-only customers are checked in bounded batches before their payment state is shown."""
 now=time.time() if now is None else now
 if now-state.get('portraits_at',0)<PORTRAITS_EVERY:return
 state['portraits_at']=now
 cache=json.loads(PORTRAITS.read_text()) if PORTRAITS.exists() else {}
 ph_key=POSTHOG_KEY.read_text().strip() if POSTHOG_KEY.exists() else None
 se_key=SENTRY_KEY.read_text().strip() if SENTRY_KEY.exists() else None
 se_projects=None;failed=set()
 for app in json.loads(cli('--app-stores'))['apps']:
  slug=app.get('slug','');path=RC_KEYS/('revenuecat-'+slug+'.secret');project=state.get('rc_projects',{}).get(slug)
  imported=state.get('rc_customers',{}).get(slug) or {};known=imported.get('customers') or {};live=live_signatures(imported.get('subs') or {})
  if not re.fullmatch(r'[a-z0-9-]{1,80}',slug) or not path.exists() or not project:continue
  try:
   key=path.read_text().strip()
   listed=rc_list(key,'/projects/'+project+'/customers?limit=100',PORTRAIT_LIMIT+1)
   if len(listed)>PORTRAIT_LIMIT:raise ValueError('Customer directory exceeds portrait limit')
   directory={c['id']:c for c in listed if CUSTOMER_ID.fullmatch(c.get('id',''))}
   directory,chosen,joined=merge_customers(key,project,directory,{c:v for c,v in known.items() if CUSTOMER_ID.fullmatch(c)})
   # Read a customer again when their IDs are first joined, so they take over the other ID's details and activity.
   for c,current in joined.items():
    saved=cache.get(slug,{})
    if c in saved and (current in saved or current not in (saved[c]['detail'].get('aliases') or [])):saved[c]={**saved[c],'sig':None,'activityAt':0}
   all_ids=set(directory)|set(chosen)
   if len(all_ids)>PORTRAIT_LIMIT:raise ValueError('Customer directory exceeds portrait limit')
   details={c:v for c,v in cache.get(slug,{}).items() if c in all_ids}
   for c in directory:
    if c not in chosen and c in details:chosen[c]=rc_portrait_state(details[c]['detail'])
   products=entitlements=None
   # New customers and those whose plan, renewal or spend changed are read now; of the rest, at most RC_DETAIL_BATCH of the oldest per run.
   changed=[c for c,v in chosen.items() if c not in details or details[c]['sig']!=[*v,*live.get(c,[])]]
   # Upcoming charges without a catalog price are refreshed before the general six-hour rotation.
   def missing_upcoming_price(c):
    return any(s.get('access') and s.get('autoRenew')=='will_renew' and not s.get('priceUsd') and not s.get('otherStoreUsd') and
               now*1000<(s.get('periodEndsAt') or s.get('endsAt') or 0)<(now+9*86400)*1000
               for s in (details.get(c,{}).get('detail') or {}).get('subscriptions',[]))
   stale=sorted((c for c in chosen if c not in changed and (missing_upcoming_price(c) or details[c].get('v')!=RC_DETAIL_VERSION or now-details[c]['at']>=RC_DETAIL_EVERY)),key=lambda c:(not missing_upcoming_price(c),details[c].get('v')==RC_DETAIL_VERSION,details[c]['at']))
   new=sorted((c for c in directory if c not in chosen),key=lambda c:-(directory[c].get('last_seen_at') or 0))[:RC_DISCOVERY_BATCH]
   for c in changed+new+stale[:RC_DETAIL_BATCH]:
    known_detail=details.get(c)
    if products is None:
     products=rc_products(key,project)
     entitlements={e['id']:(e.get('display_name') or e.get('lookup_key') or e['id'])[:60] for e in rc_list(key,'/projects/'+project+'/entitlements?limit=100') if e.get('id')}
    try:
     detail=rc_detail(key,project,c,products,entitlements)
     signature=chosen[c] if c in known else rc_portrait_state(detail)
     chosen[c]=signature
     details[c]={'at':now,'v':RC_DETAIL_VERSION,'sig':[*signature,*live.get(c,[])],'detail':detail,'activityAt':(known_detail or {}).get('activityAt',0)}
    except (urllib.error.URLError,ValueError,KeyError,TypeError,OSError):
     if not known_detail:raise
   # Rotate enrichment through the directory. Re-reading every person's full event trail in one run exceeds the host timeout.
   activity=sorted(chosen,key=lambda c:((details.get(c) or {}).get('activityAt',0),-((directory.get(c) or {}).get('last_seen_at') or ((details.get(c) or {}).get('detail') or {}).get('lastSeen') or 0)))[:PORTRAIT_ACTIVITY_BATCH]
   owners=rc_owners({c:(details.get(c) or {}).get('detail') for c in activity})
   links={'discovered':len(all_ids),'pending':len(all_ids-set(chosen))};ph={};se={}
   ph_project=(state.get('ph_projects') or {}).get(slug)
   try:
    if ph_key and ph_project:
     # Keep per-query result caps from cutting off free users' trails as the directory grows.
     names=ph_custom_properties(ph_key,ph_project)
     for start in range(0,len(activity),50):
      batch=set(activity[start:start+50]);ph.update(ph_people(ph_key,ph_project,{alias:c for alias,c in owners.items() if c in batch},names))
    linked=[]
    if se_key and app.get('sentry'):
     if se_projects is None:se_projects={p['slug']:p for p in sentry_get(se_key,'/organizations/'+SENTRY_ORG+'/projects/')}
     linked=[se_projects[s] for s in app['sentry'] if s in se_projects]
     se=sentry_people(se_key,linked,owners)
   except (http.client.HTTPException,ValueError,KeyError,IndexError,TypeError,AttributeError,OSError):
    # Publish billing changes and keep the last successful enrichment for the next retry.
    failed.add(slug)
    activity=[]
   else:
    links.update(posthog=(ph_project or 0) if ph_key else 0,posthogMatched=len(ph),sentry=len(linked),sentryMatched=len(se))
   updated=set(activity)|set(changed)|set(new)|set(stale[:RC_DETAIL_BATCH])
   people=[{'id':c,'status':status,'spent':spent,'revenuecat':(details.get(c) or {}).get('detail'),
            **({'posthog':ph.get(c)} if c in activity and ph_key and ph_project else {}),
            **({'sentry':se.get(c)} if c in activity and se_key and app.get('sentry') else {})} for c,(status,spent) in chosen.items() if c in updated]
   for start in range(0,max(1,len(people)),20):cli('--portraits-import',data=json.dumps({'app':app['id'],'project':project,'links':links,'all':sorted(all_ids),'customers':people[start:start+20]}))
   for c in activity:
    if c in details:details[c]['activityAt']=now
   # A failed write must leave these details eligible for publication on the next run.
   cache[slug]=details
  except (urllib.error.URLError,ValueError,KeyError,IndexError,TypeError,AttributeError,OSError,subprocess.CalledProcessError):failed.add(slug)
 temp=STATE/'portraits.tmp';temp.write_text(json.dumps(cache));temp.chmod(0o600);temp.replace(PORTRAITS)
 if failed:raise RuntimeError('Customer portrait import failed for '+', '.join(sorted(failed)))
# AI analyses: the panel queues them and builds the prompt; Codex writes them with this account's ChatGPT login. It gets no tools
# (no shell, web, apps or plugins), no user config or MCP servers, and a read-only sandbox: it only reads the prompt and answers.
CODEX_TIMEOUT=600
CODEX_FLAGS=['--ignore-user-config','--ignore-rules','--ephemeral','--skip-git-repo-check','--sandbox','read-only','-c','web_search="disabled"',
             *[x for f in ('shell_tool','unified_exec','apps','plugins','browser_use','computer_use','image_generation','in_app_browser','multi_agent') for x in ('--disable',f)]]
def curl_config(path,token,body=None):
 """curl options read from stdin, so the host token and the result never show on a command line."""
 q=lambda v:'"'+v.replace('\\','\\\\').replace('"','\\"').replace('\n','\\n').replace('\r','\\r')+'"'
 lines=['silent','show-error','fail','max-time = 70','url = '+q('http://127.0.0.1:8080'+path),'header = '+q('X-Host-Token: '+token)]
 if body is not None:lines+=['header = '+q('Content-Type: application/json'),'data-binary = '+q(json.dumps(body,separators=(',',':')))]
 return '\n'.join(lines)+'\n'
def panel(path,token,body=None):
 """A request to the panel over the container's loopback; None when it answers with no content."""
 out=run(['docker','exec','-i',CONTAINER,'curl','-K','-'],input=curl_config(path,token,body),text=True)
 return json.loads(out) if out.strip() else None
def codex_problem(output,code):
 text=output.lower()
 if 'usage limit' in text or 'rate limit' in text or '429' in text:return "Codex reached this ChatGPT plan's usage limit. Try again later."
 if 'login' in text or 'unauthorized' in text or '401' in text or 'not logged in' in text:return "Codex is signed out on the host: run 'codex login' there."
 return 'Codex failed (exit %d). Try again.'%code
def analyze(job,codex=None):
 """Codex's answer to one queued analysis: {'result','model'} or {'error'}."""
 codex=codex or os.environ.get('CODEX_BIN') or shutil.which('codex') or 'codex'
 with tempfile.TemporaryDirectory() as directory:
  d=pathlib.Path(directory);work=d/'work';work.mkdir();(d/'schema.json').write_text(json.dumps(job['schema']))
  try:p=subprocess.run([codex,'exec',*CODEX_FLAGS,'-C',str(work),'--output-schema',str(d/'schema.json'),'-o',str(d/'answer.json'),'-'],input=job['prompt'],text=True,capture_output=True,timeout=CODEX_TIMEOUT,cwd=work)
  except FileNotFoundError:return {'error':"Codex isn't installed on the host."}
  except subprocess.TimeoutExpired:return {'error':'Codex took longer than %d minutes.'%(CODEX_TIMEOUT//60)}
  answer=(d/'answer.json').read_text() if (d/'answer.json').exists() else ''
  if p.returncode!=0 or not answer.strip():return {'error':codex_problem(p.stdout+p.stderr,p.returncode)}
  model=re.search(r'^model:\s*(\S+)',p.stdout+p.stderr,re.M)
  try:return {'result':json.loads(answer),'model':model.group(1) if model else ''}
  except ValueError:return {'error':'Codex answered without the expected JSON. Try again.'}
def ai_runner(once=False):
 """Write the analyses the panel queues, one at a time. The panel holds each request up to 50 seconds until there is work."""
 token=None;pause=0
 while True:
  if pause:time.sleep(pause)
  try:
   token=token or cli('--host-token').strip()
   if not token:raise RuntimeError('The panel has no host token yet.')
   job=panel('/internal/ai/next?wait=50',token);pause=0
   if job:panel('/internal/ai/finish',token,{**analyze(job),'id':job['id']})
  except Exception as error:
   # The container may be restarting for a deploy, or a restore replaced the token: read it again after a pause.
   print('AI runner: '+type(error).__name__,file=sys.stderr,flush=True);token=None;pause=min(60,(pause or 5)*2)
  if once:return
def main():
 with (STATE/'lock').open('w') as lock:
  try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  except BlockingIOError:return
  state_path=STATE/'maintenance.json';state=json.loads(state_path.read_text()) if state_path.exists() else {}
  errors=[]
  for label,task in [('deployment',lambda:deploy(state)),('metrics',metrics),('uptime',uptime),('backup-upload',backups),('commit-import',lambda:changes(state)),('release-import',lambda:releases(state)),('icons',lambda:icons(state)),('purchases',lambda:purchases(state)),('customers',lambda:customers(state)),('analytics',lambda:analytics(state)),('sentry',lambda:sentry(state)),('portraits',lambda:portraits(state)),('reviews',lambda:reviews(state)),('apple-ads',lambda:ads(state)),('website',lambda:website(state)),('aso',lambda:aso(state))]:
   try:task()
   except Exception as error:errors.append(label+': '+type(error).__name__)
  temp=STATE/'state.tmp';temp.write_text(json.dumps(state));temp.replace(state_path)
  if errors:raise SystemExit('; '.join(errors)+' (credentials and upstream response bodies suppressed)')
  print('Release check, metrics collection, encrypted backup synchronization and app log import complete.')
def locked_sync(label,task):
 """Run one import now under the maintenance lock and save its state."""
 with (STATE/'lock').open('w') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX)
  path=STATE/'maintenance.json';state=json.loads(path.read_text()) if path.exists() else {}
  count=task(state)
  temp=STATE/'state.tmp';temp.write_text(json.dumps(state));temp.chmod(0o600);temp.replace(path)
  print(label+' sync complete: '+json.dumps({'apps':count}),flush=True)
def website_sync_command():locked_sync('Website analytics',lambda state:website(state,force=True))
def aso_sync_command():
 if not PUMF_TOKEN.exists():raise SystemExit('Save a Pumf.it API token to '+str(PUMF_TOKEN)+' first.')
 locked_sync('Pumf.it report',lambda state:aso(state,force=True))
def backfill_command():
 with (STATE/'lock').open('w') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX)
  path=STATE/'maintenance.json';state=json.loads(path.read_text())
  result=backfill_customers(state)
  state['portraits_at']=0
  temp=STATE/'state.tmp';temp.write_text(json.dumps(state));temp.chmod(0o600);temp.replace(path)
  print('Customer directory backfill complete: '+json.dumps(result),flush=True)

def compose_sync_command():
 """Sync app data for the Compose project in this checkout."""
 def compose_cli(*args,data=None):
  return run(['docker','compose','--project-directory',str(ROOT),'exec','-T','app','/app/bin/project-admin',*args],input=data,text=True)

 directory=ROOT/'data'/'app-sync'
 directory.mkdir(mode=0o700,parents=True,exist_ok=True)
 with (directory/'lock').open('a') as lock:
  try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  except BlockingIOError:raise SystemExit('An app sync is already running.') from None
  try:compose_cli('--app-repos')
  except (OSError,subprocess.SubprocessError):
   raise SystemExit('The Compose app is unavailable. Run docker compose up -d --wait and check Docker access.') from None
  state_file=directory/'state.json'
  state=json.loads(state_file.read_text()) if state_file.exists() else {}
  failures=[]
  for label,cadence,task in [('GitHub commits','changes_at',changes),('store releases','releases_at',releases),('store icons','icons_at',icons),('Pumf.it reports','aso_at',aso)]:
   state.pop(cadence,None)
   try:task(state,container_cli=compose_cli)
   except (OSError,ValueError,KeyError,RuntimeError,subprocess.SubprocessError):failures.append(label)
  temp=state_file.with_suffix('.tmp')
  temp.write_text(json.dumps(state));temp.chmod(0o600);temp.replace(state_file)
 if failures:raise SystemExit('App sync could not refresh '+', '.join(failures)+'. Check linked sources and host credentials, then run it again.')
 print('App sync complete. Refresh Apps in Smashy Control.')

if __name__=='__main__':
 if sys.argv[1:]==['sync-apps']:
  compose_sync_command()
  sys.exit(0)
 if not DEPLOY.get('service_uuid') or not DEPLOY.get('url'):
  raise SystemExit('Set service_uuid and url in deployment.json before running host maintenance.')
 if sys.argv[1:]==['ai-runner']:ai_runner()
 elif sys.argv[1:]==['customer-backfill']:backfill_command()
 elif sys.argv[1:]==['website-sync']:website_sync_command()
 elif sys.argv[1:]==['aso-sync']:aso_sync_command()
 else:main()
