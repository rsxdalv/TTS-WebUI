#!/usr/bin/env python
"""Transcribe wavs with local Whisper and print word-level diff vs the expected edited text."""
import sys, re, whisper, jiwer

def norm(s):
    return re.sub(r"[^a-z' ]", "", s.lower().replace("-", " ")).split()

def main():
    model_name, expected, *wavs = sys.argv[1:]
    model = whisper.load_model(model_name, device="cpu")
    for w in wavs:
        t = model.transcribe(w, language="en", fp16=False)["text"].strip()
        print(f"{w}\n  -> {t}")
        o = jiwer.process_words(" ".join(norm(expected)), " ".join(norm(t)))
        print(f"  WER vs expected: {o.wer:.3f}  (S={o.substitutions} D={o.deletions} I={o.insertions})")

main()
