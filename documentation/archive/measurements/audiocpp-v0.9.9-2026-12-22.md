# audio.cpp v0.9.9 on Windows: what was measured, 2026-12-22

A record, not instructions. Machine: GTX 1070 (8 GB), a Haswell i5 without AVX-512, Windows 10.
Every run went through the app's own install and request code, in a temporary test that was not
committed. Output was checked by numbers only; nobody listened to the clips.
PRs: [#854](https://github.com/rsxdalv/TTS-WebUI/pull/854) (v0.9.9, portable builds),
[#863](https://github.com/rsxdalv/TTS-WebUI/pull/863) (CUDA).

## CUDA 12.4 against Vulkan

Both `-v0.9.9` Windows builds (Vulkan is the `-portable` one), same session, back to back. "First"
includes loading the model; "second" is the same request again.

| Model | Audio | CUDA first | CUDA second | Vulkan first | Vulkan second |
|---|---|---|---|---|---|
| Stable Audio 3 small SFX q8 | 120 s | 6.49 s | 4.96 s | 10.97 s | 9.49 s |
| HTDemucs 6-stem q8 | 4.7 s | 0.94 s | 0.64 s | 1.06 s | 0.74 s |
| Kokoro 82M q8 | 4.7 s | 2.11 s | 0.37 s | 2.26 s | 0.48 s |
| Piper Lessac medium | 3.9 s | 0.32 s | 0.20 s | 0.25 s | 0.09 s |
| Pocket TTS q8 | ~3.9 s | 0.54 s | 0.35 s | 0.89 s | 0.43 s |
| Pocket TTS small f32 | ~3.8 s | 0.41 s | 0.22 s | 0.70 s | 0.31 s |

- HTDemucs vocals correlation with the clean speech: 0.989 (CUDA), 0.987 (Vulkan).
- The very first Kokoro request after the CUDA build was installed took 28.6 s; on the next
  server start it took 2.1 s.
- CUDA download: 479 MB build + 607 MB runtime zip; about 2.0 GB unpacked.

## New v0.9.9 models, portable CPU build

| Model | What came out |
|---|---|
| Kale TTS 1 nano f32 | 4.50 s of speech in 0.85 s; 3.95 s (voice `owen`) in 0.22 s |
| Cohere Transcribe 2.0 nano q8 | both Kale sentences word for word; 1.4 s and 1.0 s |
| GigaEdge TTS f32 (Russian) | a 4.38 s clip in 4.4 s; not transcribed |
| DBS TIGER f32 | 3 stems of 4.5 s audio in 55 s, load included; speech stem correlation 0.994 |

DBS put the test's synthetic noise bursts into the music stem; the effects stem stayed near silent.

## The plain CPU build crashes without AVX-512

`audio-v0.9.9-bin-windows-x64-cpu.zip` (not `-portable`): the server started, then died with
`0xC000001D` (illegal instruction) on each speech request. The faulting bytes `62 f1 7c 48 10 05`
are an AVX-512 `vmovups`. The v0.9.6 plain CPU build had generated speech on this machine on
2026-11-25. The app pins the `-portable` builds since #854.
