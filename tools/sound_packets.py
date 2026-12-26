"""Audio framing for the Arena. This module never downloads or loads a model."""

import io
import struct
import subprocess
import wave

import numpy as np

RATE, LENGTH, CHANNELS = 48_000, 142_560, 2
CHUNKS, STEPS, PAD = 3, 150, 1
# Pairs chosen on measured combined packet size. Opus uses hard CBR, 40 ms frames.
PAIRS = ((3, 2400), (6, 5400), (12, 11400), (24, 23400))
FORMAT = struct.Struct(">4sIBBHH")  # magic, sample count, quantizers, chunks, steps, last padding
SCALES = struct.Struct(">fff")
FRAMING = FORMAT.size + SCALES.size


def make_wav(values):
    if values.shape != (LENGTH, CHANNELS) or not np.isfinite(values).all():
        raise ValueError("Expected finite stereo samples")
    if values.min() < -32768 or values.max() > 32767 or not np.array_equal(values, np.rint(values)):
        raise ValueError("Expected signed 16-bit PCM")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setparams((CHANNELS, 2, RATE, LENGTH, "NONE", "not compressed"))
        w.writeframes(values.astype("<i2").tobytes())
    return buf.getvalue()


def read_wav(data):
    with wave.open(io.BytesIO(data), "rb") as w:
        if w.getparams()[:4] != (CHANNELS, 2, RATE, LENGTH):
            raise ValueError("Wrong source WAV format")
        samples = np.frombuffer(w.readframes(LENGTH), dtype="<i2").reshape(LENGTH, CHANNELS)
    if make_wav(samples) != data:
        raise ValueError("Expected canonical signed 16-bit stereo WAV")
    return samples


def ffmpeg(args, data=None):
    return subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *args],
                          input=data, stdout=subprocess.PIPE, check=True, timeout=60).stdout


def conventional(pcm, bitrate=None):
    codec = ["-c:a", "flac", "-compression_level", "8", "-metadata_header_padding", "0", "-f", "flac"]
    if bitrate:
        codec = ["-c:a", "libopus", "-b:a", str(bitrate), "-vbr", "off", "-compression_level", "10",
                 "-application", "audio", "-frame_duration", "40", "-f", "opus"]
    return ffmpeg(["-ar", str(RATE), "-ac", "2", "-f", "s16le", "-i", "-",
                   "-fflags", "+bitexact", "-map_metadata", "-1", "-flags:a", "+bitexact",
                   *codec, "-"], pcm.astype("<i2").tobytes())


def read_conventional(data, kind):
    magic = {"ogg": b"OggS", "flac": b"fLaC"}
    if kind not in magic or len(data) > LENGTH * 4 or not data.startswith(magic[kind]):
        raise ValueError("Expected a museum FLAC or Ogg file")
    raw = ffmpeg(["-f", kind, "-i", "-", "-f", "s16le", "-acodec", "pcm_s16le", "-"], data)
    return np.frombuffer(raw, dtype="<i2").reshape(LENGTH, CHANNELS)


def ogg_framing(data):
    """Ogg page headers and lacing plus the first two Opus packets."""
    pos = 0
    packets, unfinished = [], 0
    while pos < len(data):
        if data[pos:pos+4] != b"OggS" or len(data) < pos + 27:
            raise ValueError("Truncated Ogg page")
        count = data[pos+26]
        segments = data[pos+27:pos+27+count]
        pos += 27 + count + sum(segments)
        for n in segments:
            unfinished += n
            if n < 255:
                packets.append(unfinished)
                unfinished = 0
    if len(packets) < 3 or unfinished or pos != len(data):
        raise ValueError("Invalid Ogg framing")
    return len(data) - sum(packets[2:])


def flac_framing(data):
    """All bytes through the end of the FLAC metadata block list."""
    if data[:4] != b"fLaC":
        raise ValueError("Expected FLAC")
    pos = 4
    while pos + 4 <= len(data):
        last = data[pos] & 128
        pos += 4 + int.from_bytes(data[pos+1:pos+4], "big")
        if last and pos < len(data):
            return pos
    raise ValueError("Invalid FLAC metadata")


def pack_codes(codes, scales, pad):
    chunks, batch, books, steps = codes.shape
    if ((chunks, batch, steps, pad) != (CHUNKS, 1, STEPS, PAD) or books not in (2, 4, 8, 16)
            or codes.dtype.kind not in "iu" or codes.min() < 0 or codes.max() >= 1024):
        raise ValueError("Unexpected EnCodec frame shape or index")
    if np.any(codes[-1, :, :, -pad:]):
        raise ValueError("Expected zero padding")
    if len(scales) != CHUNKS or not all(0 < x <= 1.001 for x in scales):
        raise ValueError("Invalid normalization")
    header = FORMAT.pack(b"MEC1", LENGTH, books, chunks, steps, pad) + SCALES.pack(*scales)
    values = codes.astype(np.int64).reshape(-1, 1)
    bits = (values >> np.arange(9, -1, -1)) & 1
    if bits.size % 8:
        raise ValueError("Expected complete octets")
    return header + np.packbits(bits.reshape(-1), bitorder="big").tobytes()


def unpack_codes(data):
    if len(data) < FRAMING:
        raise ValueError("Truncated MEC1")
    magic, length, books, chunks, steps, pad = FORMAT.unpack_from(data)
    if ((magic, length, chunks, steps, pad) != (b"MEC1", LENGTH, CHUNKS, STEPS, PAD)
            or books not in (2, 4, 8, 16) or len(data) != FRAMING + books * steps * chunks * 10 // 8):
        raise ValueError("Wrong MEC1 dimensions or length")
    scales = SCALES.unpack_from(data, FORMAT.size)
    if not all(0 < x <= 1.001 for x in scales):
        raise ValueError("Invalid normalization")
    bits = np.unpackbits(np.frombuffer(data[FRAMING:], dtype=np.uint8), bitorder="big")
    codes = (bits.reshape(-1, 10) @ (1 << np.arange(9, -1, -1))).reshape(chunks, 1, books, steps)
    if np.any(codes[-1, :, :, -pad:]):
        raise ValueError("Expected zero padding")
    return codes, scales, pad


def spectrum(samples):
    """96 equally spaced windows, 1024 samples each. Float64 dBFS, separate ears."""
    hann = np.hanning(1024)
    starts = np.arange(96) * (LENGTH - 1024) // 95
    values = samples.astype(np.float64) / 32768
    frames = values[starts[:, None] + np.arange(1024)]
    bins = np.abs(np.fft.rfft(frames * hann[None, :, None], axis=1)) * (2 / hann.sum())
    return 20 * np.log10(np.maximum(10 ** -4.5, bins))


def scores(source, values):
    difference = source.astype(np.float64) - values
    mse = np.square(difference).mean()
    power = np.square(source.astype(np.float64)).mean()
    return {"mae": float(np.abs(difference).mean()),
            "snr": float(10 * np.log10(power / mse)) if mse else None,
            "lsd": float(np.sqrt(np.square(spectrum(source) - spectrum(values)).mean())),
            "exact": bool(np.array_equal(source, values))}
