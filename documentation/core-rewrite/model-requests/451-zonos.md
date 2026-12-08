# #451 Zonos TTS support?

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/451, OPEN, opened 2025-02-20 by HuntingSuccubus: "New SOTA Zonos TTS was released last week. Can you look into this."
- Comments (last 2025-06-30):
  - The owner tried a plugin in early 2025: the install was "very problematic", seemed Linux/Mac only, and needed a newer PyTorch than Bark and Tortoise (the old shared environment). Pointed at the Windows fork `sdbds/Zonos-for-windows`.
  - Someone linked `manascb1344/zonos-api`.
  - One user found the hybrid model hallucinating on Windows (a `pyproject` with `torch==2.5.1`, `mamba-ssm`, `flash-attn`, `causal-conv1d` pasted); another said it worked fine for them.
- What was meant: **Zonos-v0.1** (Zyphra, Feb 2025), the 1.6B transformer and the hybrid (Mamba) variant. Since then Zyphra has released **ZONOS2** and **ZONOS3-Mini**, which are different models.

## 2. Model facts

| | Zonos-v0.1 (transformer / hybrid) | ZONOS2 | ZONOS3-Mini |
|---|---|---|---|
| Weights | `Zyphra/Zonos-v0.1-transformer`, `Zyphra/Zonos-v0.1-hybrid` (safetensors) | `Zyphra/ZONOS2` (`model.pth`), GGUF in `Zyphra/ZONOS2-GGUF` | `Zyphra/ZONOS3-Mini` (has a `gguf/` folder) |
| License (HF tags, seen) | Apache-2.0 | Apache-2.0 | Apache-2.0 |
| Architecture | 1.6B dense transformer / Mamba hybrid, DAC 44 kHz | 28-layer GQA/MoE, 9 DAC codebooks, 44.1 kHz | GDN/attention latent-MoE, 10 codebooks, 44.1 kHz MR-iSTFT decoder |
| Languages | en, ja, zh, fr, de primary | en fr de es it pt ja zh ko | en fr de es it pt ja zh ko |
| Cloning | reference clip (speaker embedding) | reference clip | reference clip (embedding, optional raw reference) |
| Size we offer | n/a | `zonos2_q8_0` 8.4 GB (3 GGUF files) | `zonos3_mini_ptq` 1.1 GB (3 GGUF files); `..._raw_reference` 6.4 GB, not offered |

Upstream code `Zyphra/Zonos` (Apache-2.0, last push 2025-03-05). The v0.1 Python code pins `torch==2.5.1`, needs espeak-ng for phonemizing, and the hybrid needs `mamba-ssm` + `causal-conv1d` (CUDA build; the transformer variant does not).

## 3. Coverage

**audio.cpp** (catalog v0.9.6, `core/internal/platform/audiocpp/modelsearch/catalog.json`; `models.generated.json`):
- `zonos3` ZONOS3-Mini: tasks tts+clone, status `community`, offline+streaming, `reference: true`. Offered package `zonos3_mini_ptq` (1107 MB, repo `Zyphra/ZONOS3-Mini` @ `2921b882…`, files `backbone-ptq.gguf`, `zac-keep2.gguf`, `spk-encoder.gguf`). A second package with a raw-reference encoder (6431 MB) is searchable but not offered (variant).
- `zonos2` ZONOS2: tts+clone, `community`. Offered package `zonos2_q8_0` (8411 MB, repo `Zyphra/ZONOS2-GGUF` @ `75c877ec…`, files `zonos2-q8_0.gguf`, `dac.gguf`, `spk-encoder.gguf`). The upstream repo also has f16, q4_k, q5_k, q6_k; the catalog lists only the q8_0 one.
- **Zonos-v0.1 is not in audio.cpp.** Only `zonos2.json` and `zonos3.json` exist under `model_specs/` on audio.cpp `main` (checked via the GitHub tree); the family names say ZONOS2/ZONOS3, and both specs describe the new architectures.

**Other C++ routes for v0.1 (not usable by our platform today):**
- `Zyphra/ZONOS1-GGUF` (f16, q4_k, q8_0, plus `dac.gguf`, `spk-encoder.gguf`; Apache-2.0; modified 2026-07-15). Its card says it runs on "zonos1.cpp", a standalone ggml port. I could not open `Zyphra/zonos1.cpp` through the GitHub API (404), so I don't know where it is hosted or whether it ships a server. Not audio.cpp.
- `cstr/zonos-v0.1-transformer-GGUF` (tag `crispasr`, a third-party runtime). Not audio.cpp.

**ONNX:** nothing usable. `danyalmalik/Zonos-v0.1-ONNX-WebGPU` (0 downloads, a WebGPU browser export) and `notmax123/Zonos-Hebrew` exist, but our ONNX platform only runs Kitten and Piper/VITS kinds (`core/internal/platform/onnx/kinds.go`), so neither is runnable.

**Python:** upstream `Zyphra/Zonos` is installable. No `tts_webui_extension.zonos` repo exists under `rsxdalv` (`gh repo list rsxdalv --limit 300` filtered for "zonos": nothing) and nothing in this repo's `extensions.json`, `extcatalog/catalogdata/extensions.json` or `git log --grep=zonos` besides the audio.cpp commit.

## 4. Served today?

**INSTALLABLE for the new models, NOT SERVED for Zonos-v0.1.**
- ZONOS3-Mini (`audiocpp_zonos3_mini_ptq`) and ZONOS2 (`audiocpp_zonos2_q8_0`) have Extensions-page cards generated from `models.generated.json` (`core/internal/serverpy/extcatalog/audiocpp.go`) and run on the `/audiocpp` page.
- Evidence it runs: `AUDIOCPP-ROOT.md` section 6 records a real ZONOS3-Mini PTQ install (3 files, 1.1 GB, checksums matched) and a 3.47 s clip on this machine (GTX 1070, Vulkan build); and `core/internal/platform/audiocpp/models.go` names ZONOS3-Mini as one of four that "produced a clip". Nobody listened to the clip, and cloning with a reference was not tried on Zonos. ZONOS2 (8.4 GB) was never downloaded or run.

## 5. Solution

Recommended route: **audio.cpp with ZONOS3-Mini** (small, Apache-2.0, 9 languages, cloning, no Python, no espeak, no torch pin). This is the successor of what the issue asked for.

User instructions in this app:
1. Extensions page: install the audio.cpp platform (pick the **Vulkan** row for a GPU, **CPU** otherwise; the card says 34 MB / 84 MB), then install the card for **ZONOS3-Mini PTQ** (`audiocpp_zonos3_mini_ptq`, 1.1 GB).
2. Open **audio.cpp** in the sidebar (`/audiocpp`), pick the ZONOS3-Mini model, type text. For cloning, attach a reference clip (the page cuts it to 30 s, mono 24 kHz).
3. Options in the spec: `language` (en_us, en_gb, fr_fr, de, es, it, pt_br, ja, cmn, ko), `seed`, `temperature` (0.75), `top_k` 80, `top_p` 0.69, `repetition_penalty` 2.4, `text_normalization`. The build in our release zip may lack the optional zyphra-textnorm Rust library; then write numbers as words (the spec says digits and symbols are read less reliably). I did not check whether the pinned v0.9.6 zip includes it.
4. ZONOS2 (`audiocpp_zonos2_q8_0`, 8.4 GB) is also offered; it is the bigger model. Not tried.

If someone needs **exactly v0.1** (for example its emotion/pitch/speaking-rate/fmax conditioning, which ZONOS3's spec options do not expose):
- Option A, smallest: Python extension in its own uv environment (the "own-venv" kind that the other Python engines use, so the `torch==2.5.1` pin no longer conflicts with Bark or Tortoise, which was the owner's 2025 blocker). Copy the shape of the tangoflux extension (`git show --stat 48cc1f62`): `pyproject.toml` pinning `Zyphra/Zonos` + `torch==2.5.1`, `main.py`/`infer.py` calling `Zonos.from_pretrained("Zyphra/Zonos-v0.1-transformer")`, `ui/` page. Transformer variant only (skip the hybrid, which needs `mamba-ssm`, CUDA-only and the source of the Windows trouble in the comments). Needs espeak-ng on the machine. Size: one extension, about the 14-file shape of tangoflux; risk: espeak-ng on Windows (the phonemizer comment in the issue), not tested.
- Option B: if `zonos1.cpp` turns out to be a runnable server, treat it like another platform. Unknown, so not recommended until someone finds the repo.

## 6. Verified vs not

- Read, not run: v0.1 facts (HF tags and file lists via the HF API, GitHub API for license/push date), audio.cpp spec for ZONOS3, `AUDIOCPP-ROOT.md`. 
- Ran: nothing in this fork. The ZONOS3 clip comes from the earlier session's record, not from me.
- Not verified: ZONOS2 on this machine; voice-clone quality; the `zyphra-textnorm` build flag in the pinned release; where `zonos1.cpp` lives.

## 7. Suggested reply to the issue

> Zonos-v0.1 itself was hard to package (torch 2.5.1 pin, espeak, mamba on Windows), but Zyphra's newer ZONOS3-Mini (Apache-2.0, 9 languages, voice cloning) runs through the audio.cpp engine in the new app: install the audio.cpp platform and the "ZONOS3-Mini PTQ" model (1.1 GB) from the Extensions page, then use the audio.cpp page. ZONOS2 (8.4 GB) is offered too. A dedicated v0.1 Python extension is possible if you need its emotion/pitch controls; say so here.
