# audio.cpp model validation: final report

Cloud runs of 2026-12-08 (Linux x64, 4 CPUs, 15 GB memory, no swap, CPU only), audio.cpp v0.9.6, smallest settings.

## Result

**114 installable models: 105 passed, 7 failed, 2 not run.**

| | Models |
|---|---:|
| Passed as first run (or on a plain rerun) | 97 |
| Passed after a fix or a setting change | 4 |
| Passed, but the answer is doubtful | 4 |
| Failed | 7 |
| Not run (`minimax_h3`, 31 GB; `nemotron_transcribe`, 21 GB) | 2 |

For speech and audio models a pass means: installed, loaded, returned audio that is not all zeros. For speech-to-text: it returned words from one short English clip.
Nobody has listened to anything, and neither quality nor speed was judged.

## UI

**Every installable model has its own studio page** at `/audiocpp-ui/<family>` (114 models, 110 families, none missing).
What that does not mean:

- The studios were checked in a browser against faked server answers only. These runs called the app's Go code, not the pages, so no studio has been used with a real model.
- Speech-to-text transcripts stay in the browser; they are not saved to History. Limits are in `documentation/audiocpp-studios/stt.md`.
- A run is cut off at 10 minutes (LAB-175).
- One runner's note says there is no speech-to-text screen. That is wrong: its branch did not carry the pages.

## Changed because of this run (commit af8ec1f4)

- VieNeu v3 Turbo: stereo answers are mixed down to mono (runner's fix).
- VibeVoice: plain text is refused with an explanation before the 3 GB model loads (runner's fix).
- VoxCPM2: `retry_badcase` is turned off when streaming (new here).
- Test harness: VibeVoice gets a `Speaker 1:` line, OuteTTS no `max_tokens`. README says what a memory kill looks like.

The audio.cpp Go tests pass. None of the changed code has been run against a real model from `epic/sfx`.

## Open

- **Too big for the 15 GB machine:** MOSS-TTS local, MOSS-TTSD, MOSS-TTS v1.5, DramaBox and Fish Drama3 failed for size; `minimax_h3` and `nemotron_transcribe` were not run for the same reason. Nothing to fix in the app.
- **AuK:** its package lacks two companion files (about 7.7 GB more) and it has no CPU support: add the files or stop offering it.
- **MOSS SoundEffect:** nearly silent at 2 steps; not listened to.
- **VibeASR and SAMSONE** belong to the speech-to-text work (`documentation/audiocpp-studios/stt.md`, LAB-190).

## How the run went

- 75 speech and audio models in `val-01` to `val-08`, 4 earlier pilot models, 33 speech-to-text models in `stt-01` to `stt-04`.
- Several first attempts stopped after starting (`val-01`, `val-06`, `val-08`, `stt-03`, `stt-04`) and were rerun as `...b`. Why they stopped is not known.
- Several runners went past their brief (reruns, code changes, notes on side branches).
- Every output file and branch is kept locally: `documentation/audiocpp-validate/outputs/` (not committed) and git refs under `refs/archive/audiocpp/`.

## Every model

| Package | Task | Verdict | Note | Run s | Batch |
|---|---|---|---|---:|---|
| `audiocpp_audio_flamingo_next_q4_k` | asr | PASS |  | 63.6 | stt-04b |
| `audiocpp_canary_180m_flash_f32` | asr | PASS |  | 1.5 | stt-01 |
| `audiocpp_citrinet_asr_q8_0` | asr | PASS |  | 0.3 | stt-01 |
| `audiocpp_cohere_transcribe_bf16` | asr | PASS |  | 6.6 | stt-04b |
| `audiocpp_confucius4_r2t2_q8_0` | asr | PASS |  | 7.2 | stt-03b |
| `audiocpp_crisperwhisper_2_large_q8_0` | asr | PASS |  | 41.9 | stt-02 |
| `audiocpp_fun_asr_nano_2512_q8_0` | asr | PASS |  | 5.2 | stt-02 |
| `audiocpp_gigaam_v3_ctc_f16` | asr | PASS, doubtful | Russian model given an English clip; accuracy untested | 1.0 | stt-01 |
| `audiocpp_granite5asr_q8_0` | asr | PASS |  | 1.1 | stt-01 |
| `audiocpp_granite_speech5_2b_q8_0` | asr | PASS |  | 10.5 | stt-03b |
| `audiocpp_haas_ja_v1_q8_0` | asr | PASS, doubtful | Japanese model given an English clip; accuracy untested | 3.9 | stt-02 |
| `audiocpp_higgs_audio_stt_q8_0` | asr | PASS |  | 10.5 | stt-03b |
| `audiocpp_hviske_asr_q8_0` | asr | PASS |  | 6.4 | stt-03b |
| `audiocpp_hviske_asr_v6_bf16` | asr | PASS |  | 7.0 | stt-03b |
| `audiocpp_index_echo_s2tt_2b_orig` | asr | PASS |  | 23.8 | stt-04b |
| `audiocpp_kroko_asr_community_q8_0` | asr | PASS |  | 0.6 | stt-01 |
| `audiocpp_moonshine_streaming_tiny_q8_0` | asr | PASS |  | 0.4 | stt-01 |
| `audiocpp_moss_transcribe_diarize_bf16` | asr | PASS |  | 26.5 | stt-02 |
| `audiocpp_nemotron_asr_q8_0` | asr | PASS |  | 2.3 | stt-02 |
| `audiocpp_nemotron_transcribe_iq4_nl` | asr | not run | too large for the machine |  |  |
| `audiocpp_niagara_19m_f32` | asr | PASS |  | 0.7 | stt-01 |
| `audiocpp_owsm_ctc_v4_1b_f32` | asr | PASS |  | 18.0 | stt-03b |
| `audiocpp_owsm_v4_base_102m_f32` | asr | PASS |  | 2.9 | stt-01 |
| `audiocpp_parakeet_tdt_q8_0` | asr | PASS |  | 4.1 | stt-02 |
| `audiocpp_phonon2_asr_q8_0` | asr | PASS |  | 6.0 | stt-02 |
| `audiocpp_qwen3_asr_1_7b_q8_0` | asr | PASS |  | 8.6 | stt-03b |
| `audiocpp_samsone_99m_bf16` | asr | PASS, doubtful | described the clip instead of transcribing it | 1.6 | stt-01 |
| `audiocpp_sensevoice_small_q8` | asr | PASS |  | 0.7 | stt-01 |
| `audiocpp_underdog_bark3_standard_f16` | asr | PASS |  | 5.5 | stt-02 |
| `audiocpp_vibeasr_bitnet_i2_s` | asr | FAIL | published GGUF uses a tensor type audio.cpp cannot read |  | stt-02 |
| `audiocpp_vibevoice_asr_q8_0` | asr | PASS |  | 46.6 | stt-04b |
| `audiocpp_vibevoice_asr_streaming_7b_q8_0` | asr | PASS |  | 38.9 | stt-04b |
| `audiocpp_voxtral_realtime_q8_0` | asr | PASS |  | 30.2 | stt-04b |
| `audiocpp_whistle_asr_f32` | asr | PASS |  | 1.3 | stt-01 |
| `audiocpp_ace_step_turbo_bf16` | music | PASS |  | 61.2 | val-08b |
| `audiocpp_ace_step_turbo_q8_0` | music | PASS |  | 56.0 | val-07 |
| `audiocpp_stable_audio_3_medium_q8_0` | music | PASS |  | 32.3 | val-06b |
| `audiocpp_stable_audio_3_small_music_q8_0` | music | PASS |  | 4.9 | val-04 |
| `audiocpp_bs_roformer_q8_0` | sep | PASS |  | 346.6 | val-01b |
| `audiocpp_htdemucs_6stems_q8_0` | sep | PASS |  | 17.7 | val-01b |
| `audiocpp_htdemucs_q8_0` | sep | PASS |  | 13.2 | pilot-4 |
| `audiocpp_mel_band_roformer_q8_0` | sep | PASS |  | 79.3 | val-02 |
| `audiocpp_mossformer2_ss_16k_f32` | sep | PASS |  | 66.3 | val-02 |
| `audiocpp_tf_gridnet_wsj0_2mix_f32` | sep | PASS |  | 35.3 | val-01b |
| `audiocpp_minimax_h3_q4_k` | sfx | not run | too large for the machine |  |  |
| `audiocpp_moss_soundeffect_q8_0` | sfx | PASS, doubtful | nearly silent (peak 0.0019) | 154.1 | val-06b |
| `audiocpp_stable_audio_3_small_sfx_q8_0` | sfx | PASS |  | 4.9 | val-04 |
| `audiocpp_audio8_tts_realistic_0_6b_q8_0` | tts | PASS |  | 17.3 | val-03 |
| `audiocpp_auk_base_f32` | tts | FAIL | package lacks two companion files; with them, no CPU support |  | val-07 |
| `audiocpp_breeze_tts_2_q8_0` | tts | PASS |  | 57.1 | val-06b |
| `audiocpp_chatterbox_q8_0` | tts | PASS |  | 16.0 | val-04 |
| `audiocpp_chatterbox_turbo_q8_0` | tts | PASS |  | 23.3 | val-02 |
| `audiocpp_confucius4_tts_orig` | tts | PASS |  | 36.0 | val-07 |
| `audiocpp_cosyvoice3_q8_0` | tts | PASS |  | 10.3 | val-04 |
| `audiocpp_dots_tts_soar_q8_0` | tts | PASS |  | 116.5 | val-05 |
| `audiocpp_dramabox_q8_0` | tts | FAIL | too big for the machine (18 GB; server died, no message) |  | val-08b |
| `audiocpp_echo_tts_q8_0` | tts | PASS |  | 114.6 | val-05 |
| `audiocpp_firered_audio_q8_0` | tts | PASS |  | 30.4 | val-08b |
| `audiocpp_fireredtts3_instruct_q8_0` | tts | PASS |  | 18.5 | val-06b |
| `audiocpp_fish_audio_s2_pro_q8_0` | tts | PASS |  | 55.0 | val-07 |
| `audiocpp_fish_drama3_q4_experts_q8_backbone` | tts | FAIL | too big for the machine (23 GB; could not allocate its weights) |  | val-08b |
| `audiocpp_glm_tts_q8_0` | tts | PASS |  | 22.1 | val-06b |
| `audiocpp_gradium_phonon_31m_en_q8_0` | tts | PASS |  | 2.0 | val-01b |
| `audiocpp_habibi_unified` | tts | PASS |  | 18.3 | val-03 |
| `audiocpp_higgs_audio_tts_4b_q8_0` | tts | PASS |  | 58.2 | val-06b |
| `audiocpp_index_tts2_q8_0` | tts | PASS |  | 113.8 | val-06b |
| `audiocpp_inflect_micro_v2_orig` | tts | PASS |  | 1.2 | val-01b |
| `audiocpp_irodori_tts_v4_small_q8_0` | tts | PASS |  | 30.4 | val-03 |
| `audiocpp_kitten_tts2_20261021_q8_0` | tts | PASS |  | 40.0 | val-06b |
| `audiocpp_kitten_tts_mini_0_8_orig` | tts | PASS |  | 3.3 | val-02 |
| `audiocpp_kokoro_82m` | tts | PASS |  | 2.1 | val-02 |
| `audiocpp_kugelaudio_0_open_q8_0` | tts | PASS |  | 53.5 | val-08b |
| `audiocpp_lfm2_audio_1_5b_q8_0` | tts | PASS | also transcribes: PASS | 2.9 | val-04 |
| `audiocpp_lfm3_audio_2b_q8_0` | tts | PASS | also transcribes: PASS | 3.2 | val-04 |
| `audiocpp_m5_tts_50m_voiceclone_f16` | tts | PASS |  | 24.6 | val-03 |
| `audiocpp_magpie_tts_q8_0` | tts | PASS |  | 13.0 | val-03 |
| `audiocpp_maya1_orig` | tts | PASS |  | 35.3 | val-07 |
| `audiocpp_maya1_q8_0` | tts | PASS |  | 44.3 | val-06b |
| `audiocpp_ming3_audio_tiny_bf16` | tts | PASS |  | 8.9 | val-08b |
| `audiocpp_ming_3_0_tts_0_5b_bf16` | tts | PASS |  | 16.5 | val-05 |
| `audiocpp_miotts_1_7b_q8_0` | tts | PASS |  | 7.3 | pilot-4 |
| `audiocpp_moss_tts_local_v1_5_q8_0` | tts | FAIL | too big for the machine (out of memory, in the kernel log) |  | val-07 |
| `audiocpp_moss_tts_nano_100m_q8_0` | tts | PASS |  | 13.7 | val-02 |
| `audiocpp_moss_tts_v15_q8_0_codec_f16` | tts | FAIL | too big for the machine (server died twice, no message) |  | val-08b |
| `audiocpp_moss_ttsd_q8_0_codec_f16` | tts | FAIL | too big for the machine (server died twice, no message) |  | val-08b |
| `audiocpp_neutts_2e_orig` | tts | PASS |  | 15.3 | val-05 |
| `audiocpp_omnivoice_q8_0` | tts | PASS |  | 15.1 | val-03 |
| `audiocpp_outetts_1_0_1b_q8_0` | tts | PASS after fix | test setting `max_tokens=96` too small | 53.9 | val-05-retry |
| `audiocpp_piper_lessac_medium_orig` | tts | PASS |  | 0.4 | val-01b |
| `audiocpp_plapre_3_bf16` | tts | PASS |  | 10.2 | val-03 |
| `audiocpp_pocket_tts_en` | tts | PASS |  | 1.2 | val-01b |
| `audiocpp_pocket_tts_small_english_18m_refl_f32` | tts | PASS |  | 0.7 | pilot-3 |
| `audiocpp_qwen3_tts_1_7b_base_q8_0` | tts | PASS |  | 38.3 | val-05 |
| `audiocpp_sanotts_heart_nano_orig` | tts | PASS |  | 0.2 | pilot-3 |
| `audiocpp_soprano_1_1_80m_q8_0` | tts | PASS |  | 1.5 | val-01b |
| `audiocpp_sopro_v2_turbo_f16` | tts | PASS |  | 4.0 | val-02 |
| `audiocpp_supertonic_3_orig` | tts | PASS |  | 1.6 | val-02 |
| `audiocpp_tiny_voca_orig` | tts | PASS |  | 0.3 | val-01b |
| `audiocpp_vevo2_q8_0` | tts | PASS |  | 39.9 | val-06b |
| `audiocpp_vibevoice_1_5b_q8_0` | tts | PASS after fix | needs a `Speaker 1:` script; passed by hand with one |  | val-06b |
| `audiocpp_vieneu_v3_turbo_q8_0` | tts | PASS after fix | app fix (stereo answer), in af8ec1f4; the runner passed it with that change |  | val-01b |
| `audiocpp_voxcpm1_0_5b_q8_0` | tts | PASS |  | 35.2 | val-03 |
| `audiocpp_voxcpm2_q8_0` | tts | PASS after fix | app fix (`retry_badcase` off when streaming), in af8ec1f4; passed with that setting, the app change itself not run on the model | 42.7 | val-05-retry |
| `audiocpp_voxmel_tts_06b_f16` | tts | PASS |  | 9.8 | val-03 |
| `audiocpp_voxtral_4b_tts_2603_bf16` | tts | PASS |  | 33.7 | val-07 |
| `audiocpp_xtts_v2_gguf_q8_0` | tts | PASS |  | 2.9 | val-02 |
| `audiocpp_zipvoice_distill_gguf` | tts | PASS |  | 3.9 | val-02 |
| `audiocpp_zonos2_q8_0` | tts | PASS |  | 28.9 | val-08b |
| `audiocpp_zonos3_mini_ptq` | tts | PASS |  | 9.5 | val-03 |
| `audiocpp_meanvc2_120ms_40ms_f32` | vc | PASS |  | 3.9 | val-04 |
| `audiocpp_miocodec_q8_0` | vc | PASS |  | 3.3 | val-02 |
| `audiocpp_rvc_f16` | vc | PASS |  | 19.3 | val-03 |
| `audiocpp_seed_vc_mlx_q8_0` | vc | PASS |  | 144.6 | val-05 |
| `audiocpp_tone_color_vc_f32` | vc | PASS |  | 6.0 | val-01b |
