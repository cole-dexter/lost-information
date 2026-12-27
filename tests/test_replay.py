"""Check the optional Python replay boundary without fetching or running image models."""

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

import numpy as np
from PIL import Image

import reconstruct
from compare_decodes import FINGERPRINT, distance, example, originals, raster
from models import FILES, comparison_target, read_replication, verify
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

    def test_comparison_keeps_display_and_secondary_digests_separate(self):
        other = read_replication(FINGERPRINT)
        self.assertEqual(len(other), 6)
        self.assertIsNone(read_replication(None))
        measured = set()
        for packet, display in originals():
            self.assertIn(packet, self.examples)
            self.assertEqual(comparison_target(display, packet, None), display)
            name = display["file"]
            measured.add(name)
            record = comparison_target(display, packet, other)
            self.assertEqual(record["file"], name)
            self.assertEqual(other[name]["packetSha256"], hashlib.sha256(packet).hexdigest())
            diff = other[name]["difference"]
            self.assertEqual(record["rgbSha256"] == display["rgbSha256"], not diff["pixels"])
            self.assertLessEqual(diff["pixels"], diff["channels"])
            self.assertLessEqual(diff["channels"], diff["absoluteSum"])
            with self.assertRaisesRegex(ValueError, "Unknown packet"):
                comparison_target(display, packet[:-1], other)
            with self.assertRaisesRegex(ValueError, "Unknown packet"):
                comparison_target(dict(display, bytes=0), packet, other)
        self.assertEqual(measured, set(other))
        for name, n in (("q1.png", 15), ("q4.png", 10), ("q7.png", 22)):
            self.assertEqual(other[name]["difference"],
                             {"pixels": n, "channels": n, "max": 1, "absoluteSum": n})
        with tempfile.TemporaryDirectory() as tmp:
            altered = Path(tmp) / "record.json"
            for data in (b"{}", FINGERPRINT.read_bytes() + b" ", bytes(8193)):
                altered.write_bytes(data)
                with self.assertRaisesRegex(ValueError, "CPU comparison"):
                    read_replication(altered)

    def test_same_seed_and_input_on_two_hosts(self):
        other = read_replication(FINGERPRINT)
        gallery = self.manifest["diffusion"]
        folder = COLLECTION.parent / "chamber"
        item = json.loads((folder / "chamber.json").read_bytes())["items"][1]
        self.assertEqual(item["id"], "morpho")
        stage = item["stages"][0]
        self.assertEqual(stage["condition"], gallery["condition"])
        for first, second in zip(gallery["samples"], stage["samples"], strict=True):
            self.assertEqual(first["seed"], second["seed"])
            record = other[first["output"]["file"]]
            self.assertEqual(second["wire"], record["packetSha256"])
            a, _ = raster(COLLECTION / first["output"]["file"], record["display"])
            name = second["output"]["file"]
            self.assertEqual(second["output"], dict(record["measured"], file=name))
            b, _ = raster(COLLECTION / name, second["output"])
            self.assertEqual(first["output"], second["output"])
            self.assertEqual(distance(a, b), record["difference"])
            self.assertEqual(example(a, b), record["example"])

    def test_comparator_counts_native_rgb_and_checks_png_before_loading(self):
        x = np.array([[[0, 255, 7], [9, 10, 11]]], dtype=np.uint8)
        y = np.array([[[255, 0, 6], [9, 10, 11]]], dtype=np.uint8)
        self.assertEqual(distance(x, y), {"pixels": 1, "channels": 3, "max": 255, "absoluteSum": 511})
        self.assertIsNone(example(x, x))
        a = np.zeros((5, 5, 3), dtype=np.uint8)
        b = a.copy()
        b[0, 0, 0] = b[1, 2, 0] = b[2, 3, 2] = 1
        self.assertEqual(example(a, b), {"x": 2, "y": 1, "display": [0, 0, 0], "measured": [1, 0, 0]})
        target = self.manifest["learned"]["levels"][0]["output"]
        path = COLLECTION / target["file"]
        with patch.object(Image, "open") as load:
            with self.assertRaisesRegex(ValueError, "Unexpected PNG"):
                raster(path, dict(target, sha256="other"))
            load.assert_not_called()
        with self.assertRaisesRegex(ValueError, "Unexpected RGB"):
            raster(path, dict(target, rgbSha256="other"))
        self.assertEqual(raster(path, target)[1], target)

    def test_failed_comparison_never_publishes_an_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            opts = SimpleNamespace(packets=[COLLECTION / "q1.mif"], check_all=False,
                                   out=Path(tmp), cache=Path(tmp), compare_to=None)
            with (patch("builtins.print"), patch.object(reconstruct, "configure"), patch.object(reconstruct, "verify"),
                  patch.object(reconstruct, "load_codec"),
                  patch.object(reconstruct, "decode_packet", return_value=Image.new("RGB", (768, 576)))):
                for opts.compare_to in (None, FINGERPRINT):
                    with self.assertRaisesRegex(ValueError, "Result differs"):
                        reconstruct.replay(opts)
            self.assertEqual(list(Path(tmp).iterdir()), [])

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
