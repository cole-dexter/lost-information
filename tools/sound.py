"""Generate / verify one original spoken specimen and its real FLAC, Opus and EnCodec files."""

import argparse
import hashlib
import json
import os
import urllib.request
from pathlib import Path

import numpy as np

from sound_packets import (FRAMING, LENGTH, PAIRS, RATE, conventional, ffmpeg, flac_framing, make_wav,
                           ogg_framing, pack_codes, read_conventional, read_wav, scores, unpack_codes)

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / "public/sound"
INDEX_SHA = "a34813e5839a85bf38cbb69c32163a262d183a61dadca4a6d8612bde2409b8c9"
SOURCE_SHA = "440a1776cd9e02f4a3c6ce7b76bdaf2e56b6ab2298eae194eeb8d36cf592b067"
VOICE = "The picture is gone. What did you keep?"
DRY = "62f19f6357e244b7746f9e567337d3d137f34f23545c3153f73741f9a3099f84"
MODEL = "facebook/encodec_48khz"
REV = "c3def8e7185ac8c8efdce6eb8c4a651e487a503e"
HASHES = {"config.json": "4a914ed15ed5a69e19932d05b0c51f2d22c68ffac70e959a757594cb0cd6e2a7",
          "model.safetensors": "47a15ffbaf7bb76176d0833e10590de0a8988a7848748608cefc36a1c88adfdc"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def record(folder, name, data):
    (folder / name).write_bytes(data)
    return {"file": name, "bytes": len(data), "sha256": sha(data)}


def source():
    # Original spoken words, a short room reflection and very quiet seeded air.
    dry = ffmpeg(["-f", "lavfi", "-i", f"flite=text='{VOICE}':voice=slt", "-f", "s16le", "-"])
    if sha(dry) != DRY:
        raise ValueError("Flite build differs. Use the committed voice.wav.")
    signal = np.frombuffer(dry, dtype="<i2").astype(np.float64)
    speech = np.interp(np.arange(3 * len(signal)) / 3, np.arange(len(signal)), signal)
    speech *= 23000 / np.max(np.abs(speech))
    pcm = np.random.default_rng(226).integers(-24, 25, size=(LENGTH, 2)).astype(np.float64)
    for ear, delays in enumerate(((0, 801, 1930), (4, 955, 2261))):
        for delay, amount in zip(delays, (1, 0.14, 0.065), strict=True):
            offset = 4800 + delay
            pcm[offset:offset+len(speech), ear] += amount * speech
    return make_wav(np.rint(pcm).clip(-32768, 32767))


def load(cache, fetch):
    import torch
    import transformers
    from safetensors import safe_open
    from safetensors.torch import load_file
    from transformers import EncodecConfig, EncodecModel

    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    torch.use_deterministic_algorithms(True)
    torch.manual_seed(0)
    files = {}
    for name, expected in HASHES.items():
        path = cache / name
        if fetch and not path.is_file():
            cache.mkdir(parents=True, exist_ok=True)
            with urllib.request.urlopen(f"https://huggingface.co/{MODEL}/resolve/{REV}/{name}", timeout=240) as res:
                data = res.read()
            if sha(data) != expected:
                raise ValueError(f"Bad download: {name}")
            path.write_bytes(data)
        if not path.is_file() or sha(path.read_bytes()) != expected:
            raise ValueError(f"Incorrect {path}. Use --fetch to obtain missing files.")
        files[name] = {"bytes": path.stat().st_size, "sha256": expected}
    file = cache / "model.safetensors"
    with safe_open(file, framework="np") as weights:
        decoder = sum(weights.get_tensor(k).nbytes for k in weights.keys()
                      if k.startswith("decoder.") or (k.startswith("quantizer.") and k.endswith(".embed")))
    config = EncodecConfig.from_json_file(cache / "config.json")
    net = EncodecModel(config)
    net.load_state_dict(load_file(file), strict=True)
    return net.eval(), {"id": MODEL, "revision": REV, "license": "MIT", "files": files,
                        "decoderBytes": decoder, "transformers": transformers.__version__,
                        "torch": torch.__version__}


def encode(net, samples, rate):
    import torch
    with torch.inference_mode():
        x = torch.from_numpy(samples.T.copy()).float().unsqueeze(0) / 32768
        result = net.encode(x, bandwidth=float(rate))
        codes = result.audio_codes.numpy()
        scales = [s.item() for s in result.audio_scales]
        packet = pack_codes(codes, scales, result.last_frame_pad_length)
        check, floats, pad = unpack_codes(packet)
        if not np.array_equal(check, codes) or list(floats) != scales or pad != result.last_frame_pad_length:
            raise ValueError("Packing changed EnCodec values")
        return packet


def decode(net, packet):
    import torch
    codes, scales, pad = unpack_codes(packet)
    with torch.inference_mode():
        output = net.decode(torch.from_numpy(codes).long(), [torch.tensor([[s]]) for s in scales],
                            last_frame_pad_length=pad).audio_values
    values = output[0, :, :LENGTH].T.numpy()
    if values.shape != (LENGTH, 2) or not np.isfinite(values).all():
        raise ValueError("Unexpected decoded audio shape")
    return (values * 32768).round().clip(-32768, 32767).astype("<i2")


def generate(args):
    args.out.mkdir(exist_ok=True, parents=True)
    voice = source() if args.synthesize else (FOLDER / "voice.wav").read_bytes()
    if sha(voice) != SOURCE_SHA:
        raise ValueError("Wrong source. Check the committed WAV or Flite build.")
    pcm = read_wav(voice)
    reference = record(args.out, "voice.wav", voice)
    model, details = load(args.cache, args.fetch)
    info = {"version": 1, "model": details, "text": VOICE, "rate": RATE, "samples": LENGTH,
            "source": reference, "codecs": []}
    lossless = conventional(pcm)
    if not np.array_equal(read_conventional(lossless, "flac"), pcm):
        raise ValueError("FLAC mismatch")
    info["lossless"] = {"packet": record(args.out, "voice.flac", lossless),
                        "framing": flac_framing(lossless), "exact": True}
    for rate, bitrate in PAIRS:
        learned = encode(model, pcm, rate)
        opus = conventional(pcm, bitrate)
        if abs(len(opus) / len(learned) - 1) > 0.05:
            raise ValueError(f"Out of tolerance: {rate}, {len(learned)}, {len(opus)}")
        for name, wire, framing, target, decoded in (
            ("encodec", learned, FRAMING, rate * 1000, decode(model, learned)),
            ("opus", opus, ogg_framing(opus), bitrate, read_conventional(opus, "ogg")),
        ):
            base = f"{name}-{rate}"
            packet = record(args.out, base + (".mec" if name == "encodec" else ".opus"), wire)
            output = record(args.out, base + ".wav", make_wav(decoded))
            metrics = scores(pcm, decoded)
            print(base, packet["bytes"], "bytes", framing, "framing", metrics, flush=True)
            info["codecs"].append({"id": name, "pair": rate, "targetBps": target, "packet": packet,
                                   "framing": framing, "output": output, "metrics": metrics})
    (args.out / "audio.json").write_text(json.dumps(info, indent=2) + "\n")


def catalogue(folder):
    raw = (folder / "audio.json").read_bytes()
    if sha(raw) != INDEX_SHA:
        raise ValueError("Unknown audio manifest")
    index = json.loads(raw)
    records = [{"id": "flac", "packet": index["lossless"]["packet"], "output": index["source"]},
               *index["codecs"]]
    return index["model"], records


def identify(path, records):
    if not path.is_file() or path.stat().st_size not in {row["packet"]["bytes"] for row in records}:
        raise ValueError("Unexpected audio packet size")
    wire = path.read_bytes()
    digest = sha(wire)
    for row in records:
        info = row["packet"]
        if len(wire) == info["bytes"] and digest == info["sha256"]:
            return row, wire
    raise ValueError("Unknown audio packet")


def replay(args):
    """Decode only exact museum packets. No waveform files are opened as input."""
    expected, records = catalogue(args.check or FOLDER)
    if args.packet:
        if args.out.exists():
            raise FileExistsError("Choose a new WAV path")
        jobs = [identify(args.packet, records)]
    else:
        jobs = [identify(args.check / row["packet"]["file"], [row]) for row in records]
    if any(row["id"] == "encodec" for row, _ in jobs):
        net, model = load(args.cache, args.fetch)
        if model != expected:
            raise ValueError("Wrong decoder runtime or model")
    reference = None
    for row, wire in jobs:
        name = row["id"]
        if name == "flac":
            samples = reference = read_conventional(wire, "flac")
        elif name == "opus":
            samples = read_conventional(wire, "ogg")
        else:
            samples = decode(net, wire)
        wav = make_wav(samples)
        if sha(wav) != row["output"]["sha256"] or len(wav) != row["output"]["bytes"]:
            raise ValueError("Replayed signal differs")
        if args.packet:
            with args.out.open("xb") as dest:
                dest.write(wav)
        elif name != "flac" and scores(reference, samples) != row["metrics"]:
            raise ValueError("Replayed measurements differ")
        print(row["packet"]["file"], "matches", row["output"]["sha256"], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="Build directory or new WAV path with --packet")
    parser.add_argument("--fetch", action="store_true", help="Download verified missing weights")
    parser.add_argument("--cache", type=Path, default=ROOT / ".models/encodec")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--synthesize", action="store_true", help="Recreate the reference using Flite")
    mode.add_argument("--check", type=Path, help="Replay this directory from packets only")
    mode.add_argument("--packet", type=Path, help="Decode one .mec, .opus or .flac download")
    opts = parser.parse_args()
    if opts.check and opts.out:
        parser.error("--check does not write any files")
    if opts.packet and not opts.out:
        parser.error("--packet needs a new --out filename")
    if opts.check or opts.packet:
        replay(opts)
    else:
        opts.out = opts.out or FOLDER
        generate(opts)
