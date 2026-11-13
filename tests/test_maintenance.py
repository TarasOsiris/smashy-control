"""Exercise deployment decisions with fake release assets and no Docker/network access."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('maintenance',ROOT/'scripts/maintenance.py')
maintenance=importlib.util.module_from_spec(spec)
spec.loader.exec_module(maintenance)


class ReleaseDeploymentTest(unittest.TestCase):
    head='a'*40

    def run_deploy(self,health=(True,),corrupt=False,heads=None,state=None):
        state={} if state is None else state
        calls=[]
        revisions=iter(heads or [self.head,self.head])

        def api(path):
            if path=='commits/main':return {'sha':next(revisions)}
            return [{'tag_name':'build-'+self.head,'draft':False}]

        def gh(*args):
            directory=Path(args[args.index('--dir')+1])
            archive=directory/'image.tar.gz'
            content=json.dumps([{'RepoTags':['project-admin:ci-'+self.head]}]).encode()
            with tarfile.open(archive,'w:gz') as tar:
                entry=tarfile.TarInfo('manifest.json');entry.size=len(content)
                tar.addfile(entry,io.BytesIO(content))
            checksum=hashlib.sha256(archive.read_bytes()).hexdigest()
            (directory/'image.sha256').write_text(('0'*64 if corrupt else checksum)+'  image.tar.gz\n')

        def run(args,**kwargs):
            calls.append(args)
            if args[:3]==['docker','image','inspect']:
                if '--format' in args:return 'sha256:previous\n'
                return json.dumps([{'Id':'sha256:new','Config':{'Labels':{'org.opencontainers.image.revision':self.head}}}])
            return b''

        with tempfile.TemporaryDirectory() as directory,patch.object(maintenance,'STATE',Path(directory)),patch.object(maintenance,'api',side_effect=api),patch.object(maintenance,'gh',side_effect=gh),patch.object(maintenance,'run',side_effect=run),patch.object(maintenance,'coolify') as control,patch.object(maintenance,'healthy',side_effect=health),patch.object(maintenance,'record') as record:
            if corrupt:
                with self.assertRaisesRegex(RuntimeError,'checksum'):maintenance.deploy(state)
            else:maintenance.deploy(state)
            return state,calls,control.call_count,record.call_args

    def test_healthy_release_is_recorded(self):
        state,calls,restarts,record=self.run_deploy()
        self.assertEqual(state['deployed'],self.head)
        self.assertEqual(restarts,1)
        self.assertEqual(record.args[1],'succeeded')
        self.assertIn(['docker','tag','sha256:previous','project-admin:previous'],calls)

    def test_failed_health_restores_previous_image_and_blocks_revision(self):
        state,calls,restarts,record=self.run_deploy(health=(False,True))
        self.assertEqual(state['blocked'],self.head)
        self.assertNotIn('deployed',state)
        self.assertEqual(restarts,2)
        self.assertIn(['docker','tag','sha256:previous','project-admin:local'],calls)
        self.assertEqual(record.args[1],'failed')

    def test_checksum_failure_never_loads_or_retags_image(self):
        state,calls,restarts,record=self.run_deploy(corrupt=True)
        self.assertEqual((state,calls,restarts,record),({},[],0,None))

    def test_superseded_revision_never_restarts_service(self):
        state,calls,restarts,record=self.run_deploy(heads=[self.head,'b'*40])
        self.assertEqual(restarts,0)
        self.assertFalse(any(args[:2]==['docker','tag'] for args in calls))

    def test_blocked_revision_is_not_retried(self):
        state,calls,restarts,record=self.run_deploy(state={'blocked':self.head})
        self.assertEqual((calls,restarts,record),([],0,None))


class CommitImportTest(unittest.TestCase):
    def test_commits_are_imported_per_repository_and_throttled(self):
        sent=[];queries=[]
        def cli(*args,data=None):
            if args==('--app-repos',):return json.dumps({'repos':['TarasOsiris/caption-bro','TarasOsiris/missing','bad repo']})
            sent.append(json.loads(data));return '{"added":1}'
        def gh(*args):
            path=next(a for a in args if a.startswith('repos/'));queries.append(path)
            if 'missing' in path:raise maintenance.subprocess.CalledProcessError(1,'gh')
            if '/commits/' in path:return json.dumps(['TableTennisTracker/androidApp/src/main/Main.kt','website/index.html'])
            return json.dumps({'sha':'a'*40,'message':'Add widgets','date':'2026-11-13T10:00:00Z','parents':1})+'\n'
        state={'changes_since':{'TarasOsiris/caption-bro':1_000_000}}
        with patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'gh',side_effect=gh):
            with self.assertRaisesRegex(RuntimeError,'TarasOsiris/missing'):maintenance.changes(state,now=2_000_000)
            self.assertEqual(sent,[{'repo':'TarasOsiris/caption-bro','commits':[{'sha':'a'*40,'message':'Add widgets','date':'2026-11-13T10:00:00Z','parents':1,'hints':['android','other']}]}])
            self.assertIn('since=1970-01-09T13:46:40Z',queries[0])
            self.assertEqual(len(queries),3)
            self.assertEqual(state['changes_since'],{'TarasOsiris/caption-bro':2_000_000})
            maintenance.changes(state,now=2_000_100)
            self.assertEqual(len(queries),3)

    def test_paths_become_platform_hints(self):
        hint=maintenance.path_hints
        self.assertEqual(hint(['TableTennisTracker/shared/src/commonMain/kotlin/Streak.kt']),['shared'])
        self.assertEqual(hint(['iosApp/iosApp/ContentView.swift']),['ios'])
        self.assertEqual(hint(['CaptionsBro/Shared/Timeline.swift']),['apple'])
        self.assertEqual(hint(['shared/src/main/Model.kt']),['shared'])
        self.assertEqual(hint(['CaptionsBro/Editor/MacRenameField.swift']),['mac'])
        self.assertEqual(hint(['CaptionsBro/Editor/Machine.swift']),['apple'])
        self.assertEqual(hint(['app/src/main/java/Player.kt','README.md']),['android','other'])

    def test_store_releases_are_imported_per_app(self):
        sent=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'ascId':'123','playPackage':'com.example.app'},{'id':2,'ascId':'','playPackage':''}]})
            sent.append(json.loads(data));return '{"events":1}'
        with tempfile.TemporaryDirectory() as directory:
            stores=Path(directory)/'stores.json';stores.write_text(json.dumps({'asc':{},'play':{}}))
            asc=[{'key':'asv:1','platform':'ios','store':'app_store','status':'READY_FOR_DISTRIBUTION'}]
            play=[{'key':'play:production:27','platform':'android','store':'play','status':'completed'}]
            with patch.object(maintenance,'STORES',stores),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'asc_releases',return_value=asc),patch.object(maintenance,'play_token',return_value='token'),patch.object(maintenance,'play_releases',return_value=play) as tracks:
                state={};maintenance.releases(state,now=5000)
                self.assertEqual(sent,[{'app':1,'releases':asc+play}]);tracks.assert_called_once_with('token','com.example.app')
                maintenance.releases(state,now=5100);self.assertEqual(len(sent),1)


class IconTest(unittest.TestCase):
    def test_store_icons_are_downloaded_daily_as_data(self):
        sent=[];urls=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'ascId':'123','playPackage':''}]})
            sent.append(json.loads(data));return ''
        def download(url,limit=0):
            urls.append(url)
            if 'lookup' in url:return json.dumps({'results':[{'artworkUrl512':'https://is1.example/a/AppIcon.png/512x512bb.jpg'}]}).encode()
            return b'\xff\xd8\xff\xe0icon'
        with patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'download',side_effect=download):
            state={};maintenance.icons(state,now=100_000)
            self.assertEqual(urls[1],'https://is1.example/a/AppIcon.png/160x160bb.jpg')
            self.assertEqual(sent,[{'app':1,'icon':'data:image/jpeg;base64,/9j/4Gljb24='}])
            maintenance.icons(state,now=100_100);self.assertEqual(len(sent),1)


class PurchaseTest(unittest.TestCase):
    def test_revenuecat_charts_become_daily_purchases(self):
        sent=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'captions-bro'},{'id':2,'slug':'no-key'}]})
            sent.append(json.loads(data));return ''
        def rc(key,path):
            if path=='/projects':return {'items':[{'id':'proj1'}]}
            if path.endswith('/subscription_status'):return {'measures':[{'display_name':'Total Active Subscriptions'},{'display_name':'Active Subscriptions Set to Cancel'}],'values':[{'measure':0,'value':46.0},{'measure':1,'value':12.0}]}
            chart=path.split('/charts/')[1].split('?')[0]
            measures={'revenue':['Revenue','Transactions'],'trials_new':['New Trials'],'actives_new':['Trial Conversions','Total Paid Subscriptions'],'refund_rate':['Transactions','Refunded Transactions'],'churn':['Actives','Churned Actives']}[chart]
            return {'yaxis_currency':'USD','measures':[{'display_name':m} for m in measures],'values':[{'cohort':1794528000,'measure':i,'value':float(i+1),'incomplete':chart=='revenue'} for i in range(len(measures))]}
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory)/'revenuecat-captions-bro.secret').write_text('sk_test\n')
            with patch.object(maintenance,'RC_KEYS',Path(directory)),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'rc_get',side_effect=rc):
                state={};maintenance.purchases(state,now=1794550000)
                self.assertEqual(sent,[{'app':1,'currency':'USD','days':[{'day':'2026-11-13','incomplete':True,'revenue':1.0,'transactions':2.0,'trials':1.0,'subscriptions':2.0,'refunds':2.0,'expired':2.0,'setToCancel':12}]}])
                self.assertEqual(state['rc_projects'],{'captions-bro':'proj1'})
                maintenance.purchases(state,now=1794550100);self.assertEqual(len(sent),1)


class ReleaseDateTest(unittest.TestCase):
    def test_live_versions_take_their_public_release_date_per_platform(self):
        def download(url,limit=0):
            if 'desktopSoftware' in url:return json.dumps({'results':[{'trackId':123,'kind':'software','version':'1.11','currentVersionReleaseDate':'2026-11-12T20:20:39Z'}]}).encode()
            return json.dumps({'results':[{'trackId':123,'kind':'software','version':'1.11','currentVersionReleaseDate':'2026-11-10T14:01:27Z'},{'trackId':999,'version':'9','currentVersionReleaseDate':'2026-01-01T00:00:00Z'}]}).encode()
        with patch.object(maintenance,'download',side_effect=download):
            dates=maintenance.store_release_dates('123')
        urls=[]
        def regional(url,limit=0):
            urls.append(url)
            if '&country=ua' not in url:return json.dumps({'results':[]}).encode()
            return json.dumps({'results':[{'trackId':55,'version':'2.0','currentVersionReleaseDate':'2026-11-12T08:00:00Z'}]}).encode()
        with patch.object(maintenance,'download',side_effect=regional):
            self.assertEqual(maintenance.store_release_dates('55')[('ios','2.0')],maintenance.epoch_ms('2026-11-12T08:00:00Z'))
        self.assertIn('https://itunes.apple.com/lookup?id=55&country=ua',urls)
        self.assertEqual(dates,{('ios','1.11'):maintenance.epoch_ms('2026-11-10T14:01:27Z'),('mac','1.11'):maintenance.epoch_ms('2026-11-12T20:20:39Z')})


class PlayDateTest(unittest.TestCase):
    def test_play_releases_are_dated_by_their_version_bump_commit(self):
        commits={'repo:o/android "0.1.18"':[{'date':'2026-11-01T10:00:00Z','message':'Phase 0: 0.1.18 mentioned elsewhere'},{'date':'2026-11-10T10:00:00Z','message':'Bump Android version to 0.1.18 (26)'},{'date':'2026-11-12T18:33:42Z','message':'Bump Android version to 0.1.18 (27)'}],
                 'repo:o/android versionCode 27':[]}
        with patch.object(maintenance,'gh_search_commits',side_effect=lambda q:commits.get(q,[])):
            self.assertEqual(maintenance.bump_date(['o/android'],'0.1.18','27'),maintenance.epoch_ms('2026-11-12T18:33:42Z'))
            self.assertEqual(maintenance.bump_date(['o/android'],'0.1.18','99'),maintenance.epoch_ms('2026-11-10T10:00:00Z'))
            self.assertIsNone(maintenance.bump_date(['o/android'],'2.0','1'))
            state={};items=[{'key':'play:production:27','store':'play','version':'0.1.18','build':'27'},{'key':'asv:1','store':'app_store'}]
            maintenance.date_play_releases(state,{'playPackage':'com.x','repos':['o/android']},items,now=1000)
            self.assertEqual(items[0]['approxAt'],maintenance.epoch_ms('2026-11-12T18:33:42Z'));self.assertNotIn('approxAt',items[1])
            self.assertIn('com.x:play:production:27',state['play_dates'])


if __name__=='__main__':unittest.main()
