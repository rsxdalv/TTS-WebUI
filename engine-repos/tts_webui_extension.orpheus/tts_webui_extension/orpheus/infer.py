"""Orpheus TTS through llama.cpp (``llama-cpp-python``) and the SNAC decoder: loading and generation. No vLLM.

No gradio and no tts_webui in here, so it can be run and tested alone
(``python -m tts_webui_extension.orpheus.infer "Hello <laugh> there." --voice tara``).

What the model is: Canopy Labs' Orpheus 3B, a Llama 3.2 3B that writes the codes of the SNAC 24 kHz codec as tokens,
seven tokens to a frame (about 85 ms of audio). The GGUF files are Unsloth's quantisations of ``canopylabs/orpheus-3b-0.1-ft``;
the original weights are gated on Hugging Face, the GGUF repository is not. The prompt and the frame layout are those of
https://github.com/canopyai/Orpheus-TTS (``engine_class.py`` and ``decoder.py``).
"""

from __future__ import annotations

import os
import random
import re
import time
from dataclasses import dataclass

GGUF_REPO = "unsloth/orpheus-3b-0.1-ft-GGUF"
GGUF_REVISION = "e2b00302c46af8205f521f60016600aa25a068e6"
SNAC_REPO = "hubertsiuzdak/snac_24khz"
SNAC_REVISION = "d73ad176a12188fcf4f360ba3bf2c2fbbe8f58ec"

QUANTS = {
    "Q4_K_M": {"file": "orpheus-3b-0.1-ft-Q4_K_M.gguf", "label": "Q4_K_M (2.1 GB download)"},
    "Q8_0": {"file": "orpheus-3b-0.1-ft-Q8_0.gguf", "label": "Q8_0 (3.5 GB download, closer to the original)"},
}
DEFAULT_QUANT = "Q4_K_M"

# Canopy Labs lists them in the order of how natural they sound.
VOICES = ["tara", "leah", "jess", "leo", "dan", "mia", "zac", "zoe"]
DEFAULT_VOICE = "tara"
EMOTIONS = ["<laugh>", "<chuckle>", "<sigh>", "<cough>", "<sniffle>", "<groan>", "<yawn>", "<gasp>"]
DEVICES = ["auto", "cpu"]

SAMPLE_RATE = 24000
SAMPLES_PER_FRAME = 2048
CONTEXT = 2048  # prompt and audio tokens of one part
MAX_WORDS_PER_PART = 30  # about 12 s of speech; long passes drift and run into the context
MAX_TOKENS_PER_PART = 1600  # about 19 s of speech: room above the 12 s a part is cut to
PAUSE_SECONDS = 0.2

# Special tokens of the model (https://github.com/canopyai/Orpheus-TTS, engine_class.py).
_START_OF_HUMAN = 128259
_END_OF_TEXT = 128009
_END_OF_HUMAN = 128260
_START_OF_AI = 128261
_START_OF_SPEECH = 128257
END_OF_SPEECH = 128258
AUDIO_BASE = 128266  # the first audio token; slot s of a frame uses AUDIO_BASE + s * 4096 + code
CODES = 4096

# What llama.cpp would turn into a control or audio token if it was left in the user's text.
_CONTROL = re.compile(r"<\|[^<>]*\|>|<custom_token_\d+>")


@dataclass
class Model:
    llm: object  # llama_cpp.Llama
    snac: object
    device: str  # "gpu" or "cpu": where llama.cpp runs


@dataclass
class Result:
    audio: "object"  # float32 numpy, mono, in [-1, 1]
    sample_rate: int
    seconds: float
    generate_seconds: float
    parts: int
    truncated_parts: int  # parts that hit the token limit before the model said it was done
    seed: int
    device: str


def check_quant(quant: str) -> dict:
    if quant not in QUANTS:
        raise ValueError(f"unknown model file {quant!r} (use one of: {', '.join(QUANTS)})")
    return QUANTS[quant]


def load(quant: str = DEFAULT_QUANT, device: str = "auto") -> Model:
    """The GGUF and the SNAC decoder, downloaded on first use into the Hugging Face cache."""
    spec = check_quant(quant)
    if device not in DEVICES:
        raise ValueError(f"unknown device {device!r} (use one of: {', '.join(DEVICES)})")

    # isort: off
    # torch first: on Windows and Linux it loads the CUDA runtime libraries that llama.cpp's CUDA build needs.
    import torch
    import llama_cpp

    # isort: on
    from huggingface_hub import hf_hub_download
    from snac import SNAC

    gpu = device == "auto" and bool(llama_cpp.llama_supports_gpu_offload())
    path = hf_hub_download(GGUF_REPO, spec["file"], revision=GGUF_REVISION)
    llm = llama_cpp.Llama(model_path=path, n_ctx=CONTEXT, n_gpu_layers=-1 if gpu else 0, verbose=False)
    snac = SNAC.from_pretrained(SNAC_REPO, revision=SNAC_REVISION).eval()
    if gpu and torch.cuda.is_available():
        snac = snac.to("cuda")
    return Model(llm=llm, snac=snac, device="gpu" if gpu else "cpu")


# ---- text ---------------------------------------------------------------------------------------------------------------

_SENTENCE_END = re.compile(r"(?<=[.!?…])\s+")


def clean_text(text: str) -> str:
    """One line, without anything the model would read as a control token. Emotion tags such as <laugh> stay."""
    text = text or ""
    while True:  # removing one match can join the pieces of another
        text, n = _CONTROL.subn("", text)
        if not n:
            return " ".join(text.split())


def split_text(text: str, max_words: int = MAX_WORDS_PER_PART) -> list[str]:
    """Parts of at most max_words words, cut at the end of a sentence (a sentence longer than that is cut at a word)."""
    text = clean_text(text)
    if not text:
        return []
    parts, cur = [], []
    for sentence in _SENTENCE_END.split(text):
        words = sentence.split()
        if cur and len(cur) + len(words) > max_words:
            parts.append(" ".join(cur))
            cur = []
        while len(words) > max_words:
            parts.append(" ".join(words[:max_words]))
            words = words[max_words:]
        cur += words
    if cur:
        parts.append(" ".join(cur))
    return parts


def build_prompt(tokenize, voice: str, text: str) -> list[int]:
    """The token ids of one request. tokenize(bytes, add_bos, special) is llama_cpp.Llama.tokenize."""
    words = tokenize(f"{voice}: {text}".encode("utf-8"), add_bos=True, special=False)
    return [_START_OF_HUMAN, *words, _END_OF_TEXT, _END_OF_HUMAN, _START_OF_AI, _START_OF_SPEECH]


# ---- audio tokens -------------------------------------------------------------------------------------------------------


def codes_from_tokens(tokens) -> list[list[int]]:
    """The three SNAC codebooks of the audio tokens: per frame 1, 2 and 4 codes.

    A token says which of the seven slots of a frame it fills. A frame with a missing or misplaced token is dropped,
    and reading starts again at the next first slot, so one bad token does not shift everything after it."""
    frames, cur = [], []
    for token in tokens:
        value = token - AUDIO_BASE
        if not 0 <= value < 7 * CODES:
            continue
        slot, code = divmod(value, CODES)
        if slot != len(cur):
            cur = []
            if slot != 0:
                continue
        cur.append(code)
        if len(cur) == 7:
            frames.append(cur)
            cur = []
    books: list[list[int]] = [[], [], []]
    for f in frames:
        books[0].append(f[0])
        books[1] += [f[1], f[4]]
        books[2] += [f[2], f[3], f[5], f[6]]
    return books


def decode(snac, books: list[list[int]]):
    """float32 numpy audio of the codebooks (empty for no frames)."""
    import numpy as np
    import torch

    if not books[0]:
        return np.zeros(0, dtype=np.float32)
    device = next(snac.parameters()).device
    codes = [torch.tensor(b, dtype=torch.long, device=device).unsqueeze(0) for b in books]
    with torch.inference_mode():
        audio = snac.decode(codes)
    return np.clip(audio[0, 0].float().cpu().numpy(), -1.0, 1.0)


# ---- generation ---------------------------------------------------------------------------------------------------------


def generate_tokens(llm, prompt, temperature, top_p, repetition_penalty, max_tokens, on_token=None):
    """(tokens the model wrote, whether it stopped by itself)."""
    room = CONTEXT - len(prompt) - 1
    if room < 100:
        raise ValueError("this part of the text is too long for the model: add punctuation or spaces")
    limit = min(max_tokens, room)
    out = []
    for token in llm.generate(
        prompt, temp=temperature, top_p=top_p, top_k=0, min_p=0.0, repeat_penalty=repetition_penalty
    ):
        if token in (END_OF_SPEECH, _END_OF_TEXT):
            return out, True
        out.append(token)
        if on_token is not None:
            on_token(len(out))
        if len(out) >= limit:
            break
    return out, False


def synthesize(
    model: Model,
    text: str,
    voice: str = DEFAULT_VOICE,
    temperature: float = 0.6,
    top_p: float = 0.8,
    repetition_penalty: float = 1.1,
    seed: int = -1,
    on_progress=None,
) -> Result:
    """Speech for text. on_progress(seconds) is called as the model runs, with the seconds of speech made so far."""
    import numpy as np
    import torch

    if voice not in VOICES:
        raise ValueError(f"unknown voice {voice!r} (use one of: {', '.join(VOICES)})")
    if not 0 < temperature <= 2:
        raise ValueError("temperature must be above 0 and at most 2")
    if not 0 < top_p <= 1:
        raise ValueError("top_p must be above 0 and at most 1")
    if not 1.0 <= repetition_penalty <= 2.0:
        raise ValueError("repetition_penalty must be between 1.0 and 2.0 (below 1.1 the model can get stuck)")
    parts = split_text(text)
    if not parts:
        raise ValueError("no text")
    seed = int(seed)
    if seed < 0:
        seed = random.randrange(2**32)
    seed %= 2**32
    torch.manual_seed(seed)  # the SNAC decoder adds noise

    pause = np.zeros(int(PAUSE_SECONDS * SAMPLE_RATE), dtype=np.float32)
    frame_seconds = SAMPLES_PER_FRAME / SAMPLE_RATE
    started = time.time()
    chunks: list = []
    done = 0.0
    truncated = 0
    for i, part in enumerate(parts):
        prompt = build_prompt(model.llm.tokenize, voice, part)
        # reset: otherwise llama.cpp keeps the part of the last prompt that matches, evaluates the rest in other batches,
        # and the rounding differs, so the same seed gives other audio
        model.llm.reset()
        model.llm.set_seed((seed + i) % 2**32)

        def on_token(n, base=done):
            if on_progress is not None and n % 7 == 0:
                on_progress(base + n // 7 * frame_seconds)

        tokens, finished = generate_tokens(
            model.llm, prompt, temperature, top_p, repetition_penalty, MAX_TOKENS_PER_PART, on_token
        )
        audio = decode(model.snac, codes_from_tokens(tokens))
        if not len(audio):
            raise RuntimeError(f"the model produced no audio for {part[:60]!r}: try another seed")
        truncated += not finished
        if chunks:
            chunks.append(pause)
        chunks.append(audio)
        done += len(audio) / SAMPLE_RATE

    audio = np.concatenate(chunks).astype(np.float32)
    return Result(
        audio=audio,
        sample_rate=SAMPLE_RATE,
        seconds=len(audio) / SAMPLE_RATE,
        generate_seconds=time.time() - started,
        parts=len(parts),
        truncated_parts=truncated,
        seed=seed,
        device=model.device,
    )


def main(argv=None) -> int:
    import argparse

    ap = argparse.ArgumentParser(description="Orpheus TTS without the app: text in, a wav out")
    ap.add_argument("text")
    ap.add_argument("--voice", default=DEFAULT_VOICE, choices=VOICES)
    ap.add_argument("--quant", default=DEFAULT_QUANT, choices=list(QUANTS))
    ap.add_argument("--device", default="auto", choices=DEVICES)
    ap.add_argument("--seed", type=int, default=-1)
    ap.add_argument("--out", default="orpheus.wav")
    a = ap.parse_args(argv)

    import soundfile

    r = synthesize(load(a.quant, a.device), a.text, a.voice, seed=a.seed)
    soundfile.write(os.fspath(a.out), r.audio, r.sample_rate)
    print(
        f"{a.out}: {r.seconds:.2f} s of audio in {r.generate_seconds:.1f} s "
        f"({r.parts} part(s), {r.truncated_parts} cut off, seed {r.seed}, {r.device})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
