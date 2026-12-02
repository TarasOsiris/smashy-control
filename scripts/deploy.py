#!/usr/bin/env python3
"""Register/update the prebuilt image in this host's Coolify. Credentials are read from private files."""
import argparse,base64,json,pathlib,urllib.request,urllib.error,urllib.parse
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--token-file',default=str(pathlib.Path.home()/'.secrets/app-stores/coolify-api-token.txt'))
p.add_argument('--secrets-dir',default=str(pathlib.Path.home()/'.secrets/project-admin'))
p.add_argument('--url',default='http://localhost:8000')
p.add_argument('--start',action='store_true',help='Start a new service or restart the existing service onto the built image')
a=p.parse_args();root=pathlib.Path(__file__).resolve().parent.parent
secret_dir=pathlib.Path(a.secrets_dir)
def call(method,path,body=None):
 req=urllib.request.Request(a.url.rstrip('/')+'/api/v1'+path,method=method,headers={'Authorization':'Bearer '+token,'Accept':'application/json','Content-Type':'application/json'},data=json.dumps(body).encode() if body is not None else None)
 try:
  with urllib.request.urlopen(req,timeout=60) as res:return json.load(res)
 except urllib.error.HTTPError as e:raise SystemExit(f'Coolify {method} {path}: HTTP {e.code}. Inspect Coolify for details; credential-bearing responses are suppressed.') from None
state_file=root/'deployment.json'
if not state_file.is_file():raise SystemExit('Copy deployment.example.json to deployment.json and fill in your Coolify settings.')
state=json.loads(state_file.read_text())
origin=urllib.parse.urlsplit(state['url'])
if origin.scheme!='https' or not origin.hostname or origin.path.rstrip('/') or origin.port or origin.username or origin.query or origin.fragment:
 raise SystemExit('The deployment URL must be an HTTPS origin on the default port.')
network_keys=('COOLIFY_API_URL','COOLIFY_DASHBOARD_URL','COOLIFY_NETWORK','BOT_RESOURCE_UUID','BOT_ADMIN_URL','BOT_NETWORK')
network_env=[{'key':key,'value':state[key.lower()],'is_literal':True} for key in network_keys]
if not all(state.get(key) for key in ('coolify_network','bot_network')):
 raise SystemExit('Set coolify_network and bot_network to existing Docker networks in deployment.json.')
token=pathlib.Path(a.token_file).read_text().strip()
credentials={
 'COOLIFY_API_TOKEN':'coolify-runtime-token.secret',
 'BOT_ADMIN_TOKEN':'bot-admin-token.secret',
 'ALERT_TELEGRAM_BOT_TOKEN':'alert-telegram-bot-token.secret',
 'ALERT_TELEGRAM_CHAT_ID':'alert-telegram-chat-id.secret',
}
runtime_env=[{'key':key,'value':(secret_dir/file).read_text().strip(),'is_literal':True} for key,file in credentials.items()]
compose=base64.b64encode((root/'compose.coolify.yaml').read_bytes()).decode()
uuid=state.get('service_uuid')
new_service=not bool(uuid)
payload={'name':'smashy-control','description':'Smashy Control dashboard','docker_compose_raw':compose,'instant_deploy':False,'urls':[{'name':'project-admin','url':state['url'].rstrip('/')+':8080'}]}
if not uuid:
 if any(s['name']=='smashy-control' for s in call('GET','/services')):raise SystemExit('A service named smashy-control already exists. Recover its UUID in deployment.json before continuing.')
 payload.update(project_uuid=state['project_uuid'],server_uuid=state['server_uuid'],environment_name='production')
 service=call('POST','/services',payload);uuid=service['uuid']
 state['service_uuid']=uuid
 state_file.write_text(json.dumps(state,indent=2)+'\n')
else:call('PATCH','/services/'+uuid,payload)
call('PATCH',f'/services/{uuid}/envs/bulk',{'data':[
 *runtime_env,
 {'key':'SELF_RESOURCE_UUID','value':uuid,'is_literal':True},
 {'key':'PUBLIC_URL','value':state['url'],'is_literal':True},
 *network_env,
]})
if a.start:call('POST',f'/services/{uuid}/'+('start' if new_service else 'restart'))
print('Coolify service:',uuid,'—','deployment requested' if a.start else 'configured')
