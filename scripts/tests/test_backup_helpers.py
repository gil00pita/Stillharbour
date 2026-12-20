"""Untrusted archive regression cases for the pinned build-time helper reader."""
import bz2
import importlib.util
import io
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
import warnings
import zipfile

SPEC = importlib.util.spec_from_file_location('backup_helpers', Path(__file__).parents[1] / 'prepare-backup-helpers.py')
HELPERS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(HELPERS)


class ExtractionTests(unittest.TestCase):
    def artifact(self, member='reviewed/tool'):
        return {'member': member, 'executableSha256': HELPERS.digest(b'pinned executable')}

    def archive(self, entries):
        output = io.BytesIO()
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', UserWarning)
            with zipfile.ZipFile(output, 'w') as package:
                for name, content in entries:
                    package.writestr(name, content)
        return output.getvalue()

    def test_only_reviewed_member_is_read_without_extracting_unrelated_paths(self):
        content = self.archive([('../../untrusted', b'ignored'), ('reviewed/tool', b'pinned executable')])
        self.assertEqual(HELPERS.unpack(content, self.artifact()), b'pinned executable')

    def test_duplicate_executable_is_rejected(self):
        content = self.archive([('reviewed/tool', b'pinned executable')] * 2)
        with self.assertRaises(SystemExit):
            HELPERS.unpack(content, self.artifact())

    def test_link_member_is_rejected_even_when_content_hash_matches(self):
        link = zipfile.ZipInfo('reviewed/tool')
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        with self.assertRaises(SystemExit):
            HELPERS.unpack(self.archive([(link, b'pinned executable')]), self.artifact())

    def test_changed_executable_is_rejected(self):
        with self.assertRaises(SystemExit):
            HELPERS.unpack(self.archive([('reviewed/tool', b'changed')]), self.artifact())

    def test_bzip_trailing_stream_is_rejected(self):
        content = bz2.compress(b'pinned executable') + bz2.compress(b'extra')
        with self.assertRaises(SystemExit):
            HELPERS.unpack(content, self.artifact(None))

    def test_bounded_bzip_output_is_rejected(self):
        original = HELPERS.MAX_EXECUTABLE
        try:
            HELPERS.MAX_EXECUTABLE = 8
            with self.assertRaises(SystemExit):
                HELPERS.unpack(bz2.compress(b'pinned executable'), self.artifact(None))
        finally:
            HELPERS.MAX_EXECUTABLE = original


class PreparationTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix='stillharbour-helpers-')
        self.addCleanup(directory.cleanup)
        root = Path(directory.name).resolve()
        self.output = root / 'vendor/backup-helpers/macos-aarch64'
        self.output.mkdir(parents=True)
        self.archive = bz2.compress(b'pinned')
        artifacts = [{
            'platform': 'macos-aarch64', 'helper': name, 'executable': name,
            'archive': name + '.bz2', 'member': None, 'url': f'https://example.invalid/{name}',
            'archiveSha256': HELPERS.digest(self.archive), 'executableSha256': HELPERS.digest(b'pinned'),
        } for name in ('restic', 'rclone')]
        (root / 'vendor/backup-helper-manifest.json').write_text(json.dumps({'artifacts': artifacts}))
        self.enterContext(patch.object(HELPERS, 'ROOT', root))
        self.download = self.enterContext(patch.object(HELPERS.urllib.request, 'urlopen'))

    def prepare(self, *flags):
        with patch.object(HELPERS.sys, 'argv', ['prepare', '--platform', 'macos-aarch64', *flags]):
            HELPERS.main()

    def test_prepares_only_missing_helper_then_works_offline(self):
        (self.output / 'restic').write_bytes(b'pinned')
        self.download.return_value = io.BytesIO(self.archive)
        self.prepare('--download', '--missing-only')
        self.download.assert_called_once()
        self.assertEqual(self.download.call_args.args[0].full_url, 'https://example.invalid/rclone')
        self.assertEqual((self.output / 'rclone').read_bytes(), b'pinned')
        self.download.reset_mock()
        self.prepare('--download', '--missing-only')
        self.prepare('--check')
        self.download.assert_not_called()

    def test_changed_helper_stops_before_download_or_replacement(self):
        target = self.output / 'rclone'
        target.write_bytes(b'changed')
        with self.assertRaisesRegex(SystemExit, 'Existing helper differs: rclone'):
            self.prepare('--download', '--missing-only')
        self.download.assert_not_called()
        self.assertEqual(target.read_bytes(), b'changed')

    def test_check_only_refuses_missing_helper_without_download(self):
        with self.assertRaisesRegex(SystemExit, 'Missing pinned helper: restic'):
            self.prepare('--check')
        self.download.assert_not_called()

    def test_bad_download_is_rejected_before_installation(self):
        self.download.return_value = io.BytesIO(b'untrusted')
        with self.assertRaisesRegex(SystemExit, 'pinned size/hash check'):
            self.prepare('--download', '--missing-only')
        self.assertFalse((self.output / 'restic').exists())


if __name__ == '__main__':
    unittest.main()
