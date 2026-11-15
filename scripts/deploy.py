#!/usr/bin/env python3
"""Register/update the prebuilt image in this host's Coolify. Credentials are read from private files."""
import argparse,base64,json,pathlib,urllib.request,urllib.error
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--token-file',default=str(pathlib.Path.home()/'.secrets/app-stores/coolify-api-token.txt'))
p.add_argument('--secrets-dir',default=str(pathlib.Path.home()/'.secrets/project-admin'))
p.add_argument('--url',default='http://localhost:8000')
p.add_argument('--start',action='store_true',help='Start a new service or restart the existing service onto the built image')
a=p.parse_args();root=pathlib.Path(__file__).resolve().parent.parent
secret_dir=pathlib.Path(a.secrets_dir)
token=pathlib.Path(a.token_file).read_text().strip()
def call(method,path,body=None):
 req=urllib.request.Request(a.url.rstrip('/')+'/api/v1'+path,method=method,headers={'Authorization':'Bearer '+token,'Accept':'application/json','Content-Type':'application/json'},data=json.dumps(body).encode() if body is not None else None)
 try:
  with urllib.request.urlopen(req,timeout=60) as res:return json.load(res)
 except urllib.error.HTTPError as e:raise SystemExit(f'Coolify {method} {path}: HTTP {e.code}. Inspect Coolify for details; credential-bearing responses are suppressed.') from None
state_file=root/'deployment.json'
state=json.loads(state_file.read_text()) if state_file.exists() else {}
compose=base64.b64encode((root/'compose.coolify.yaml').read_bytes()).decode()
uuid=state.get('service_uuid')
new_service=not bool(uuid)
payload={'name':'smashy-control','description':'Central project administration - Kotlin/Ktor, SQLite, and table tennis bot integration','docker_compose_raw':compose,'instant_deploy':False,'urls':[{'name':'project-admin','url':'https://admin.smashyapps.com:8080'}]}
if not uuid:
 if any(s['name']=='smashy-control' for s in call('GET','/services')):raise SystemExit('A service named smashy-control already exists. Recover its UUID in deployment.json before continuing.')
 payload.update(project_uuid='r088w8osksc8s80osggggcss',server_uuid='ho0occg8ss8wok8c408wokkg',environment_name='production')
 service=call('POST','/services',payload);uuid=service['uuid']
 state={'service_uuid':uuid,'project_uuid':payload['project_uuid'],'server_uuid':payload['server_uuid'],'url':'https://admin.smashyapps.com','image':'project-admin:local'}
 state_file.write_text(json.dumps(state,indent=2)+'\n')
else:call('PATCH','/services/'+uuid,payload)
call('PATCH',f'/services/{uuid}/envs/bulk',{'data':[
 {'key':'COOLIFY_API_TOKEN','value':(secret_dir/'coolify-runtime-token.secret').read_text().strip(),'is_literal':True},
 {'key':'BOT_ADMIN_TOKEN','value':(secret_dir/'bot-admin-token.secret').read_text().strip(),'is_literal':True},
 {'key':'ALERT_TELEGRAM_BOT_TOKEN','value':(secret_dir/'alert-telegram-bot-token.secret').read_text().strip(),'is_literal':True},
 {'key':'ALERT_TELEGRAM_CHAT_ID','value':(secret_dir/'alert-telegram-chat-id.secret').read_text().strip(),'is_literal':True},
 {'key':'SELF_RESOURCE_UUID','value':uuid,'is_literal':True},
]})
if a.start:call('POST',f'/services/{uuid}/'+('start' if new_service else 'restart'))
print('Coolify service:',uuid,'—','deployment requested' if a.start else 'configured')
