#!/usr/bin/env python3
"""Restore a verified encrypted snapshot offline. Preserves the current database and revokes sessions."""
import argparse,fcntl,json,pathlib,re,subprocess,tempfile,time,urllib.request


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--name',required=True)
    a=p.parse_args()
    if not re.fullmatch(r'admin-\d+-[a-f0-9-]{36}\.sqlite\.aes',a.name):
        raise SystemExit('Invalid backup name')
    root=pathlib.Path(__file__).resolve().parent.parent
    state=json.loads((root/'deployment.json').read_text())
    backup_repo=state.get('backup_repo')
    if not backup_repo or backup_repo.lower()==state.get('source_repo','TarasOsiris/smashy-control').lower():
        raise SystemExit('Set backup_repo to a separate private GitHub repository in deployment.json.')
    container='project-admin-'+state['service_uuid']
    lock_dir=pathlib.Path.home()/'.local/state/smashy-control'
    lock_dir.mkdir(mode=0o700,parents=True,exist_ok=True)

    def run(args,**kw):
        return subprocess.run(args,capture_output=True,check=True,timeout=300,**kw).stdout

    if run(['gh','repo','view',backup_repo,'--json','visibility','--jq','.visibility'],text=True).strip()!='PRIVATE':
        raise SystemExit('The backup repository must be private.')

    def control(action):
        token=(pathlib.Path.home()/'.secrets/app-stores/coolify-api-token.txt').read_text().strip()
        req=urllib.request.Request('http://localhost:8000/api/v1/services/'+state['service_uuid']+'/'+action,method='POST',headers={'Authorization':'Bearer '+token,'Accept':'application/json'})
        with urllib.request.urlopen(req,timeout=60) as r:r.read()

    def inspected():
        result=subprocess.run(['docker','inspect',container],capture_output=True,text=True,timeout=15)
        if result.returncode:return None
        return json.loads(result.stdout)[0]

    # Share the deployer's lock: no timer restart or upload may overlap an offline restore.
    with (lock_dir/'lock').open('a') as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:raise SystemExit('Maintenance is running. Retry after it finishes.')
        info=inspected()
        if not info:raise SystemExit('The panel container is unavailable.')
        volume=next(m['Name'] for m in info['Mounts'] if m['Destination']=='/data')
        image=info['Image']
        with tempfile.TemporaryDirectory() as temp:
            run(['gh','release','download','encrypted-backups','--repo',backup_repo,'--pattern',a.name,'--dir',temp])
            target=pathlib.Path(temp)/a.name
            target.chmod(0o600)
            with target.open('rb') as stream:
                run(['docker','exec','-i',container,'sh','-c','umask 077; cat > /data/restore-input.aes'],stdin=stream)
            run(['docker','exec',container,'/app/bin/project-admin','--verify-file','/data/restore-input.aes'])
            control('stop')
            try:
                deadline=time.monotonic()+90
                while True:
                    current=inspected()
                    if not current or not current['State']['Running']:break
                    if time.monotonic()>deadline:raise RuntimeError('Coolify did not stop the panel; no restore was attempted')
                    time.sleep(2)
                # Refuse to write if another container has mounted the same volume.
                writers=run(['docker','ps','-q','--filter','volume='+volume],text=True).strip()
                if writers:raise RuntimeError('A running container still mounts the database volume')
                run(['docker','run','--rm','--network','none','-e','DATABASE_PATH=/data/admin.db','-v',volume+':/data',image,'--restore','/data/restore-input.aes'])
            finally:control('start')
            deadline=time.monotonic()+120
            while time.monotonic()<deadline:
                try:
                    current=inspected()
                    if current and current['State']['Running']:
                        run(['docker','exec',container,'curl','--max-time','5','-fsS','http://127.0.0.1:8080/healthz'])
                        run(['curl','--max-time','10','-fsS',state['url']+'/api/session'])
                        break
                except Exception:pass
                time.sleep(2)
            else:raise RuntimeError('Restore completed but the panel did not pass health verification; inspect Coolify')
    print('Restored the verified snapshot; local and HTTPS health checks passed. The previous database was preserved and sessions revoked. Rotate recovery codes after sign-in.')


if __name__=='__main__':
    try:main()
    except (subprocess.SubprocessError,urllib.error.URLError) as error:
        raise SystemExit(type(error).__name__+': restore interrupted; inspect Coolify. Credential-bearing output suppressed.') from None
