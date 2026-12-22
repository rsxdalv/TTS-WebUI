# sherpa-onnx unit `coverage`: results

Round 2, thinly tested families (ZipFormer, NeMo, Moonshine, Kokoro). No code changed; this file is the only change.
Runtime sherpa-onnx v1.13.8, CPU. Every model below was downloaded from `github.com/k2-fsa/sherpa-onnx/releases`
(that works from this cloud machine; the installer's sha256 check passed for each) and run once with
`bash tests/sherpa-validate/run.sh <asset>`.

Machine: Linux x64 cloud container, 4 CPUs, 16 GB RAM. **OS for every row: Linux. Nothing was run on Windows.**
`run seconds` and `peak MB` are the `run_seconds` and `peak_mem_mb` of the validator's JSON (the run of the program
on the 16 kHz English test clip, or the archive's own clip; install time is not included).

## 1. Models run for real

Result "ok" is the validator's: for a transcript model, a non-empty transcript, and for English the clip's words
(at least 4 of 6) must be heard; for another language the clip comes from the archive's `test_wavs` and any transcript
counts. For speech (Kokoro): installed, run once on the English test sentence, WAV not silent and 0.5 to 60 s long.
"Loading" is the layout `Discover` picked (the validator prints it).

### ZipFormer (kind `zipformer`)

| Asset | OS | Result | Run s | Peak MB | What was checked |
|---|---|---|---|---|---|
| `sherpa-onnx-zipformer-small-en-2023-06-26.tar.bz2` | Linux | ok | 1.73 | 149 | Transducer; archive holds both fp32 and int8 builds, int8 `encoder/decoder/joiner-epoch-99-avg-1.int8.onnx` picked. Transcript "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG" |
| `sherpa-onnx-zipformer-en-libriheavy-20230926-small.tar.bz2` | Linux | ok | 3.15 | 266 | Transducer, int8 files named `-epoch-90-avg-20.int8.onnx`. Same transcript, all 9 words |
| `sherpa-onnx-small-zipformer-ru-2024-09-18.tar.bz2` | Linux | ok | 4.55 | 169 | Transducer, plain names `encoder.int8.onnx` etc. (no epoch). Archive clip: "я тебя люблю" |
| `sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03.tar.bz2` | Linux | ok | 6.09 | 560 | Transducer, mixed builds: int8 encoder and joiner with a plain fp32 `decoder-epoch-99-avg-1.onnx`. Archive clip: "昨天是 Monday, today is 礼拜二， the day after tomorrow 是星期三。" (code-switched, with punctuation) |
| `sherpa-onnx-zipformer-ja-en-reazonspeech-2025-01-17.tar.bz2` | Linux | ok | 2.98 | 342 | Transducer, int8, epoch-35. English transcript of a long clip ("CUTTING EDGE L M EMPLOY TRANSFORMER ARCHITECTURES …") |
| `sherpa-onnx-zipformer-ctc-small-zh-int8-2025-07-16.tar.bz2` | Linux | ok | 4.35 | 213 | CTC, `model.int8.onnx` (`--zipformer-ctc-model`). Archive clip: "对我做了介绍那么我想说的是呢大家如果对我的研究感兴趣呢" |
| `sherpa-onnx-zipformer-ctc-small-zh-2025-07-16.tar.bz2` | Linux | ok | 4.13 | 332 | CTC, fp32-only `model.onnx`. Same transcript as the int8 build |
| `sherpa-onnx-zipformer-korean-2024-06-24.tar.bz2` | Linux | validator FAIL: `heard "근데코에그라운스 GMC 어울드레이스", 0 of 6 words` | 2.59 | 285 | Transducer, int8, epoch-99. The model loaded and ran and returned Hangul. The FAIL is the validator's English-words check: this archive has no `test_wavs`, so the English clip was fed to a Korean model. Not a model or loader error; correctness not checked |
| `sherpa-onnx-zipformer-thai-2024-06-20.tar.bz2` | Linux | validator FAIL: `heard "ได้คุยกับแบรนฝากดอมสโอเรดอรี่สีดอก", 0 of 6 words` | 4.93 | 463 | Same situation as Korean (Thai output for the English clip, no archive clip); loaded and ran, correctness not checked |

### NeMo (kind `nemo`)

| Asset | OS | Result | Run s | Peak MB | What was checked |
|---|---|---|---|---|---|
| `sherpa-onnx-nemo-ctc-en-citrinet-512.tar.bz2` | Linux | ok | 3.25 | 81 | CTC (`model.int8.onnx`), Citrinet. "the quick brown fox jumps over the lazy dog" |
| `sherpa-onnx-nemo-ctc-en-conformer-small.tar.bz2` | Linux | ok | 1.29 | 109 | CTC (`model.int8.onnx`), Conformer. Same sentence |
| `sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8.tar.bz2` | Linux | ok | 1.63 | 221 | Hybrid TDT/CTC archive; only the CTC file is in it, so it loads as CTC. "The quick brown fox jumps over the lazy dog" |
| `sherpa-onnx-nemo-stt_de_fastconformer_hybrid_large_pc-int8.tar.bz2` | Linux | ok | 2.15 | 222 | German hybrid, CTC file only. "The Quick Brown Fox , Jump's Over the Lazy Dog" (5 of 6 words correct) |
| `sherpa-onnx-nemo-transducer-stt_de_fastconformer_hybrid_large_pc-int8.tar.bz2` | Linux | ok | 1.41 | 228 | German hybrid, transducer, all int8. "The Quick Brown Fox, Jumps Over the Lazy Dog." |
| `sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2` | Linux | ok | 3.33 | 836 | Transducer (Parakeet TDT, multilingual), all int8. "The quick brown fox jumps over the lazy dog." |
| `sherpa-onnx-nemo-parakeet-tdt_ctc-0.6b-ja-35000-int8.tar.bz2` | Linux | ok | 4.38 | 836 | Japanese hybrid, CTC file only. Archive clip: "日本語ちゃんと聞取えてますか?ちゃんと聞こえてんの?…" |
| `sherpa-onnx-nemo-ctc-giga-am-v3-russian-2025-12-16.tar.bz2` | Linux | ok | 2.40 | 307 | CTC, Russian, `model.int8.onnx`. Archive clip: "ничьих не требуя похвал счастлив уж я надеждой сладкой …" (Pushkin, no punctuation) |
| `sherpa-onnx-nemo-transducer-punct-giga-am-v4-ru-en-2026-11-28.tar.bz2` | Linux | ok | 3.37 | 332 | Transducer, int8 encoder with fp32 decoder and joiner, Russian with punctuation and capitals ("Ничьих не требуя похвал Счастлив уж я надежды сладкой, Что дева …") |
| `sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr.tar.bz2` | Linux | ok | 4.53 | 1003 | Canary, fp32 (not int8): `encoder.onnx`, `decoder.onnx`. "the quick brown fox jumps over the lazy dog." |
| `sherpa-onnx-nemo-haas-ja-v1.0-int8.tar.bz2` | Linux | **FAIL**: see section 3 | n/a | n/a | Transducer, int8. The program exits 255 while loading |

### Moonshine (kind `moonshine`)

| Asset | OS | Result | Run s | Peak MB | What was checked |
|---|---|---|---|---|---|
| `sherpa-onnx-moonshine-base-en-int8.tar.bz2` | Linux | ok | 1.62 | 377 | v1 layout (`preprocess`, `encode`, `uncached_decode`, `cached_decode`), the base size (round 1 ran the tiny one). "The quick brown fox jumps over the lazy dog." |
| `sherpa-onnx-moonshine-base-zh-quantized-2026-02-27.tar.bz2` | Linux | ok | 1.91 | 336 | v2 layout (`encoder_model.ort`, `decoder_model_merged.ort`), Chinese. Archive clip: "不要问你的国家能为你做什么，而要问你能为你的国家做什么。" |
| `sherpa-onnx-moonshine-tiny-ja-quantized-2026-02-27.tar.bz2` | Linux | ok | 0.77 | 205 | v2 layout, Japanese. Archive clip: "国が花とのために何ができるかを問うのではなく、あなたが国のために何ができるかを問うてください。" (a plausible reading of the same sentence; the 花と looks like a misrecognition, quality not judged) |

### Kokoro (kind `kokoro`)

| Asset | OS | Result | Run s | Peak MB | What was checked |
|---|---|---|---|---|---|
| `kokoro-en-v0_19.tar.bz2` | Linux | ok | 2.58 | 496 | English-only, fp32 `model.onnx`, `voices.bin`, espeak data dir, no lexicon. WAV 2.80 s |
| `kokoro-int8-multi-lang-v1_0.tar.bz2` | Linux | ok | 6.74 | 322 | Multi-language v1.0, int8 `model.int8.onnx`, three lexicons and three rule FSTs. WAV 2.90 s |
| `kokoro-multi-lang-v1_0.tar.bz2` | Linux | ok | 3.59 | 513 | Multi-language v1.0, fp32 `model.onnx`, lexicons and rule FSTs. WAV 2.89 s |
| `kokoro-multi-lang-v1_1.tar.bz2` | Linux | ok | 3.81 | 525 | Multi-language v1.1, fp32 `model.onnx`, lexicons and rule FSTs. WAV 2.56 s |

27 runs; nothing was over the 1 GB cap (largest archive 717 MB, `canary-180m-flash` fp32); 24 ok, 2 validator
FAILs that are not errors of the model (Korean, Thai: English clip, no clip in the archive), 1 real failure (haas-ja).

## 2. Per family: catalog and ways of loading

"Way of loading" is a distinct set of files and options handed to the program. Round 1 + this round, all on Linux.

| Family | In the catalog (`Match`) | Models run now (round 1 + this round) | Distinct ways of loading covered |
|---|---|---|---|
| ZipFormer | 39 matched, 37 offered (2 fp16 refused) | 12 of 39 (3 + 9) | 7: transducer with int8 build chosen from an archive having both (small-en); transducer all-int8 with epoch names (vi-30M, libriheavy); transducer all-int8 with plain names (small-ru); transducer mixed int8 and fp32 (x-asr punct); CTC `model.onnx` (ctc-small-zh, ctc-en); CTC `model.int8.onnx` (ctc-small-zh-int8); icefall layout in `exp/` and `data/lang_char/` (round 1). Not covered: a transducer with only fp32 files, and fp16 (refused on purpose) |
| NeMo | 57 matched, 56 offered | 15 of 57 (5 + 10 ok; haas-ja failed) | 5: CTC (`model.int8.onnx`; flat, hybrid-CTC archives, Citrinet, Conformer, GigaAM, Persian, Japanese), transducer all-int8 (Parakeet, FastConformer, German hybrid), transducer with int8 encoder and fp32 decoder and joiner (GigaAM v3 and v4), Canary int8, Canary fp32. Language and size cover en, de, ru, fa, ja and multilingual Parakeet v3 |
| Moonshine | 12 matched, 12 offered | 5 of 12 (2 + 3) | 2, unchanged (v1: four files; v2: merged decoder `.ort`); now also the base size for v1 and the zh and ja models for v2, so non-English output is shown |
| Kokoro | 7 matched, 7 offered | 7 of 7 (3 + 4) | 3 layouts, each in the builds the catalog has: English-only plain (int8 `kokoro-int8-en-v0_19`, fp32 `kokoro-en-v0_19`); multi-language with three lexicons and three rule FSTs (int8 and fp32, v1.0 and v1.1); Nabra Arabic, plain (int8). Every catalog asset has now run at least once |

## 3. What failed or could not be run

- **`sherpa-onnx-nemo-haas-ja-v1.0-int8.tar.bz2` does not run on runtime v1.13.8**, though round 1 offers it as runnable (it matches kind `nemo` and is under 1 GB). Error text of the program (exit 255, last lines):
  `offline-transducer-nemo-model.cc:InitJoiner:279 vocab_size: 3073 != output_size: 3078`
  Cause (from the archive's README, and checked by running the program by hand with and without `--model-type=nemo_transducer`, same error; `--model-type=transducer` gives `'vocab_size' does not exist in the metadata`): Haas-ja is a Parakeet-TDT model with a Kimi Delta Attention prediction network; the README says "sherpa-onnx reads `decoder_state_dim` and `is_tdt` from the encoder metadata, so versions that do not know these keys cannot load this model". The 5 extra outputs (3078 = 3073 + 5) are most likely the TDT durations, which v1.13.8 does not account for (my reading, not confirmed in the source). It needs a newer sherpa-onnx than v1.13.8 (which one: not checked). Suggestion for the coordinator: refuse it in `kind_nemo.go` with this reason.
- Korean and Thai ZipFormer: validator FAIL only because no clip of the right language exists in the archive and the check wants English words. They are loaded and run, but the transcripts of the English clip are in Hangul and Thai script and were not judged. To pass the check, run with `ONNX_VALIDATE_WAV` set to a clip in that language (none was available here).
- Nothing was refused or blocked by the network; no download failed. Listing the archive contents of about 30 other candidates by `curl | tar -tj` in parallel hit the 300 s curl limit, so those listings were dropped (I ran the models through the validator instead, which prints the layout it picked).

## 4. What was not verified

- Windows: nothing run there.
- Listening or reading quality: Kokoro WAVs are checked only for length and not being silent; transcripts of non-English clips were only seen to be non-empty (the Russian, Chinese and Japanese ones look right but nobody who reads them checked).
- Not run, by family: ZipFormer 27 of 39 (including the cantonese, multi-zh-hans, gigaspeech and zh-en ones, the other x-asr transducers, and the 1.2 GB `ctc-zh` which is over the cap); NeMo 42 of 57 not run successfully (41 never run, plus haas-ja) (the other fast-conformer, Parakeet redux/ultra/v2/unified-other, GigaAM v1 and v2, all plain fp32 builds except Canary, `canary` with other languages); Moonshine 7 of 12 (base ar/en-quantized/es/ja/uk/vi, tiny ko); round 1 listed the unrun ones as sharing layouts with the run ones, and that is still only an expectation for them.
- Options: no `language`, `target_language` or voice option was exercised this round; Canary was run only with the default language, Kokoro only with the default speaker, and `--kokoro-lang` is not exposed.
- Inputs: only the 16 kHz English clip and the archive's own `test_wavs`; no long audio, so `MaxSeconds` limits are untested. Peak memory is of one run, once; no repeat runs, so the seconds are single measurements (the container's CPU is shared).
- Whether the install step handles every other archive's layout (a link inside an archive, or both an int8 and a plain build of one role) was not tried beyond the archives above.
