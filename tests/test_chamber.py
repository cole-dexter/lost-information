"""Verify all six retained grids and the public replay boundary without weights."""

import io
import json
import sys
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path
from unittest.mock import patch

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import chamber

FOLDER = ROOT / "public/chamber"


class ChamberTests(unittest.TestCase):
    def test_catalogue_and_downloads(self):
        catalogue = list(chamber.entries(FOLDER))
        self.assertEqual(len(catalogue), 18)
        conditions = set()
        inputs = set()
        outputs = set()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "download.seed"
            for job in catalogue:
                name, width, seed, stage, sample = job
                with self.subTest(name=name, width=width, seed=seed):
                    wire = chamber.from_disk(FOLDER, job)
                    self.assertEqual(len(wire), stage["condition"]["bytes"] + 4)
                    self.assertEqual(wire[:4], seed.to_bytes(4, "big"))
                    path.write_bytes(wire)
                    self.assertEqual(chamber.from_download(path, catalogue), (job, wire))
                    conditions.add(wire[4:])
                    expanded, png = chamber.lift(wire[4:])
                    self.assertEqual(expanded.size, (192, 144))
                    self.assertEqual(expanded.tobytes(), Image.open(io.BytesIO(png)).tobytes())
                    inputs.add(expanded.tobytes())
                    output = sample["output"]
                    folder = chamber.BASE if name == "morpho" and width == 192 else FOLDER
                    data = (folder / output["file"]).read_bytes()
                    self.assertEqual(len(data), output["bytes"])
                    self.assertEqual(chamber.digest(data), output["sha256"])
                    pixels = Image.open(io.BytesIO(data)).tobytes()
                    self.assertEqual(chamber.digest(pixels), output["rgbSha256"])
                    outputs.add(output["rgbSha256"])
        self.assertEqual((len(conditions), len(inputs), len(outputs)), (6, 6, 18))

    def test_thumbnail_recipe_starts_at_the_previous_grid(self):
        manifest = json.loads((chamber.BASE / "images.json").read_text())
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for item in json.loads((FOLDER / "chamber.json").read_text())["items"]:
                prior, record = chamber.reference(item["id"], folder, manifest)
                self.assertEqual(record, item["source"])
                for stage in item["stages"]:
                    prior, png, info = chamber.make_condition(
                        item["id"], stage["width"], prior, folder, manifest)
                    self.assertEqual(info, stage["condition"])
                    self.assertEqual(chamber.digest(chamber.lift(png)[0].tobytes()),
                                     stage["inputRgb"])

    def test_reject_malformed_data_before_inference(self):
        job = next(chamber.entries(FOLDER))
        wire = chamber.from_disk(FOLDER, job)
        with tempfile.TemporaryDirectory() as tmp, patch.object(chamber, "load_pipeline") as load:
            folder = Path(tmp)
            (folder / "chamber.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "manifest"):
                list(chamber.entries(folder))
            path = folder / "x.seed"
            args = Namespace(packet=path, check=None, cache=folder, out=folder / "out.png")
            for bad in [wire[:-1], bytes(4) + wire[4:], wire + b"!", bytes(100001)]:
                path.write_bytes(bad)
                with self.assertRaises(ValueError):
                    chamber.replay(args)
            path.write_bytes(wire)
            args.out.write_bytes(b"keep")
            with self.assertRaises(FileExistsError):
                chamber.replay(args)
            self.assertEqual(args.out.read_bytes(), b"keep")
            load.assert_not_called()
        for mode, size in [("L", (48, 36)), ("RGB", (24, 18)), ("RGB", (192, 143))]:
            buf = io.BytesIO()
            Image.new(mode, size).save(buf, format="PNG")
            with self.assertRaisesRegex(ValueError, "RGB chamber"):
                chamber.lift(buf.getvalue())
        with self.assertRaisesRegex(ValueError, "Unknown seed"):
            chamber.decode(None, bytes(4) + wire[4:])

    def test_wrong_output_is_never_written(self):
        job = next(chamber.entries(FOLDER))
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            path = folder / "valid.seed"
            path.write_bytes(chamber.from_disk(FOLDER, job))
            args = Namespace(packet=path, check=None, cache=folder, out=folder / "out.png")
            with (patch.object(chamber, "configure"),
                  patch.object(chamber, "load_pipeline", return_value=(None, [])),
                  patch.object(chamber, "decode", return_value=Image.new("RGB", (768, 576)))):
                with self.assertRaisesRegex(ValueError, "Reproduction differs"):
                    chamber.replay(args)
            self.assertFalse(args.out.exists())


if __name__ == "__main__":
    unittest.main()
