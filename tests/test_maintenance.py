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


if __name__=='__main__':unittest.main()
