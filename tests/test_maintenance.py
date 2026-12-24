"""Exercise deployment decisions with fake builds and no Docker/network access."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import time
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('maintenance',ROOT/'scripts/maintenance.py')
maintenance=importlib.util.module_from_spec(spec)
spec.loader.exec_module(maintenance)


class BackupRepositoryTest(unittest.TestCase):
    def test_public_or_source_repositories_are_rejected_before_reading_snapshots(self):
        for destination in (maintenance.REPO.upper(), 'example/public-repo'):
            with self.subTest(destination=destination), patch.object(maintenance, 'DEPLOY', {'backup_repo': destination}), patch.object(maintenance, 'gh', return_value='PUBLIC\n'), patch.object(maintenance, 'cli') as cli:
                with self.assertRaisesRegex(RuntimeError, 'separate private'):
                    maintenance.backups()
                cli.assert_not_called()

    def test_private_repository_is_used_for_offsite_backups(self):
        destination = 'example/private-backups'
        with patch.object(maintenance, 'DEPLOY', {'backup_repo': destination}), patch.object(maintenance, 'gh', side_effect=['PRIVATE\n', '{}', '{"assets": []}']) as gh, patch.object(maintenance, 'cli', return_value='{"backups": [{"uploaded": 1}], "keep": 30}'):
            maintenance.backups()
        gh.assert_any_call('release', 'view', 'encrypted-backups', '--repo', destination)
        gh.assert_any_call('api', f'repos/{destination}/releases/tags/encrypted-backups')


class ReleaseDeploymentTest(unittest.TestCase):
    head='a'*40

    def run_deploy(self,health=(True,),build_fails=False,heads=None,state=None,label=None):
        state={} if state is None else state
        calls=[]
        revisions=iter(heads or [self.head,self.head])

        def api(path):
            if path=='commits/main':return {'sha':next(revisions)}
            raise AssertionError(path)

        def run(args,**kwargs):
            calls.append(args)
            if args[:2]==['docker','build']:
                if build_fails:raise maintenance.subprocess.CalledProcessError(1,args,stderr=b'step 9\nKtor tests failed\n')
                return b''
            if args[:3]==['docker','image','inspect']:
                if '--format' in args:return 'sha256:previous\n'
                return json.dumps([{'Id':'sha256:new','Config':{'Labels':{'org.opencontainers.image.revision':label or self.head}}}])
            return b''

        with tempfile.TemporaryDirectory() as directory,patch.object(maintenance,'STATE',Path(directory)),patch.object(maintenance,'api',side_effect=api),patch.object(maintenance,'source',return_value=Path(directory)/'src') as source,patch.object(maintenance,'run',side_effect=run),patch.object(maintenance,'coolify') as control,patch.object(maintenance,'healthy',side_effect=health),patch.object(maintenance,'record') as record:
            if label:
                with self.assertRaisesRegex(RuntimeError,'revision'):maintenance.deploy(state)
            else:maintenance.deploy(state)
            if calls:self.assertEqual(source.call_args.args[0],self.head)
            return state,calls,control.call_count,record.call_args

    def test_healthy_build_is_recorded(self):
        state,calls,restarts,record=self.run_deploy()
        self.assertEqual(state['deployed'],self.head)
        self.assertEqual(restarts,1)
        self.assertEqual(record.args[1],'succeeded')
        self.assertIn(['docker','build','--build-arg','GIT_COMMIT='+self.head,'-t','project-admin:ci-'+self.head,calls[0][-1]],calls)
        self.assertIn(['docker','tag','sha256:previous','project-admin:previous'],calls)

    def test_failed_health_restores_previous_image_and_blocks_revision(self):
        state,calls,restarts,record=self.run_deploy(health=(False,True))
        self.assertEqual(state['blocked'],self.head)
        self.assertNotIn('deployed',state)
        self.assertEqual(restarts,2)
        self.assertIn(['docker','tag','sha256:previous','project-admin:local'],calls)
        self.assertEqual(record.args[1],'failed')

    def test_failed_build_blocks_revision_and_keeps_the_running_image(self):
        state,calls,restarts,record=self.run_deploy(build_fails=True)
        self.assertEqual(state,{'blocked':self.head})
        self.assertEqual(restarts,0)
        self.assertFalse(any(args[:2]==['docker','tag'] for args in calls))
        self.assertEqual(record.args[1],'failed')

    def test_mislabelled_image_is_never_tagged(self):
        state,calls,restarts,record=self.run_deploy(label='c'*40)
        self.assertEqual((state,restarts,record),({},0,None))
        self.assertFalse(any(args[:2]==['docker','tag'] for args in calls))

    def test_superseded_revision_never_restarts_service(self):
        state,calls,restarts,record=self.run_deploy(heads=[self.head,'b'*40])
        self.assertEqual(restarts,0)
        self.assertFalse(any(args[:2]==['docker','tag'] for args in calls))

    def test_blocked_revision_is_not_retried(self):
        state,calls,restarts,record=self.run_deploy(state={'blocked':self.head})
        self.assertEqual((calls,restarts,record),([],0,None))

    def test_source_is_main_as_github_serves_it(self):
        with tempfile.TemporaryDirectory() as directory:
            directory=Path(directory);packed=io.BytesIO()
            with tarfile.open(fileobj=packed,mode='w:gz') as tar:
                content=b'FROM scratch\n';entry=tarfile.TarInfo('owner-repo-'+self.head[:7]+'/Dockerfile');entry.size=len(content)
                tar.addfile(entry,io.BytesIO(content))
            def fake(args,stdout,**kwargs):
                self.assertEqual(args,['gh','api','repos/'+maintenance.REPO+'/tarball/'+self.head]);stdout.write(packed.getvalue())
            with patch.object(maintenance.subprocess,'run',side_effect=fake):
                root=maintenance.source(self.head,directory)
            self.assertEqual((root/'Dockerfile').read_bytes(),b'FROM scratch\n')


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
        sent=[];asked=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'captions-bro'},{'id':2,'slug':'no-key'}]})
            sent.append(json.loads(data));return ''
        def rc(key,path):
            if path=='/projects':return {'items':[{'id':'proj1'}]}
            if path.endswith('/subscription_status'):return {'measures':[{'display_name':'Total Active Subscriptions'},{'display_name':'Active Subscriptions Set to Cancel'}],'values':[{'measure':0,'value':46.0},{'measure':1,'value':12.0}]}
            asked.append(path.split('start_date=')[1].split('&')[0])
            chart=path.split('/charts/')[1].split('?')[0]
            measures={'revenue':['Revenue','Transactions'],'trials_new':['New Trials'],'actives_new':['Trial Conversions','Total Paid Subscriptions'],'refunds':['Refunded Revenue','Refunded Transactions'],'churn':['Actives','Churned Actives','Churn Rate'],
                      'mrr':['MRR'],'actives':['Actives'],'trials':['Active Trials'],'trial_conversion_rate':['Trial Starts','Conversions','Expirations','Pending','Completed Trials','Conversion Rate'],'customers_new':['New Customers']}[chart]
            return {'yaxis_currency':'USD','measures':[{'display_name':m} for m in measures],'values':[{'cohort':1794528000,'measure':i,'value':float(i+1)*(141.24 if chart=='mrr' else 1),'incomplete':chart=='revenue'} for i in range(len(measures))]}
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory)/'revenuecat-captions-bro.secret').write_text('sk_test\n')
            with patch.object(maintenance,'RC_KEYS',Path(directory)),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'rc_get',side_effect=rc):
                state={};maintenance.purchases(state,now=1794550000)
                # The churn chart's own Actives (the start of the period) is not today's active subscriptions; the actives chart is.
                self.assertEqual(sent,[{'app':1,'currency':'USD','days':[{'day':'2026-11-13','incomplete':True,'revenue':1.0,'transactions':2.0,'trials':1.0,'subscriptions':2.0,'refunds':2.0,'expired':2.0,
                    'mrr':141.24,'actives':1.0,'activeTrials':1.0,'trialConversions':2.0,'completedTrials':5.0,'newCustomers':1.0,'setToCancel':12}]}])
                self.assertEqual(state['rc_projects'],{'captions-bro':'proj1'})
                maintenance.purchases(state,now=1794550100);self.assertEqual(len(sent),1)
                # The first run reads as many days as one import takes; later runs read 90, because trials convert weeks after they start.
                self.assertEqual(set(asked),{'2025-10-11'});asked.clear()
                maintenance.purchases(state,now=1794554000);self.assertEqual(set(asked),{'2026-08-15'})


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
    def test_release_notes_prefer_us_english_then_any_english_then_the_first(self):
        loc=lambda locale,text:{'attributes':{'locale':locale,'whatsNew':text}}
        self.assertEqual(maintenance.whats_new([loc('de-DE','Neu'),loc('en-GB','New (UK)'),loc('en-US',' New ')]),'New')
        self.assertEqual(maintenance.whats_new([loc('de-DE','Neu'),loc('en-GB','New (UK)')]),'New (UK)')
        self.assertEqual(maintenance.whats_new([loc('en-US',''),loc('de-DE','Neu')]),'Neu')
        self.assertEqual(maintenance.whats_new([]),'')
        self.assertEqual(maintenance.play_notes({'releaseNotes':[{'language':'uk-UA','text':'Нове'},{'language':'en-US','text':'Fixes'}]}),'Fixes')
        self.assertEqual(maintenance.play_notes({}),'')

    def test_whats_new_is_read_only_for_versions_on_their_way(self):
        asked=[]
        def fake(url,headers,**kw):
            asked.append(url)
            if '/appStoreVersions?' in url:return {'data':[
                {'id':'live','attributes':{'platform':'IOS','versionString':'1.11','appVersionState':'READY_FOR_DISTRIBUTION','createdDate':'2026-11-01T00:00:00Z'}},
                {'id':'next','attributes':{'platform':'IOS','versionString':'1.12','appVersionState':'PREPARE_FOR_SUBMISSION','createdDate':'2026-11-10T00:00:00Z'}}]}
            if '/appStoreVersions/next/' in url:return {'data':[{'attributes':{'locale':'en-US','whatsNew':'Karaoke captions'}}]}
            if '/builds?' in url:return {'data':[]}
            raise AssertionError(url)
        with patch.object(maintenance,'asc_token',return_value='t'),patch.object(maintenance,'http_json',side_effect=fake),patch.object(maintenance,'store_release_dates',return_value={}):
            items=maintenance.asc_releases({},'123')
        self.assertEqual({i['version']:i.get('notes','') for i in items},{'1.11':'','1.12':'Karaoke captions'})
        self.assertFalse(any('/appStoreVersions/live/' in u for u in asked))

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


class AppcastTest(unittest.TestCase):
    def test_appcast_items_become_dated_direct_releases_with_notes(self):
        feed=b'''<?xml version="1.0"?><rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" version="2.0"><channel>
<item><title>4.28</title><pubDate>Mon, 09 Nov 2026 16:10:56 +0200</pubDate><sparkle:fullReleaseNotesLink>https://screenshotbro.app/changelog</sparkle:fullReleaseNotesLink>
<sparkle:version>170</sparkle:version><sparkle:shortVersionString>4.28</sparkle:shortVersionString>
<description><![CDATA[<ul><li>Experiments &amp; uploads</li><li>Collapse rows</li></ul><script>x()</script>]]></description>
<enclosure url="https://downloads.screenshotbro.app/ScreenshotBro-4.28-170.dmg" length="1" type="application/octet-stream"/></item>
<item><title>Beta</title><sparkle:channel>beta</sparkle:channel><enclosure url="http://insecure/x.dmg" sparkle:version="171" sparkle:shortVersionString="4.29b1"/></item>
<item><title></title></item>
</channel></rss>'''
        with patch.object(maintenance,'download',return_value=feed):
            items=maintenance.appcast_releases('https://screenshotbro.app/appcast.xml')
        self.assertEqual(items[0],{'key':'direct:170','platform':'mac','store':'direct','track':'','version':'4.28','build':'170','status':'published','at':1794233456000,'url':'https://screenshotbro.app/changelog','notes':'• Experiments & uploads\n• Collapse rows'})
        self.assertEqual((items[1]['version'],items[1]['build'],items[1]['status'],items[1]['track'],items[1]['url'],items[1]['at']),('4.29b1','171','beta','beta','',0))
        self.assertEqual(len(items),2)


class CustomerEventTest(unittest.TestCase):
    def setUp(self):
        self.products={'prodY':{'name':'Captions Bro Yearly','period':'year','store_id':'yearly','one_time':False}}
        self.subs={'sub1':{'id':'sub1','product_id':'prodY','store':'app_store','country':'US','environment':'production','status':'active','auto_renewal_status':'will_renew','current_period_starts_at':2000,'ends_at':None,'total_revenue_in_usd':{'gross':19.99}}}
        self.transactions={'sub1':[{'id':'t2','purchased_at':2000,'revenue_in_usd':{'gross':19.99,'currency':'USD'},'revenue_in_local_currency':{'gross':18.99,'currency':'EUR'}},{'id':'t1','purchased_at':1000,'revenue_in_usd':{'gross':0},'revenue_in_local_currency':{'gross':0}}]}
        self.calls=[];self.events=[]
    def rc_list(self,key,path,limit=2000):
        self.calls.append(path)
        if '/events' in path:return self.events
        if path.endswith('/subscriptions'):return list(self.subs.values())
        if '/transactions' in path:return self.transactions[path.split('/subscriptions/')[1].split('/')[0]]
        return []
    def run_import(self,cache,now):
        with patch.object(maintenance,'rc_list',side_effect=self.rc_list),patch.object(maintenance,'rc_customers',return_value={'$RCAnonymousID:abc':['active',19.99]}):
            return maintenance.customer_events('sk','projf6cc2c24',self.products,cache,now)
    def test_history_then_changes_between_imports(self):
        cache={}
        events=self.run_import(cache,now=5)
        self.assertEqual([(e['kind'],e['at'],e['usd'],e['amount'],e['currency']) for e in events],[('trial',1000,0,0,''),('conversion',2000,19.99,18.99,'EUR')])
        self.assertEqual(events[1]['key'],'txn:sub1:t2');self.assertEqual(events[1]['product'],'Captions Bro Yearly');self.assertEqual(events[1]['customer'],'$RCAnonymousID:abc')
        # Nothing changed: the subscription's transactions are not read again.
        self.calls.clear();self.assertEqual(self.run_import(cache,now=6),[]);self.assertFalse(any('/transactions' in c for c in self.calls))
        # Auto-renew turned off: a cancellation dated when the import noticed it.
        self.subs['sub1']['auto_renewal_status']='will_not_renew'
        events=self.run_import(cache,now=7)
        self.assertEqual([(e['kind'],e['at']) for e in events if e['kind']=='cancel'],[('cancel',7000)])
        # The subscription then lapses: an expiry at its end date.
        self.subs['sub1'].update(status='expired',ends_at=9000)
        events=self.run_import(cache,now=10)
        self.assertEqual([(e['kind'],e['at']) for e in events if e['kind'] in ('expire','trial_end')],[('expire',9000)])
    def test_family_sharing_replaces_old_trial_events_and_is_not_a_payment(self):
        cache={}
        self.run_import(cache,now=5)
        self.subs['sub1']['ownership']='family_shared'
        self.transactions['sub1']=[{'id':'t1','purchased_at':1000}]
        events=self.run_import(cache,now=6)
        self.assertEqual([(e['key'],e['kind'],e['ownership'],e['usd']) for e in events],[('txn:sub1:t1','family_share','family_shared',0)])
        self.subs['sub1'].update(status='expired',ends_at=9000)
        events=self.run_import(cache,now=10)
        self.assertEqual(events[-1]['kind'],'family_end')
        self.assertNotIn('trial_end',[e['kind'] for e in events])

    def test_family_sharing_with_no_transactions_still_records_access(self):
        self.subs['sub1']['ownership']='family_shared'
        self.transactions['sub1']=[]
        events=self.run_import({},now=5)
        self.assertEqual([(e['kind'],e['at']) for e in events],[('family_share',2000)])

    def test_cancelled_trials_are_sent_again_once_at_the_time_revenuecat_recorded(self):
        self.subs['sub1'].update(status='trialing',auto_renewal_status='will_not_renew',store_subscription_identifier='GPA.1',total_revenue_in_usd={'gross':0})
        self.transactions['sub1']=[{'id':'t1','purchased_at':2000,'revenue_in_usd':{'gross':0},'revenue_in_local_currency':{'gross':0}}]
        self.events=[{'type':'PURCHASES_CANCELLATION','occurred_at':2500,'body':{'original_transaction_id':'GPA.1'}},
                     {'type':'PURCHASES_CANCELLATION','occurred_at':2600,'body':{'original_transaction_id':'GPA.other'}},
                     {'type':'PURCHASES_CANCELLATION','occurred_at':1500,'body':{'original_transaction_id':'GPA.1'}}]
        # A cache from before the fix: the trial was already cancelled, and its cancellation was never kept.
        cache={}
        self.run_import(cache,now=5);cache.pop('trialCancelVersion')
        events=self.run_import(cache,now=7)
        self.assertEqual([(e['key'],e['kind'],e['at']) for e in events],[('cancel:sub1:2000','trial_cancel',2500)])
        self.assertEqual(self.run_import(cache,now=8),[])
        # Without RevenueCat's record the date is unknown, so nothing is sent.
        self.events=[];cache.pop('trialCancelVersion')
        self.assertEqual(self.run_import(cache,now=9),[])

    def test_a_long_free_offer_is_not_a_cancelled_trial(self):
        self.subs['sub1'].update(status='trialing',auto_renewal_status='will_not_renew',current_period_starts_at=1000,current_period_ends_at=1000+365*86400000,total_revenue_in_usd={'gross':0})
        self.transactions['sub1']=[{'id':'t1','purchased_at':1000,'revenue_in_usd':{'gross':0},'revenue_in_local_currency':{'gross':0}}]
        cache={'ready':True,'ownershipVersion':1,'trialCancelVersion':1}
        self.assertEqual([e['kind'] for e in self.run_import(cache,now=7)],['trial'])
        # An offer that was set to renew can be cancelled.
        cache['subs']['sub1']['signature'][1]='will_renew'
        self.assertIn('trial_cancel',[e['kind'] for e in self.run_import(cache,now=8)])
        # The panel does not call it a free offer after a payment, so the import does not either.
        self.assertFalse(maintenance.free_offer({**self.subs['sub1'],'total_revenue_in_usd':{'gross':5}}))

    def test_a_live_subscriber_that_no_preview_lists_is_still_read(self):
        cache={};self.run_import(cache,now=5)
        self.subs['sub1']['auto_renewal_status']='will_not_renew'
        with patch.object(maintenance,'rc_list',side_effect=self.rc_list),patch.object(maintenance,'rc_customers',return_value={}):
            events=maintenance.customer_events('sk','projf6cc2c24',self.products,cache,now=7)
        self.assertEqual([(e['kind'],e['customer']) for e in events if e['kind']=='cancel'],[('cancel','$RCAnonymousID:abc')])
        # The portrait import takes the status and the spend from here, so they must follow what was read, not the last preview.
        self.subs['sub1']['status']='expired'
        with patch.object(maintenance,'rc_list',side_effect=self.rc_list),patch.object(maintenance,'rc_customers',return_value={}):
            maintenance.customer_events('sk','projf6cc2c24',self.products,ended:=json.loads(json.dumps(cache)),now=7.5)
        self.assertEqual(ended['customers']['$RCAnonymousID:abc'][0],'expired')
        # Deleted in RevenueCat: forgotten, and the import goes on.
        gone=maintenance.urllib.error.HTTPError('u',404,'gone',{},None)
        with patch.object(maintenance,'rc_list',side_effect=gone),patch.object(maintenance,'rc_customers',return_value={}):
            self.assertEqual(maintenance.customer_events('sk','projf6cc2c24',self.products,cache,now=8),[])
        self.assertEqual(cache['subs'],{})

    def test_store_link_pattern_matches_only_this_apps_store_pages_and_installers(self):
        import re
        matches=lambda url,app:bool(re.search(maintenance.store_link_pattern(app),url,re.I))
        app={'ascId':'6770987720','playPackage':'app.captions'}
        for url in ('https://apps.apple.com/us/app/captions-bro/id6770987720?mt=8','https://play.google.com/store/apps/details?id=app.captions&hl=uk','https://x.dev/Captions-1.2.dmg','https://x.dev/download/latest'):self.assertTrue(matches(url,app),url)
        for url in ('https://apps.apple.com/us/app/other/id67709877201','https://play.google.com/store/apps/details?id=app.captions2','https://x.dev/?next=/download','https://download.example.com/','https://example.com/'):self.assertFalse(matches(url,app),url)
        self.assertTrue(matches('https://apps.apple.com/us/app/id1',None))

    def test_first_import_does_not_invent_cancellation_dates(self):
        self.subs['sub1']['auto_renewal_status']='will_not_renew'
        self.assertNotIn('cancel',[e['kind'] for e in self.run_import({},now=5)])
    def test_promotional_and_sandbox_subscriptions_are_skipped(self):
        self.subs['sub2']={**self.subs['sub1'],'id':'sub2','store':'promotional'};self.subs['sub3']={**self.subs['sub1'],'id':'sub3','environment':'sandbox'}
        events=self.run_import({},now=5)
        self.assertEqual({e['key'].split(':')[1] for e in events},{'sub1'})


class OneTimePurchaseTest(unittest.TestCase):
    def test_lifetime_buyers_are_found_by_their_purchase(self):
        calls=[]
        def preview(key,project,status,sort,direction):
            calls.append(status)
            return ([{'app_user_id':'buyer','status':'','total_spent':5.0}],1) if status=='purchase' else ([],0)
        def rc_list(key,path,limit=2000):
            if path.endswith('/purchases'):return [{'id':'otp1','product_id':'prodL','purchased_at':1794594159000,'revenue_in_usd':{'gross':5.0},'status':'owned','store':'app_store','country':'US','environment':'production'}]
            return []
        products={'prodL':{'name':'Pro Lifetime','period':'lifetime','store_id':'pro','one_time':True}}
        with patch.object(maintenance,'rc_preview',side_effect=preview),patch.object(maintenance,'rc_list',side_effect=rc_list):
            cache={};events=maintenance.customer_events('sk','proj1',products,cache,now=5)
            self.assertIn('purchase',calls)
            self.assertEqual([(e['kind'],e['at'],e['usd'],e['product'],e['customer']) for e in events],[('purchase',1794594159000,5.0,'Pro Lifetime','buyer')])
            # Unchanged spend: the buyer is not read again.
            self.assertEqual(maintenance.customer_events('sk','proj1',products,cache,now=6),[])

    def test_products_without_a_display_name_get_a_readable_one(self):
        self.assertEqual(maintenance.product_label('xyz.tleskiv.tt.pro.lifetime'),'Pro Lifetime')
        self.assertEqual(maintenance.product_label('captions_pro_monthly'),'Captions Pro Monthly')


class AnalyticsImportTest(unittest.TestCase):
    def run_import(self,state,now,key=True):
        audiences=[];sent=[];queries=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'captions-bro'},{'id':4,'slug':'table-tennis-tracker'}]})
            if args==('--subscription-payments',):return json.dumps({'apps':{}})
            if args==('--audience-import',):audiences.append(json.loads(data));return ''
            sent.append(json.loads(data));return ''
        def http(url,headers,data=None,method=None,timeout=30):
            self.assertEqual(url,'https://us.posthog.com/api/projects/?limit=200');self.assertEqual(headers['Authorization'],'Bearer phx_test')
            return {'results':[{'id':483956,'name':'Captions Bro'},{'id':7,'name':'Some Other App'}]}
        def ph(key,project,sql):
            self.assertEqual((key,project),('phx_test',483956));queries.append(sql)
            if 'GROUP BY platform, version, event' in sql:
                return [['android','0.1.15','export_failed',22,2],['android','0.1.15','export_started',56,25],['android','0.1.15','onboarding_started',9,9],
                        ['android','0.1.15',"x_failed') OR (1=1",1,1],['android','0.1.9','export_failed',1,1],
                        ['android','0.1.15','paywall_viewed',80,40],['android','0.1.15','purchase_completed',3,3],['android','0.1.15','paywall_closed',70,38]]
            if 'GROUP BY platform, version HAVING' in sql:return [['android','0.1.15','2026-11-08T07:22:09.696000Z','2026-11-14T10:00:00Z',126,126,80,40,3,3]]
            if 'GROUP BY platform HAVING' in sql:return [['android','2026-08-17T00:00:00Z','2026-11-14T10:00:00Z',518,300,0,0,0,0]]
            if 'GROUP BY day, platform, version, event' in sql:return [['2026-11-12','android','0.1.15','export_failed',19,1],['2026-11-12','android','0.1.15','paywall_viewed',9,6]]
            if 'GROUP BY day, platform HAVING' in sql:return [['2026-11-12','android',900,135,9,6,0,0,0,0,0,0,None,None,0]]
            if 'FROM persons WHERE' in sql or 'GROUP BY day, person' in sql or 'GROUP BY person_id' in sql or 'GROUP BY day LIMIT' in sql:return []
            raise AssertionError(sql)
        with tempfile.TemporaryDirectory() as directory:
            if key:(Path(directory)/'posthog-personal-api-key.secret').write_text('phx_test\n')
            with patch.object(maintenance,'POSTHOG_KEY',Path(directory)/'posthog-personal-api-key.secret'),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'http_json',side_effect=http),patch.object(maintenance,'ph_query',side_effect=ph),patch.object(maintenance,'PORTRAITS',Path(directory)/'portraits.json'):
                maintenance.analytics(state,now=now)
        self.audiences=audiences
        return sent,queries

    def test_usage_is_imported_for_apps_with_a_posthog_project_of_their_name(self):
        state={}
        sent,queries=self.run_import(state,now=1794550000)
        self.assertEqual(state['ph_projects'],{'captions-bro':483956,'some-other-app':7})
        self.assertEqual(sent,[{'app':1,'project':483956,
            'versions':[{'platform':'android','version':'0.1.15','firstSeen':1794122529696,'lastSeen':1794650400000,'users':126,'weekUsers':126,
                         'events':{'$paywall':[80,40],'$purchase':[3,3],'export_failed':[22,2],'export_started':[56,25],'paywall_viewed':[80,40],'purchase_completed':[3,3]}},
                        {'platform':'android','version':'','firstSeen':1786924800000,'lastSeen':1794650400000,'users':518,'weekUsers':300,'events':{}}],
            'days':[{'day':'2026-11-12','platform':'android','version':'0.1.15','event':'export_failed','count':19,'users':1},
                    {'day':'2026-11-12','platform':'android','version':'0.1.15','event':'paywall_viewed','count':9,'users':6},
                    {'day':'2026-11-12','platform':'android','version':'','event':'$active','count':900,'users':135},
                    {'day':'2026-11-12','platform':'android','version':'','event':'$paywall','count':9,'users':6}]}])
        # Failures and the conversion events the apps send are counted per day, and a name that is not a plain event name never reaches a query.
        daily=next(q for q in queries if 'GROUP BY day, platform, version, event' in q)
        self.assertIn("event IN ('export_failed', 'paywall_viewed', 'purchase_completed')",daily);self.assertIn('INTERVAL 89 DAY',daily)
        versions=next(q for q in queries if 'GROUP BY platform, version HAVING' in q)
        self.assertIn("uniqIf(person_id, event IN ('paywall_shown', 'paywall_viewed'))",versions);self.assertIn("uniqIf(person_id, event IN ('paywall_purchased', 'pro_purchased', 'purchase_completed'))",versions)
        self.assertFalse(any('1=1' in q for q in queries))
        # Within the hour nothing runs; later runs refresh only the last three days.
        self.assertEqual(self.run_import(state,now=1794550100),([],[]))
        sent,queries=self.run_import(state,now=1794553700)
        self.assertEqual(len(sent),1);self.assertTrue(any('INTERVAL 2 DAY' in q for q in queries))
        # Usage and active people are read over 90 days on the first run of each UTC day, then over the last three.
        self.assertEqual([(a['from'],a['to']) for a in self.audiences],[('2026-11-11','2026-11-13')])
        self.assertTrue(any('INTERVAL 89 DAY' in q for q in self.run_import(state,now=1794553700+86400)[1]));self.assertEqual([(a['from'],a['to']) for a in self.audiences],[('2026-08-17','2026-11-14')])
        self.run_import(state,now=1794553700+86400+3600);self.assertEqual([(a['from'],a['to']) for a in self.audiences],[('2026-11-12','2026-11-14')])
        # When the counted events change, the next run reads 90 days again.
        state['ph_events']=[];sent,queries=self.run_import(state,now=1794553700+86400+7200)
        self.assertTrue(any('INTERVAL 89 DAY' in q for q in queries));self.assertIn('transcription_completed',state['ph_events'])
        self.assertTrue(any('INTERVAL 2 DAY' in q for q in self.run_import(state,now=1794553700+86400+10800)[1]))

    def test_a_failed_payment_read_does_not_stop_the_usage_of_later_apps(self):
        sent=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':i,'slug':slug} for i,slug in enumerate(('a','b','c'))]})
            if args==('--subscription-payments',):raise subprocess.CalledProcessError(1,'docker')
            sent.append((args[0],json.loads(data)['app']));return ''
        with tempfile.TemporaryDirectory() as directory:
            key=Path(directory)/'key';key.write_text('phx_test')
            with patch.object(maintenance,'POSTHOG_KEY',key),patch.object(maintenance,'PORTRAITS',Path(directory)/'portraits.json'),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'usage',return_value={}),self.assertRaisesRegex(RuntimeError,'a, b, c'):
                maintenance.analytics({'ph_projects':{'a':1,'b':2,'c':3},'ph_projects_at':5000},now=5000)
        self.assertEqual(sent,[('--analytics-import',0),('--analytics-import',1),('--analytics-import',2)])

    def test_active_people_split_by_platform_source_and_payment(self):
        P=['%08d-0000-0000-0000-000000000000'%i for i in range(7)];day=86400000;noon=1794571200000 # 2026-11-13T12:00Z
        sub=lambda **x:{'store':'app_store','usd':9.99,'access':True,'startsAt':noon-30*day,'endsAt':0,'periodEndsAt':0,**x}
        details={'payer':{'subscriptions':[sub()],'aliases':['payer-old']},
                 'trial':{'subscriptions':[sub(usd=0)],'attributes':{'$mediaSource':'Apple Search Ads'}},
                 'lapsed':{'subscriptions':[sub(access=False,endsAt=noon-day)]},
                 'grant':{'subscriptions':[sub(store='promotional')],'purchases':[{'at':1,'usd':5,'status':'refunded'}]}}
        windows=[];owner_ids=[]
        def ph(key,project,sql):
            if 'person_distinct_ids' in sql:
                owner_ids.append(sql);self.assertEqual(sql.count('LIMIT'),2) # HogQL cuts a SELECT without its own LIMIT to 100 rows
                return [['payer',P[0]],['payer-old',P[1]],['trial',P[2]],['lapsed',P[3]],['grant',P[5]],['grant',P[6]]]
            if 'FROM persons WHERE' in sql:return [[P[0],'','false'],[P[4],'','true'],[P[2],'','false']]
            # Each person's first install ever, from the first day of the period to its last, and whether they exported in 24 hours.
            installed=[[P[0],'2026-11-04','2026-11-04T09:00:00Z','ios',1],[P[1],'2026-11-05','2026-11-05T09:00:00Z','mac',0],[P[3],'2026-11-11','2026-11-11T20:00:00Z','ios',0],[P[4],'2026-11-13','2026-11-13T01:00:00Z','ios',1]]
            # A linked ID that installed before the period, for each person of the period.
            if "SELECT DISTINCT toString(person_id)" in sql:
                before=re.search(r"timestamp < toDateTime\('([0-9-]+) 00:00:00'\)",sql)[1]
                return [[r[0]] for r in installed if r[1]<before and "'"+r[0]+"'" in sql]
            if "event = 'Application Installed'" in sql:
                since=re.search(r"HAVING at >= toDateTime\('([0-9-]+) 00:00:00'\) AND at < toDateTime\('2026-11-14 00:00:00'\)",sql)
                self.assertIn("LEFT JOIN (SELECT person_id AS pid, timestamp FROM events WHERE event = 'video_exported'",sql)
                return [r for r in installed if r[1]>=since[1]]
            windows.append(sql)
            if '2026-11-14 00:00:00' not in sql:return []
            return [['2026-11-11',P[0],'ios','2026-11-11T09:00:00Z'],['2026-11-12',P[3],'ios','2026-11-12T01:00:00Z'],['2026-11-13',P[3],'ios','2026-11-13T01:00:00Z'],
                    ['2026-11-13',P[0],'ios','2026-11-13T09:00:00Z'],['2026-11-13',P[1],'mac','2026-11-13T11:00:00Z'],
                    ['2026-11-13',P[2],'ios','2026-11-13T02:00:00Z'],['2026-11-13',P[4],'ios','2026-11-13T02:00:00Z'],['2026-11-13',P[5],'android','2026-11-13T02:00:00Z'],['2026-11-13',P[6],'android','2026-11-13T01:00:00Z']]
        with patch.object(maintenance,'ph_query',side_effect=ph):
            result=maintenance.audience('phx_test',7,12,details,{'payer':[noon-day]},noon/1000,'video_exported')
            alone=maintenance.audience('phx_test',7,3,None,{},noon/1000,'video_exported')
            # The customer's other ID installed before the period, so their install in the period is not new.
            later=maintenance.audience('phx_test',7,9,details,{'payer':[noon-day]},noon/1000,'video_exported')
        self.assertIn("'grant'",owner_ids[0]);self.assertEqual((result['from'],result['to']),('2026-11-02','2026-11-13'))
        new=lambda i=0,a=0,d1=0,d7=0:{'installs':i,'activated':a,'d1':d1,'d7':d7,'d30':0}
        self.assertEqual(result['days'],[
            # Two installs of one customer count once, the first one. They exported in 24 hours and came back 7 days later.
            {'day':'2026-11-04','platform':'ios','source':'organic','users':0,'customers':0,**new(1,1,0,1)},
            {'day':'2026-11-11','platform':'ios','source':'organic','users':1,'customers':0,**new()}, # still in the trial: the first payment came a day later
            {'day':'2026-11-11','platform':'ios','source':'unknown','users':0,'customers':0,**new(1,0,1)}, # came back the next day, exported only later
            {'day':'2026-11-12','platform':'ios','source':'unknown','users':1,'customers':1,**new()}, # the last day of a subscription that ended
            {'day':'2026-11-13','platform':'android','source':'unknown','users':1,'customers':0,**new()}, # a free customer with two installs counts once
            {'day':'2026-11-13','platform':'ios','source':'ads','users':2,'customers':0,**new(1,1)}, # RevenueCat's media source wins over the app's lookup
            {'day':'2026-11-13','platform':'ios','source':'unknown','users':1,'customers':0,**new()},
            {'day':'2026-11-13','platform':'mac','source':'organic','users':1,'customers':1,**new()}]) # two installs of one customer count once, on the last platform
        self.assertEqual(len(windows),4);self.assertTrue(all(d['customers'] is None for d in alone['days']))
        self.assertEqual([(d['day'],d['installs']) for d in later['days'] if d['installs']],[('2026-11-11',1),('2026-11-13',1)])
        # When the installs cannot be read, they are not known and the people still import.
        def broken(key,project,sql):
            if "event = 'Application Installed'" in sql:raise ValueError('Too many rows in one query')
            return ph(key,project,sql)
        with patch.object(maintenance,'ph_query',side_effect=broken):
            self.assertEqual({(d['users'],d['installs']) for d in maintenance.audience('phx_test',7,1,None,{},noon/1000)['days']},{(1,None),(2,None)})
        with patch.object(maintenance,'ph_query',side_effect=lambda *a:[['x','','']]*maintenance.PH_ROWS),self.assertRaisesRegex(ValueError,'Too many'):
            maintenance.audience('phx_test',7,3,None,{},noon/1000)

    def test_shared_plans_and_null_media_sources_do_not_count(self):
        sub={'store':'app_store','usd':9.99,'access':True,'startsAt':1,'endsAt':0,'periodEndsAt':0}
        self.assertEqual(maintenance.paid_spans({'subscriptions':[{**sub,'ownership':'family_shared'}]},()),[])
        self.assertEqual(len(maintenance.paid_spans({'subscriptions':[{**sub,'ownership':'purchased'}]},())),1)
        # A payment for an earlier plan does not make the trial of the next plan a paid time.
        day=86400000;plans=[{**sub,'startsAt':10*day,'access':False,'endsAt':40*day},{**sub,'startsAt':100*day}]
        self.assertEqual(maintenance.paid_spans({'subscriptions':plans},[10*day,107*day]),[(10*day,40*day),(107*day,float('inf'))])
        self.assertEqual([maintenance.ad_source('null','false'),maintenance.ad_source('null'),maintenance.ad_source('Apple Search Ads','false')],['organic','unknown','ads'])

    def test_a_large_directory_is_matched_in_batches(self):
        sizes=[]
        def ph(key,project,sql):sizes.append(sql.count("'c"));return []
        with patch.object(maintenance,'ph_query',side_effect=ph):maintenance.ph_persons('phx_test',7,{'c%d'%i:'c%d'%i for i in range(2500)})
        self.assertEqual(sizes,[2000,2000,1000]) # each ID is in both halves of the query

    def test_an_app_without_failures_still_counts_paywalls_and_purchases_per_day(self):
        def ph(key,project,sql):
            if 'GROUP BY platform, version, event' in sql:return [['ios','1.0.0','paywall_shown',28,15],['ios','1.0.0','pro_purchased',3,3]]
            if 'GROUP BY platform, version HAVING' in sql:return [['ios','1.0.0','2026-11-01T00:00:00Z','2026-11-14T00:00:00Z',21,9,28,15,3,3]]
            if 'GROUP BY platform HAVING' in sql:return [['ios','2026-11-01T00:00:00Z','2026-11-14T00:00:00Z',21,9,28,15,3,3]]
            if 'GROUP BY day, platform, version, event' in sql:
                self.assertIn("event IN ('paywall_shown', 'pro_purchased')",sql);return [['2026-11-13','ios','1.0.0','pro_purchased',1,1]]
            if 'GROUP BY day, platform HAVING' in sql:
                self.assertIn("countIf(event = 'transcription_completed'), uniqIf(person_id, event = 'transcription_completed')",sql)
                self.assertIn("quantileIf(0.9)(toFloatOrNull(toString(properties.seconds)), event = 'transcription_completed' AND toFloatOrNull(toString(properties.seconds)) >= 0",sql)
                return [['2026-11-13','ios',40,6,2,2,1,1,9,4,0,0,2.5,30.25,7],['2026-11-12','ios',10,3,0,0,0,0,0,0,0,0,None,None,0]]
            # The quantiles of all platforms together.
            if 'GROUP BY day LIMIT' in sql:return [['2026-11-13',2.4,31,9]]
            raise AssertionError(sql)
        with patch.object(maintenance,'ph_query',side_effect=ph):
            result=maintenance.usage('phx_test',656879,3)
        self.assertEqual(result['versions'][1]['events'],{'$paywall':[28,15],'$purchase':[3,3]})
        # Outcomes count per day and platform, all versions together, and only on days that have them. Timings give the median and
        # the 90th percentile in milliseconds, with the number of timed events.
        self.assertEqual([(d['day'],d['event'],d['count'],d['users']) for d in result['days']],[('2026-11-13','pro_purchased',1,1),('2026-11-13','$active',40,6),('2026-11-13','$paywall',2,2),
            ('2026-11-13','$purchase',1,1),('2026-11-13','transcription_completed',9,4),('2026-11-13','transcription_completed.seconds:p50',2500,7),
            ('2026-11-13','transcription_completed.seconds:p90',30250,7),('2026-11-12','$active',10,3),
            ('2026-11-13','transcription_completed.seconds:p50',2400,9),('2026-11-13','transcription_completed.seconds:p90',31000,9)])
        self.assertEqual([d['platform'] for d in result['days'][-2:]],['all','all'])

    def test_nothing_runs_without_a_posthog_key(self):
        state={};self.assertEqual(self.run_import(state,now=1794550000,key=False),([],[]));self.assertEqual(state,{})


class SentryImportTest(unittest.TestCase):
    projects=[{'id':'11','slug':'captions-bro-android','platform':'android','firstEvent':'2026-10-21T11:37:21.405000Z'},
              {'id':'21','slug':'tennis-tracker-ios','platform':'apple-ios','firstEvent':'2026-10-01T00:00:00Z'},
              {'id':'22','slug':'big-tennis-tracker-ios','platform':'apple-ios','firstEvent':'2026-10-01T00:00:00Z'}]
    def get(self,key,path):
        self.assertEqual(key,'sentry_test');self.paths.append(path)
        if path=='/organizations/nineva-studios/projects/':return self.projects
        if path.startswith('/organizations/nineva-studios/releases/?project=11'):return [{'version':'com.smashyapps.captionsbro@0.1.17+26','newGroups':6}]
        if path.startswith('/organizations/nineva-studios/releases/'):return [{'version':'xyz.tleskiv.tennistracker@1.0.0+1','newGroups':1}]
        sessions={'11':[('com.smashyapps.captionsbro@0.1.17+26',582,124,0.7921,0.9274)],'21':[('xyz.tleskiv.tennistracker@1.0.0+1',40,10,1.0,1.0)],'22':[('xyz.tleskiv.tennistracker@1.0.0+2',20,30,0.9,0.9)]}
        if path.startswith('/organizations/nineva-studios/sessions/?project='):
            return {'groups':[{'by':{'release':r},'totals':{'sum(session)':s,'count_unique(user)':u,'crash_free_rate(session)':cs,'crash_free_rate(user)':cu}} for r,s,u,cs,cu in sessions[path.split('project=')[1].split('&')[0]]]}
        if path.startswith('/organizations/nineva-studios/issues/?project=11'):return [
            {'id':'7812421530','shortId':'CAPTIONS-BRO-ANDROID-D','title':'SIGSEGV: Segfault','culprit':'','level':'fatal','isUnhandled':True,'status':'unresolved','substatus':'ongoing','firstSeen':'2026-10-25T10:43:52Z','lastSeen':'2026-11-13T09:55:37Z','count':'65','userCount':17,'permalink':'https://nineva-studios.sentry.io/issues/7812421530/'},
            {'id':'7812421531','title':'Found on the first day','level':'error','firstSeen':'2026-10-21T12:00:00Z','lastSeen':'2026-11-13T09:55:37Z','count':'9','userCount':9},
            {'id':'7812421532','title':'One person','level':'error','firstSeen':'2026-11-01T12:00:00Z','lastSeen':'2026-11-13T09:55:37Z','count':'9','userCount':1}]
        if path.startswith('/organizations/nineva-studios/issues/?'):return []
        if path=='/organizations/nineva-studios/issues/7812421530/':return {'firstRelease':{'version':'com.smashyapps.captionsbro@0.1.0+5'}}
        raise AssertionError(path)
    def run_import(self,state,now):
        sent=[];self.paths=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'captions-bro','sentry':['captions-bro-android','deleted-project']},{'id':3,'slug':'tennis-tracker','sentry':['tennis-tracker-ios','big-tennis-tracker-ios']},{'id':4,'slug':'unlinked','sentry':[]}]})
            sent.append(json.loads(data));return ''
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory)/'sentry-read.secret').write_text('sentry_test\n')
            with patch.object(maintenance,'SENTRY_KEY',Path(directory)/'sentry-read.secret'),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'sentry_get',side_effect=self.get):
                maintenance.sentry(state,now=now)
        return sent

    def test_crash_free_releases_and_new_issues_are_imported_per_linked_app(self):
        state={}
        sent=self.run_import(state,now=1794550000)
        self.assertEqual(sent[0],{'app':1,'releases':[{'platform':'android','version':'0.1.17','release':'com.smashyapps.captionsbro@0.1.17+26','sessions':582,'users':124,'crashFreeUsers':0.9274,'crashFreeSessions':0.7921,'newIssues':6,
            'url':'https://nineva-studios.sentry.io/issues/?project=11&query=firstRelease%3A%22com.smashyapps.captionsbro%400.1.17%2B26%22'}],
            'issues':[{'id':'7812421530','shortId':'CAPTIONS-BRO-ANDROID-D','platform':'android','title':'SIGSEGV: Segfault','culprit':'','level':'fatal','unhandled':True,'status':'unresolved','substatus':'ongoing',
                       'firstSeen':1792925032000,'lastSeen':1794563737000,'events':65,'users':17,'version':'0.1.0','url':'https://nineva-studios.sentry.io/issues/7812421530/'}]})
        # Two projects reporting the same app and version add up, with rates weighted by people and sessions.
        tennis=sent[1]['releases']
        self.assertEqual(len(tennis),1);self.assertEqual((tennis[0]['users'],tennis[0]['sessions'],tennis[0]['newIssues'],tennis[0]['release']),(40,60,1,'xyz.tleskiv.tennistracker@1.0.0+1'))
        self.assertAlmostEqual(tennis[0]['crashFreeUsers'],0.925);self.assertAlmostEqual(tennis[0]['crashFreeSessions'],(40+18)/60)
        self.assertEqual(len(sent),2)
        # An issue's first release is read once; within the hour nothing runs.
        self.assertEqual(state['sentry_first_releases'],{'7812421530':'0.1.0'})
        self.assertEqual(self.run_import(state,now=1794550100),[])
        self.run_import(state,now=1794553700);self.assertFalse(any(p.endswith('/issues/7812421530/') for p in self.paths))


class PortraitImportTest(unittest.TestCase):
    def test_catalog_prices_are_expanded_and_only_usd_is_used_as_usd(self):
        products=[{'id':'usd','indicative_price':{'currency':'USD','amount_micros':12990000}},
                  {'id':'eur','indicative_price':{'currency':'EUR','amount_micros':9990000}},
                  {'id':'missing'},{'id':'invalid','indicative_price':{'currency':'USD','amount_micros':'bad'}}]
        with patch.object(maintenance,'rc_list',return_value=products) as listing:
            result=maintenance.rc_products('key','project')
        self.assertIn('expand=items.indicative_price',listing.call_args.args[1])
        self.assertEqual(result['usd']['priceUsd'],12.99)
        for key in ('eur','missing','invalid'):self.assertIsNone(result[key]['priceUsd'])

    def test_play_subscriptions_get_the_app_store_price_of_the_same_subscription(self):
        def product(id,store_id,store,duration='P1Y',micros=None):
            return {'id':id,'store_identifier':store_id,'type':'subscription','subscription':{'duration':duration},'app':{'type':store},
                    'indicative_price':{'currency':'USD','amount_micros':micros} if micros else None}
        products=[product('ios','pro_yearly','app_store',micros=19990000),product('test','yearly','test_store',micros=990000),
                  product('ios_unknown','pro','app_store',duration=None,micros=49990000),
                  product('play','pro_yearly:yearly','play_store'),product('play_monthly','pro_yearly:monthly','play_store','P1M'),
                  product('play_test','yearly:yearly','play_store'),product('play_unknown','pro:monthly','play_store',duration=None),
                  product('play_own','pro_yearly:promo','play_store',micros=9990000)]
        with patch.object(maintenance,'rc_list',return_value=products) as listing:
            result=maintenance.rc_products('key','project')
        self.assertIn('expand=items.app',listing.call_args.args[1])
        self.assertEqual(result['play']['otherStoreUsd'],19.99);self.assertIsNone(result['play']['priceUsd'])
        # Another period, a Test Store product, an unknown period or a product's own price never lend a price.
        for key in ('play_monthly','play_test','play_unknown'):self.assertIsNone(result[key].get('otherStoreUsd'))
        self.assertEqual(result['play_own']['priceUsd'],9.99);self.assertNotIn('otherStoreUsd',result['play_own'])

    def test_subscriptions_carry_the_other_store_price_next_to_the_catalog_price(self):
        self.rc_reads=[];self.subscription_revenue=0;products={'prod1':{'name':'Pro Yearly','period':'year','priceUsd':None,'otherStoreUsd':19.99}}
        with patch.object(maintenance,'rc_get',side_effect=self.rc_get),patch.object(maintenance,'rc_list',side_effect=self.rc_list),patch.object(maintenance.time,'sleep'):
            sub=maintenance.rc_detail('key','project',self.A,products,{})['subscriptions'][0]
        self.assertEqual((sub['priceUsd'],sub['otherStoreUsd']),(None,19.99))

    A='$RCAnonymousID:aaa';B='$RCAnonymousID:bbb';OLD='$RCAnonymousID:old'
    def rc_get(self,key,path):
        self.rc_reads.append(path)
        return {'id':getattr(self,'current_id',None),'first_seen_at':1793000000000,'last_seen_at':1794500000000,'last_seen_app_version':'1.11','last_seen_country':'UA','last_seen_platform':'iOS','last_seen_platform_version':'26.5','active_entitlements':{'items':[{'entitlement_id':'entl1'}]},'experiment':None}
    def rc_list(self,key,path,limit=2000):
        if path.endswith('/customers?limit=100'):return getattr(self,'directory',self.listed)
        if path.endswith('/entitlements?limit=100'):return [{'id':'entl1','display_name':'Pro'}]
        if '/attributes' in path:return [{'name':'$email','value':'person@example.com'},{'name':'$idfa','value':'AAAA'},{'name':'$mediaSource','value':'Apple Search Ads'},{'name':'$campaign','value':'Captions Bro Ukraine'},{'name':'$displayName','value':'Some One'},{'name':'$attConsentStatus','value':'denied'}]
        if '/aliases' in path:return [{'id':self.A},{'id':self.OLD}] if '%3Aaaa' in path else []
        if '/subscriptions' in path:return [{'id':'sub1','environment':'production','product_id':'prod1','store':'app_store','status':'active','auto_renewal_status':'will_renew',**getattr(self,'subscription',{}),'starts_at':1793000000000,'current_period_starts_at':1793000000000,'current_period_ends_at':1824536000000,'ends_at':1824536000000,'gives_access':True,'total_revenue_in_usd':{'gross':getattr(self,'subscription_revenue',19.99)},'country':'UA','presented_offering_id':'ofrng1'},
                                            {'id':'sub2','environment':'sandbox','product_id':'prod1'}] if '%3Aaaa' in path else []
        if '/purchases' in path:return []
        raise AssertionError(path)
    def ph_query(self,key,project,sql):
        self.assertEqual((key,project),('phx_test',483956));self.sql.append(sql)
        c=getattr(self,'ph_customer',self.A)
        if 'FROM person_distinct_ids' in sql:
            if c==self.A:self.assertIn("'"+self.OLD+"'",sql)
            self.assertNotIn('bad id',sql)
            return [[self.OLD if c==self.A else c,'9c8817f3-e912-5613-bc9f-424afd9980a9'],['$RCAnonymousID:stranger','17d6ba94-0149-5c38-879f-09b842519941']]
        if 'argMin(' in sql:
            self.assertIn("'posthog-ios'",sql);self.assertIn('$browser_language',sql)
            return [[c,'2026-11-01T10:00:00Z','2026-11-13T10:00:00Z',50,3,4,['1.11','1.10'],'iPhone15,4','iOS','26.5','1.11','1.10','uk_UA@rg=gbzzzz']]
        if 'FROM persons WHERE id IN' in sql:return [['9c8817f3-e912-5613-bc9f-424afd9980a9',json.dumps({'is_pro':True,'$email':'x@y.z','$geoip_latitude':50.4,'$geoip_city_name':'Kyiv','$initial_geoip_postal_code':'01001','first_name':'Some','caption_locale':'uk-UA'})]]
        if 'AS day' in sql:return [[c,'2026-11-13',50,4]]
        if 'LIMIT 40 BY customer' in sql:return [[c,'export_failed',3,'2026-11-13T10:00:00Z'],[c,'bad event!',1,'2026-11-13T10:00:00Z']]
        if 'sum(duration_ms)' in sql:
            self.assertIn("dateDiff('millisecond', min(timestamp), max(timestamp))",sql)
            self.assertIn("AND ifNull(toString(properties.$session_id), '') != ''",sql)
            self.assertNotIn('Application Backgrounded',sql.split('WHERE person_id')[1])
            return [[c,600000,3,300000,[['2026-11-13T10:00:04Z','s1',300000],['2026-11-12T14:00:00Z','older',100000]]]]
        if 'LIMIT 400 BY customer' in sql:
            self.assertIn("'Application Opened'",sql)
            # The trail names each property: PostHog refuses calculations on the whole properties column.
            self.assertIn("tuple('format', toString(properties.`format`))",sql)
            self.assertNotIn('JSONExtractKeysAndValuesRaw(properties)',sql)
            self.assertTrue(sql.endswith('ORDER BY timestamp DESC LIMIT 50000'),'HogQL caps unlimited queries at 100 rows')
            props=lambda **kw:json.dumps([[k,str(v)] for k,v in {'app_build':'27',**kw}.items()])
            return [[c,'2026-11-13T10:00:0%dZ'%i,e,'s1','1.11','Export',props(**extra),'iOS'] for i,(e,extra) in enumerate([('export_started',{'format':'mp4','request_id':'0e0db1c9c6184192bdcd134242145d18'}),('export_failed',{'reason':'disk_full','email':'x@y.z'}),('share_tapped',{}),('project_opened',{}),('paywall_viewed',{})])]
        raise AssertionError(sql)
    def sentry_pages(self,key,path,pages=10):
        self.assertIn('project=31',path)
        row=lambda user,tag,day,n:{'user.id':user,'tags[rc_user_id]':tag,'issue.id':'77','issue':'CAPTIONS-BRO-3','title':'WatchdogTermination','level':'fatal','error.handled':'0','release':'com.smashyapps.captionsbro@1.11+5',
                                    'timestamp.to_day':day+'T00:00:00+00:00','count()':n,'min(timestamp)':day+'T10:00:00+00:00','max(timestamp)':day+'T11:00:00+00:00'}
        return [row(getattr(self,'ph_customer',self.A),'','2026-11-12',2),row('install-1',self.OLD,'2026-11-13',1),row('someone-else','','2026-11-13',9)]
    def run_import(self,state,now,known=None,expect_failure=False,reject_import=False):
        sent=[];self.rc_reads=[];self.sql=[]
        # Unless a test says otherwise, RevenueCat lists every billing customer.
        self.listed=[{'id':c} for c in ((state.get('rc_customers') or {}).get('captions-bro') or {}).get('customers') or {}]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'captions-bro','sentry':['captions-bro']},{'id':2,'slug':'no-key','sentry':[]}]})
            self.assertEqual(args,('--portraits-import',))
            if reject_import:raise subprocess.CalledProcessError(1,args)
            sent.append(json.loads(data));return ''
        with tempfile.TemporaryDirectory() as directory:
            d=Path(directory)
            (d/'revenuecat-captions-bro.secret').write_text('sk_test\n');(d/'posthog.secret').write_text('phx_test\n');(d/'sentry.secret').write_text('sentry_test\n')
            if known is not None:(d/'portraits.json').write_text(json.dumps(known))
            with patch.object(maintenance,'RC_KEYS',d),patch.object(maintenance,'POSTHOG_KEY',d/'posthog.secret'),patch.object(maintenance,'SENTRY_KEY',d/'sentry.secret'),patch.object(maintenance,'PORTRAITS',d/'portraits.json'),patch.object(maintenance,'STATE',d), \
                 patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'rc_get',side_effect=self.rc_get),patch.object(maintenance,'rc_list',side_effect=self.rc_list),patch.object(maintenance.time,'sleep'), \
                 patch.object(maintenance,'rc_products',return_value={'prod1':{'name':'Captions Bro Yearly','period':'year','store_id':'x','one_time':False,'priceUsd':24.99}}),patch.object(maintenance,'ph_query',side_effect=self.ph_query),patch.object(maintenance,'ph_custom_properties',return_value=['app_build','format','request_id','reason','email']), \
                 patch.object(maintenance,'sentry_get',return_value=[{'id':'31','slug':'captions-bro','platform':'apple-ios'}]),patch.object(maintenance,'sentry_pages',side_effect=self.sentry_pages):
                if expect_failure:
                    with self.assertRaisesRegex(RuntimeError,'captions-bro'):maintenance.portraits(state,now=now)
                else:maintenance.portraits(state,now=now)
                cache=json.loads((d/'portraits.json').read_text());mode=(d/'portraits.json').stat().st_mode&0o777
        return sent,cache,mode

    def test_event_property_names_come_from_every_definitions_page_and_never_fail_the_import(self):
        first='https://us.posthog.com/api/projects/7/property_definitions/?type=event&limit=500';second=first+'&offset=500'
        pages={first:{'results':[{'name':'$os'},{'name':'format'},{'name':'email'},{'name':'bad`name'},{'name':'screen/name сцена'}],'next':second},
               second:{'results':[{'name':'reason'}],'next':None}}
        with patch.object(maintenance,'http_json',side_effect=lambda url,headers,timeout=30:pages[url]):
            self.assertEqual(maintenance.ph_custom_properties('k',7),['format','screen/name сцена','reason'])
        with patch.object(maintenance,'http_json',side_effect=urllib.error.HTTPError(first,403,'Forbidden',{},None)):
            self.assertEqual(maintenance.ph_custom_properties('k',7),[])

    def test_each_customer_gets_revenuecat_posthog_and_sentry_details_without_personal_data(self):
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'ph_projects':{'captions-bro':483956},
               'rc_customers':{'captions-bro':{'customers':{self.A:['active',19.99],self.B:['expired',0],'bad id!':['active',1]}}}}
        sent,cache,mode=self.run_import(state,now=1794550000)
        self.assertEqual(len(sent),1);s=sent[0]
        self.assertEqual((s['app'],s['project'],s['all']),(1,'projf6cc2c24',[self.A,self.B]))
        self.assertEqual(s['links'],{'posthog':483956,'posthogMatched':1,'sentry':1,'sentryMatched':1,'discovered':2,'pending':0})
        a,b=s['customers']
        self.assertEqual((a['id'],a['status'],a['spent'],b['id'],b['posthog'],b['sentry']),(self.A,'active',19.99,self.B,None,None))
        rc=a['revenuecat']
        # Advertising IDs never leave the host; attribution and the name and email the app gave RevenueCat do.
        self.assertEqual(rc['attributes'],{'$email':'person@example.com','$mediaSource':'Apple Search Ads','$campaign':'Captions Bro Ukraine','$displayName':'Some One','$attConsentStatus':'denied'})
        self.assertEqual((rc['aliases'],rc['entitlements'],rc['country'],rc['appVersion']),([self.OLD],['Pro'],'UA','1.11'))
        self.assertEqual([x['product'] for x in rc['subscriptions']],['Captions Bro Yearly']);self.assertEqual(rc['subscriptions'][0]['usd'],19.99);self.assertEqual(rc['subscriptions'][0]['priceUsd'],24.99)
        ph=a['posthog']
        self.assertEqual(ph['recent'][0][6],'iOS')
        self.assertEqual(ph['sessionUsage'],{'totalMs':600000,'count':3,'longestMs':300000})
        self.assertEqual(ph['sessionDurations'],{'s1':300000})
        # The PostHog person is found through the customer's other RevenueCat ID.
        self.assertEqual(ph['persons'],['9c8817f3-e912-5613-bc9f-424afd9980a9'])
        self.assertEqual((ph['events'],ph['days'],ph['sessions'],ph['device'],ph['firstVersion'],ph['firstSeen'],ph['locale']),(50,3,4,'iPhone15,4','1.10',1793527200000,'uk-UA'))
        self.assertEqual(ph['properties'],{'is_pro':'true','$geoip_city_name':'Kyiv','caption_locale':'uk-UA'})
        self.assertEqual((ph['daily'],ph['top']),([['2026-11-13',50,4]],[['export_failed',3,1794564000000]]))
        # Properties every kind of event carries (app_build), opaque IDs and personal fields are left out of the event trail.
        self.assertEqual([(r[1],r[5]) for r in ph['recent'][:2]],[('export_started',{'format':'mp4'}),('export_failed',{'reason':'disk_full'})])
        issue=a['sentry']['issues'][0]
        self.assertEqual((issue['id'],issue['events'],issue['unhandled'],issue['versions'],issue['platform']),('77',3,True,['1.11'],'ios'))
        self.assertEqual(a['sentry']['days'],[['2026-11-12','77',2],['2026-11-13','77',1]])
        self.assertEqual(mode,0o600);self.assertEqual(set(cache['captions-bro']),{self.A,self.B})
        self.assertEqual(len(self.rc_reads),2)

    def test_missing_upcoming_price_is_refreshed_before_the_six_hour_rotation(self):
        now=1794550000
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'rc_customers':{'captions-bro':{'customers':{self.A:['active',19.99],self.B:['expired',0]}}}}
        _,cache,_=self.run_import(state,now=now)
        plan=cache['captions-bro'][self.A]['detail']['subscriptions'][0]
        plan['priceUsd']=None;plan['periodEndsAt']=(now+7200)*1000
        self.run_import(state,now=now+3601,known=cache)
        self.assertIn('/projects/projf6cc2c24/customers/%24RCAnonymousID%3Aaaa',self.rc_reads)

    def test_a_cancelled_trial_is_reread_once_before_the_six_hour_rotation(self):
        now=1794550000;read='/projects/projf6cc2c24/customers/%24RCAnonymousID%3Aaaa'
        signature=['trialing','will_renew',1793000000000,1824536000000,'purchased']
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'rc_customers':{'captions-bro':{'customers':{self.A:['trialing',0],self.B:['expired',0]},
               'subs':{'sub1':{'customer':self.A,'signature':signature}}}}}
        self.subscription={'status':'trialing'};self.subscription_revenue=0
        _,cache,_=self.run_import(state,now=now)
        _,cache,_=self.run_import(state,now=now+3601,known=cache)
        self.assertEqual(self.rc_reads,[])
        # The status and the spend stay the same; only the renewal changes. A failed read is tried again in the next run.
        signature[1]='will_not_renew';self.subscription['auto_renewal_status']='will_not_renew'
        with patch.object(maintenance,'rc_detail',side_effect=urllib.error.URLError('RevenueCat unavailable')):_,cache,_=self.run_import(state,now=now+7202,known=cache)
        # RevenueCat can be ahead of the event import: that difference must not cause a read in every run.
        self.subscription['status']='active'
        sent,cache,_=self.run_import(state,now=now+10803,known=cache)
        self.assertEqual(self.rc_reads,[read])
        published={c['id']:c for c in sent[0]['customers']}[self.A]
        self.assertEqual(published['revenuecat']['subscriptions'][0]['autoRenew'],'will_not_renew')
        self.run_import(state,now=now+14404,known=cache)
        self.assertEqual(self.rc_reads,[])

    def test_revenuecat_details_are_reread_when_spend_changes_or_after_six_hours(self):
        customers={self.A:['active',19.99],self.B:['expired',0]}
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'rc_customers':{'captions-bro':{'customers':customers}}}
        _,cache,_=self.run_import(state,now=1794550000)
        # Within the hour nothing runs; an hour later only PostHog and Sentry are read again.
        self.assertEqual(self.run_import(state,now=1794550100,known=cache)[0],[])
        sent,cache,_=self.run_import(state,now=1794553700,known=cache)
        self.assertEqual(self.rc_reads,[]);self.assertEqual(sent[0]['customers'][0]['revenuecat']['country'],'UA')
        customers[self.B]=['active',4.99]
        _,cache,_=self.run_import(state,now=1794557400,known=cache)
        self.assertEqual(self.rc_reads,['/projects/projf6cc2c24/customers/%24RCAnonymousID%3Abbb'])
        self.run_import(state,now=1794550000+6*3600+10,known=cache)
        self.assertEqual(self.rc_reads,['/projects/projf6cc2c24/customers/%24RCAnonymousID%3Aaaa'])
        # Details cached before the import kept something new are read again at once.
        _,cache,_=self.run_import(state,now=1794550000+7*3600,known=cache)
        self.assertEqual(self.rc_reads,[])
        for entry in cache['captions-bro'].values():entry.pop('v')
        self.run_import(state,now=1794550000+8*3600,known=cache)
        self.assertEqual(sorted(self.rc_reads),['/projects/projf6cc2c24/customers/%24RCAnonymousID%3Aaaa','/projects/projf6cc2c24/customers/%24RCAnonymousID%3Abbb'])

    def test_renewal_revenue_is_published_when_activity_enrichment_fails(self):
        now=1794550000
        self.subscription_revenue=3.99
        customers={self.A:['active',3.99],self.B:['expired',0]}
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'ph_projects':{'captions-bro':483956},
               'rc_customers':{'captions-bro':{'customers':customers}}}
        with patch.object(maintenance,'PORTRAIT_ACTIVITY_BATCH',1):
            _,cache,_=self.run_import(state,now)
            customers[self.A]=['active',7.98];self.subscription_revenue=7.98
            with patch.object(self,'ph_query',side_effect=urllib.error.URLError('PostHog unavailable')):
                sent,new_cache,_=self.run_import(state,now+3601,cache,expect_failure=True)
            self.assertEqual([c['id'] for c in sent[0]['customers']],[self.A])
            customer=sent[0]['customers'][0]
            self.assertEqual((customer['spent'],customer['revenuecat']['subscriptions'][0]['usd']),(7.98,7.98))
            self.assertNotIn('posthog',customer)
            self.assertNotIn('sentry',customer)
            self.assertNotIn('posthog',sent[0]['links'])
            self.assertNotIn('sentry',sent[0]['links'])
            self.assertEqual(new_cache['captions-bro'][self.A]['sig'],['active',7.98])
            self.assertEqual(new_cache['captions-bro'][self.B]['activityAt'],0)
            self.ph_customer=self.B
            sent,_,_=self.run_import(state,now+7202,new_cache)
            self.assertEqual([c['id'] for c in sent[0]['customers']],[self.B])
            self.assertIn('posthog',sent[0]['customers'][0])

    def test_renewal_revenue_is_retried_when_the_panel_rejects_the_import(self):
        now=1794550000
        self.subscription_revenue=3.99
        customers={self.A:['active',3.99]}
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'rc_customers':{'captions-bro':{'customers':customers}}}
        _,cache,_=self.run_import(state,now)
        customers[self.A]=['active',7.98];self.subscription_revenue=7.98
        sent,failed_cache,_=self.run_import(state,now+3601,cache,expect_failure=True,reject_import=True)
        self.assertEqual(sent,[])
        self.assertEqual(failed_cache,cache)
        with patch.object(maintenance,'PORTRAIT_ACTIVITY_BATCH',0):
            sent,_,_=self.run_import(state,now+7202,failed_cache)
        customer=sent[0]['customers'][0]
        self.assertEqual((customer['id'],customer['spent'],customer['revenuecat']['subscriptions'][0]['usd']),(self.A,7.98,7.98))

    def test_free_users_are_imported_even_when_the_app_has_no_billing_customers(self):
        self.directory=[{'id':self.B,'last_seen_at':1794500000000}];self.ph_customer=self.B
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'ph_projects':{'captions-bro':483956}}
        sent,cache,_=self.run_import(state,now=1794550000)
        person=sent[0]['customers'][0]
        self.assertEqual((person['id'],person['status'],person['spent']),(self.B,'free',0))
        self.assertEqual(person['revenuecat']['subscriptions'],[]);self.assertEqual(person['revenuecat']['purchases'],[])
        self.assertEqual(person['posthog']['events'],50);self.assertEqual(person['sentry']['issues'][0]['events'],2)
        self.assertEqual(sent[0]['links']['pending'],0)
        # A second import keeps the free customer and their cached details.
        sent,cache,_=self.run_import(state,now=1794553700,known=cache)
        self.assertEqual(self.rc_reads,[]);self.assertEqual(sent[0]['customers'][0]['status'],'free')
        # When they convert, the billing import takes priority and refreshes their details immediately.
        state['rc_customers']={'captions-bro':{'customers':{self.B:['active',4.99]}}}
        sent,_,_=self.run_import(state,now=1794557400,known=cache)
        self.assertEqual((sent[0]['customers'][0]['status'],sent[0]['customers'][0]['spent']),('active',4.99))
        self.assertEqual(len(self.rc_reads),1)

    def test_directory_customers_with_production_history_are_not_assumed_free(self):
        self.directory=[{'id':self.A}]
        sent,_,_=self.run_import({'rc_projects':{'captions-bro':'projf6cc2c24'}},now=1794550000)
        person=sent[0]['customers'][0]
        self.assertEqual((person['status'],person['spent']),('active',19.99))
        self.assertNotIn('posthog',person,'an unconfigured lookup must not mark customer activity as checked')
        self.assertEqual(maintenance.rc_portrait_state({'subscriptions':[],'purchases':[{'usd':7}]}),['purchase',7])
        grant={'status':'active','store':'promotional','access':True,'usd':0}
        trial={'status':'trialing','store':'app_store','access':True,'usd':0}
        self.assertEqual(maintenance.rc_portrait_state({'subscriptions':[grant,trial]}),['trialing',0])
        self.assertEqual(maintenance.rc_portrait_state({'subscriptions':[{**trial,'status':'expired','access':False}]}),['expired',0])

    def test_activity_enrichment_rotates_and_leaves_unselected_customers_details_untouched(self):
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'ph_projects':{'captions-bro':483956},
               'rc_customers':{'captions-bro':{'customers':{self.A:['active',19.99],self.B:['expired',0]}}}}
        batches=[]
        def ph(key,project,owners,names=()):batches.append(set(owners.values()));return {}
        with patch.object(maintenance,'PORTRAIT_ACTIVITY_BATCH',1),patch.object(maintenance,'ph_people',side_effect=ph),patch.object(maintenance,'sentry_people',return_value={}):
            sent,cache,_=self.run_import(state,now=1794550000)
            first={c['id']:c for p in sent for c in p['customers']}
            self.assertIn('posthog',first[self.A]);self.assertNotIn('posthog',first[self.B]);self.assertNotIn('sentry',first[self.B])
            sent,cache,_=self.run_import(state,now=1794553700,known=cache)
            self.assertEqual([c['id'] for p in sent for c in p['customers']],[self.B])
            self.assertEqual(set(sent[0]['all']),{self.A,self.B})
        self.assertEqual(batches,[{self.A},{self.B}])
        self.assertTrue(all('activityAt' in c for c in cache['captions-bro'].values()))

    def test_directory_backfill_is_bounded_and_resumes_without_dropping_imported_users(self):
        self.directory=[{'id':self.B,'last_seen_at':2},{'id':'other-free-user','last_seen_at':1}];self.ph_customer=self.B
        state={'rc_projects':{'captions-bro':'projf6cc2c24'}}
        with patch.object(maintenance,'RC_DISCOVERY_BATCH',1):
            sent,cache,_=self.run_import(state,now=1794550000)
            self.assertEqual([p['id'] for p in sent[0]['customers']],[self.B])
            self.assertEqual((sent[0]['links']['discovered'],sent[0]['links']['pending']),(2,1))
            self.assertEqual(set(sent[0]['all']),{self.B,'other-free-user'})
            sent,_,_=self.run_import(state,now=1794553700,known=cache)
            self.assertEqual({p['id'] for p in sent[0]['customers']},{self.B,'other-free-user'})
            self.assertEqual(sent[0]['links']['pending'],0);self.assertEqual(len(self.rc_reads),1)

    def test_a_customer_whose_ids_revenuecat_joined_is_imported_once_under_the_billing_id(self):
        now=1794550000
        state={'rc_projects':{'captions-bro':'projf6cc2c24'},'rc_customers':{'captions-bro':{'customers':{self.A:['trialing',0]}}}}
        self.directory=[{'id':self.A},{'id':self.OLD},{'id':self.B}]
        _,cache,_=self.run_import(state,now=now)
        self.assertEqual(set(cache['captions-bro']),{self.A,self.OLD,self.B})
        # RevenueCat joins both IDs and lists the person only under the other one.
        self.directory=[{'id':self.OLD},{'id':self.B}];self.current_id=self.OLD
        sent,cache,_=self.run_import(state,now=now+3601,known=cache)
        self.assertEqual(sent[0]['all'],[self.A,self.B]);self.assertEqual(sent[0]['links']['discovered'],2)
        self.assertEqual(set(cache['captions-bro']),{self.A,self.B})
        self.assertIn(self.A,[c['id'] for c in sent[0]['customers']],'their details are read again when the IDs are joined')
        self.assertEqual(len(self.rc_reads),2)
        # Later runs only look up which directory customer the billing ID belongs to.
        sent,_,_=self.run_import(state,now=now+7202,known=cache)
        self.assertEqual(sent[0]['all'],[self.A,self.B]);self.assertEqual(len(self.rc_reads),1)

    def test_joined_ids_keep_one_billing_customer_and_deleted_customers_stay(self):
        def rc_get(key,path):
            if path.endswith('/gone'):raise urllib.error.HTTPError(path,404,'Not found',{},None)
            return {'id':'new'}
        with patch.object(maintenance,'rc_get',side_effect=rc_get),patch.object(maintenance.time,'sleep'):
            merge=lambda directory,known:maintenance.merge_customers('key','project',{c:{'id':c} for c in directory},dict.fromkeys(known,['active',5]))
            directory,known,joined=merge(['new','free'],['old1','old2','gone'])
            self.assertEqual((set(directory),set(known),joined),({'old1','free'},{'old1','gone'},{'old1':'new'}))
            directory,known,joined=merge(['new'],['new','old1'])
            self.assertEqual((set(directory),set(known),joined),({'new'},{'new'},{}))

    def test_oversized_directory_fails_before_importing_an_incomplete_customer_set(self):
        self.directory=[{'id':self.A},{'id':self.B}]
        with patch.object(maintenance,'PORTRAIT_LIMIT',1),self.assertRaisesRegex(RuntimeError,'captions-bro'):
            self.run_import({'rc_projects':{'captions-bro':'projf6cc2c24'}},now=1794550000)


class RevenueCatPaginationTest(unittest.TestCase):
    def test_backfill_retries_rate_limits_and_paces_every_page(self):
        from urllib.error import HTTPError
        pages=[HTTPError('https://api.revenuecat.com/v2/',429,'limited',{'Retry-After':'2'},None),
               {'items':[{'id':'a'}],'next_page':'/v2/projects/proj123/customers?starting_after=a'},
               {'items':[{'id':'b'}],'next_page':None}]
        with patch.object(maintenance,'http_json',side_effect=pages),patch.object(maintenance.time,'sleep') as sleep:
            from unittest.mock import Mock
            pace=Mock()
            self.assertEqual(len(maintenance.rc_list('sk','/projects/proj123/customers',before_request=pace)),2)
            self.assertEqual(pace.call_count,3);sleep.assert_any_call(2)

    def test_relative_and_absolute_page_links_are_followed(self):
        pages=[{'items':[{'id':'a'}],'next_page':'/v2/projects/proj123/customers?starting_after=a'},
               {'items':[{'id':'b'}],'next_page':'https://api.revenuecat.com/v2/projects/proj123/customers?starting_after=b'},
               {'items':[{'id':'c'}],'next_page':None}]
        with patch.object(maintenance,'http_json',side_effect=pages) as http,patch.object(maintenance.time,'sleep'):
            self.assertEqual([c['id'] for c in maintenance.rc_list('sk','/projects/proj123/customers?limit=100')],['a','b','c'])
            self.assertEqual(http.call_args_list[1].args[0],'https://api.revenuecat.com/v2/projects/proj123/customers?starting_after=a')

    def test_untrusted_page_link_is_rejected_before_sending_the_key(self):
        with patch.object(maintenance,'http_json',return_value={'items':[],'next_page':'https://elsewhere.example/v2/customers'}) as http,patch.object(maintenance.time,'sleep'):
            with self.assertRaisesRegex(ValueError,'Unexpected RevenueCat page link'):maintenance.rc_list('sk','/projects/proj123/customers')
            self.assertEqual(http.call_count,1)


class CustomerBackfillTest(unittest.TestCase):
    def run_backfill(self,directory,cached=None,reject=False,broken=None):
        sent=[];state={'rc_projects':{'app':'proj1234567'}}
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'app'}]})
            payload=json.loads(data);sent.append(payload)
            if reject:raise RuntimeError('Import rejected')
            return json.dumps({'customers':len(payload['customers'])})
        def detail(key,project,customer,products,entitlements,**options):
            self.assertFalse(options['full']);self.assertEqual(options['base_customer']['id'],customer)
            if customer==broken:raise OSError('upstream failed')
            return {'firstSeen':1000,'lastSeen':2000,'subscriptions':[],'purchases':[]}
        with tempfile.TemporaryDirectory() as directory_path:
            d=Path(directory_path);(d/'revenuecat-app.secret').write_text('test-key')
            (d/'portraits.json').write_text(json.dumps(cached or {}))
            with patch.object(maintenance,'RC_KEYS',d),patch.object(maintenance,'STATE',d),patch.object(maintenance,'PORTRAITS',d/'portraits.json'), \
                 patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'rc_list',return_value=directory), \
                 patch.object(maintenance,'rc_products',return_value={}),patch.object(maintenance,'rc_detail',side_effect=detail) as reads:
                error=None
                try:maintenance.backfill_customers(state)
                except RuntimeError as e:error=e
                cache=json.loads((d/'portraits.json').read_text())
        return sent,cache,reads.call_count,error

    def test_full_directory_imports_in_resumable_batches_without_erasing_existing_activity(self):
        directory=[{'id':'user'+str(i)} for i in range(65)]
        sent,cache,reads,error=self.run_backfill(directory)
        self.assertIsNone(error);self.assertEqual(reads,65)
        self.assertEqual(len(cache['app']),65);self.assertEqual(sent[-1]['links'],{'discovered':65,'pending':0})
        self.assertTrue(all(len(p['customers'])<=20 for p in sent))
        self.assertTrue(all('all' not in p for p in sent),'partial batches must never prune the directory')
        self.assertTrue(all('posthog' not in c and 'sentry' not in c for p in sent for c in p['customers']))
        self.assertTrue(all(c['v']==0 for c in cache['app'].values()),'summaries remain queued for full enrichment')
        sent,_,reads,error=self.run_backfill(directory,cached=cache)
        self.assertIsNone(error);self.assertEqual((sent,reads),([],0),'committed customers are not fetched again')

    def test_failed_database_import_is_not_checkpointed_as_complete(self):
        _,cache,_,error=self.run_backfill([{'id':'user'}],reject=True)
        self.assertIsNotNone(error);self.assertFalse(cache.get('app'))

    def test_failed_customer_remains_pending_and_is_retried_on_resume(self):
        directory=[{'id':'user'+str(i)} for i in range(25)]
        sent,cache,_,error=self.run_backfill(directory,broken='user0')
        self.assertIsNotNone(error);self.assertEqual(sent[-1]['links']['pending'],1)
        self.assertNotIn('user0',cache['app']);self.assertEqual(len(cache['app']),24)
        sent,cache,reads,error=self.run_backfill(directory,cached=cache)
        self.assertIsNone(error);self.assertEqual(reads,1);self.assertEqual(sent[-1]['links']['pending'],0)


class ReviewImportTest(unittest.TestCase):
    def http_json(self,url,headers,data=None,method=None,timeout=30):
        self.urls.append(url)
        if url.startswith('https://api.appstoreconnect.apple.com/v1/apps/123/customerReviews'):
            self.assertEqual(headers['Authorization'],'Bearer asc-token')
            if 'cursor=2' in url:return {'data':[{'id':'r2','attributes':{'rating':3,'title':'Fine','body':'Slow export','reviewerNickname':'Someone','createdDate':'2026-11-01T10:00:00-07:00','territory':'USA'},'relationships':{'response':{'data':None}}}],'links':{}}
            return {'data':[{'id':'r1','attributes':{'rating':5,'title':'Great','body':'Love it','reviewerNickname':'Nick Name','createdDate':'2026-11-10T01:19:24-07:00','territory':'UKR'},'relationships':{'response':{'data':{'type':'customerReviewResponses','id':'x'}}}}],
                    'links':{'next':'https://api.appstoreconnect.apple.com/v1/apps/123/customerReviews?cursor=2'}}
        if '/apps/123/appStoreVersions' in url:
            if 'cursor=versions2' in url:return {'data':[{'id':'ios1','attributes':{'platform':'IOS','versionString':'1.10'}}]}
            return {'data':[{'id':'mac1','attributes':{'platform':'MAC_OS','versionString':'1.11'}}], 'links':{'next':'https://api.appstoreconnect.apple.com/v1/apps/123/appStoreVersions?cursor=versions2'}}
        if '/appStoreVersions/mac1/customerReviews' in url:
            if 'cursor=reviews2' in url:return {'data':[{'id':'r1'}]}
            return {'data':[{'id':'unrelated'}],'links':{'next':'https://api.appstoreconnect.apple.com/v1/appStoreVersions/mac1/customerReviews?cursor=reviews2'}}
        if '/appStoreVersions/ios1/customerReviews' in url:return {'data':[{'id':'r2'}]}
        if url.startswith('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.example.app/reviews'):
            self.assertEqual(headers['Authorization'],'Bearer play-token')
            if '&token=' in url:return {'reviews':[{'reviewId':'gp2','authorName':'Other Person','comments':[{'userComment':{'text':'Crashes','starRating':1,'lastModified':{'seconds':'1794000000'},'reviewerLanguage':'uk','appVersionName':'0.1.18'}}]}]}
            return {'reviews':[{'reviewId':'gp1','authorName':'Some Person','comments':[{'userComment':{'text':'\tNice app ','starRating':4,'lastModified':{'seconds':'1794100000','nanos':5},'reviewerLanguage':'en','appVersionName':'0.1.17','device':'a52'}},{'developerComment':{'text':'Thanks!'}}]},
                                {'reviewId':'gp-empty','comments':[]}],'tokenPagination':{'nextPageToken':'next page'}}
        raise AssertionError(url)
    def download(self,url,limit=0):
        self.urls.append(url)
        if 'entity=desktopSoftware' in url:return json.dumps({'results':[]}).encode()
        counts={'us':(4.5,10,4.0,2),'ua':(0,0,0,0)}.get(url.split('country=')[1],None)
        if counts is None:return json.dumps({'results':[]}).encode()
        return json.dumps({'results':[{'trackId':123,'version':'1.11','averageUserRating':counts[0],'userRatingCount':counts[1],'averageUserRatingForCurrentVersion':counts[2],'userRatingCountForCurrentVersion':counts[3]}]}).encode()
    def run_import(self,state,now):
        self.sent=sent=[];self.urls=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'ascId':'123','playPackage':'com.example.app'},{'id':2,'ascId':'','playPackage':''}]})
            self.assertEqual(args,('--reviews-import',));sent.append(json.loads(data));return ''
        with tempfile.TemporaryDirectory() as directory:
            stores=Path(directory)/'stores.json';stores.write_text(json.dumps({'asc':{},'play':{}}))
            with patch.object(maintenance,'STORES',stores),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'http_json',side_effect=self.http_json),patch.object(maintenance,'download',side_effect=self.download), \
                 patch.object(maintenance,'asc_token',return_value='asc-token'),patch.object(maintenance,'play_token',return_value='play-token') as play,patch.object(maintenance.time,'sleep'):
                maintenance.reviews(state,now=now)
                self.play_tokens=play.call_count
        return sent

    def test_reviews_and_ratings_are_imported_every_three_hours_without_reviewer_names(self):
        state={}
        sent=self.run_import(state,now=1794550000)
        self.assertEqual(len(sent),1);s=sent[0]
        self.assertEqual(s['app'],1)
        self.assertEqual(s['reviews'],[
            {'store':'app_store','id':'r1','at':maintenance.epoch_ms('2026-11-10T01:19:24-07:00'),'rating':5,'title':'Great','body':'Love it','territory':'UKR','language':'','platform':'mac','version':'1.11','responded':True},
            {'store':'app_store','id':'r2','at':maintenance.epoch_ms('2026-11-01T10:00:00-07:00'),'rating':3,'title':'Fine','body':'Slow export','territory':'USA','language':'','platform':'ios','version':'1.10','responded':False},
            {'store':'play','platform':'android','id':'gp1','at':1794100000000,'rating':4,'title':'','body':'Nice app','territory':'','language':'en','version':'0.1.17','responded':True},
            {'store':'play','platform':'android','id':'gp2','at':1794000000000,'rating':1,'title':'','body':'Crashes','territory':'','language':'uk','version':'0.1.18','responded':False}])
        self.assertNotIn('Name',json.dumps(s));self.assertNotIn('Person',json.dumps(s))
        self.assertIn('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.example.app/reviews?maxResults=100&token=next%20page',self.urls)
        # Storefronts without the app are skipped, and an average with no ratings behind it is no rating.
        self.assertEqual(s['ratings'],[{'platform':'ios','country':'us','day':'2026-11-13','rating':4.5,'count':10,'version':'1.11','versionRating':4.0,'versionCount':2},
                                       {'platform':'ios','country':'ua','day':'2026-11-13','rating':None,'count':0,'version':'1.11','versionRating':None,'versionCount':0}])
        self.assertEqual(self.play_tokens,1)
        # Within three hours nothing runs.
        self.assertEqual(self.run_import(state,now=1794550000+3*3600-10),[]);self.assertEqual(self.urls,[])
        self.assertEqual(len(self.run_import(state,now=1794550000+3*3600)),1)

    def test_version_lookup_failure_keeps_reviews_without_guessing_platform(self):
        working=self.http_json
        def broken(url,*args,**kwargs):
            if 'appStoreVersions' in url:raise maintenance.urllib.error.URLError('unavailable')
            return working(url,*args,**kwargs)
        self.http_json=broken
        imported=self.run_import({},now=1794550000)[0]['reviews']
        self.assertEqual(len(imported),4)
        self.assertNotIn('platform',imported[0]);self.assertEqual(imported[0]['version'],'')

    def test_a_failing_store_is_reported_after_the_others_import(self):
        working=self.http_json
        def broken(url,headers,data=None,method=None,timeout=30):
            if 'appstoreconnect' in url:raise maintenance.urllib.error.URLError('down')
            return working(url,headers,data,method,timeout)
        self.http_json=broken
        with self.assertRaisesRegex(RuntimeError,'App Store 123'):self.run_import({},now=1794550000)
        self.assertEqual([r['id'] for r in self.sent[0]['reviews']],['gp1','gp2']);self.assertEqual(len(self.sent[0]['ratings']),2)


class UptimeTest(unittest.TestCase):
    def test_public_urls_take_the_first_https_address_of_running_resources(self):
        def get(path):
            if path=='/services':return [{'uuid':'svc1','applications':[{'name':'qbit','fqdn':None},{'name':'panel','fqdn':'http://internal,https://admin.example.com'}]}]
            return [{'uuid':'app1','name':'Site','status':'running:healthy','fqdn':'http://site.example.com,https://site.example.com,https://www.site.example.com'},
                    {'uuid':'svc1','name':'Panel','status':'running:healthy','fqdn':None},
                    {'uuid':'app2','name':'Stopped','status':'exited:unhealthy','fqdn':'https://stopped.example.com'},
                    {'uuid':'app3','name':'Local','status':'running:healthy','fqdn':'http://only.on.localhost'},
                    {'uuid':'../x','name':'Odd','status':'running','fqdn':'https://odd.example.com'}]
        with patch.object(maintenance,'coolify_get',side_effect=get):
            self.assertEqual(maintenance.public_urls(),[{'uuid':'app1','name':'Site','url':'https://site.example.com'},{'uuid':'svc1','name':'Panel','url':'https://admin.example.com'}])

    def connection(self,status=200,error=None,cert='Dec 13 12:00:00 2026 GMT'):
        test=self
        class Response:
            def __init__(self):self.status=status;self.chunks=[b'x'*10,b'']
            def read(self,n):return self.chunks.pop(0)
        class Socket:
            def getpeercert(self):return {'notAfter':cert}
        class Connection:
            def __init__(self,host,port,timeout,context):test.opened=(host,port,timeout);self.sock=Socket()
            def request(self,method,path,headers):
                test.requested=(method,path)
                if error:raise error
            def getresponse(self):return Response()
            def close(self):pass
        return Connection

    def test_a_check_records_status_time_and_certificate_days(self):
        now=maintenance.ssl.cert_time_to_seconds('Nov 14 12:00:00 2026 GMT')
        with patch.object(maintenance.http.client,'HTTPSConnection',self.connection()):
            result=maintenance.check_url('https://site.example.com/health?x=1',now)
        self.assertEqual(self.opened,('site.example.com',443,10));self.assertEqual(self.requested,('GET','/health?x=1'))
        self.assertEqual({k:result[k] for k in ('at','ok','status','certDays','error')},{'at':int(now*1000),'ok':True,'status':200,'certDays':29,'error':''})
        with patch.object(maintenance.http.client,'HTTPSConnection',self.connection(status=503)):
            result=maintenance.check_url('https://site.example.com',now)
        self.assertEqual((result['ok'],result['status'],result['error'],self.requested),(False,503,'HTTP 503',('GET','/')))
        with patch.object(maintenance.http.client,'HTTPSConnection',self.connection(status=301)):
            self.assertTrue(maintenance.check_url('https://site.example.com',now)['ok'])

    def test_failures_say_why(self):
        now=maintenance.ssl.cert_time_to_seconds('Nov 14 12:00:00 2026 GMT')
        for error,expected in ((TimeoutError('timed out'),'No answer within 10 s'),(ConnectionRefusedError(),'Connection refused'),(maintenance.socket.gaierror(-2,'Name or service not known'),'DNS lookup failed')):
            with patch.object(maintenance.http.client,'HTTPSConnection',self.connection(error=error)):
                result=maintenance.check_url('https://site.example.com',now)
            self.assertEqual((result['ok'],result['status'],result['error'],result['certDays']),(False,0,expected,None))
        expired=maintenance.ssl.SSLCertVerificationError(1,'certificate verify failed');expired.verify_message='certificate has expired'
        with patch.object(maintenance.http.client,'HTTPSConnection',self.connection(error=expired)),patch.object(maintenance,'certificate_expiry',return_value=now-3*86400):
            result=maintenance.check_url('https://site.example.com',now)
        self.assertEqual((result['ok'],result['error'],result['certDays']),(False,'Certificate: certificate has expired',-3))
        self.assertEqual(maintenance.days_left(now-9000*86400,now),-3650)

    def test_every_run_checks_every_url_and_hands_the_results_over(self):
        sent=[]
        resources=[{'uuid':'app1','name':'Site','url':'https://site.example.com'},{'uuid':'app2','name':'Down','url':'https://down.example.com'}]
        def check(url,now):return {'at':int(now*1000),'ok':'down' not in url,'status':200 if 'down' not in url else 0,'ms':12,'certDays':30,'error':'' if 'down' not in url else 'Connection refused'}
        with patch.object(maintenance,'public_urls',return_value=resources),patch.object(maintenance,'check_url',side_effect=check),patch.object(maintenance,'cli',side_effect=lambda *a,data=None:sent.append((a,json.loads(data)))):
            maintenance.uptime(now=1794550000);maintenance.uptime(now=1794550120)
        self.assertEqual(len(sent),2);self.assertEqual(sent[0][0],('--uptime-import',))
        self.assertEqual(sent[0][1]['checks'],[{'uuid':'app1','name':'Site','url':'https://site.example.com','at':1794550000000,'ok':True,'status':200,'ms':12,'certDays':30,'error':''},
                                              {'uuid':'app2','name':'Down','url':'https://down.example.com','at':1794550000000,'ok':False,'status':0,'ms':12,'certDays':30,'error':'Connection refused'}])
        with patch.object(maintenance,'public_urls',return_value=[]),patch.object(maintenance,'cli') as cli:
            maintenance.uptime(now=1794550240);cli.assert_not_called()


class AppleAdsTest(unittest.TestCase):
    """The token and Apple Ads Platform API calls are mocked to the shapes the live API answered with."""
    config={'client_id':'SEARCHADS.client','team_id':'SEARCHADS.team','key_id':'key-1','org_id':'40669820'}

    def write_config(self,directory,mode=0o600):
        key=Path(directory)/'apple-ads.pem';key.write_text('-----BEGIN EC PRIVATE KEY-----\nnot a key\n-----END EC PRIVATE KEY-----\n')
        path=Path(directory)/'apple-ads.json';path.write_text(json.dumps({**self.config,'private_key_path':str(key)}));path.chmod(mode)
        return path

    def test_the_token_is_requested_with_an_es256_client_secret(self):
        calls={}
        fake=type(sys)('jwt')
        def encode(claims,key,algorithm,headers):calls['jwt']=(claims,key,algorithm,headers);return 'signed.client.secret'
        fake.encode=encode
        def http(url,headers,data=None,method=None,timeout=30):calls['token']=(url,headers,dict(maintenance.urllib.parse.parse_qsl(data.decode())),method);return {'access_token':'access','token_type':'Bearer','expires_in':3600}
        with tempfile.TemporaryDirectory() as directory,patch.dict(sys.modules,{'jwt':fake}),patch.object(maintenance,'http_json',side_effect=http):
            config=json.loads(self.write_config(directory).read_text())
            self.assertEqual(maintenance.ads_token(config,1794550000.5),'access')
        claims,key,algorithm,headers=calls['jwt']
        self.assertEqual((claims,algorithm,headers),({'iss':'SEARCHADS.team','sub':'SEARCHADS.client','aud':'https://appleid.apple.com','iat':1794550000,'exp':1794553600},'ES256',{'kid':'key-1'}))
        self.assertIn('BEGIN EC PRIVATE KEY',key)
        self.assertEqual(calls['token'],('https://appleid.apple.com/auth/oauth2/token',{'Content-Type':'application/x-www-form-urlencoded'},
                                         {'grant_type':'client_credentials','client_id':'SEARCHADS.client','client_secret':'signed.client.secret','scope':'searchadsorg'},'POST'))

    @unittest.skipUnless(importlib.util.find_spec('jwt') and importlib.util.find_spec('cryptography'),'PyJWT and cryptography are not installed')
    def test_the_client_secret_verifies_with_the_public_key(self):
        import jwt
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec
        private=ec.generate_private_key(ec.SECP256R1())
        sent={}
        with tempfile.TemporaryDirectory() as directory:
            key=Path(directory)/'key.pem';key.write_bytes(private.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
            with patch.object(maintenance,'http_json',side_effect=lambda url,headers,data=None,method=None,timeout=30:sent.update(dict(maintenance.urllib.parse.parse_qsl(data.decode()))) or {'access_token':'access'}):
                maintenance.ads_token({**self.config,'private_key_path':str(key)},time.time())
        claims=jwt.decode(sent['client_secret'],private.public_key(),algorithms=['ES256'],audience='https://appleid.apple.com')
        self.assertEqual((claims['iss'],claims['sub'],jwt.get_unverified_header(sent['client_secret'])['kid']),('SEARCHADS.team','SEARCHADS.client','key-1'))

    def reports(self,url,headers,data=None,method=None,timeout=30):
        """Apple Ads Platform API v1 answers, in the shapes the live API gave on 2026-12-16."""
        self.assertEqual((method,headers['Authorization'],headers['X-AP-Context']),('POST','Bearer access','adAccountId=40669820'))
        body=json.loads(data);self.bodies.append((url,body))
        money=lambda amount:{'amount':amount,'currency':'USD'}
        metrics=lambda date,amount,impressions:{'date':date,'impressions':impressions,'taps':impressions//20,'tapInstalls':impressions//100,'totalInstalls':impressions//90,'localSpend':money(amount)}
        offset=body['pagination']['offset']
        if url==maintenance.ADS_API+'/campaigns/query':
            return {'result':[{'id':111,'name':'Captions Bro Ukraine','promotedObjectId':'6770987720','status':'ENABLED','displayStatus':'RUNNING','dailyBudget':{'value':money('7')},'startTime':'2026-11-01T10:00:00.000','targeting':{'countryOrRegion':{'include':['UA']}}},
                              {'id':112,'name':'Captions Bro Canada','promotedObjectId':'6770987720','status':'PAUSED','displayStatus':'PAUSED','dailyBudget':{'value':money('5')},'startTime':'2026-11-02T10:00:00.000','targeting':{'countryOrRegion':{'include':['CA']}}},
                              {'id':555,'name':'Someone else','promotedObjectId':'999','displayStatus':'RUNNING'}],'pagination':{'offset':0,'pageSize':3,'totalCount':3}}
        if url.endswith('/reports/apps/campaigns/query'):
            rows=[{'metadata':{'id':111,'name':'Captions Bro Ukraine','promotedObjectId':'6770987720'},'granularMetrics':[metrics('2026-11-12','12.50',1000),metrics('2026-11-13','7.25',500),{'date':'2026-11-11'},metrics('2026-11-10','0',0)]},
                  {'metadata':{'id':555,'name':'Someone else','promotedObjectId':'999'},'granularMetrics':[metrics('2026-11-13','3.00',100)]}]
            return {'result':{'rows':rows[offset:][:1]},'pagination':{'offset':offset,'pageSize':1,'totalCount':2}}
        campaign=body.get('filters',[{}])[0].get('value')
        if url==maintenance.ADS_API+'/adgroups/query':
            items={111:[{'id':222,'name':'Video editors','campaignId':111,'displayStatus':'RUNNING','bidStrategy':{'bid':money('0.8')}}]}.get(campaign[0],[])
            return {'result':items,'pagination':{'totalCount':len(items)}}
        if url==maintenance.ADS_API+'/keywords/query':
            # The list also holds keywords that did not deliver in the window.
            items={111:[{'id':333,'text':'captions','matchType':'EXACT','adGroupId':222,'campaignId':111,'displayStatus':'PAUSED','bid':money('1.2')},
                        {'id':334,'text':'subtitles','matchType':'BROAD','adGroupId':222,'campaignId':111,'displayStatus':'ON HOLD','bid':money('0.9'),'deleted':True}]}.get(campaign[0],[])
            return {'result':items,'pagination':{'totalCount':len(items)}}
        if url.endswith('/reports/apps/adgroups/query'):
            rows={'111':[{'metadata':{'id':222,'name':'Video editors','campaignId':111,'displayStatus':'RUNNING','bidStrategy':{'bid':money('0.8')}},'granularMetrics':[metrics('2026-11-12','10.00',800)]}]}.get(campaign[0],[])
            return {'result':{'rows':rows},'pagination':{'totalCount':len(rows)}}
        if url.endswith('/reports/apps/keywords/query'):
            rows={'111':[{'metadata':{'id':333,'text':'captions','matchType':'EXACT','adGroupId':222,'campaignId':111,'displayStatus':'PAUSED','bid':money('1.2'),'adGroup':{'name':'Video editors'}},'granularMetrics':[metrics('2026-11-12','6.00',400)]}]}.get(campaign[0],[])
            return {'result':{'rows':rows},'pagination':{'totalCount':len(rows)}}
        raise AssertionError(url)

    def run_import(self,state,now,directory,mode=0o600,config=True):
        sent=[];self.bodies=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'captions-bro','ascId':'6770987720'},{'id':2,'slug':'tennis-tracker','ascId':'6821315884'},{'id':3,'slug':'web-only','ascId':''}]})
            self.assertEqual(args,('--ads-import',));sent.append(json.loads(data));return ''
        path=self.write_config(directory,mode) if config else Path(directory)/'missing.json'
        with patch.object(maintenance,'ADS_CONFIG',path),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'ads_token',return_value='access') as token,patch.object(maintenance,'http_json',side_effect=self.reports):
            maintenance.ads(state,now=now)
            self.tokens=token.call_count
        return sent

    def test_reports_are_read_per_campaign_and_handed_over_per_app(self):
        with tempfile.TemporaryDirectory() as directory:
            state={}
            sent=self.run_import(state,now=1794550000,directory=directory)
            self.assertEqual(self.tokens,1)
            # The first import reads 90 days, page by page. Per campaign of a known app it reads the ad group and keyword lists,
            # and the reports only for a campaign that delivered in the window (not the paused one).
            lists=['/adgroups/query','/keywords/query']
            self.assertEqual([url.rsplit('/v1',1)[1] for url,_ in self.bodies],['/campaigns/query','/reports/apps/campaigns/query','/reports/apps/campaigns/query',
                '/reports/apps/adgroups/query','/adgroups/query','/reports/apps/keywords/query','/keywords/query',*lists])
            body=self.bodies[1][1]
            self.assertEqual((body['timeRange'],body['pagination']),({'start':'2026-08-15','end':'2026-11-13','timeZone':'UTC','granularity':'DAILY'},{'offset':0,'pageSize':1000}))
            self.assertEqual(self.bodies[3][1]['filters'],[{'field':'campaignId','operator':'EQUALS','value':['111']}])
            self.assertEqual(self.bodies[4][1]['filters'],[{'field':'campaignId','operator':'EQUALS','value':[111]}])
            # Each app gets the window in pieces of 30 days; only the last piece carries the entities.
            self.assertEqual([(s['app'],s['from'],s['to'],'entities' in s) for s in sent],[(app,*w) for app in (1,2) for w in
                (('2026-08-15','2026-09-13',False),('2026-09-14','2026-10-13',False),('2026-10-14','2026-11-12',False),('2026-11-13','2026-11-13',True))])
            self.assertEqual([r for s in sent[4:] for r in s['rows']],[]);self.assertEqual(sent[7]['entities'],[])
            rows=[r for s in sent[:4] for r in s['rows']]
            self.assertEqual(rows[0],{'level':'campaign','campaignId':111,'campaign':'Captions Bro Ukraine','adGroupId':0,'adGroup':'','keywordId':0,'keyword':'','matchType':'','day':'2026-11-12','spend':12.5,'currency':'USD','impressions':1000,'taps':50,'installs':10,'totalInstalls':11})
            self.assertEqual(sent[3]['rows'],[r for r in rows if r['day']=='2026-11-13'])
            # Days without delivery are left out, whether Apple leaves their figures out or sends zeros.
            self.assertEqual(sorted((r['level'],r['day'],r['spend']) for r in rows),[('adgroup','2026-11-12',10.0),('campaign','2026-11-12',12.5),('campaign','2026-11-13',7.25),('keyword','2026-11-12',6.0)])
            keyword=next(r for r in rows if r['level']=='keyword')
            self.assertEqual({k:keyword[k] for k in ('campaignId','campaign','adGroupId','adGroup','keywordId','keyword','matchType')},{'campaignId':111,'campaign':'Captions Bro Ukraine','adGroupId':222,'adGroup':'Video editors','keywordId':333,'keyword':'captions','matchType':'EXACT'})
            # What each campaign, ad group and keyword is now; the other advertiser's app and the deleted keyword are left out.
            self.assertEqual(sent[3]['entities'],[
                {'level':'campaign','campaignId':111,'adGroupId':0,'keywordId':0,'name':'Captions Bro Ukraine','status':'RUNNING','amount':7.0,'currency':'USD','countries':['UA'],'matchType':''},
                {'level':'campaign','campaignId':112,'adGroupId':0,'keywordId':0,'name':'Captions Bro Canada','status':'PAUSED','amount':5.0,'currency':'USD','countries':['CA'],'matchType':''},
                {'level':'adgroup','campaignId':111,'adGroupId':222,'keywordId':0,'name':'Video editors','status':'RUNNING','amount':0.8,'currency':'USD','countries':[],'matchType':''},
                {'level':'keyword','campaignId':111,'adGroupId':222,'keywordId':333,'name':'captions','status':'PAUSED','amount':1.2,'currency':'USD','countries':[],'matchType':'EXACT'}])
            self.assertEqual(maintenance.ads_state('keyword',{'id':1,'adGroupId':2,'campaignId':3,'displayStatus':'On hold'})['status'],'ON_HOLD')
            # Within six hours nothing runs; after that only the last 14 days are read again, in one piece.
            self.assertEqual(self.run_import(state,now=1794550000+3600,directory=directory),[])
            sent=self.run_import(state,now=1794550000+6*3600,directory=directory)
            self.assertEqual([(s['from'],s['to']) for s in sent],[('2026-10-30','2026-11-13')]*2)

    def test_an_incomplete_answer_stops_the_import_before_anything_is_replaced(self):
        for answer in ({'error':{'message':'busy'}},{'result':{'rows':[]},'pagination':{'totalCount':5}}):
            with self.subTest(answer=answer),patch.object(maintenance,'http_json',return_value=answer):
                with self.assertRaisesRegex(RuntimeError,'Apple Ads /reports/apps/campaigns/query'):maintenance.ads_report('access',1,'campaigns','2026-11-01','2026-11-02')
        with patch.object(maintenance,'http_json',return_value={'result':[],'pagination':{'totalCount':0}}):
            self.assertEqual(maintenance.ads_query('access',1,'/campaigns/query',{}),[])

    def test_nothing_runs_without_the_config_and_a_shared_config_is_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            state={}
            self.assertEqual(self.run_import(state,now=1794550000,directory=directory,config=False),[]);self.assertEqual(state,{})
            with self.assertRaisesRegex(RuntimeError,'chmod 600'):self.run_import(state,now=1794550000,directory=directory,mode=0o644)
            self.assertEqual(self.tokens,0)


class AiRunnerTest(unittest.TestCase):
    JOB={'id':7,'prompt':'Analyze <customer>{"spent":39.98}</customer>','schema':{'type':'object'}}
    def fake_codex(self,directory,script):
        path=Path(directory)/'codex';path.write_text('#!/usr/bin/env python3\nimport json,sys\nargs=sys.argv[1:]\n'+script);path.chmod(0o755);return str(path)

    def test_codex_answers_from_the_prompt_alone_with_no_tools(self):
        with tempfile.TemporaryDirectory() as directory:
            seen=Path(directory)/'seen.json'
            codex=self.fake_codex(directory,"json.dump({'args':args,'stdin':sys.stdin.read()},open(%r,'w'))\n"
                                 "open(args[args.index('-o')+1],'w').write(json.dumps({'headline':'Paying, exports fail'}))\nprint('model: gpt-test')\n"%str(seen))
            answer=maintenance.analyze(self.JOB,codex=codex)
            self.assertEqual(answer,{'result':{'headline':'Paying, exports fail'},'model':'gpt-test'})
            run=json.loads(seen.read_text());args=run['args']
            self.assertEqual(run['stdin'],self.JOB['prompt']);self.assertEqual(args[:1]+args[-1:],['exec','-'])
            for flag in ('--ignore-user-config','--ignore-rules','--ephemeral'):self.assertIn(flag,args)
            self.assertEqual(args[args.index('--sandbox')+1],'read-only')
            self.assertTrue({'shell_tool','unified_exec','apps','plugins','browser_use','computer_use'}<={args[i+1] for i,a in enumerate(args) if a=='--disable'})

    def test_codex_problems_become_plain_errors(self):
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(maintenance.analyze(self.JOB,codex=self.fake_codex(directory,"print('Error: not logged in',file=sys.stderr);sys.exit(1)\n")),{'error':"Codex is signed out on the host: run 'codex login' there."})
            self.assertEqual(maintenance.analyze(self.JOB,codex=self.fake_codex(directory,"print('You have hit your usage limit',file=sys.stderr);sys.exit(1)\n")),{'error':"Codex reached this ChatGPT plan's usage limit. Try again later."})
            self.assertEqual(maintenance.analyze(self.JOB,codex=str(Path(directory)/'missing')),{'error':"Codex isn't installed on the host."})

    def test_the_runner_collects_a_job_and_sends_the_answer_back(self):
        calls=[]
        def panel(path,token,body=None):
            calls.append((path,token,body));return self.JOB if path.startswith('/internal/ai/next') else {'ok':True}
        with patch.object(maintenance,'cli',return_value='host-token\n'),patch.object(maintenance,'panel',side_effect=panel),patch.object(maintenance,'analyze',return_value={'result':{'headline':'x'},'model':'m'}):
            maintenance.ai_runner(once=True)
        self.assertEqual(calls,[('/internal/ai/next?wait=50','host-token',None),('/internal/ai/finish','host-token',{'result':{'headline':'x'},'model':'m','id':7})])

    def test_curl_reads_the_token_and_body_from_stdin_intact(self):
        body={'id':1,'result':{'text':'say "hi" \\ then\na new line'}}
        config=maintenance.curl_config('/internal/ai/finish','tok',body)
        lines=dict(line.split(' = ',1) for line in config.splitlines() if ' = ' in line and not line.startswith('header'))
        # curl undoes escapes in one pass: \\ \" \n \r \t.
        unquote=lambda v:re.sub(r'\\(.)',lambda m:{'n':'\n','r':'\r','t':'\t'}.get(m.group(1),m.group(1)),v[1:-1])
        self.assertEqual(json.loads(unquote(lines['data-binary'])),body)
        self.assertIn('header = "X-Host-Token: tok"',config.splitlines())


class WebsiteAnalyticsTest(unittest.TestCase):
    def test_ga4_discovery_and_batch_reports_import_per_app(self):
        sent=[];bodies=[]
        def cli(*args,data=None):
            if args==('--app-stores',):return json.dumps({'apps':[
                {'id':1,'slug':'captions-bro','website':'https://captionsbro.app/','gaPropertyId':''},
                {'id':2,'slug':'screenshot-bro','website':'https://screenshotbro.app/','gaPropertyId':'987654321','ascId':'6760177675','playPackage':'app.shots'},
            ]})
            sent.append(json.loads(data));return '{"rows":1}'
        def http_json(url,headers,data=None,method=None,timeout=30):
            if url.endswith('/accountSummaries?pageSize=200'):
                return {'accountSummaries':[{'propertySummaries':[{'property':'properties/123456789'},{'property':'properties/563707359'}]}]}
            if url.endswith('/properties/123456789/dataStreams?pageSize=200'):
                return {'dataStreams':[{'type':'WEB_DATA_STREAM','webStreamData':{'defaultUri':'https://www.captionsbro.app'}}]}
            if url.endswith('/properties/563707359/dataStreams?pageSize=200'):
                return {'dataStreams':[{'type':'WEB_DATA_STREAM','webStreamData':{'defaultUri':'https://tt.smashyapps.com'}}]}
            body=json.loads(data.decode())
            bodies.append(body)
            if body['requests'][0]['dateRanges'][0].get('name')=='7d':
                return {'reports':[
                    {'dimensionHeaders':[{'name':'dateRange'}],'rows':[
                        {'dimensionValues':[{'value':'7d'}],'metricValues':[{'value':'120'},{'value':'100'},{'value':'160'},{'value':'110'},{'value':'250'},{'value':'82.4'}]},
                        {'dimensionValues':[{'value':'prev7d'}],'metricValues':[{'value':'90'},{'value':'80'},{'value':'120'},{'value':'80'},{'value':'180'},{'value':'70.0'}]},
                        {'dimensionValues':[{'value':'30d'}],'metricValues':[{'value':'480'},{'value':'420'},{'value':'610'},{'value':'410'},{'value':'990'},{'value':'79.2'}]},
                        {'dimensionValues':[{'value':'90d'}],'metricValues':[{'value':'1400'},{'value':'1200'},{'value':'1800'},{'value':'1200'},{'value':'2900'},{'value':'77.5'}]},
                    ]},
                    {'dimensionHeaders':[{'name':'date'}],'rows':[
                        {'dimensionValues':[{'value':'20261123'}],'metricValues':[{'value':'25'},{'value':'20'},{'value':'32'},{'value':'22'},{'value':'50'},{'value':'90.1'}]},
                    ]},
                    {'dimensionHeaders':[{'name':'sessionDefaultChannelGroup'},{'name':'sessionSourceMedium'},{'name':'dateRange'}],'rows':[
                        {'dimensionValues':[{'value':'Organic Search'},{'value':'google / organic'},{'value':'30d'}],'metricValues':[{'value':'300'},{'value':'380'},{'value':'270'}]},
                    ]},
                    {'dimensionHeaders':[{'name':'countryId'},{'name':'dateRange'}],'rows':[
                        {'dimensionValues':[{'value':'US'},{'value':'30d'}],'metricValues':[{'value':'200'},{'value':'250'}]},
                        {'dimensionValues':[{'value':'(not set)'},{'value':'30d'}],'metricValues':[{'value':'5'},{'value':'6'}]},
                    ]},
                ]}
            return {'reports':[
                {'dimensionHeaders':[{'name':'pagePath'},{'name':'dateRange'}],'rows':[
                    {'dimensionValues':[{'value':'/'},{'value':'30d'}],'metricValues':[{'value':'450'},{'value':'720'},{'value':'580'},{'value':'390'},{'value':'81.3'}]},
                ]},
                {'dimensionHeaders':[{'name':'deviceCategory'},{'name':'dateRange'}],'rows':[
                    {'dimensionValues':[{'value':'mobile'},{'value':'30d'}],'metricValues':[{'value':'310'},{'value':'400'}]},
                ]},
                {'dimensionHeaders':[{'name':'linkUrl'},{'name':'dateRange'}],'rows':[
                    {'dimensionValues':[{'value':'https://apps.apple.com/us/app/id6770987720'},{'value':'30d'}],'metricValues':[{'value':'44'},{'value':'39'}]},
                ]},
                {'dimensionHeaders':[{'name':'dateRange'}],'rows':[{'dimensionValues':[{'value':'30d'}],'metricValues':[{'value':'44'},{'value':'31'}]}]},
            ]}
        with tempfile.TemporaryDirectory() as directory:
            sa=Path(directory)/'sa.json';sa.write_text('{}')
            stores=Path(directory)/'stores.json';stores.write_text(json.dumps({'play':{'service_account_path':str(sa)}}))
            ga_cfg=Path(directory)/'ga.json'
            state={}
            with patch.object(maintenance,'STORES',stores),patch.object(maintenance,'GA_CONFIG',ga_cfg),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'ga_token',return_value='tok'),patch.object(maintenance,'http_json',side_effect=http_json):
                count=maintenance.website(state,now=1794550000)
                self.assertEqual(count,3)
                self.assertEqual([s['propertyId'] for s in sent],['123456789','987654321','563707359'])
                self.assertEqual(sent[2]['site'],'tennis-bot')
                self.assertEqual(sent[0]['summary']['7d']['users'],120);self.assertNotIn('storeClicks',sent[0]['summary']['7d'])
                # Someone who used two store links counts once; a period without clicks has none, rather than an unknown number.
                self.assertEqual([(sent[0]['summary'][k]['storeClicks'],sent[0]['summary'][k]['storeClickUsers']) for k in ('30d','90d')],[(44,31),(0,0)])
                # The week and the week before are full days: a part of today would always read as a fall.
                self.assertEqual([(r['startDate'],r['endDate']) for r in bodies[0]['requests'][0]['dateRanges'][:2]],[('7daysAgo','yesterday'),('14daysAgo','8daysAgo')])
                self.assertEqual(sent[0]['days'],[{'day':'2026-11-23','users':25,'newUsers':20,'sessions':32,'engagedSessions':22,'pageviews':50,'avgDuration':90.1}])
                self.assertEqual(sent[0]['countries']['30d'],[{'country':'US','users':200,'sessions':250}])
                self.assertEqual([(p['path'],p['pageviews']) for p in sent[0]['pages']['30d']],[('/',720)])
                self.assertEqual(sent[0]['clicks']['30d'],[{'url':'https://apps.apple.com/us/app/id6770987720','clicks':44,'users':39}])
                # Throttled within an hour unless forced.
                self.assertEqual(maintenance.website(state,now=1794550100),0)

    def test_ga4_skips_quietly_when_fallback_admin_api_is_disabled_and_no_manual_properties(self):
        def cli(*args,data=None):return json.dumps({'apps':[{'id':1,'slug':'captions-bro','website':'https://captionsbro.app/','gaPropertyId':''}]})
        err=maintenance.urllib.error.HTTPError('https://analyticsadmin.googleapis.com/v1beta/accountSummaries',403,'Forbidden',{},None)
        with tempfile.TemporaryDirectory() as directory:
            sa=Path(directory)/'sa.json';sa.write_text('{}')
            stores=Path(directory)/'stores.json';stores.write_text(json.dumps({'play':{'service_account_path':str(sa)}}))
            with patch.object(maintenance,'STORES',stores),patch.object(maintenance,'GA_CONFIG',Path(directory)/'missing.json'),patch.object(maintenance,'cli',side_effect=cli),patch.object(maintenance,'ga_token',return_value='tok'),patch.object(maintenance,'http_json',side_effect=err):
                state={}
                self.assertEqual(maintenance.website(state,now=1794550000),0)
                self.assertEqual(state['website_at'],1794550000)


class AutomatedVisitsTest(unittest.TestCase):
    def test_large_direct_groups_that_never_engage_are_marked_in_every_part(self):
        def row(dims,users,sessions,engaged,duration=0):return {'dimensionValues':[{'value':d} for d in dims],'metricValues':[{'value':str(v)} for v in (users,users,sessions,engaged,sessions,duration)]}
        direct=('Direct','(direct) / (none)');asked=[]
        def split(name,value,ranges,*metrics):return {'dimensionHeaders':[{'name':name},*({'name':'dateRange'} for _ in ranges)],'rows':[{'dimensionValues':[{'value':value},*({'value':r} for r in ranges)],'metricValues':[{'value':m} for m in metrics]}]}
        def pages(path,n,ranges):return split('pagePath',path,ranges,n,n,n,'1','2.0')
        def devices(n,*ranges):return split('deviceCategory','desktop',ranges,n,n)
        def batch(token,pid,requests):
            asked.append(requests);r={'dimensionHeaders':[{'name':'dateRange'}]}
            if len(asked)==1:return [{**r,'rows':[row(('30d',),1000,1000,300,30),row(('90d',),1500,1500,400,30),row(('7d',),5,5,4,30)]},{'rows':[row(('20261220',),400,410,20,30)]},
                {'dimensionHeaders':[{'name':'c'},{'name':'s'},{'name':'dateRange'}],'rows':[{'dimensionValues':[{'value':v} for v in (*direct,'30d')],'metricValues':[{'value':v} for v in ('700','720','40')]}]},{'dimensionHeaders':[{'name':'countryId'},{'name':'dateRange'}],'rows':[{'dimensionValues':[{'value':c},{'value':'30d'}],'metricValues':[{'value':v},{'value':v}]} for c,v in (('SG','598'),('UA','50'))]},
                {'rows':[row(('SG',*direct,'20261220'),380,380,1),row(('UA',*direct,'20261220'),9,9,5)]}]
            if len(asked)>2:return [pages('/','90' if len(asked)==3 else '30',()),devices('400' if len(asked)==3 else '20'),{},{'rows':[{'metricValues':[{'value':'3'},{'value':'2'}]}]}]
            return [pages('/','500',('30d',)),devices('450','30d'),{},{**r,'rows':[{'dimensionValues':[{'value':'30d'}],'metricValues':[{'value':'9'},{'value':'8'}]},{'dimensionValues':[{'value':'90d'}],'metricValues':[{'value':'20'},{'value':'15'}]}]},
                {'dimensionHeaders':[{'name':'countryId'},{'name':'c'},{'name':'s'},{'name':'dateRange'}],'rows':[row(('SG',*direct,'30d'),600,600,2,1),row(('SG',*direct,'7d'),2,2,0),row(('SG',*direct,'90d'),700,700,3,1),
                    # Too few to judge, and a group that engages.
                    row(('BR',*direct,'30d'),29,29,0),row(('UA',*direct,'30d'),50,50,5)]}]
        with patch.object(maintenance,'ga_batch',side_effect=batch):report=maintenance.ga_report('tok','1')
        self.assertEqual(report['summary']['30d']['automated'],{'users':600,'newUsers':600,'sessions':600,'engagedSessions':2,'pageviews':600,'avgDuration':1.0,'storeClicks':3,'storeClickUsers':2})
        # Pages, devices and links are read again for the automated groups: the last 30 days, and the 60 days before for the 90-day figures.
        self.assertEqual((report['pages']['30d'][0]['automated']['pageviews'],report['devices']['30d'][0]['automated']),(90,{'users':400,'sessions':400}))
        self.assertEqual([report['summary']['90d']['automated'][k] for k in ('users','storeClicks','storeClickUsers')],[700,6,4])
        self.assertEqual([[(q['startDate'],q['endDate']) for q in b[0]['dateRanges']] for b in asked[2:]],[[('29daysAgo','today')],[('89daysAgo','30daysAgo')]])
        group=asked[2][3]['dimensionFilter']['andGroup']['expressions'];self.assertEqual([f['filter']['stringFilter']['value'] for f in group[1]['orGroup']['expressions'][0]['andGroup']['expressions']],['SG',*direct])
        # The same groups are left out of the week and of each day, though these alone are too short to judge.
        self.assertEqual(report['summary']['7d']['automated']['users'],2);self.assertNotIn('automated',report['summary']['prev7d'])
        self.assertEqual(report['days'][0]['automated']['sessions'],380)
        # Never more than the country's own total.
        self.assertEqual(report['countries']['30d'],[{'country':'SG','users':598,'sessions':598,'automated':{'users':598,'sessions':598}},{'country':'UA','users':50,'sessions':50}])
        self.assertEqual(report['sources']['30d'][0]['automated'],{'users':600,'sessions':600,'engagedSessions':2})
        # Google Analytics takes at most five reports in a batch and four date ranges in a report.
        self.assertEqual([len(b) for b in asked],[5,5,4,4]);self.assertTrue(all(len(r['dateRanges'])<=4 for b in asked for r in b))

    def test_a_group_filter_takes_exact_and_empty_values(self):
        filters=maintenance.only_groups({},{('','Unassigned','news / Email')})['dimensionFilter']['orGroup']['expressions'][0]['andGroup']['expressions']
        self.assertEqual([f['filter'] for f in filters],[{'fieldName':'countryId','emptyFilter':{}},{'fieldName':'sessionDefaultChannelGroup','stringFilter':{'value':'Unassigned','caseSensitive':True}},
            {'fieldName':'sessionSourceMedium','stringFilter':{'value':'news / Email','caseSensitive':True}}])

    def test_an_old_burst_of_bots_does_not_hide_the_people_who_come_now(self):
        def t(sessions,engaged,duration=0.0):return {'users':sessions,'newUsers':sessions,'sessions':sessions,'engagedSessions':engaged,'pageviews':sessions,'avgDuration':duration}
        recent,older=maintenance.automated_parts({'us':t(100,60,30.0),'sg':t(12,0),'br':t(12,6),'cn':t(500,5),'jp':t(20,0)},
                                                 {'us':t(2100,60,2.0),'sg':t(400,1),'br':t(400,6),'cn':t(560,35),'jp':t(25,0),'ua':t(200,90)})
        # Few recent visits follow the 90 days only when they do not engage either.
        self.assertEqual((sorted(recent),sorted(older)),(['cn','sg'],['br','sg','us']))
        self.assertEqual(older['us'],t(2000,0,0.6))


class PumfReportTest(unittest.TestCase):
    def report(self,verdict,rank,reviews):
        return {'schema_version':10,'app':{'name':'Captions Bro','artwork':'https://example.com/a.png','languages':['EN']},'summary':{'verdict':verdict,'headline':'h'},
                'metrics':[{'key':'metric.reviews','label':'Ratings','value':reviews,'of':None,'note':None},{'key':'metric.rating','label':'Rating','value':'4.5'}],
                'keywords':[{'keyword':'auto captions','ranks':{'us':rank,'XX':3},'verdict':'target'}],
                'voices':{'today':'2026-11-18','actions':[{'action':'Reply'}],'apps':[{'id':'1','name':'Rival','role':'rival','n':5,'reviews':[{'text':'raw'}],'ngrams':['x'],
                          'themes':[{'id':'payments','label':'Price','kind':'pain','count':3,'quotes':[{'rid':'8','text':None}]+[{'rid':'9','text':'q1','rating':1,'date':'2026-01-01'}]*3}]}]},
                'unused':{'items':[{'phrase':'low one','potential':'low','evidence':{'google_volume':10}},{'phrase':'big one','potential':'high','evidence':{'google_volume':880,'suggested':True}}]},
                'trends':{'country':'us','status':'ok','related_rising':[{'query':'noise'}],'keywords':[{'keyword':'subtitles','series':[{'date':'2026-01-01','value':3}]}]},
                'keyword_trends':{'country':'us','items':{'auto captions':{'stats':{'change_pct':103},'series':[{'date':'2026-01-01','value':v} for v in range(50)]}}}}

    def setUp(self):
        self.markets={'apps':[{'id':9,'platform':'ios','app_id':'6770987720','country':'us','name':'Captions Bro','last_run':{'run_id':479,'data_date':'2026-12-01'}},
                              {'id':12,'platform':'mac','app_id':'6770987720','country':'us','name':'Captions Bro','last_run':None},
                              {'id':14,'platform':'ios','app_id':'6770987720','country':'gb','last_run':{}},
                              {'id':13,'platform':'android','app_id':'com.example.other','country':'us','last_run':{'run_id':5,'data_date':'2026-12-01'}}]}
        self.reports={479:self.report('fix_first',37,4),365:self.report('keep_going',29,1)}
        self.lists={(9,479):[{'run_id':365,'data_date':'2026-11-24'},{'run_id':300,'data_date':'2026-11-17'}]}
        self.calls=[];self.imports=[];self.held={}
    def http(self,url,headers,**kwargs):
        self.assertEqual(headers['Authorization'],'Bearer pumf_test')
        path=url[len(maintenance.PUMF_API):];self.calls.append(path)
        if path=='/apps':return self.markets
        m=re.fullmatch(r'/apps/(\d+)/reports\?limit=11&before=(\d+)',path)
        if m:return {'reports':self.lists[(int(m[1]),int(m[2]))],'next_before':None}
        m=re.fullmatch(r'/reports/(\d+)',path)
        if m:
            rid=int(m[1]);report=self.reports.get(rid)
            return {'run':{'run_id':rid,'app':9,'data_date':'2026-12-01','finished_at':1796091585,'schema_version':10},'report':report}
        raise AssertionError(path)
    def cli(self,*args,data=None):
        if args==('--app-stores',):return json.dumps({'apps':[{'id':1,'slug':'captions-bro','ascId':'6770987720','playPackage':'com.smashyapps.captionsbro'},{'id':2,'slug':'screenshot-bro','ascId':'','playPackage':''}]})
        if args==('--aso-runs',):return json.dumps({'apps':self.held})
        self.assertEqual(args,('--aso-import',));payload=json.loads(data);self.imports.append(payload)
        self.held[str(payload['app'])]=','.join(f"{m['market']}:{m['runId']}" for m in payload['markets'])
        if not self.held[str(payload['app'])]:del self.held[str(payload['app'])]
        return '{"rows":1}'
    def run_aso(self,state,now,**kwargs):
        with tempfile.TemporaryDirectory() as directory:
            token=Path(directory)/'pumf.secret';token.write_text('pumf_test\n')
            with patch.object(maintenance,'PUMF_TOKEN',token),patch.object(maintenance,'http_json',side_effect=self.http),patch.object(maintenance,'cli',side_effect=self.cli),patch.object(maintenance.time,'sleep'):
                return maintenance.aso(state,now=now,**kwargs)

    def test_imports_changed_markets_with_trimmed_report_and_cached_history(self):
        state={}
        # A run still in progress (300, no report) is skipped and not cached; markets without a run are left out.
        self.assertEqual(self.run_aso(state,1796100000),1)
        market=self.imports.pop()['markets'][0]
        self.assertEqual((market['market'],market['platform'],market['storeId'],market['runId'],market['finishedAt']),(9,'ios','6770987720',479,1796091585))
        report=market['report']
        rival=report['voices']['apps'][0]
        self.assertNotIn('reviews',rival);self.assertNotIn('ngrams',rival);self.assertEqual(len(rival['themes'][0]['quotes']),2);self.assertNotIn('rid',rival['themes'][0]['quotes'][0])
        self.assertEqual([u['phrase'] for u in report['unused']['items']],['big one','low one']);self.assertEqual(report['unused']['items'][0]['google_volume'],880)
        self.assertEqual(report['keyword_trends']['items'],{'auto captions':{'stats':{'change_pct':103}}})
        self.assertEqual([h['runId'] for h in market['history']],[479,365])
        old=market['history'][1]
        self.assertEqual((old['verdict'],old['ranks']['auto captions']['us'],old['metrics'][0]['value']),('keep_going',29,1))
        self.assertEqual(sorted(state['aso_runs']),['365','479'])
        # The panel already holds this run: the next hour reads only the market list.
        self.calls.clear()
        self.assertEqual(self.run_aso(state,1796100000+3600),0)
        self.assertEqual(self.calls,['/apps']);self.assertEqual(self.imports,[])
        # A restored panel database no longer holds the run: it is imported again.
        self.held.clear()
        self.assertEqual(self.run_aso(state,1796100000+7200),1);self.imports.pop()
        # A new weekly run: history is read before it, so a run published meanwhile never appears as its own previous run.
        self.markets['apps'][0]['last_run']={'run_id':560,'data_date':'2026-12-08'}
        self.reports[560]=self.report('fix_first',30,6)
        self.lists[(9,560)]=[{'run_id':561,'data_date':'2026-12-15'},{'run_id':479,'data_date':'2026-12-01'},{'run_id':365,'data_date':'2026-11-24'}]
        self.calls.clear()
        self.assertEqual(self.run_aso(state,1796100000+10800),1)
        self.assertEqual(self.calls,['/apps','/reports/560','/apps/9/reports?limit=11&before=560'])
        self.assertEqual([h['runId'] for h in self.imports.pop()['markets'][0]['history']],[560,479,365])
        # The market was removed in Pumf: the app's markets are cleared once.
        self.markets['apps']=[]
        self.assertEqual(self.run_aso(state,1796100000+14400),1)
        self.assertEqual(self.imports.pop()['markets'],[])
        self.assertEqual(self.run_aso(state,1796100000+18000),0)

    def test_a_broken_market_list_never_clears_reports(self):
        self.markets={'apps':None}
        with self.assertRaises(ValueError):self.run_aso({},1796100000)
        self.assertEqual(self.imports,[])

    def test_rate_limits_wait_once_then_stop_the_run(self):
        import email.message,urllib.error
        headers=email.message.Message();headers['Retry-After']='Wed, 03 Dec 2026 10:00:00 GMT'
        throttled=urllib.error.HTTPError(maintenance.PUMF_API+'/apps',429,'Too Many Requests',headers,None)
        with patch.object(maintenance,'http_json',side_effect=throttled),patch.object(maintenance.time,'sleep') as sleep:
            with self.assertRaises(maintenance.PumfThrottled):maintenance.pumf('t','/apps')
            sleep.assert_called_once_with(10)

    def test_no_token_skips_the_import(self):
        with patch.object(maintenance,'PUMF_TOKEN',Path('/nonexistent/pumf.secret')),patch.object(maintenance,'http_json') as http:
            self.assertEqual(maintenance.aso({},now=1796100000),0)
            http.assert_not_called()
