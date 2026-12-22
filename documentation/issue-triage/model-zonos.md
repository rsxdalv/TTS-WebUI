# Issue triage: Zonos

| issue | verdict | effort | one line |
|---|---|---|---|
| [#451](https://github.com/rsxdalv/TTS-WebUI/issues/451) | close-fixed | none | ZONOS3-Mini and ZONOS2 install through audio.cpp on `main` (not in v1.5.2); do not add v0.1 |

## #451 Zonos TTS support?

Earlier research: [451-zonos.md](../archive/core-rewrite/model-requests/451-zonos.md). Checked 2026-12-09 against `origin/main`, tag `v1.5.2`, GitHub and the Hugging Face API. Nothing was run.

**State**
- `origin/main` offers `zonos3_mini_ptq` (1.1 GB) and `zonos2_q8_0` (8.4 GB): `core/internal/platform/audiocpp/models.generated.json:19787` and `:20023`.
- Release v1.5.2 (2026-08-31) has no Zonos and no audio.cpp, so users of the released app cannot use this yet.
- The issue asked for Zonos-v0.1 (February 2025). It is not in audio.cpp, and no Zonos extension exists. The offered models are its successors, not v0.1 itself.

**Update to the earlier note**
- It says ZONOS2 was never run. It has since passed validation, as has ZONOS3-Mini ([RESULTS.md](../audiocpp-validate/RESULTS.md) lines 162-163). Both runs were on a 4-CPU Linux VM with a 96-token cap: clips of 0.6 s (ZONOS2) and 3.2 s (ZONOS3-Mini). That shows they load and produce audio, not how good they sound. Cloning is still untested.

**Zonos-v0.1, if someone insists**
- Apache-2.0, en / ja / zh / fr / de, transformer weights 3.2 GB. [Upstream code](https://github.com/Zyphra/Zonos) was last pushed 2025-03-05, with 165 open issues and PRs, so treat it as unmaintained.
- Cheapest route: a Python extension with its own environment (`torch==2.5.1`, espeak-ng), transformer variant only. Effort M. Windows install is the risk.
- [ZONOS1-GGUF](https://huggingface.co/Zyphra/ZONOS1-GGUF) exists (q8 1.8 GB), but the `zonos1.cpp` runtime it refers to was not found on GitHub.
- Not worth it unless someone needs v0.1's own emotion or pitch controls.

**Draft reply**

> Zonos-v0.1 turned out to be hard to package (pinned PyTorch, espeak, Mamba on Windows), but Zyphra's newer ZONOS3-Mini (1.1 GB) and ZONOS2 (8.4 GB) now run through the audio.cpp engine. They are on `main` and not yet in a release: install the audio.cpp platform and the model from the Extensions page. We don't plan to add v0.1 itself; if you need something only v0.1 does, please open a new issue saying what.
