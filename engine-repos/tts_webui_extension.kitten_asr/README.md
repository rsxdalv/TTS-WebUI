# tts_webui_extension.kitten_asr

[Kitten-ASR](https://github.com/KittenML/KittenTTS) speech-to-text for
[TTS WebUI](https://github.com/rsxdalv/TTS-WebUI), run through KittenML's own `kittenml` package (PyTorch, CPU or CUDA).

The enhanced models return the words and how they were said: emotion, delivery, emphasis, pauses, non-verbal events
and the speaker's accent, as inline tags.

```
[Happy]Joyful, we (actually) won the grant. [laugh] I can ((hardly)) believe it.[/Happy] [Accent='american-english']
```

## Models

| Model | Size | Output | Licence of the weights |
|---|---|---|---|
| `KittenML/kitten-asr-small-enhanced` (default) | 782M, 1.56 GB | text and tags | Apache-2.0 (as tagged on Hugging Face) |
| `KittenML/kitten-asr-tiny` | 470M, 0.95 GB | text | none stated |
| `KittenML/kitten-asr-medium-enhanced` | 2.0B, 4.1 GB | text and tags | none stated |

The `kittenml` code is Apache-2.0; its README says the models are licensed separately. Tiny and Medium Enhanced state
no licence on their model cards: they are offered here as downloads from KittenML, nothing is redistributed. Check the
terms before you use them for anything but trying them out.

English works best; French, German, Spanish, Italian, Dutch, Polish, Portuguese and Russian also work. Languages in other
scripts are not usable yet (KittenML's own note). Models download from Hugging Face on first use (`data/models` is not used:
the Hugging Face cache is).

## Install

In TTS WebUI: Extensions, Kitten-ASR. Standalone:

```bash
pip install "git+https://github.com/rsxdalv/tts_webui_extension.kitten_asr@main"
```

`kittenml` pulls in PyTorch (a CPU build on Windows and macOS, the CUDA build on Linux). `transformers` is held below
version 5: `kittenml` 0.9.9 does not build its model on transformers 5.

## Use

```bash
python -m tts_webui_extension.kitten_asr.cli speech.wav --language English --json
```

```python
from tts_webui_extension.kitten_asr import api

r = api.transcribe_detailed("speech.wav", language="English")
r["text"]           # words only
r["enriched_text"]  # with tags
r["accent"], r["emotions"], r["delivery"], r["word_annotations"]
```

`context` is the reference transcript on the enhanced models (it conditions decoding) and free-form biasing text on Tiny.
`quantization="int8"` or `"int4"` (enhanced models) shrinks the download, not the memory: the weights are expanded to full
precision on load.

Gradio API names: `kitten_asr_transcribe` (the tab), `kitten_asr_transcribe_detailed` (hidden; one JSON dict, a refusal
comes back as `{"error": ...}`), `kitten_asr_unload`.

## Tests

```bash
pip install -e ".[test]"
pytest tests -q                                   # refusals only, no model
KITTEN_ASR_TEST_WAV=speech.wav pytest tests -q    # loads Small Enhanced (1.5 GB) and transcribes the clip
```

## ONNX build

[`rsxdalv/kitten-asr-small-enhanced-onnx`](https://huggingface.co/rsxdalv/kitten-asr-small-enhanced-onnx) is Small
Enhanced converted to the layout [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) runs for Qwen3-ASR (no Python, no
PyTorch). TTS WebUI's ONNX platform installs it from the Extensions page.

## Not verified

Windows and macOS (only Linux x64, CPU, was run), CUDA, the `microphone` input, the Kitten-ASR MLX and vLLM backends
(not exposed here).

## Licence

MIT for this extension. Kitten-ASR code: Apache-2.0. Model licences: see the table.
