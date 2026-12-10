"""Kyutai TTS (delayed streams modeling) through the ``moshi`` package: loading, voices, generation.

No gradio and no tts_webui in here, so it can be run and tested alone
(``python -m tts_webui_extension.kyutai_tts.infer "Hello" --model kyutai/tts-0.75b-en-public``).

What the models are (Kyutai's model cards, read 2026-12-10):

- ``kyutai/tts-1.6b-en_fr``: 1.8B parameters, English and French, 32 codebooks (fewer is faster), voice from a
  pre-computed embedding of ``kyutai/tts-voices``, trained with CFG distillation. Several speakers (dialogue).
- ``kyutai/tts-0.75b-en-public``: English, trained on public data, 16 codebooks (fixed), the voice is an audio prefix
  taken from the same voices repo. One speaker.

Cloning a voice from a user's own recording is not offered: Kyutai did not release the embedding encoder for the
1.6B model, and this extension has no input for it.
"""

from __future__ import annotations

import os
import re
import threading
from dataclasses import dataclass
from pathlib import Path

# moshi wraps its hot functions in torch.compile unless NO_TORCH_COMPILE is set to something non-empty. Inductor then
# needs a C++ compiler (and triton on a GPU), which a Windows install does not have: the first generation fails. It is set
# before moshi is imported. A variable that is already there (even an empty one, which turns compilation on) is left alone.
os.environ.setdefault("NO_TORCH_COMPILE", "1")

MODELS = {
    "kyutai/tts-1.6b-en_fr": {
        "label": "Kyutai TTS 1.6B (English, French)",
        "n_q": 32,
        "min_n_q": 8,
        "languages": ["en", "fr"],
        "dialogue": True,
        "download_gb": 4.1,
    },
    "kyutai/tts-0.75b-en-public": {
        "label": "Kyutai TTS 0.75B (English, public training data)",
        "n_q": 16,
        "min_n_q": 16,  # "You cannot use less tokens at inference" (model card)
        "languages": ["en"],
        "dialogue": False,
        "download_gb": 1.9,
    },
}
DEFAULT_MODEL = "kyutai/tts-1.6b-en_fr"

# A voice of the pre-computed set that anybody may use: CC0, recorded by Kyutai.
DEFAULT_VOICE = "unmute-prod-website/default_voice.wav"

# What the page offers: (label, name in kyutai/tts-voices). Any other name of that repo can be typed in. Licences are
# the repo's README (read 2026-12-10): voice-donations and unmute-prod-website own recordings are CC0, VCTK, CML-TTS and
# Alba MacKenna are CC BY 4.0 (credit them), Expresso and EARS are CC BY-NC 4.0 (non-commercial only).
VOICES = [
    ("Default (CC0)", DEFAULT_VOICE),
    ("Developer (CC0)", "unmute-prod-website/developer-1.mp3"),
    ("Développeuse, French (CC0)", "unmute-prod-website/developpeuse-3.wav"),
    ("Fabien (CC0)", "unmute-prod-website/fabieng-enhanced-v2.wav"),
    ("Donated voice 0a67 (CC0)", "voice-donations/0a67.wav"),
    ("Donated voice 1410 (CC0)", "voice-donations/1410.wav"),
    ("Alba MacKenna, casual (CC BY)", "alba-mackenna/casual.wav"),
    ("Alba MacKenna, announcer (CC BY)", "alba-mackenna/announcer.wav"),
    ("Alba MacKenna, merchant (CC BY)", "alba-mackenna/merchant.wav"),
    ("VCTK p225 (CC BY)", "vctk/p225_023.wav"),
    ("VCTK p226 (CC BY)", "vctk/p226_023.wav"),
    ("French, CML-TTS 10087 (CC BY)", "cml-tts/fr/10087_11650_000028-0002.wav"),
    ("French, CML-TTS 10177 (CC BY)", "cml-tts/fr/10177_10625_000134-0003.wav"),
    ("Expresso happy (non-commercial)", "expresso/ex03-ex01_happy_001_channel1_334s.wav"),
    ("Expresso calm (non-commercial)", "expresso/ex03-ex01_calm_001_channel1_1143s.wav"),
    ("EARS p001 (non-commercial)", "ears/p001/freeform_speech_01.wav"),
]

# Longest text one pass takes (Kyutai trained on 120 s segments): longer text is split at sentence ends and the audio
# of the parts is joined.
MAX_WORDS_PER_PASS = 160
PAUSE_SECONDS = 0.25

PRECISIONS = ["auto", "bfloat16", "float16", "float32"]
DEVICES = ["auto", "cuda", "cpu"]

_lock = threading.RLock()
_loaded: dict = {}  # key -> TTSModel; the page keeps one at a time (manage_model_state)


def check_model(repo: str) -> dict:
    if repo not in MODELS:
        raise ValueError(f"unknown model {repo!r} (use one of: {', '.join(MODELS)})")
    return MODELS[repo]


def resolve_device(device: str = "auto") -> str:
    import torch

    if device not in DEVICES:
        raise ValueError(f"unknown device {device!r} (use one of: {', '.join(DEVICES)})")
    if device == "auto":
        return "cuda" if torch.cuda.is_available() else "cpu"
    if device == "cuda" and not torch.cuda.is_available():
        raise ValueError("CUDA is not available in this environment (torch.cuda.is_available() is False)")
    return device


def resolve_dtype(precision: str, device: str):
    """auto: bfloat16 on a GPU that has it, float16 on an older one, float32 on the CPU."""
    import torch

    if precision not in PRECISIONS:
        raise ValueError(f"unknown precision {precision!r} (use one of: {', '.join(PRECISIONS)})")
    if precision == "auto":
        if device == "cuda":
            return torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
        return torch.float32
    return getattr(torch, precision)


def load(repo: str = DEFAULT_MODEL, device: str = "auto", precision: str = "auto"):
    """The TTSModel of a repo, downloaded on first use (Hugging Face cache)."""
    from moshi.models.loaders import CheckpointInfo
    from moshi.models.tts import TTSModel

    spec = check_model(repo)
    dev = resolve_device(device)
    dtype = resolve_dtype(precision, dev)
    info = CheckpointInfo.from_hf_repo(repo)
    return TTSModel.from_checkpoint_info(info, n_q=spec["n_q"], temp=0.6, device=dev, dtype=dtype)


def unload() -> None:
    with _lock:
        _loaded.clear()
    try:
        import gc

        import torch

        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:  # nothing to free is not an error
        pass


def get(repo: str, device: str = "auto", precision: str = "auto"):
    """Cached load: one model at a time, a different one replaces it."""
    key = (repo, device, precision)
    with _lock:
        if key not in _loaded:
            _loaded.clear()
            _loaded[key] = load(repo, device, precision)
        return _loaded[key]


# ---- text ---------------------------------------------------------------------------------------------------------------

_SENTENCE_END = re.compile(r"(?<=[.!?…])\s+")


def split_text(text: str, max_words: int | None = None) -> list[str]:
    """The text as parts of at most max_words words, cut at the end of a sentence (a sentence longer than max_words is
    cut at a word). max_words is MAX_WORDS_PER_PASS unless given."""
    max_words = max_words or MAX_WORDS_PER_PASS
    text = " ".join(text.split())
    if not text:
        return []
    parts, cur, n = [], [], 0
    for sentence in _SENTENCE_END.split(text):
        words = sentence.split()
        while len(words) > max_words:
            if cur:
                parts.append(" ".join(cur))
                cur, n = [], 0
            parts.append(" ".join(words[:max_words]))
            words = words[max_words:]
        if n + len(words) > max_words and cur:
            parts.append(" ".join(cur))
            cur, n = [], 0
        if words:
            cur.append(" ".join(words))
            n += len(words)
    if cur:
        parts.append(" ".join(cur))
    return parts


def dialogue_turns(text: str) -> list[str]:
    """One turn a non-empty line; the first line is spoken by the first voice, the next by the second, and so on."""
    return [" ".join(line.split()) for line in text.splitlines() if line.strip()]


# ---- voices -------------------------------------------------------------------------------------------------------------


def voice_path(tts, voice: str) -> Path:
    """The file of a voice: a name in kyutai/tts-voices (fetched on first use) or a local .safetensors embedding."""
    voice = (voice or "").strip()
    if not voice:
        raise ValueError("no voice chosen")
    own_file = voice.lower().endswith((".wav", ".mp3", ".flac", ".ogg")) and (
        voice.startswith(("/", ".", "~")) or re.match(r"^[A-Za-z]:[\\/]", voice)
    )
    if voice.startswith("file://") or own_file:
        raise ValueError(
            "a voice cannot be made from your own audio: Kyutai did not release the encoder. "
            "Pick a voice of kyutai/tts-voices (for example unmute-prod-website/default_voice.wav)"
        )
    if voice.endswith(".safetensors"):
        p = Path(voice).expanduser()
        if not p.is_file():
            raise ValueError(f"voice embedding not found: {voice}")
        return p
    if ".." in voice.replace("\\", "/").split("/") or voice.startswith(("/", "\\")):
        raise ValueError(f"not a name in kyutai/tts-voices: {voice!r}")
    try:
        return tts.get_voice_path(voice)
    except Exception as e:  # a name with no file: the hub says 404 in its own words
        raise ValueError(
            f"voice {voice!r} was not found in kyutai/tts-voices for this model ({type(e).__name__}). "
            "Names look like unmute-prod-website/default_voice.wav; the files are listed at huggingface.co/kyutai/tts-voices"
        ) from e


# ---- generation ---------------------------------------------------------------------------------------------------------


@dataclass
class Result:
    audio: "object"  # float32 numpy, mono, in [-1, 1]
    sample_rate: int
    seconds: float
    generate_seconds: float
    parts: int
    n_q: int
    cfg_coef: float
    device: str


def _snap_cfg(tts, cfg_coef: float) -> float:
    """A CFG-distilled model takes the guidance as a condition with a fixed set of values; the nearest one is used."""
    valid = sorted(tts.valid_cfg_conditionings)
    return min(valid, key=lambda v: abs(v - cfg_coef)) if valid else float(cfg_coef)


def _generate_part(tts, turns: list[str], paths: list[Path], cfg_coef: float, max_seconds: float, on_frame=None):
    """One pass over a script: a list of turns, turn i spoken by voice i % len(voices)."""
    import torch

    entries = tts.prepare_script(turns, padding_between=1)
    distilled = bool(tts.valid_cfg_conditionings)
    tts.cfg_coef = 1.0 if distilled else float(cfg_coef)
    # steps: audio is delayed against the text by delay_steps, and the model keeps going final_padding steps past the end
    tts.max_gen_length = int(max_seconds * tts.mimi.frame_rate) + tts.delay_steps + tts.final_padding + 1

    if tts.multi_speaker:  # voice from embeddings (the 1.6B model)
        attrs = [tts.make_condition_attributes(paths, cfg_coef=cfg_coef if distilled else None)]
        prefixes, skip = None, 0
    else:  # voice from an audio prefix (the 0.75B model): one speaker
        attrs = []
        prefix = tts.get_prefix(paths[0])
        prefixes, skip = [prefix], prefix.shape[-1]

    steps = [0]

    def _on_frame(_frame):
        # the model first runs through the voice prefix (0.75B) and the audio delay: those steps make no speech
        steps[0] += 1
        if on_frame is not None:
            on_frame(max(0, steps[0] - skip - tts.delay_steps) / tts.mimi.frame_rate)

    with torch.no_grad():
        result = tts.generate([entries], attrs, prefixes=prefixes, on_frame=_on_frame)
        with tts.mimi.streaming(1):
            pcms = []
            for frame in result.frames[tts.delay_steps :]:
                pcms.append(torch.clip(tts.mimi.decode(frame[:, 1:, :]), -1, 1))
    # as moshi's own simple_generate: the first two frames click, and the end is where the text ended
    pcms = pcms[2:]
    pcms = pcms[skip : result.end_steps[0]]
    if not pcms:
        raise RuntimeError("the model produced no audio (is the text empty or only punctuation?)")
    return torch.cat([p[0, 0, :] for p in pcms]).float().cpu().numpy()


def synthesize(
    tts,
    text: str,
    voices: list[str],
    dialogue: bool = False,
    cfg_coef: float = 2.0,
    temperature: float = 0.6,
    n_q: int | None = None,
    max_seconds: float = 120.0,
    on_progress=None,
) -> Result:
    """Speech for text. With dialogue, each non-empty line of text is a turn, spoken by the voices in turn (1.6B only).

    on_progress(seconds) is called as the model runs, with the seconds of speech made so far (all parts of a long text)."""
    import time

    import numpy as np

    if not (text or "").strip():
        raise ValueError("no text")
    voices = [v for v in voices if (v or "").strip()] or [DEFAULT_VOICE]
    if not (0 < temperature <= 2):
        raise ValueError("temperature must be above 0 and at most 2")
    if not (1 <= max_seconds <= 600):
        raise ValueError("max_seconds must be between 1 and 600")
    multi = tts.multi_speaker
    if dialogue and not multi:
        raise ValueError("this model has one speaker: use the 1.6B model for a dialogue")
    if not multi:
        voices = voices[:1]
    paths = [voice_path(tts, v) for v in voices]

    if n_q is not None and not tts.multistream:
        lo = 8 if multi else tts.lm.n_q
        n_q = max(lo, min(int(n_q), tts.lm.n_q))
        tts.n_q = n_q
        tts.mimi.set_num_codebooks(n_q)
    tts.temp = float(temperature)
    cfg = _snap_cfg(tts, cfg_coef) if multi else float(cfg_coef)

    if dialogue:
        scripts = [dialogue_turns(text)]
        if not scripts[0]:
            raise ValueError("no text")
    else:
        scripts = [[part] for part in split_text(text)]

    sr = int(tts.mimi.sample_rate)
    pause = np.zeros(int(PAUSE_SECONDS * sr), dtype=np.float32)
    t0 = time.time()
    chunks = []
    done = 0.0  # seconds of the parts that are finished
    for i, turns in enumerate(scripts):
        if i:
            chunks.append(pause)
            done += PAUSE_SECONDS
        part_progress = (lambda sec, base=done: on_progress(base + sec)) if on_progress else None
        chunks.append(_generate_part(tts, turns, paths, cfg, max_seconds, part_progress))
        done += len(chunks[-1]) / sr
    audio = np.concatenate(chunks).astype(np.float32)
    return Result(
        audio=audio,
        sample_rate=sr,
        seconds=len(audio) / sr,
        generate_seconds=time.time() - t0,
        parts=len(scripts),
        n_q=int(tts.n_q),
        cfg_coef=cfg,
        device=str(tts.lm.device),
    )


def main(argv=None) -> int:
    import argparse

    ap = argparse.ArgumentParser(description="Kyutai TTS without the app: text in, a wav out")
    ap.add_argument("text")
    ap.add_argument("--model", default=DEFAULT_MODEL, choices=list(MODELS))
    ap.add_argument("--voice", action="append", help="a name in kyutai/tts-voices; twice for a dialogue")
    ap.add_argument("--dialogue", action="store_true", help="each line of the text is a turn")
    ap.add_argument("--device", default="auto", choices=DEVICES)
    ap.add_argument("--precision", default="auto", choices=PRECISIONS)
    ap.add_argument("--n-q", type=int, default=None)
    ap.add_argument("--max-seconds", type=float, default=30)
    ap.add_argument("--out", default="kyutai_tts.wav")
    a = ap.parse_args(argv)

    from scipy.io import wavfile

    tts = get(a.model, a.device, a.precision)
    r = synthesize(tts, a.text, a.voice or [DEFAULT_VOICE], dialogue=a.dialogue, n_q=a.n_q, max_seconds=a.max_seconds)
    wavfile.write(a.out, r.sample_rate, r.audio)
    print(
        f"{a.out}: {r.seconds:.2f} s of audio at {r.sample_rate} Hz in {r.generate_seconds:.1f} s "
        f"({r.parts} part(s), n_q={r.n_q}, cfg={r.cfg_coef}, device={r.device})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
