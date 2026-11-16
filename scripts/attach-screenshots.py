#!/usr/bin/env python3
"""Attach screenshots to a commit in the Smashy Control app log.

Run inside an app repository after committing a change someone can see:

  smashy-screenshots shot.png [shot2.png ...]
  smashy-screenshots -c "Paywall after tapping Upgrade" paywall.png -c "Restored purchase" restored.png

Each -c/--caption applies to the file after it. Attaching again replaces the commit's earlier screenshots unless
--append is given; --remove deletes them; --check confirms the panel can be reached without sending anything. The
repository comes from the checkout's origin remote and the commit from HEAD; --repo owner/name and --commit SHA
override them.

On the panel host, images go to the panel container through its CLI, like every other host import. Any other machine
sends them to the panel's /agent/screens API with its own screenshot token, read from CONFIG ({"url", "token"},
mode 600), which scripts/install-screens-client.sh writes.
"""
import json,os,pathlib,re,stat,subprocess,sys,urllib.error,urllib.parse,urllib.request
ROOT=pathlib.Path(__file__).resolve().parent.parent
CONFIG=pathlib.Path('~/.config/smashy-control/screens.json').expanduser()
DEFAULT_URL='https://admin.smashyapps.com'
# Cloudflare in front of the panel refuses Python's default user agent.
AGENT='smashy-screenshots/1'
USAGE='usage: smashy-screenshots [--repo OWNER/NAME] [--commit SHA] [--append] [-c CAPTION] FILE [[-c CAPTION] FILE ...]\n       smashy-screenshots --remove [--repo OWNER/NAME] [--commit SHA]\n       smashy-screenshots --check'
MAX_BYTES=16*1024*1024
FORMATS={b'\x89PNG\r\n\x1a\n':'PNG',b'\xff\xd8\xff':'JPEG'}

class Problem(Exception):pass

def parse(argv):
 """Arguments as {repo, commit, append, remove, files: [(path, caption)]}; a caption belongs to the next file."""
 options={'repo':None,'commit':None,'append':False,'remove':False,'check':False,'files':[]};caption='';args=list(argv)
 while args:
  arg=args.pop(0)
  if arg in('-h','--help'):raise Problem(USAGE)
  if arg in('--repo','--commit','-c','--caption'):
   if not args:raise Problem(arg+' needs a value.\n'+USAGE)
   value=args.pop(0)
   if arg in('-c','--caption'):caption=value
   else:options[arg[2:]]=value
  elif arg in('--append','--remove','--check'):options[arg[2:]]=True
  elif arg.startswith('-') and arg!='-':raise Problem('Unknown option '+arg+'.\n'+USAGE)
  else:options['files'].append((arg,caption));caption=''
 if caption:raise Problem('A caption must come before its file.\n'+USAGE)
 if options['check'] and (options['files'] or options['remove']):raise Problem('--check takes nothing else.')
 if options['remove'] and options['files']:raise Problem('--remove takes no files.')
 if not options['remove'] and not options['check'] and not options['files']:raise Problem(USAGE)
 return options

def github_repo(url):
 """owner/name from a GitHub remote URL (SSH or HTTPS), or None."""
 m=re.match(r'^(?:git@github\.com:|ssh://git@github\.com/|https://(?:[^@/]+@)?github\.com/)([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?$',url.strip())
 return m.group(1) if m else None

def git(*args):
 try:return subprocess.run(['git',*args],check=True,capture_output=True,text=True,timeout=30).stdout.strip()
 except (OSError,subprocess.SubprocessError):return None

def target(options):
 """The repository and full commit SHA the screenshots belong to."""
 repo=options['repo']
 if not repo:
  remote=git('remote','get-url','origin')
  repo=github_repo(remote) if remote else None
  if not repo:raise Problem('Run this inside an app repository with a GitHub origin, or pass --repo owner/name.')
 commit=options['commit'] or 'HEAD'
 if not re.fullmatch(r'[0-9a-fA-F]{40}',commit):
  resolved=git('rev-parse','--verify','--quiet',commit+'^{commit}')
  if not resolved:raise Problem('Could not find commit '+commit+'. Pass the full 40-character SHA with --commit.')
  commit=resolved
 return repo,commit.lower()

def image(path):
 """The file's bytes after checking it is a PNG or JPEG the panel accepts."""
 file=pathlib.Path(path).expanduser()
 if not file.is_file():raise Problem(path+' is not a file.')
 if file.stat().st_size>MAX_BYTES:raise Problem(path+' is larger than 16 MB.')
 data=file.read_bytes()
 if not any(data.startswith(magic) for magic in FORMATS):raise Problem(path+' is not a PNG or JPEG image.')
 return data

def container():
 return 'project-admin-'+json.loads((ROOT/'deployment.json').read_text())['service_uuid']

def remote():
 """(url, token) of the panel API for a machine that is not the panel host, or None on the host."""
 if not CONFIG.exists():
  if (ROOT/'deployment.json').exists():return None
  raise Problem('No screenshot token on this machine. On the panel host, run scripts/install-screens-client.sh <this machine\'s ssh name> in the smashy-control checkout.')
 if CONFIG.stat().st_mode&(stat.S_IRWXG|stat.S_IRWXO):raise Problem(str(CONFIG)+' must be readable only by you (chmod 600).')
 try:config=json.loads(CONFIG.read_text())
 except ValueError:raise Problem(str(CONFIG)+' is not valid JSON.')
 if not config.get('token'):raise Problem(str(CONFIG)+' has no token.')
 return (config.get('url') or DEFAULT_URL).rstrip('/'),config['token']

def api(server,method,path,query,data=None):
 """Call the panel's screenshot API; its error message becomes the error."""
 url,token=server
 request=urllib.request.Request(url+path+('?'+urllib.parse.urlencode(query) if query else ''),data=data,method=method,
  headers={'Authorization':'Bearer '+token,'User-Agent':AGENT,'Content-Type':'application/octet-stream'})
 try:
  with urllib.request.urlopen(request,timeout=180) as response:return json.loads(response.read().decode())
 except urllib.error.HTTPError as e:
  try:message=json.loads(e.read().decode()).get('error')
  except ValueError:message=None
  raise Problem(message or 'The panel answered HTTP '+str(e.code)+'.')
 except urllib.error.URLError as e:raise Problem('Could not reach '+url+': '+str(e.reason))

def panel(args,data=b''):
 """Run the panel CLI in its container; its refusal message becomes the error."""
 result=subprocess.run(['docker','exec','-i',container(),'/app/bin/project-admin',*args],input=data,capture_output=True,timeout=180)
 if result.returncode!=0:
  lines=[l for l in result.stderr.decode(errors='replace').splitlines() if l.strip() and not l[0].isspace() and not l.startswith(('SLF4J','WARNING:'))]
  raise Problem(lines[-1] if lines else 'The panel refused the screenshot (exit '+str(result.returncode)+').')
 return json.loads(result.stdout.decode().strip().splitlines()[-1])

def main(argv,out=sys.stdout):
 options=parse(argv)
 server=remote()
 if options['check']:
  if server:
   answer=api(server,'GET','/agent/screens/check',None)
   print(f'Ready: {server[0]} accepts screenshots from {answer["machine"]} ({answer["repos"]} linked repositories).',file=out)
  else:
   repos=panel(['--app-repos'])['repos']
   print(f'Ready: the panel container on this host accepts screenshots ({len(repos)} linked repositories).',file=out)
  return 0
 repo,commit=target(options)
 if options['remove']:
  if server:removed=api(server,'DELETE','/agent/screens',{'repo':repo,'sha':commit})['removed']
  else:removed=panel(['--change-screens-remove',json.dumps({'repo':repo,'sha':commit})])['removed']
  print(f'Removed {removed} screenshot{"" if removed==1 else "s"} from {repo}@{commit[:7]}.',file=out);return 0
 images=[(image(path),caption) for path,caption in options['files']]
 result={}
 for i,(data,caption) in enumerate(images):
  replace=i==0 and not options['append']
  if server:result=api(server,'POST','/agent/screens',{'repo':repo,'sha':commit,'caption':caption,'replace':'1' if replace else '0'},data)
  else:result=panel(['--change-screen',json.dumps({'repo':repo,'sha':commit,'caption':caption,'replace':replace})],data)
 count=result['screens']
 where='It is in the app log now.' if result['imported'] else 'They show once the commit is pushed and imported (within a few minutes).'
 print(f'{repo}@{commit[:7]} has {count} screenshot{"" if count==1 else "s"}. {where}',file=out)
 return 0

if __name__=='__main__':
 try:sys.exit(main(sys.argv[1:]))
 except Problem as e:print(str(e),file=sys.stderr);sys.exit(2)
 except subprocess.TimeoutExpired:print('The panel did not answer in time.',file=sys.stderr);sys.exit(1)
