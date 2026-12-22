# audio.cpp studios: voice conversion and stem separation

11 studios in `frontend/src/audiocpp-ui/families/`, shared parts in `frontend/src/audiocpp-ui/shared/convert.tsx` (input note,
target voice, stem list, stem mixer, two page layouts). Nothing here was type-checked, tested or opened in a browser, and no
model was downloaded. "Run before" means an earlier real run of the model on this machine (see
`documentation/archive/core-rewrite/AUDIOCPP-ROOT.md`), not a run of the new page.

| Family | Title | Views | Route | Size | Run before | Issues |
|---|---|---|---|---|---|---|
| `htdemucs` | HTDemucs | Separate | `/audiocpp-ui/htdemucs` | 59 MB | yes | No saved instrumental or karaoke file (the mixer only changes playback); the `weight_type` session option is not offered |
| `htdemucs_6stems` | HTDemucs 6-stem | Separate | `/audiocpp-ui/htdemucs_6stems` | 40 MB | yes | The mixer cannot be preset from outside or export the mix; History shows the vocals file, the other stems sit beside it |
| `bs_roformer` | BS-RoFormer | Separate | `/audiocpp-ui/bs_roformer` | 164 MB | yes | Overlap (speed against quality) is a session option a request cannot set; no request options at all |
| `mel_band_roformer` | Mel-Band RoFormer | Separate vocals | `/audiocpp-ui/mel_band_roformer` | 240 MB | command line only | Never run through the app's process route; `num_overlap` cannot be set; output names were read from audio.cpp's source, not its docs |
| `mossformer2` | MossFormer2 | Separate speakers | `/audiocpp-ui/mossformer2` | 212 MB | no | Enhancement and super-resolution variants (`s2s`) are not offered; speaker tracks can swap between windows |
| `tf_gridnet` | TF-GridNet | Separate | `/audiocpp-ui/tf_gridnet` | 31 MB | yes | A bad window and overlap pair only shows a warning, Separate stays enabled; the checkpoint states no weight licence |
| `rvc` | RVC | Speech, Vocals | `/audiocpp-ui/rvc` | 1.2 GB | no | Custom `.pth`, `.index` and pitch files cannot be sent (server paths are refused); input sample rate unchecked; the docs do not describe singing |
| `seed_vc` | Seed-VC | Speech, Singing, Speech (V1) | `/audiocpp-ui/seed_vc` | 3.0 GB | no | **Unchecked:** whether the server honours the `route` option at all; singing (`v1_svc`) is upstream task `svc` while the app runs `vc`, so it may be refused or replaced. Anonymize still asks for a target clip |
| `meanvc2` | MeanVC2 | Convert | `/audiocpp-ui/meanvc2` | 1.6 GB | no | Streaming conversion is not offered (the app runs it offline) |
| `miocodec` | MioCodec | Convert | `/audiocpp-ui/miocodec` | 285 MB | yes | No request options; the reference clip is reduced to 30 s mono 24 kHz in the browser while the model outputs 44.1 kHz |
| `tone_color_vc` | Tone Color VC | Convert | `/audiocpp-ui/tone_color_vc` | 124 MB | yes | The one real run moved pitch only partway to the target |

## Issues across the group

- **Long files are cut.** The browser sends at most 32 MiB of WAV (about 3 minutes of 44.1 kHz stereo) although the platform takes
  48 MiB. The input card says when the end was cut.
- **No progress during a run**, and a run longer than the relay's 10 minute timeout ends in an error.
- **Stem mixer is new and untried** (Web Audio, in `shared/convert.tsx`): mute, solo, volume and a karaoke shortcut.
- **Kit gaps found, not fixed (shared files were off limits):**
  - `OptionToggle` shows "off" for an option with no spec default (`f0_condition`, MossFormer2's `normalize_output`); those two
    studios draw their own switch.
  - `SeedField` has `min={0}`, so Tone Color VC's documented `-1` (random) is flagged by the number field.
  - `useRun` drops the "input was cut" flag; `ConvertInput` decodes the file a second time to show it.
