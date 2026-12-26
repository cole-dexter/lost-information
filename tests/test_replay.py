"""Check the optional Python replay boundary without fetching or running image models."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

from models import FILES, verify
from reconstruct import COLLECTION, identify, packets


class ReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads((COLLECTION / "images.json").read_text())
        cls.examples = list(packets(SimpleNamespace(check_all=True, packets=[]), cls.manifest))

    def test_only_the_six_published_packets(self):
        expected = {
            ("codec", 1): "q1.png", ("codec", 4): "q4.png", ("codec", 7): "q7.png",
            ("ldm", 17): "seed-17.png", ("ldm", 83): "seed-83.png", ("ldm", 241): "seed-241.png",
        }
        self.assertEqual(len(self.examples), len(expected))
        for wire in self.examples:
            kind, index, output = identify(wire, self.manifest)
            self.assertEqual(output["file"], expected.pop((kind, index)))
        self.assertFalse(expected)

    def test_bad_seed_or_magic_changed_payload_and_truncation(self):
        for wire in self.examples:
            kind, index, _ = identify(wire, self.manifest)
            for reason, altered in (
                ("header", bytes([wire[0] ^ 128]) + wire[1:]),
                ("payload", wire[:-1] + bytes([wire[-1] ^ 1])),
                ("truncated", wire[:-1]),
            ):
                with self.subTest(kind=kind, index=index, reason=reason):
                    with self.assertRaises(ValueError):
                        identify(altered, self.manifest)

    def test_file_size_checked_before_reading(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "packet"
            args = SimpleNamespace(check_all=False, packets=[path])
            for size in (0, 1, max(map(len, self.examples)) + 1):
                path.write_bytes(bytes(size))
                with patch.object(Path, "read_bytes") as reader:
                    with self.assertRaisesRegex(ValueError, "Unexpected packet size"):
                        list(packets(args, self.manifest))
                    reader.assert_not_called()
            for wire in self.examples:
                path.write_bytes(wire)
                self.assertEqual(list(packets(args, self.manifest)), [wire])

    def test_missing_or_mismatched_model_file_fails_offline(self):
        with tempfile.TemporaryDirectory() as directory:
            cache = Path(directory)
            for group, files in FILES.items():
                first_file = cache / group / next(iter(files))
                for contents in (None, b"incorrect"):
                    if contents is not None:
                        first_file.parent.mkdir(parents=True)
                        first_file.write_bytes(contents)
                    with self.assertRaisesRegex(ValueError, "Missing or incorrect") as error:
                        verify(cache, group)
                    self.assertIn(str(first_file), str(error.exception))


if __name__ == "__main__":
    unittest.main()
