# audio.cpp model validation: orchestrator handoff

You coordinate the validation of every installable audio.cpp model on cloud machines. You do not run models on this computer: Rob does not want that.

## What Rob asked for

Cloud runners on Haiku, each taking one or more models; minimum generation lengths and settings (CPU only, no quality judgement); every output kept and pushed to a
temporary branch whose name is decided ahead, so you can watch it from here.

## State (2026-12-08)

- Harness: `tests/audiocpp-validate/` (`README.md` is the runner's whole instruction, `run.sh`, and `core/internal/platform/audiocpp/validate_test.go`). The runners
  pull branch `claude/audiocpp-validate-base`, which is on GitHub. This folder's `epic/sfx` has the same code merged, not pushed.
- Passed so far: `pocket_tts_small`, `sanotts` (batch `pilot-3`), `htdemucs`, `miotts` (batch `pilot-4`). `pilot-1`/`pilot-2` failed on the machine's old glibc, since fixed in `run.sh`.
- Cloud machine: 4 CPUs, 15 GB memory without swap, 60 GB free disk; Hugging Face reachable. A pilot of two small models took about 2 minutes; MioTTS (2.4 GB) 34 s to install, 7 s to run.
- Excluded: `minimax_h3` (31 GB).

## Starting the runners

Start **all batches in your first turn**: a turn begun by a notification cannot start sessions. For each batch call `start_session` with `target: "cloud"`,
`initiation: "user_asked"`, `context: "fresh"`, a title like "Validate audio.cpp: val-01". The app creates cloud sessions only while your chat is on screen; otherwise
they appear as cards for Rob to click, so say that in one line. The app cannot set a cloud session's model, so the brief hands the work to a Haiku subagent:

> Delegate this whole task to ONE subagent with `model: "haiku"` (Agent tool, general-purpose), wait for it and reply with its report. Do not do the work yourself. Give it:
> "Run one model validation in this repository. Batch name `<batch>`, packages `<packages>`. 1) `git fetch origin claude/audiocpp-validate-base && git checkout claude/audiocpp-validate-base`
> 2) Read `tests/audiocpp-validate/README.md` and follow 'For the session that runs it' exactly: run `bash tests/audiocpp-validate/run.sh <batch> <packages> > /tmp/validate.out 2>&1` in the background and WAIT
> until it ends by itself (it can take hours); never stop it early and never commit or push yourself. It pushes to `claude/audiocpp-validate-<batch>`. Do not edit code or the script, open no pull
> request, do not retry a failed model. Reply with `validation-results/<batch>/summary.txt` and each FAIL's `error`."

The `pilot-1` Haiku runner stopped the script early and committed by itself, against its brief. Check each branch's commits are all `validate(<batch>): ...`.

## Batches

| Batch | Models | Download | Packages (comma separated, as `run.sh` takes them) |
|---|---:|---:|---|
| `val-01` | 11 | 1 GB | `audiocpp_tiny_voca_orig,audiocpp_tf_gridnet_wsj0_2mix_f32,audiocpp_htdemucs_6stems_q8_0,audiocpp_piper_lessac_medium_orig,audiocpp_inflect_micro_v2_orig,audiocpp_gradium_phonon_31m_en_q8_0,audiocpp_soprano_1_1_80m_q8_0,audiocpp_tone_color_vc_f32,audiocpp_pocket_tts_en,audiocpp_bs_roformer_q8_0,audiocpp_vieneu_v3_turbo_q8_0` |
| `val-02` | 11 | 4 GB | `audiocpp_kokoro_82m,audiocpp_moss_tts_nano_100m_q8_0,audiocpp_mossformer2_ss_16k_f32,audiocpp_mel_band_roformer_q8_0,audiocpp_miocodec_q8_0,audiocpp_kitten_tts_mini_0_8_orig,audiocpp_sopro_v2_turbo_f16,audiocpp_supertonic_3_orig,audiocpp_zipvoice_distill_gguf,audiocpp_xtts_v2_gguf_q8_0,audiocpp_chatterbox_turbo_q8_0` |
| `val-03` | 11 | 13 GB | `audiocpp_voxcpm1_0_5b_q8_0,audiocpp_m5_tts_50m_voiceclone_f16,audiocpp_plapre_3_bf16,audiocpp_zonos3_mini_ptq,audiocpp_rvc_f16,audiocpp_omnivoice_q8_0,audiocpp_irodori_tts_v4_small_q8_0,audiocpp_habibi_unified,audiocpp_audio8_tts_realistic_0_6b_q8_0,audiocpp_voxmel_tts_06b_f16,audiocpp_magpie_tts_q8_0` |
| `val-04` | 7 | 12 GB | `audiocpp_meanvc2_120ms_40ms_f32,audiocpp_stable_audio_3_small_music_q8_0,audiocpp_stable_audio_3_small_sfx_q8_0,audiocpp_lfm2_audio_1_5b_q8_0,audiocpp_chatterbox_q8_0,audiocpp_lfm3_audio_2b_q8_0,audiocpp_cosyvoice3_q8_0` |
| `val-05` | 8 | 22 GB | `audiocpp_qwen3_tts_1_7b_base_q8_0,audiocpp_voxcpm2_q8_0,audiocpp_dots_tts_soar_q8_0,audiocpp_ming_3_0_tts_0_5b_bf16,audiocpp_neutts_2e_orig,audiocpp_echo_tts_q8_0,audiocpp_outetts_1_0_1b_q8_0,audiocpp_seed_vc_mlx_q8_0` |
| `val-06` | 11 | 41 GB | `audiocpp_vibevoice_1_5b_q8_0,audiocpp_vevo2_q8_0,audiocpp_kitten_tts2_20261021_q8_0,audiocpp_stable_audio_3_medium_q8_0,audiocpp_index_tts2_q8_0,audiocpp_moss_soundeffect_q8_0,audiocpp_maya1_q8_0,audiocpp_fireredtts3_instruct_q8_0,audiocpp_breeze_tts_2_q8_0,audiocpp_higgs_audio_tts_4b_q8_0,audiocpp_glm_tts_q8_0` |
| `val-07` | 7 | 46 GB | `audiocpp_auk_base_f32,audiocpp_ace_step_turbo_q8_0,audiocpp_fish_audio_s2_pro_q8_0,audiocpp_maya1_orig,audiocpp_moss_tts_local_v1_5_q8_0,audiocpp_voxtral_4b_tts_2603_bf16,audiocpp_confucius4_tts_orig` |
| `val-08` | 9 | 123 GB | `audiocpp_zonos2_q8_0,audiocpp_kugelaudio_0_open_q8_0,audiocpp_ace_step_turbo_bf16,audiocpp_moss_ttsd_q8_0_codec_f16,audiocpp_moss_tts_v15_q8_0_codec_f16,audiocpp_firered_audio_q8_0,audiocpp_dramabox_q8_0,audiocpp_ming3_audio_tiny_bf16,audiocpp_fish_drama3_q4_experts_q8_backbone` |

The last batch holds models that may not fit in 15 GB of memory; a failure there is a fact about the machine until the server log says otherwise.

## Not in these batches: speech to text

After the batches were written, speech-to-text work on `epic/sfx` added 34 transcription packages (114 installable now). The batches, the harness (`validate_test.go` makes
speech or processes audio, it does not transcribe) and `claude/audiocpp-validate-base` all predate them. Run the eight batches first. Covering transcription needs a transcribe path in
the harness and the newer code on the runners' branch; that branch is public and `epic/sfx` holds unpushed work of several sessions, so ask Rob before pushing any of it.

## Watching and recording

- No notice arrives when a cloud session ends. Run one background command that fetches the branches every minute or so and exits when every `summary.txt` ends in `DONE` or `FAILED:`.
  A result is read with `git show FETCH_HEAD:validation-results/<batch>/<package>/result.json` (and `server.log` beside it).
- Keep `documentation/audiocpp-validate/RESULTS.md`: one row per model (verdict, stage, first line of the error, seconds to run, batch). Commit it on `epic/sfx`; do not push `epic/sfx` without asking.
- `PASS` means installed, loaded and returned audio that is not silent. Nobody has listened to anything; do not claim more.
- A failure caused by the harness (a wrong minimum setting, a missing input): fix it on `claude/audiocpp-validate-base` in a separate git worktree (other sessions share this checkout), never force-push,
  and rerun under a new batch name (`val-01r`); a used batch name is refused.
- A failure caused by the app or the model: list it with its cause and ask Rob before changing platform code.
