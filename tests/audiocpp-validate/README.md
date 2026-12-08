# audio.cpp model validation on a cloud machine

Does each model install, load and give audio back, on Linux x64 CPU, at the smallest settings? Nothing about quality or speed.

## For the session that runs it (read this, do only this)

You are given a **batch name** and a **list of packages**.

1. `git fetch origin claude/audiocpp-validate-base && git checkout claude/audiocpp-validate-base && git pull --ff-only`
2. Run, **in the background** (it can take an hour): `bash tests/audiocpp-validate/run.sh <batch> <package>,<package> > /tmp/validate.out 2>&1`
3. Wait for it to end. It pushes to `claude/audiocpp-validate-<batch>` by itself after every step.
4. Reply with the contents of `validation-results/<batch>/summary.txt` and, for each FAIL, the `error` field of its `result.json`.

Never stop the script early, even if something looks wrong in the files it has pushed: it records failures itself. Never commit or push yourself.
Do not edit code, do not change the script, do not push to any other branch, do not retry a failed model with other settings.
If the script cannot start or cannot push, reply with the exact last lines of `/tmp/validate.out`.

## What lands in the result branch

`validation-results/<batch>/`: `environment.txt` (machine and which hosts answered), `summary.txt` (`PASS`/`FAIL` per model, then `DONE`),
and per package `result.json`, `server.log`, the WAVs, and `<package>.test.log`.

## For the coordinator

- Watch with `git fetch origin claude/audiocpp-validate-<batch>` and read the files with `git show`.
- Package names are `audiocpp_<id>` of `core/internal/platform/audiocpp/models.generated.json` (and `models.go` for the two hand-written ones).
- Cloning, conversion, separation and speech-to-text models first install `pocket_tts_small` (110 MB) to make their input clips.
- Write `<package>+asr` to run a speech model's transcription (LFM-Audio, FireRedAudio, Ming).
- A speech-to-text model passes when it hears words; `heard` and `match` in its `result.json` say which (the clip is English).
- A cloud machine has little disk and memory (15 GB, no swap): treat a model above about 8 GB as likely to need more. A server killed for memory shows up only as `EOF`. `minimax_h3` (31 GB) cannot be validated there.
- Models that need eSpeak use the system's on Linux; the Windows eSpeak download is not exercised.
