# dia

## Wiring
- Engine commit 41b4303, one file: `tts_webui_extension/dia/main.py`.
- `tts` (plain function, `**kwargs`, not a generator); `tts_decorated` wraps it with outer, seed, metadata, wav,
  `model_type("dia")`, filename, date, log, inner, timer. No private decorators.
- UI: one `dictionarize(fn=tts_decorated)`, `api_name="dia"`. No `openai_api_adapter.py`, no other dictionarize'd
  function, no other caller found in the cloned engines or host code; nothing reads result keys after the call.
- Model name "dia" equals the package name.

## Stubbed result
`dia.model.Dia` and `sf.write` faked; the engine's `get_dia` and `tts` run. Two calls: UI defaults, audio prompt.
- A: import yes, callable yes.
- B_legacy: callable yes, matches A yes.
- B_plain: callable yes, matches A except the `outputs` position in the metadata JSON.
- B_patch: same as B_plain (PR 815 as is).
- B_fixed: callable yes, matches A yes (strict).
- Not covered: empty-text error path, "no tokens" silence path, random seed (-1).

## Real result
- Install: ok with `uv pip install --no-sources`, CPU torch 2.16.0+cpu / torchaudio 2.11.1+cpu, nari-tts 0.1.1
  (28255a9), Python 3.11. Without `--no-sources`, uv follows nari-tts's `tool.uv.sources` to the cu126 index and
  refuses a `+cpu` torch. `gradio_iconbutton` (host requirement) is needed to import.
- Import and tab build: ok under A, B_patch and B_fixed.
- Callable / match: not run. The checkpoint `model.safetensors` of nari-labs/Dia-1.6B is 6,444,682,848 bytes
  (limit ~4 GB); the shared disk had 13 GB free and about 8 GB RAM was available, with no swap. No GPU requirement
  as such: the engine has a CPU branch. The offline runs stop at `from_pretrained`; no results file is kept.
- The installed `Dia.from_pretrained` and `Dia.generate` accept the arguments the engine passes (signatures
  inspected, not executed with weights).

## Broken under A
- Audio prompt on a fresh install: the library's `load_audio` calls `torchaudio.load`, which with torchaudio 2.11.1
  raises `ImportError: TorchCodec is required`; neither the engine nor nari-tts declares `torchcodec`. Reproduced for
  `torchaudio.load` only. By the code, a generation with an audio prompt then fails as "Inference failed"
  (main.py:216-222).
From reading the code (main.py of commit 41b4303), not reproduced:
- `get_dia` (lines 48-80) ignores its `model_name` and hardcodes "nari-labs/Dia-1.6B" (line 73).
- The model is loaded (line 97) before the empty-text check (line 99).
- "No output" saves one sample of silence as a generation (lines 103, 214).

## Breaks only under B
- Metadata key order (`outputs` after `_source`) without the proposed host fix. Nothing else found.

## Patch
`documentation/core-rewrite/engine-patches/dia-0001-generation-effects.patch`: removes the ten decorators, their
imports, `functools` and `tts_decorated`; passes `tts` to `dictionarize`. No model name or other data needed.
Strict parity needs the key-order part of `pr815-proposed-fixes.patch`.

## Cutover notes
- Effort trivial, risk low.
- Release order: the patched engine on a host without B fails after generating, `KeyError: 'metadata'` in
  `unmap_outputs` (run against main's host, stubbed). The catalog installs the engine from `@main`, so merge the
  engine patch only once users' hosts have B, or pin the engine version.
