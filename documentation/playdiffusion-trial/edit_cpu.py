#!/usr/bin/env python
"""
CPU-only, low-memory PlayDiffusion speech edit.

    python edit_cpu.py --input in.wav --input-text "original words" \
        --output-text "edited words" --out out.wav --weights /path/to/weights

Pipeline, one model resident at a time (each is freed + gc'd before the next):

    0 whisper     local openai-whisper -> word timings (replaces the demo's OpenAI API)
    1 voice enc   voice_encoder_1992000.pt  -> speaker embedding for the vocoder
    2 xlsr        xlsr2_1b_v2_custom.pt + kmeans -> 50 Hz audio tokens of the input
    3 inpainter   last_250k_fixed.pkl (diffusion LM) -> new tokens for the edited span
    4 vocoder     v090_g_01105000 (BigVGAN) -> waveform

Upstream diff / frame-calculation logic (PlayDiffusion.calculate_*, do_inpaint) is reused
unchanged; only the orchestration is replaced so models are loaded stage by stage.
Needs the patched upstream checkout installed (see README.md).
"""
import argparse
import gc
import json
import os
import resource
import sys
import time
from types import SimpleNamespace

import torch

STAGES = []  # (name, seconds, peak_rss_gb_so_far, rss_after_gb)


def rss_gb():
    with open("/proc/self/status") as f:
        for line in f:
            if line.startswith("VmRSS:"):
                return int(line.split()[1]) / 1024 / 1024
    return float("nan")


def peak_gb():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024 / 1024


class stage:
    def __init__(self, name):
        self.name = name

    def __enter__(self):
        print(f"\n=== {self.name} ===  (rss now {rss_gb():.2f} GB)", flush=True)
        self.t0 = time.time()

    def __exit__(self, *exc):
        gc.collect()
        dt = time.time() - self.t0
        STAGES.append((self.name, dt, peak_gb(), rss_gb()))
        print(f"=== {self.name}: {dt:.1f}s, peak rss so far {peak_gb():.2f} GB, rss after free {rss_gb():.2f} GB", flush=True)


def transcribe(wav_path, model_name):
    """Local Whisper -> (text, word_times) in the format PlayDiffusion expects."""
    import whisper

    model = whisper.load_model(model_name, device="cpu")
    res = model.transcribe(wav_path, language="en", word_timestamps=True, fp16=False)
    words = [
        {"word": w["word"].strip(), "start": float(w["start"]), "end": float(w["end"])}
        for seg in res["segments"]
        for w in seg["words"]
    ]
    del model
    return res["text"].strip(), words


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True, help="input wav (mono or stereo, >=16 kHz)")
    ap.add_argument("--input-text", default=None, help="original transcript; if omitted, Whisper's transcript is used")
    ap.add_argument("--output-text", required=True, help="edited transcript")
    ap.add_argument("--out", required=True, help="output wav path")
    ap.add_argument("--weights", default=os.environ.get("PLAYDIFFUSION_WEIGHTS", "weights"),
                    help="dir holding the six files from HF PlayHT/PlayDiffusion")
    ap.add_argument("--whisper-model", default="base.en")
    ap.add_argument("--steps", type=int, default=30, help="diffusion steps (upstream default 30)")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--threads", type=int, default=os.cpu_count())
    ap.add_argument("--save-json", default=None, help="write timings/word_times/tokens here")
    args = ap.parse_args()

    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    dev = torch.device("cpu")
    W = lambda n: os.path.join(args.weights, n)
    t_all = time.time()

    # Import after patched upstream is on the path.
    import jiwer
    import torchaudio.functional as F
    from unidecode import unidecode

    from playdiffusion.inference import PlayDiffusion
    from playdiffusion.pydantic_models.models import InpaintInput
    from playdiffusion.utils.audio_utils import get_vocoder_embedding, load_audio
    from playdiffusion.utils.save_audio import make_16bit_pcm
    import soundfile as sf

    # ---- 0: whisper -------------------------------------------------------------
    with stage("0 whisper (word timings)"):
        wh_text, word_times = transcribe(args.input, args.whisper_model)
    input_text = args.input_text if args.input_text is not None else wh_text
    print("whisper:", wh_text)
    print("input text used:", input_text)
    print("output text    :", args.output_text)

    # PlayDiffusion without __init__ (that would load every model). We only need its
    # text-diff / frame-calculation methods and its constants.
    pd = PlayDiffusion.__new__(PlayDiffusion)
    from playdiffusion.utils.audio_utils import Timer
    pd.device = dev
    pd.frame_rate = 50
    pd.default_audio_token_syllable_ratio = pd.frame_rate / 4
    pd.max_audio_frames = 750
    pd.dynamic_word_buffer = 1
    pd.static_word_buffer = 5
    pd.break_spacing_time = 0.5
    pd.max_tts_text_input_length = 500
    pd.timer = Timer()

    inp = InpaintInput(
        audio=args.input,
        input_text=input_text,
        output_text=args.output_text,
        input_word_times=word_times,
        num_steps=args.steps,
    )

    in_text = unidecode(inp.input_text)
    out_text = unidecode(inp.output_text)
    text_align = jiwer.process_words(in_text, out_text)

    # ---- 1: voice embedding -----------------------------------------------------
    with stage("1 voice encoder -> speaker embedding"):
        from playdiffusion.models.model_manager import PlayDiffusionModelManager as MM

        mm1 = MM.__new__(MM)
        mm1.device = dev
        mm1.voice_encoder = MM.load_voice_encoder(mm1, {"checkpoint": W("voice_encoder_1992000.pt")})
        mm1.vocoder = SimpleNamespace(cond_emb_type="ar_emb_no_gain", dtype=torch.float32)
        vocoder_emb = get_vocoder_embedding(args.input, mm1).to(dev)
        del mm1
    print("vocoder_emb", tuple(vocoder_emb.shape))

    # ---- 2: speech tokenizer (XLS-R layer 35 + kmeans) ------------------------------
    with stage("2 xlsr speech tokenizer -> audio tokens"):
        from playdiffusion.models.speech_tokenizer.speech_tokenizer import SpeechTokenizer

        wav, sr = load_audio(args.input, dev)
        wav16 = F.resample(wav, orig_freq=sr, new_freq=16000)
        tok = SpeechTokenizer(
            checkpoint=W("xlsr2_1b_v2_custom.pt"),
            kmeans_layer_checkpoint=W("kmeans_10k.npy"),
            dtype=torch.float32,
            device=dev,
        )
        with torch.inference_mode():
            input_audio_tokens = tok.waveform_to_units(wav16.squeeze())
        del tok
    print("audio tokens", tuple(input_audio_tokens.shape), f"= {input_audio_tokens.shape[-1] / 50:.2f}s")

    # ---- word alignment / diff planning (cheap, pure python) -----------------------
    t0 = time.time()
    wt = pd.handle_word_times(inp.input_word_times, in_text)
    ratio = pd.calculate_audio_token_syllable_ratio(wt)
    merged = pd.calculate_diff_words(text_align, wt, input_audio_tokens)

    # ---- 3: inpainter ---------------------------------------------------------------
    with stage("3 inpainter (diffusion LM) -> new audio tokens"):
        from playdiffusion.models.inpainter.masklm_text import load_maskgct_inpainter
        from playdiffusion.models.tokenizer.pp_tokenizer import PPTokenizer

        text_tok = PPTokenizer(vocab_file=W("tokenizer-multi_bpe16384_merged_extended_58M.json"), device=dev)
        pd.mm = SimpleNamespace(tokenizer=text_tok)
        # calculate_diff_frames needs pd.mm.tokenizer, so it runs here
        diffs = pd.calculate_diff_frames(merged, text_align, wt, input_audio_tokens, ratio)
        t_load = time.time()
        pd.mm.inpainter = load_maskgct_inpainter(W("last_250k_fixed.pkl"), device=dev)
        print(f"inpainter loaded in {time.time() - t_load:.1f}s")
        output_audio_tokens = pd.do_inpaint(diffs, input_audio_tokens, inp)
        del pd.mm
    print("output tokens", tuple(output_audio_tokens.shape))

    # ---- 4: vocoder -----------------------------------------------------------------
    with stage("4 vocoder (BigVGAN) -> waveform"):
        from playdiffusion.models.vocoder.ldm_bigvgan import load_ldm_bigvgan

        voc = load_ldm_bigvgan(W("v090_g_01105000"), kmeans_layer_checkpoint=W("kmeans_10k.npy"),
                               dtype=torch.float32, device=dev)
        with torch.inference_mode():
            audio_g = voc(output_audio_tokens, vocoder_emb)
        out_sr = voc.output_frequency
        del voc
    pcm = make_16bit_pcm(audio_g).squeeze()
    sf.write(args.out, pcm, out_sr, subtype="PCM_16")

    total = time.time() - t_all
    print(f"\nWROTE {args.out}: {len(pcm) / out_sr:.2f}s @ {out_sr} Hz")
    print(f"TOTAL {total:.1f}s, peak RSS (python) {peak_gb():.2f} GB")
    print("\nstage summary (seconds | peak RSS so far | RSS after free):")
    for n, s, p, r in STAGES:
        print(f"  {n:<50} {s:7.1f} | {p:5.2f} GB | {r:5.2f} GB")
    if args.save_json:
        json.dump({
            "input_text": input_text, "output_text": args.output_text, "whisper_text": wh_text,
            "word_times": word_times, "steps": args.steps, "total_s": total, "peak_rss_gb": peak_gb(),
            "stages": [dict(name=n, seconds=s, peak_rss_gb=p, rss_after_gb=r) for n, s, p, r in STAGES],
        }, open(args.save_json, "w"), indent=2)


if __name__ == "__main__":
    main()
