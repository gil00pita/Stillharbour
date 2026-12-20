"""Exercise APFS fixture cleanup without issuing any native disk commands."""
import errno
from pathlib import Path
import plistlib
import subprocess
import tempfile
import unittest
from unittest.mock import call, patch

import macos


class DetachTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.image = Path(temp.name).resolve() / "destination.sparseimage"
        self.image.write_bytes(b"generated")
        self.created = self.image.lstat()
        self.device = "/dev/disk5"
        self.command = self.enterContext(patch.object(macos, "command"))
        self.sleep = self.enterContext(patch.object(macos.time, "sleep"))
        self.busy = subprocess.CalledProcessError(errno.EBUSY, "detach")
        self.info = call("/usr/bin/hdiutil", "info", "-plist")
        self.detach = call("/usr/bin/hdiutil", "detach", self.device)

    def inventory(self, *devices):
        return plistlib.dumps({"images": [
            {"image-path": str(self.image), "system-entities": [{"dev-entry": dev}]}
            for dev in devices
        ]})

    def run_cleanup(self):
        macos.detach_owned_image(self.image, self.created, self.device)

    def test_busy_rechecks_identity_and_confirms_detach(self):
        mounted = self.inventory(self.device)
        self.command.side_effect = [mounted, self.busy, mounted, b"", self.inventory()]
        self.run_cleanup()
        self.assertEqual(self.command.call_args_list, [
            self.info, self.detach, self.info, self.detach, self.info,
        ])
        self.sleep.assert_called_once_with(macos.DETACH_DELAYS[0])

    def test_persistent_busy_is_bounded_and_fails(self):
        self.command.side_effect = [self.inventory(self.device), self.busy] * (len(macos.DETACH_DELAYS) + 1)
        with self.assertRaises(subprocess.CalledProcessError):
            self.run_cleanup()
        self.assertEqual(self.sleep.call_args_list, [call(delay) for delay in macos.DETACH_DELAYS])
        self.assertEqual(self.image.read_bytes(), b"generated")

    def test_unrelated_errors_propagate_immediately(self):
        self.command.side_effect = [self.inventory(self.device), subprocess.CalledProcessError(1, "detach")]
        with self.assertRaises(subprocess.CalledProcessError):
            self.run_cleanup()
        self.sleep.assert_not_called()

    def test_changed_device_or_ambiguous_attachment_stops_retry(self):
        for devices in [(), ("/dev/disk8",), (self.device, "/dev/disk8")]:
            with self.subTest(devices=devices):
                self.command.reset_mock()
                self.command.side_effect = [self.inventory(self.device), self.busy, self.inventory(*devices)]
                with self.assertRaises(RuntimeError):
                    self.run_cleanup()
                self.assertEqual(self.command.call_args_list, [self.info, self.detach, self.info])

    def test_replacement_while_waiting_is_left_alone(self):
        def replace(_delay):
            self.image.rename(self.image.with_suffix(".old"))
            self.image.write_bytes(b"replacement")

        self.sleep.side_effect = replace
        self.command.side_effect = [self.inventory(self.device), self.busy]
        with self.assertRaises(RuntimeError):
            self.run_cleanup()
        self.assertEqual(self.command.call_args_list, [self.info, self.detach])
        self.assertEqual(self.image.read_bytes(), b"replacement")

    def test_successful_exit_with_image_still_attached_fails(self):
        mounted = self.inventory(self.device)
        self.command.side_effect = [mounted, b"", mounted]
        with self.assertRaises(RuntimeError):
            self.run_cleanup()
        self.assertTrue(self.image.is_file())
