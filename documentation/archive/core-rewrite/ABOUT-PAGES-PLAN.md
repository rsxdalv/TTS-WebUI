# About pages for the rest of the models: plan

2026-12-03. The format and code are in [ABOUT-LIBRARY.md](../../core-rewrite/ABOUT-LIBRARY.md). Done: `bark`, `chatterbox`, `kokoro`, `pocket-tts`,
and all of wave 1 (written, wired into `families.ts`). Left: wave 2.

## One fork per family

A fork gets one family id from the tables below. It:

1. Writes `frontend/public/about-library/<id>.json` and nothing else. `families.ts`, tests and code are wired once, at the end.
2. Researches from primary sources, read during the fork: the maker's repository, the model card, the paper, the maker's own pages.
   Starting points: `extensions.json`, `frontend/src/data/models.ts`, the family's entry in
   `core/internal/platform/audiocpp/models.generated.json`, and the extension's package if installed (which checkpoints we run).
3. Runs `npx vite-node scripts/check-about.mjs <id>` from `frontend/`. `FAIL` must be fixed; open each `LOOK` link another way or drop it.
4. Commits only its file: `git add <file>` then `git commit -m "About library: <Title>" -- <file>`. Retry if `index.lock` is held.
5. Reports in a few lines: the commit, what could not be verified, and anything wrong found in the app (reported, not fixed).

No board cards, no dev server, no screenshots, no project-wide tests, no sub-forks.

## What a page says

Follow the four existing files.

- `tagline`: one sentence, what it is.
- `summary`: 3 to 6 plain sentences: maker, size, how it works if that matters, languages, what it can and cannot do, license.
- `facts`: 4 to 6 chips: size, languages, a standout ability, license, "by <maker>".
- `links`, in this order: `demo`, `code`, `weights`, `library`, `paper`, `article`, `voices`. Only the maker's demo, or one labelled as
  whose it is. A `note` says what the reader finds there. No dead, mirrored or unofficial links passed off as official.
- `caution`: only when due: non-commercial or restricted weights, gated download, retired or archived project, consent terms, watermark.
- **License:** code and weights are often licensed differently: say both. Never copy the `license` of `extensions.json`: it says MIT
  for nearly every entry, whatever the model's weights are under.
- A claim that could not be checked is left out. Status claims carry a date ("As of December 2026"). No marketing words, no invented numbers.
- A family with several versions gets one page that names the versions and which of them this app runs.

## Wave 1: the models of the Python catalog (38)

`pkg` is without the `tts_webui_extension.` prefix. "Also" lists native groups that must show the same page.

| id | title | group | pkg | also |
|---|---|---|---|---|
| tortoise | Tortoise | tts | tortoise_tts | |
| maha | Maha TTS | tts | maha_tts | |
| mms | MMS | tts | mms | ONNX `mms` |
| vall-e-x | VALL-E X | tts | vall_e_x | |
| styletts2 | StyleTTS 2 | tts | styletts2 | |
| seamless-m4t | SeamlessM4T | tts | seamless_m4t | |
| f5 | F5-TTS | tts | f5_tts | |
| xtts | XTTS | tts | xtts_simple | `xtts-v2` |
| parler | Parler-TTS | tts | parler_tts | |
| cosyvoice | CosyVoice | tts | cosyvoice | `cosyvoice3` |
| mars5 | MARS5 | tts | mars5 | |
| dia | Dia | tts | dia | |
| gpt-sovits | GPT-SoVITS | tts | gpt_sovits | |
| openvoice | OpenVoice (V1 and V2) | tts | openvoice, openvoice_v2 | |
| piper | Piper | tts | piper_tts | |
| higgs-audio | Higgs Audio | tts | higgs_v2 | |
| vibevoice | VibeVoice | tts | vibevoice | |
| kitten | Kitten TTS | tts | kitten_tts, tts_webui_onnx.kitten_nano (full name) | `kitten-tts2` |
| index-tts | IndexTTS | tts | index_tts | `index-tts2` |
| voxcpm | VoxCPM | tts | vox_cpm | |
| fireredtts | FireRedTTS | tts | fireredtts2 | `fireredtts3` |
| megatts3 | MegaTTS 3 | tts | megatts3 | |
| musicgen | MusicGen | music | musicgen, audiocraft_mac | |
| magnet | MAGNeT | music | magnet | |
| stable-audio | Stable Audio | music | stable_audio | |
| ace-step | ACE-Step | music | ace_step | |
| riffusion | Riffusion | music | riffusion | |
| songbloom | SongBloom | music | songbloom | |
| rvc | RVC | conversion | rvc | |
| demucs | Demucs | conversion | demucs | |
| vocos | Vocos | conversion | vocos | |
| audio-separator | Audio Separator | conversion | audio_separator | |
| resemble-enhance | Resemble Enhance | conversion | resemble_enhance | |
| ap-bwe | AP-BWE | conversion | ap_bwe | |
| rnnoise | RNNoise | conversion | pyrnnoise | |
| whisper | Whisper | stt | whisper | |
| kimi-audio | Kimi Audio | conversational | kimi_audio | |
| mimo-audio | MiMo-Audio | conversational | mimo_audio | |

## Wave 2: speech models only the native platforms have (39)

`audio8`, `auk`, `breeze`, `confucius4`, `dots`, `dramabox`, `echo`, `firered-audio`, `fish-audio` (+ `fish-drama3`), `glm`,
`gradium-phonon`, `inflect-v2`, `irodori`, `kugelaudio`, `lfm-audio` (`lfm2-audio`, `lfm3-audio`), `m5`, `magpie`, `matcha` (ONNX),
`maya1`, `ming` (`ming3`, `ming3-audio`), `minimax-h3`, `miotts`, `moss-tts` (`moss-tts-local`, `moss-tts-nano`, `moss-tts-v15`,
`moss-ttsd`), `neutts`, `omnivoice`, `outetts`, `plapre`, `qwen3`, `sanotts`, `soprano`, `sopro`, `supertonic`, `tiny-voca`,
`vevo2`, `vieneu-v3-turbo`, `voxmel`, `voxtral`, `zipvoice`, `zonos` (`zonos2`, `zonos3`).

Not planned: the audio.cpp families that are not speech synthesis (ASR, VAD, diarization and so on), which appear only when somebody
adds them from the model search.

## At the end, one session

1. A `families.ts` row for every new file (`library: true`, the `pkg` variants from the table).
2. `Family.groups?: string[]` for the "also" and bracketed ids, and `aboutOfGroup` in `functions/merged.ts` looks there too. This way
   the menu's grouping does not change.
3. A read through all pages for one voice, then `npx vite-node scripts/check-about.mjs <all ids>`, `npm test`, `tsc`.
4. Update ABOUT-LIBRARY.md and delete this plan.

Until step 1, `about.test.ts` fails on files that have no family row yet. That is expected.

A visible effect: an entry with an About page opens a submenu (About, then the ways to run it) instead of opening directly. Once
every family has a page, that is nearly every entry.
