# kyutai_tts

## Wiring
- Commit 6a062a2. `tts_decorated` (main.py) carries 10 decorators: extension_outer, apply_torch_seed, save_metadata, save_wav, add_model_type("kyutai_tts"), add_base_filename, add_date, log_generation, extension_inner, log_function_time. No private ones. Its body adds `progress=gr.Progress()` and calls the plain `tts`.
- UI path: `dictionarize`, api_name `kyutai_tts_generate` (host Go routes and the React page use it). One generate path (dialogue and both models are options of it). Not a generator.
- openai_api_adapter.py calls the plain `tts`, so API requests are not saved and not seeded today.
- Model name equals the package name. Nothing reads result keys after the call except the UI outputs (audio_out, metadata, folder_root). No other audio-returning dictionarize'd function. No other repo or host Python imports it.

## Stubbed result
The fake is the moshi TTSModel; the engine's tts, synthesize and _generate_part run. Calls: 1.6B, dialogue, 0.75B, progress reports, API adapter. All import and are callable in every variant.
- B_legacy: matches A strictly.
- B_plain, B_patch: only difference is the position of `"outputs": null` in the metadata JSON (known PR 815 problem 3).
- B_fixed: matches A strictly.
- Patched engine on the old host (main before B): every page generation fails with `KeyError: 'metadata'` and writes nothing.

## Real result

CPU, real `kyutai/tts-0.75b-en-public`, one sentence, seed 1, UI and API adapter. A repeats itself; B_patch differs only
in the `outputs` position; B_fixed matches A strictly. The 1.6B default model was not run. An engine venv also needs the
host's `gradio-iconbutton`.

## Broken under A
- openai_api_adapter.py:19-28: API generations bypass seed, wav, metadata and history (may be intended).
- openai_api_adapter.py:28: request extras are splatted into `tts(**kwargs)`; unknown names are silently ignored, `text` or `voice` among them would raise TypeError (from reading the code, not run).

## Breaks only under B
Nothing beyond the key position above (fixed by pr815-proposed-fixes.patch).

## Patch
`kyutai_tts-0001-generation-effects.patch`: removes the 10 decorators and their imports; the wrapper stays, renamed `tts_with_progress`, because without it the page loses its progress bar. No model name or other override needed. Needs PR 815 in the host; strict parity also needs the proposed key-order fix.

## Cutover notes
- Effort and risk: small, low.
- The engine installs from `@main`: merge the patch only once the hosts in use have system B (see the KeyError above).
- Owner decision: should OpenAI API generations be saved to history? Unchanged by the patch.
- Not verified: browser UI, the live API server, GPU, the Gradio shim host.
