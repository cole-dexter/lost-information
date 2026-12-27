"""Local binary format & independent decoder tests. Run in the pinned image environment.

No external weights, HTTP client calls, audio devices or FFmpeg subprocesses required.
"""

import json
import math
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import mind_reference as model
import sound
import sound_packets as packets
import verify_export as exports
import verify_reports as reports


class AudioTests(unittest.TestCase):
    def test_every_packet_and_frame(self):
        _, records = sound.catalogue(sound.FOLDER)
        self.assertEqual(len(records), 9)
        for row in records:
            info = row["packet"]
            name = info["file"]
            with self.subTest(file=name):
                known, wire = sound.identify(sound.FOLDER / name, records)
                self.assertEqual(row, known)
                if name.endswith(".mec"):
                    values, gains, pad = packets.unpack_codes(wire)
                    self.assertEqual(values.shape, (3, 1, row["pair"] * 2 // 3, 150))
                    self.assertEqual(pad, 1)
                    self.assertEqual(8 * (len(wire) - 26), values.size * 10)
                    self.assertEqual(wire, packets.pack_codes(values, gains, pad))
                elif name.endswith(".opus"):
                    self.assertEqual(packets.ogg_framing(wire), 277)
                    with self.assertRaises(ValueError):
                        packets.ogg_framing(wire[:-1])
                else:
                    self.assertEqual(packets.flac_framing(wire), 60)
                    with self.assertRaises(ValueError):
                        packets.flac_framing(wire[:60])

    def test_unknown_or_truncated_files_stop_before_model_loading(self):
        _, records = sound.catalogue(sound.FOLDER)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "clip"
            path.write_bytes(b"")
            with patch.object(Path, "read_bytes") as read:
                with self.assertRaisesRegex(ValueError, "packet size"):
                    sound.identify(path, records)
                read.assert_not_called()
            (Path(tmp) / "audio.json").write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "manifest"):
                sound.catalogue(Path(tmp))
            for row in records:
                wire = (sound.FOLDER / row["packet"]["file"]).read_bytes()
                path.write_bytes(wire[:-1] + bytes([wire[-1] ^ 1]))
                with self.assertRaisesRegex(ValueError, "Unknown audio packet"):
                    sound.identify(path, records)

    def test_mec1_contract(self):
        wire = (sound.FOLDER / "encodec-6.mec").read_bytes()
        codes, scales, pad = packets.unpack_codes(wire)
        for bad in (wire[:25], wire[1:], wire + b" ", b"MEC2" + wire[4:],
                    wire[:8] + b"\x05" + wire[9:], wire[:-1] + b"\x01"):
            with self.assertRaises(ValueError):
                packets.unpack_codes(bad)
        for bad in (-1, 0, 2, math.inf, math.nan):
            altered = wire[:14] + struct.pack(">f", bad) + wire[18:]
            with self.assertRaises(ValueError):
                packets.unpack_codes(altered)
            with self.assertRaises(ValueError):
                packets.pack_codes(codes, [bad, *scales[1:]], pad)
        for values in (codes[:, :, :1], codes.astype(float), codes + 1024, -codes):
            with self.assertRaises(ValueError):
                packets.pack_codes(values, scales, pad)
        codes[-1, 0, -1, -1] = 3
        with self.assertRaisesRegex(ValueError, "padding"):
            packets.pack_codes(codes, scales, pad)

    def test_wav_and_spectrum(self):
        raw = (sound.FOLDER / "voice.wav").read_bytes()
        signal = packets.read_wav(raw)
        self.assertEqual(sound.sha(raw), sound.SOURCE_SHA)
        self.assertEqual(packets.make_wav(signal), raw)
        self.assertEqual(packets.spectrum(signal).shape, (96, 513, 2))
        self.assertEqual(packets.scores(signal, signal),
                         {"mae": 0, "snr": None, "lsd": 0, "exact": True})
        for bad in (raw + b" ", raw[:-4], raw[:24] + struct.pack("<I", 8000) + raw[28:]):
            with self.assertRaises(ValueError):
                packets.read_wav(bad)
        for bad in (signal[:-1], signal[:, :1], signal + 0.5, signal + 1e6):
            with self.assertRaises(ValueError):
                packets.make_wav(bad)


class PredictorTests(unittest.TestCase):
    def test_private_report_is_insufficient_to_decode_a_message(self):
        data = {"version": 1, "medium": "text", "itemsPerModel": 1, "points": [],
                "dependencies": {"collection/predictor.bin": model.MLP_SHA,
                                 "mind/transformer.bin": model.MTF_SHA}}
        with tempfile.TemporaryDirectory() as tmp:
            report = Path(tmp) / "arena-text.json"
            report.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError, "text replay needs"):
                reports.verify(report)
            data["dependencies"]["unknown"] = "f" * 64
            report.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError, "asset list"):
                reports.verify(report)
            report.write_bytes(bytes(100001))
            with self.assertRaisesRegex(ValueError, "report size"):
                reports.verify(report)

    def test_only_known_fixture_format(self):
        known = bytes.fromhex("4d58533100c000000029")
        self.assertEqual(model.sha(model.decode_recipe(known)),
                         "28ab0394b378d46760b60f46c12496fd5aa98924c6a80c93a74bc2a4d68cbed9")
        for bad in (known[1:], known + b" ", b"MXS2" + known[4:], known[:6] + bytes(4),
                    known[:4] + bytes(2) + known[6:]):
            with self.assertRaises(ValueError):
                model.decode_recipe(bad)

    def test_held_out_versus_reference(self):
        fixtures = json.loads((ROOT / "tests/fixtures/mind.json").read_text())
        self.assertEqual(list(model.examples()), fixtures)

    def test_all_codecs_canonical(self):
        for name in model.FORMATS:
            sentence = ("X" * 47 + "🦋").encode("utf-8")
            wire, bits, ideal = model.encode(sentence, name)
            self.assertEqual(model.decode(wire), sentence)
            self.assertLessEqual(ideal, bits + 0.001)
            self.assertEqual(len(wire), 8 + math.ceil(bits / 8))
            for bad in (wire[:8], wire[:-1], wire + b"\0", b"XXXX" + wire[4:],
                        wire[:4] + bytes.fromhex("00000201") + wire[8:]):
                with self.assertRaises(ValueError):
                    model.decode(bad)
            with self.assertRaises(ValueError):
                model.encode(bytes(513), name)

    def test_bad_model_and_traces(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "file"
            raw = (model.MIND / "transformer.bin").read_bytes()
            file.write_bytes(raw[:79] + bytes([raw[79] ^ 1]) + raw[80:])
            with self.assertRaisesRegex(ValueError, "model format"):
                model.Transformer(file)
            for data in (None, [], {}, {"projection": {}, "input": 2**34}):
                file.write_text(json.dumps(data))
                with self.assertRaises(ValueError):
                    exports.verify(file)
        for bad in ([], [0] * 96, [None], [False], [-1], [256], 1000, "abc"):
            with self.assertRaises(ValueError):
                exports.octets(bad)
        with self.assertRaisesRegex(ValueError, "digest"):
            exports.blob({"bytes": 1, "hex": "00", "sha256": "incorrect"}, 3)
        with self.assertRaisesRegex(ValueError, "model"):
            exports.check_study({"version": 1, "transformer": "different"})


if __name__ == "__main__":
    unittest.main()
