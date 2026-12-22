# Issue triage: Bark and Bark voice clone

Checked 2026-12-09 by reading code only (nothing installed or run): `origin/main` (Go rewrite, unreleased), release v1.5.2, and the extension repos `tts_webui_extension.bark` (1.3.1) and `tts_webui_extension.bark_voice_clone` (0.0.3) at `main`. Both releases install these extensions from `@main`, so extension fixes also reach v1.5.2 users on (re)install.

| issue | verdict | effort | one line |
|---|---|---|---|
| #588 Voice Clone not installed or failed to load | close-fixed | - | Bark now pulls the clone extension as a dependency; the later `np.float_` trace is an old `wandb` in a shared env. |
| #416 App exits on voice clone | close-obsolete | - | Never reproduced, silent since 2024-11; likely system Anaconda mixed into the app env. |
| #239 Cloned voice sounds different | close-obsolete | - | A model quality limit, not a bug; reporter said they would retry and never came back. |
| #225 Same seed for each line | close-wontdo | (S if done) | Seed is set once per generation; consistent voice is available through the history options. |

## #588
- The message is printed by `bark/main.py` (`except ImportError`, which also hides the real reason).
- Bark's `pyproject.toml` now depends on `bark_voice_clone` (commit 2e5f412, 2026-04-26).
- The `AttributeError: np.float_` in the comments is `wandb` older than 0.18 running on NumPy 2; fairseq imports `wandb` only if present and does not depend on it. On `origin/main` Bark has its own venv (README.md:113), so a stray `wandb` should not be there. Not verified by an install.

Draft reply:
> The Bark extension now installs Bark Voice Clone as a dependency, so reinstalling/updating Bark should clear this message. If voice generation then fails with `np.float_ was removed in NumPy 2.0`, that is an old `wandb` package in the same environment; upgrading it to 0.18 or newer fixes it. For cloning today, Chatterbox and other newer models give much better results than Bark. Closing; please reopen with the log if it still happens.

## #416
- The pasted path is the user's own `anaconda3\lib\site-packages\fairseq`, not the app's environment.
- Since then the fairseq wheel was replaced (bark_voice_clone 28b5432, 2025-09-19). On `origin/main` the engine runs as a child process in its own venv, so a crash there should not take the app down. Not reproduced.

Draft reply:
> We could not reproduce this, and the log pointed to a system Anaconda install getting mixed into the app's environment. The installer and the fairseq package have changed since then. Closing as outdated; please open a new issue with the console log if it happens on a current version.

## #239
- Bark cloning (HuBERT quantizer) is approximate by design. The tab itself lists what a good input clip needs (about 10 s, one speaker, no noise).

Draft reply:
> Bark's cloning is only approximate: it works best with about 10 seconds of clean, single-speaker audio that ends on a full sentence, and some voices still come out different. Newer models such as Chatterbox clone far more faithfully. Closing; feel free to reopen if you hit an error.

Side note (not part of this issue, S): `bark_voice_generate` does not take the tokenizer dropdown as an input. After "Clear models" or an engine restart it silently uses the default English tokenizer while the dropdown still shows another one.

## #225
- `bark_tab.py`: `decorator_apply_torch_seed_generator` sets the seed once; `bark_generate_long` then loops over the lines without reseeding or adding an index.
- "For each subsequent generation" offers "Use old generation as history" (default, carries the voice over, may drift), "Use history prompt setting" (same chosen voice on every line) and "Clear history". Same choices on the new bundled page (`ui/page.json`).
- A literal "same seed for every line" option would be a few lines in that loop. Not worth it for a legacy model, since a seed alone does not hold a voice across different text.

Draft reply:
> To keep one voice across lines, pick a voice (or a saved generation) and set "For each subsequent generation" to "Use history prompt setting", or leave the default "Use old generation as history". Reusing only the seed would not hold the voice reliably because the text differs per line. Closing as we don't plan to add a per-line seed option.
