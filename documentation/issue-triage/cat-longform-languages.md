# Issue triage: long-form / batch text and languages

Checked 2026-12-09 by reading `origin/main` / `epic/sfx` (Go app), the `v1.5.2` release and the extension repos with `gh`. Nothing was run, installed or posted. `#191` (audiobook half) is covered in `documentation/archive/core-rewrite/model-requests/191-piper-audiobook.md`.

| issue | verdict | effort | one line |
|---|---|---|---|
| #609 | add | M | `srt_tools` only parses SRT to JSON; it never speaks. |
| #599 | keep | M | No `[pause:500]` tag anywhere; only a few engines have a gap-between-chunks setting. |
| #507 | keep | L | No book-to-audio feature; three "audiobook" catalog cards point at repos that return 404. |
| #104 | close-fixed |  | Spanish Bark cloning tokenizer is selectable, released in v1.5.2. |
| #210 | fix | S | Italian tokenizer is in the Gradio tab only, missing from the React list. |
| #526 | fix | S | Kokoro extension does not declare its Japanese / Chinese dependencies. |

## #609 Batch SRT import

- `tts_webui_extension.srt_tools` (one day of commits, 2025-11-07): `main.py` writes one JSON of segments per file; its own text says TTS integration is deferred.
- Listed in the Go app's `core/internal/serverpy/extcatalog/catalogdata/extensions.external.json:47`; not in v1.5.2.
- Cheapest finish: for each segment call the speech route, save one audio file per SRT into a chosen folder. Same job runner as the long-text page proposed for #191 / #507; build it once.
- Draft reply: "The SRT Tools extension reads several SRT files but does not generate speech yet, so this is still open. The plan is to handle it together with long-text / audiobook generation. Until then, a script that sends each subtitle to the OpenAI-compatible speech API works."

## #599 Pauses of a given length

- No pause tag in the Go app (`git grep` for `[pause` / `[silence` in `core`, `frontend/src`), the OpenAI API extension or the Chatterbox extension (chunking only).
- Partial: audio.cpp pages have "Pause between segments" for IndexTTS2 (`frontend/src/audiocpp-ui/families/index_tts2.tsx:212`) and Plapre (`plapre.tsx:81`). These are fixed gaps, not tags.
- Model-agnostic way: split text at the tag, generate each part, join with silence. S if added inside the long-text runner, M on its own.
- Draft reply: "Not available yet. It fits best as a model-independent step (split at the tag, insert silence, join), which we would add with long-text generation. For now, generate the parts separately and join them in an audio editor."

## #507 Epub/PDF to audio, voice training, two narrators

- Ebook2Audiobook, EPub2TTS and Audiobook Generator are listed in `extensions.json` (also in v1.5.2, lines 859-900), but `github.com/rsxdalv/tts_webui_extension.{ebook2audiobook,epub2tts,audiobook_generator}` all return 404. Installing them cannot work. Hiding the three cards is an S fix worth doing regardless.
- Long documents: no epub/PDF import or chapter splitting. Single long texts are chunked by Chatterbox and many audio.cpp pages. External: [ebook2audiobook](https://github.com/DrewThomasson/ebook2audiobook) (Apache-2.0, pushed 2026-12-07), [audiobook-maker-pro](https://github.com/D3voz/audiobook-maker-pro) (uses TTS WebUI's API; no licence file detected).
- Training: only `xtts_ft_demo` (XTTS fine-tune). RVC training is #124 / #228.
- Two narrators: Dia and VibeVoice extensions speak dialogue; script writing is [podcastfy](https://github.com/souzatharsis/podcastfy)'s job and is not planned here.
- Keep this as the audiobook tracking issue (the #191 note points here).
- Draft reply: "Status: long text can be pasted into several engines and is split automatically; Dia and VibeVoice handle two-speaker scripts; XTTS fine-tuning is available as an extension. Epub/PDF import is not built yet, and this issue tracks it. For a ready tool today, see ebook2audiobook."

## #104 Spanish voice cloning

- `es_tokenizer.pth @ Lancer1408/bark-es-tokenizer` is in the Bark Voice Clone dropdown, in the React list of v1.5.2 (`react-ui/src/pages/text-to-speech/bark/bark_voice_generation.tsx:99`) and in the Bark extension's page. The Hugging Face repo answers (API 200). The clone was not run.
- Draft reply: "Spanish is supported now: in Bark Voice Clone choose the tokenizer `es_tokenizer.pth` before generating the voice. Chatterbox Multilingual can also clone and speak Spanish directly. Closing; reopen if it fails."

## #210 Italian voice cloning

- `it_tokenizer.pth @ gpwr/bark-it-tokenizer` is in the extension's Gradio dropdown (`tts_webui_extension.bark_voice_clone`, `main.py`), but not in the React list of v1.5.2 nor in the Bark extension's `ui-src/page.tsx`. Turkish and Japanese are missing there too.
- Fix: add the three entries to the page list.
- Related defect, same fix round: Generate never receives the chosen tokenizer; it is loaded only when the dropdown changes. After "Clear models", `get_semantic_tokens` silently reloads the English default while the dropdown still shows the other language.
- Draft reply (release users): "There is an Italian tokenizer now. In the Gradio Bark Voice Clone tab choose `it_tokenizer.pth` before generating the voice (it is not in the React list yet). Chatterbox Multilingual also speaks Italian with a cloned voice."

## #526 Chinese and Japanese tokenizers (Kokoro)

- The date and the "download unidic" reply match the Kokoro extension (commit 2025-06-09).
- Its `pyproject.toml` depends on `kokoro`, which pulls only `misaki[en]`. Japanese needs `misaki[ja]` (fugashi, unidic, pyopenjtalk, ...) plus `python -m unidic download`; Chinese needs `misaki[zh]`.
- The UniDic button is Gradio only (`main.py:330`); the Kokoro React page has no such step.
- audio.cpp Kokoro in the Go app speaks Mandarin without Python; Japanese voices are deliberately left out (`core/internal/platform/audiocpp/models.go:237-241`).
- Fix: declare `misaki[ja]` and `misaki[zh]`, and fetch the dictionary on first Japanese use (or add the step to the page). The "wrong result" for Chinese cannot be judged without a sample.
- Draft reply: "For Japanese, open Kokoro's 'Download UniDic Dictionary' section, run it and restart. For Chinese, could you share the input text, the voice, and what came out wrong? Chatterbox Multilingual is another option for both languages."
