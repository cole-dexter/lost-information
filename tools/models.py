"""Fetch only the pinned, public model files. Never import remote Python code."""

import argparse
import hashlib
import shutil
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HF_REV = "0b55ddf931a8e3a1b426b3a50ddcf325ff84f668"
HF_ID = "CompVis/ldm-super-resolution-4x-openimages"
URLS = {
    "codec": "https://compressai.s3.amazonaws.com/models/v1/",
    "ldm": f"https://huggingface.co/{HF_ID}/resolve/{HF_REV}/",
}
CODECS = {
    1: "bmshj2018-factorized-prior-1-446d5c7f.pth.tar",
    4: "bmshj2018-factorized-prior-4-1ed4405a.pth.tar",
    7: "bmshj2018-factorized-prior-7-6dfd6734.pth.tar",
}
FILES = {
    "codec": {
        CODECS[1]: "446d5c7f56d4d5108dc7fb2532cbe45bbf2e78f1778384b04526a8fcd641f5c5",
        CODECS[4]: "1ed4405a126e2b9eec3ee82cbc443738c0547c7ea1389204d607273257cf769d",
        CODECS[7]: "6dfd6734f875c4334079fa9511f795f5dc097e9c3d81cb2f06527068da5ed6f0",
    },
    "ldm": {
        "model_index.json": "e11242c98f43fbe00b540d13099bc0d985524f399c9eb72e6c88fe371e6c2bba",
        "unet/config.json": "ed247e46ef8887aeeeaede9f8e1c04bfa0ec227a15d87a62b95ce34d6aac1b2c",
        "vqvae/config.json": "d7f8c701978c486cc24c57784fe685d7a7083820f1db620e639901fc0ec01948",
        "scheduler/scheduler_config.json": "4e7f8fc406951a0c6248e69a04d4f913f92c2ce40aafca301b06dd111f49ff9f",
        "unet/diffusion_pytorch_model.fp16.safetensors":
            "b369482570c4a798a3522aacf94aee557305005aecaa96d34fb108d975de481f",
        "vqvae/diffusion_pytorch_model.fp16.safetensors":
            "b9e501d1cf3f08775380bf6a4676bdced4f1896963cb9c41db550631c6c9e71c",
    },
}


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def verify(cache, group, fetch=False):
    files = {}
    for name, digest in FILES[group].items():
        dest = cache / group / name
        if fetch and not dest.is_file():
            dest.parent.mkdir(parents=True, exist_ok=True)
            print("Fetching", name)
            temp = dest.with_suffix(".part")
            with urllib.request.urlopen(URLS[group] + name, timeout=240) as src, temp.open("wb") as dst:
                shutil.copyfileobj(src, dst)
            if sha256(temp) != digest:
                raise ValueError(f"Bad download: {name}")
            temp.replace(dest)
        if not dest.is_file() or sha256(dest) != digest:
            raise ValueError(f"Missing or incorrect {dest}. See tools/models.py --help.")
        files[name] = {"bytes": dest.stat().st_size, "sha256": digest}
    return files


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=ROOT / ".models")
    parser.add_argument("--fetch", action="store_true", help="Fetch missing files over HTTPS")
    parser.add_argument("--group", choices=FILES, help="Limit work to one model family")
    args = parser.parse_args()
    for group in [args.group] if args.group else FILES:
        print(group, verify(args.cache, group, args.fetch))
