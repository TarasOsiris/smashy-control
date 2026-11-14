"""Exercise the screenshot attach script with a fake panel container and no Docker access."""
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('attach_screenshots',ROOT/'scripts/attach-screenshots.py')
attach=importlib.util.module_from_spec(spec)
spec.loader.exec_module(attach)

PNG=b'\x89PNG\r\n\x1a\n'+b'\0'*32
SHA='ab'*20


class AttachScreenshotsTest(unittest.TestCase):
    def setUp(self):
        self.dir=tempfile.TemporaryDirectory();self.addCleanup(self.dir.cleanup)
        self.calls=[]

    def file(self,name,data=PNG):
        path=Path(self.dir.name)/name;path.write_bytes(data);return str(path)

    def fake_run(self,answer=None,fail=None):
        def run(args,input=b'',capture_output=True,timeout=0,**kwargs):
            if args[0]=='git':
                out={'remote':'git@github.com:TarasOsiris/caption-bro.git\n','rev-parse':SHA+'\n'}[args[1]]
                return subprocess.CompletedProcess(args,0,out,'')
            self.calls.append((args,input))
            if fail:return subprocess.CompletedProcess(args,2,b'',fail.encode())
            return subprocess.CompletedProcess(args,0,json.dumps(answer or {'screens':len(self.calls),'imported':False}).encode()+b'\n',b'')
        return run

    def run_main(self,argv,**fake):
        out=io.StringIO()
        with patch.object(attach.subprocess,'run',side_effect=self.fake_run(**fake)),patch.object(attach,'container',return_value='project-admin-x'):
            attach.main(argv,out)
        return out.getvalue()

    def test_captions_belong_to_the_next_file(self):
        options=attach.parse(['-c','Paywall','a.png','b.png','--caption','Restored','c.png','--append'])
        self.assertEqual([('a.png','Paywall'),('b.png',''),('c.png','Restored')],options['files'])
        self.assertTrue(options['append'])
        for bad in [[],['a.png','-c','late'],['--remove','a.png'],['--repo'],['--bogus','a.png']]:
            with self.assertRaises(attach.Problem,msg=bad):attach.parse(bad)

    def test_github_remotes_name_the_repository(self):
        for url in ['git@github.com:TarasOsiris/caption-bro.git','https://github.com/TarasOsiris/caption-bro','https://x-access-token@github.com/TarasOsiris/caption-bro.git/','ssh://git@github.com/TarasOsiris/caption-bro.git']:
            self.assertEqual('TarasOsiris/caption-bro',attach.github_repo(url),url)
        self.assertIsNone(attach.github_repo('git@gitlab.com:someone/thing.git'))

    def test_first_image_replaces_the_rest_append_and_each_goes_on_stdin(self):
        a=self.file('a.png');b=self.file('b.jpg',b'\xff\xd8\xff\xe0jpeg')
        out=self.run_main(['-c','Paywall',a,b])
        self.assertEqual(2,len(self.calls))
        (first,data),(second,data2)=self.calls
        self.assertEqual(['docker','exec','-i','project-admin-x','/app/bin/project-admin','--change-screen'],first[:6])
        self.assertEqual({'repo':'TarasOsiris/caption-bro','sha':SHA,'caption':'Paywall','replace':True},json.loads(first[6]))
        self.assertEqual({'repo':'TarasOsiris/caption-bro','sha':SHA,'caption':'','replace':False},json.loads(second[6]))
        self.assertEqual((PNG,b'\xff\xd8\xff\xe0jpeg'),(data,data2))
        self.assertIn('TarasOsiris/caption-bro@abababa has 2 screenshots',out)
        self.assertIn('once the commit is pushed',out)
        self.calls.clear();self.run_main(['--append','--repo','Owner/other','--commit','CD'*20,a])
        self.assertEqual({'repo':'Owner/other','sha':'cd'*20,'caption':'','replace':False},json.loads(self.calls[0][0][6]))

    def test_files_are_checked_before_anything_is_sent(self):
        good=self.file('a.png');svg=self.file('x.png',b'<svg onload=alert(1)>')
        for argv in [[good,svg],[good,str(Path(self.dir.name)/'missing.png')]]:
            with self.assertRaises(attach.Problem):self.run_main(argv)
        self.assertEqual([],self.calls)

    def test_panel_refusals_become_the_error(self):
        with self.assertRaises(attach.Problem) as raised:
            self.run_main([self.file('a.png')],fail='SLF4J: noise\nNo app links TarasOsiris/caption-bro. Add it to the app in Smashy Control first.\n')
        self.assertEqual('No app links TarasOsiris/caption-bro. Add it to the app in Smashy Control first.',str(raised.exception))

    def test_remove_clears_the_commit(self):
        out=self.run_main(['--remove'],answer={'removed':3})
        self.assertEqual('--change-screens-remove',self.calls[0][0][5])
        self.assertEqual({'repo':'TarasOsiris/caption-bro','sha':SHA},json.loads(self.calls[0][0][6]))
        self.assertIn('Removed 3 screenshots',out)


if __name__=='__main__':
    unittest.main()
