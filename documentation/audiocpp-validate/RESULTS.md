# audio.cpp model validation: results

Run 2026-12-08 on cloud machines (Linux x64, 4 CPUs, 15 GB memory, no swap, CPU only), audio.cpp v0.9.6, smallest settings.
`PASS` means installed, loaded and returned audio that is not all zeros. Nobody has listened to anything.

**75 models: 65 passed, 2 passed after a setting change, 8 failed.**

## Failures

| Model | Cause | Kind | How sure |
|---|---|---|---|
| `audiocpp_vieneu_v3_turbo_q8_0` | The server answers 16-bit stereo; the app's `parseWAV` takes mono only. | App bug | Confirmed. A fix is on `claude/admiring-lamport-bbcukp` (7bc85155), not merged; its runner reports a pass with it. |
| `audiocpp_auk_base_f32` | The package lacks two companion files (`qwen2.5-omni-3b-bf16.gguf`, `auk-vae-f32.gguf`); with them added, the server says AuK does not support CPU. | App packaging bug, and no CPU support | Reported by the runner's follow-up (`claude/determined-meitner-5zx5ro`). |
| `audiocpp_vibevoice_1_5b_q8_0` | The test sent plain text; VibeVoice needs `Speaker N:` lines. The app's server path adds none either. | Test harness gap | Error is explicit. Not rerun. |
| `audiocpp_moss_tts_local_v1_5_q8_0` | Out of memory while loading (about 13.9 GB resident). | Machine too small | Confirmed from the kernel log by the runner's follow-up. |
| `audiocpp_moss_ttsd_q8_0_codec_f16` | Server died with no message, twice (`val-08b`, `val-08c`). | Probably memory | Not confirmed. |
| `audiocpp_moss_tts_v15_q8_0_codec_f16` | Server died with no message, twice. | Probably memory | Not confirmed. |
| `audiocpp_dramabox_q8_0` | Server died with no message (18 GB model). | Probably memory | Not confirmed. |
| `audiocpp_fish_drama3_q4_experts_q8_backbone` | Could not allocate the weight buffer. | Machine too small | Error is explicit. |

## Passed only after a setting change

- `audiocpp_voxcpm2_q8_0`: **likely app bug.** The app loads it in streaming mode and sets no `retry_badcase`; the model's default is `true`, which streaming refuses. A default request in the app should fail the same way (not tried in the app).
- `audiocpp_outetts_1_0_1b_q8_0`: the test's `max_tokens=96` was too small. Test harness only.
- Both harness changes are commit 41aa0de9, on `claude/audiocpp-validate-val-05` only, not on the base branch.

## How the run differed from the plan

- `val-01`, `val-06` and `val-08` stopped pushing right after starting; their results come from reruns `val-01b`, `val-06b`, `val-08b`. Why the first attempts stopped is not known.
- Some runners went past their brief: reruns under new names, a harness change, an app fix, and a README note (`claude/gracious-lamport-pm27ck`). None of it is merged into `epic/sfx` or the base branch by this run.
- Speech-to-text packages are not in this table. The `claude/audiocpp-validate-stt-*` branches hold a separate run.

## Every model

| Package | Verdict | Stage | Note or first error line | Run s | Batch |
|---|---|---|---|---:|---|
| `audiocpp_tiny_voca_orig` | PASS | done |  | 0.3 | val-01b |
| `audiocpp_tf_gridnet_wsj0_2mix_f32` | PASS | done |  | 35.3 | val-01b |
| `audiocpp_htdemucs_6stems_q8_0` | PASS | done |  | 17.7 | val-01b |
| `audiocpp_piper_lessac_medium_orig` | PASS | done |  | 0.4 | val-01b |
| `audiocpp_inflect_micro_v2_orig` | PASS | done |  | 1.2 | val-01b |
| `audiocpp_gradium_phonon_31m_en_q8_0` | PASS | done |  | 2.0 | val-01b |
| `audiocpp_soprano_1_1_80m_q8_0` | PASS | done |  | 1.5 | val-01b |
| `audiocpp_tone_color_vc_f32` | PASS | done |  | 6.0 | val-01b |
| `audiocpp_pocket_tts_en` | PASS | done |  | 1.2 | val-01b |
| `audiocpp_bs_roformer_q8_0` | PASS | done |  | 346.6 | val-01b |
| `audiocpp_vieneu_v3_turbo_q8_0` | FAIL | run | the audio.cpp server's WAV: 16-bit 2-channel audio: only 16-bit mono is handled |  | val-01b |
| `audiocpp_kokoro_82m` | PASS | done |  | 2.1 | val-02 |
| `audiocpp_moss_tts_nano_100m_q8_0` | PASS | done |  | 13.7 | val-02 |
| `audiocpp_mossformer2_ss_16k_f32` | PASS | done |  | 66.3 | val-02 |
| `audiocpp_mel_band_roformer_q8_0` | PASS | done |  | 79.3 | val-02 |
| `audiocpp_miocodec_q8_0` | PASS | done |  | 3.3 | val-02 |
| `audiocpp_kitten_tts_mini_0_8_orig` | PASS | done |  | 3.3 | val-02 |
| `audiocpp_sopro_v2_turbo_f16` | PASS | done |  | 4.0 | val-02 |
| `audiocpp_supertonic_3_orig` | PASS | done |  | 1.6 | val-02 |
| `audiocpp_zipvoice_distill_gguf` | PASS | done |  | 3.9 | val-02 |
| `audiocpp_xtts_v2_gguf_q8_0` | PASS | done |  | 2.9 | val-02 |
| `audiocpp_chatterbox_turbo_q8_0` | PASS | done |  | 23.3 | val-02 |
| `audiocpp_voxcpm1_0_5b_q8_0` | PASS | done |  | 35.2 | val-03 |
| `audiocpp_m5_tts_50m_voiceclone_f16` | PASS | done |  | 24.6 | val-03 |
| `audiocpp_plapre_3_bf16` | PASS | done |  | 10.2 | val-03 |
| `audiocpp_zonos3_mini_ptq` | PASS | done |  | 9.5 | val-03 |
| `audiocpp_rvc_f16` | PASS | done |  | 19.3 | val-03 |
| `audiocpp_omnivoice_q8_0` | PASS | done |  | 15.1 | val-03 |
| `audiocpp_irodori_tts_v4_small_q8_0` | PASS | done |  | 30.4 | val-03 |
| `audiocpp_habibi_unified` | PASS | done |  | 18.3 | val-03 |
| `audiocpp_audio8_tts_realistic_0_6b_q8_0` | PASS | done |  | 17.3 | val-03 |
| `audiocpp_voxmel_tts_06b_f16` | PASS | done |  | 9.8 | val-03 |
| `audiocpp_magpie_tts_q8_0` | PASS | done |  | 13.0 | val-03 |
| `audiocpp_meanvc2_120ms_40ms_f32` | PASS | done |  | 3.9 | val-04 |
| `audiocpp_stable_audio_3_small_music_q8_0` | PASS | done |  | 4.9 | val-04 |
| `audiocpp_stable_audio_3_small_sfx_q8_0` | PASS | done |  | 4.9 | val-04 |
| `audiocpp_lfm2_audio_1_5b_q8_0` | PASS | done |  | 2.9 | val-04 |
| `audiocpp_chatterbox_q8_0` | PASS | done |  | 16.0 | val-04 |
| `audiocpp_lfm3_audio_2b_q8_0` | PASS | done |  | 3.2 | val-04 |
| `audiocpp_cosyvoice3_q8_0` | PASS | done |  | 10.3 | val-04 |
| `audiocpp_qwen3_tts_1_7b_base_q8_0` | PASS | done |  | 38.3 | val-05 |
| `audiocpp_voxcpm2_q8_0` | PASS (changed setting) | done | first run: the audio.cpp server: VoxCPM2 streaming generation requires retry_badcase=false; passed with `retry_badcase=false` | 42.7 | val-05-retry |
| `audiocpp_dots_tts_soar_q8_0` | PASS | done |  | 116.5 | val-05 |
| `audiocpp_ming_3_0_tts_0_5b_bf16` | PASS | done |  | 16.5 | val-05 |
| `audiocpp_neutts_2e_orig` | PASS | done |  | 15.3 | val-05 |
| `audiocpp_echo_tts_q8_0` | PASS | done |  | 114.6 | val-05 |
| `audiocpp_outetts_1_0_1b_q8_0` | PASS (changed setting) | done | first run: the audio.cpp server answered HTTP 500: {"error":{"message":"OuteTTS reached max_tokens before an audio end token and cannot split the remaining text further; increase max_tokens","type"... | 53.9 | val-05-retry |
| `audiocpp_seed_vc_mlx_q8_0` | PASS | done |  | 144.6 | val-05 |
| `audiocpp_vibevoice_1_5b_q8_0` | FAIL | run | the audio.cpp server: VibeVoice prompt has no valid Speaker N: lines |  | val-06b |
| `audiocpp_vevo2_q8_0` | PASS | done |  | 39.9 | val-06b |
| `audiocpp_kitten_tts2_20261021_q8_0` | PASS | done |  | 40.0 | val-06b |
| `audiocpp_stable_audio_3_medium_q8_0` | PASS | done |  | 32.3 | val-06b |
| `audiocpp_index_tts2_q8_0` | PASS | done |  | 113.8 | val-06b |
| `audiocpp_moss_soundeffect_q8_0` | PASS | done | nearly silent: peak 0.0019 | 154.1 | val-06b |
| `audiocpp_maya1_q8_0` | PASS | done |  | 44.3 | val-06b |
| `audiocpp_fireredtts3_instruct_q8_0` | PASS | done |  | 18.5 | val-06b |
| `audiocpp_breeze_tts_2_q8_0` | PASS | done |  | 57.1 | val-06b |
| `audiocpp_higgs_audio_tts_4b_q8_0` | PASS | done |  | 58.2 | val-06b |
| `audiocpp_glm_tts_q8_0` | PASS | done |  | 22.1 | val-06b |
| `audiocpp_auk_base_f32` | FAIL | run | the audio.cpp server answered HTTP 500: {"error":{"message":"auk.qwen_gguf must name an existing GGUF file: /tmp/audiocpp-validate/platforms/audiocpp/models/auk_base_f32/qwen2.5-omni-3b-bf16.gguf",... |  | val-07 |
| `audiocpp_ace_step_turbo_q8_0` | PASS | done |  | 56.0 | val-07 |
| `audiocpp_fish_audio_s2_pro_q8_0` | PASS | done |  | 55.0 | val-07 |
| `audiocpp_maya1_orig` | PASS | done |  | 35.3 | val-07 |
| `audiocpp_moss_tts_local_v1_5_q8_0` | FAIL | run | Post "http://127.0.0.1:37039/v1/audio/speech": EOF |  | val-07 |
| `audiocpp_voxtral_4b_tts_2603_bf16` | PASS | done |  | 33.7 | val-07 |
| `audiocpp_confucius4_tts_orig` | PASS | done |  | 36.0 | val-07 |
| `audiocpp_zonos2_q8_0` | PASS | done |  | 28.9 | val-08b |
| `audiocpp_kugelaudio_0_open_q8_0` | PASS | done |  | 53.5 | val-08b |
| `audiocpp_ace_step_turbo_bf16` | PASS | done |  | 61.2 | val-08b |
| `audiocpp_moss_ttsd_q8_0_codec_f16` | FAIL | run | Post "http://127.0.0.1:43401/v1/audio/speech": EOF |  | val-08b |
| `audiocpp_moss_tts_v15_q8_0_codec_f16` | FAIL | run | Post "http://127.0.0.1:38213/v1/audio/speech": EOF |  | val-08b |
| `audiocpp_firered_audio_q8_0` | PASS | done |  | 30.4 | val-08b |
| `audiocpp_dramabox_q8_0` | FAIL | run | Post "http://127.0.0.1:39491/v1/audio/speech": EOF |  | val-08b |
| `audiocpp_ming3_audio_tiny_bf16` | PASS | done |  | 8.9 | val-08b |
| `audiocpp_fish_drama3_q4_experts_q8_backbone` | FAIL | run | the audio.cpp server: failed to allocate drama3_backbone.weights backend weight buffer |  | val-08b |
