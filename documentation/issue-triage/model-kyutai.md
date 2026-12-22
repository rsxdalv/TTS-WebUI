# Issue triage: Kyutai TTS

Checked 2026-12-09 against `origin/main`, release v1.5.2, the Hugging Face API and audio.cpp v0.9.8. Nothing downloaded or run. Builds on [541-kyutai-tts.md](../archive/core-rewrite/model-requests/541-kyutai-tts.md), whose main facts still hold.

| issue | verdict | effort | one line |
|---|---|---|---|
| [#541](https://github.com/rsxdalv/TTS-WebUI/issues/541) | close-wontdo | (M if added) | The named 1.6B model cannot clone from audio; Kyutai's Pocket TTS can, and is on `origin/main` but not released. |

## #541: Kyutai TTS 1.6B (long-form, voice cloning)

- **Not served.** No DSM TTS in `extensions.json` or `extensions.external.json`, none in audio.cpp [v0.9.8](https://github.com/0xShug0/audio.cpp/releases/tag/v0.9.8) (2026-12-08, one release newer than the earlier note), no extension repo under rsxdalv.
- **No cloning from a clip.** The [model card](https://huggingface.co/kyutai/tts-1.6b-en_fr) restricts voices to pre-computed embeddings.
- **Model:** CC-BY-4.0, ungated, English and French, 3.68 GB + 0.38 GB tokenizer. A 0.75B English model is 1.56 GB + 0.38 GB. VRAM not confirmed.
- **Upstream:** [delayed-streams-modeling](https://github.com/kyutai-labs/delayed-streams-modeling) is not archived, last push 2026-01-26. [pocket-tts](https://github.com/kyutai-labs/pocket-tts) was pushed 2026-12-06.
- **Cost to add:** a new Python extension on `moshi` 0.2.13, which needs `torch<2.10` while the app's tests pin 2.11, so it needs its own torch in its own venv.
- **Covered instead:** `audiocpp_pocket_tts_en` (`extensions.json:789`, English, about 146 MB, takes a reference clip). v1.5.2 has no Kyutai or Pocket entry. Cloned voice quality has not been judged by ear.
- **Difference from the earlier note:** it suggested keeping the extension as a low-priority request. This triage recommends closing: no cloning, two languages, a separate torch, and nobody else has asked in the thread.

### Draft reply

> Kyutai's 1.6B TTS isn't planned for now. Kyutai did not release voice cloning from audio for it, only pre-computed voices. Their newer Pocket TTS does clone from a short clip and runs through the audio.cpp engine: Extensions > "Pocket TTS (English, audio.cpp)", then pick a reference clip on the audio.cpp page. It is on the main branch and not yet in a tagged release. Closing; please reopen if you need the 1.6B English/French model specifically.
