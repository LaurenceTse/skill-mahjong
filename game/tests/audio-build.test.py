"""Network-free tests of neural build publication, resume, and fallback policy."""
import csv
import importlib.util
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('neural', Path(__file__).parents[1] / 'scripts/voices/build-neural.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class BuildTests(unittest.TestCase):
    def test_detects_silence_and_empty_samples(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'audio.m4a'
            path.write_bytes(b'x' * 512)
            for log in ['n_samples: 0\nmax_volume: -1 dB\ntime=00:00:01.00',
                        'n_samples: 100\nmax_volume: -inf dB\ntime=00:00:01.00',
                        'n_samples: 100\nmax_volume: -70 dB\ntime=00:00:01.00']:
                with patch.object(build, 'ff', return_value=log), self.assertRaises(ValueError):
                    build.inspect(path)
            with patch.object(build, 'ff', return_value='n_samples: 100\nmax_volume: -3 dB\ntime=00:00:00.60'):
                self.assertEqual(build.inspect(path), (.6, -3))

    def test_partial_resume_fallback_and_invalid_clip(self):
        with tempfile.TemporaryDirectory() as folder:
            here = Path(folder) / 'scripts'
            out = Path(folder) / 'voices'
            here.mkdir(); out.mkdir()
            profiles = {'me':{'backend':'cosy','space':'test','voice':'fallback','reference_text':'test','instruct':'dialect'},
                        'bailu':{'backend':'edge','voice':'test'}}
            (here / 'profiles-neural.json').write_text(json.dumps(profiles))
            rows = [{'persona_id':p,'line_id':event,'file':f'{p}/{event}.m4a','event':event,'tile_code':'','text':'test'}
                    for p,event in [('me','hu'),('bailu','hu'),('bailu','peng')]]
            with (here / 'lines.csv').open('w') as stream:
                writer = csv.DictWriter(stream, fieldnames=rows[0]); writer.writeheader(); writer.writerows(rows)
            (out/'bailu').mkdir()
            (out/'bailu/hu.m4a').write_bytes(b'audible')
            (out/'bailu/peng.m4a').write_bytes(b'silent')
            attempts = []
            edges = []
            def inspect(path, *args):
                if not path.exists() or path.read_bytes() == b'silent':
                    raise ValueError('silent/missing')
                return .6, -3
            def edge(text, profile, path):
                edges.append(profile['voice']); path.write_bytes(b'audible')
            def process(raw, destination, temp):
                destination.parent.mkdir(exist_ok=True)
                destination.write_bytes(raw.read_bytes()); return 600
            def predict(**kwargs):
                attempts.append(kwargs)
                raise RuntimeError('public queue quota')
            client = types.SimpleNamespace(predict=predict)
            gradio = types.SimpleNamespace(Client=lambda name:client, handle_file=str)
            (here/'me-ref.wav').write_bytes(b'audible')
            with patch.object(build,'HERE',here), patch.object(build,'OUT',out), \
                 patch.object(build,'inspect',side_effect=inspect), patch.object(build,'edge',side_effect=edge), \
                 patch.object(build,'process',side_effect=process), patch.object(build.time,'sleep'), \
                 patch.dict('sys.modules', {'gradio_client':gradio}):
                self.assertEqual(build.main(['--persona','me','--workers','2']),0)
                self.assertEqual(len(attempts),4)
                self.assertEqual(edges,['fallback'])
                self.assertEqual(attempts[0]['mode_value'],'instruct')
                self.assertEqual(attempts[0]['api_name'],'/generate_audio')
                self.assertFalse((out/'bailu/peng.m4a').exists())
                manifest = json.loads((out/'manifest.json').read_text())['personas']
                self.assertEqual(set(manifest),{'me','bailu'})
                self.assertNotIn('peng',manifest['bailu'])
                status = json.loads((out/'build-status.json').read_text())
                self.assertEqual(status['fallbacks'],['me/hu.m4a'])
                self.assertEqual(status['status'],'partial')
                self.assertEqual(build.main(['--persona','me','--only-missing']),0)
                self.assertEqual(len(attempts),4,'resume makes no synthesis calls')
                self.assertEqual(json.loads((out/'build-status.json').read_text())['fallbacks'],['me/hu.m4a'])


if __name__ == '__main__':
    unittest.main()
