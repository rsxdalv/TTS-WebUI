import threading

import pytest
from fixtures import tone

from tts_webui_extension.audiobook.jobs import (
    Cancelled,
    Group,
    JobFailed,
    JobRunner,
    Segment,
)
from tts_webui_extension.audiobook.locking import FileLock, Locked
from tts_webui_extension.audiobook.speech import SpeechError


def groups():
    return [
        Group("a", [Segment("one"), Segment("two"), Segment("one")]),
        Group("b", [Segment("three", 100)]),
    ]


class Engine:
    def __init__(self, fail_on=(), error=None):
        self.spoken = []
        self.fail_on = set(fail_on)
        self.error = error or SpeechError("engine broke", retryable=False)

    def __call__(self, text):
        if text in self.fail_on:
            raise self.error
        self.spoken.append(text)
        return tone(100)


def test_a_failed_job_resumes_where_it_stopped(tmp_path):
    broken = Engine(fail_on={"three"})
    runner = JobRunner(tmp_path, groups(), broken, {"voice": "a"})

    with pytest.raises(JobFailed, match="engine broke"):
        runner.run()

    assert broken.spoken == ["one", "two"]  # the repeated sentence once
    assert (runner.progress().done, runner.progress().total) == (3, 4)
    assert '"failed"' in (tmp_path / "status.json").read_text()

    fixed = Engine()
    seen = []
    JobRunner(tmp_path, groups(), fixed, {"voice": "a"}).run(
        on_progress=lambda p: seen.append(p.done)
    )

    assert fixed.spoken == ["three"]
    assert seen[0] == 3 and seen[-1] == 4
    assert '"done"' in (tmp_path / "status.json").read_text()


def test_another_voice_does_not_reuse_audio(tmp_path):
    JobRunner(tmp_path, groups(), Engine(), {"voice": "a"}).run()
    engine = Engine()

    JobRunner(tmp_path, groups(), engine, {"voice": "b"}).run()

    assert engine.spoken == ["one", "two", "three"]


def test_a_half_written_segment_is_spoken_again(tmp_path):
    runner = JobRunner(tmp_path, groups(), Engine(), {})
    runner.run()
    runner.segment_path(Segment("two")).write_bytes(b"RIFF")
    engine = Engine()

    JobRunner(tmp_path, groups(), engine, {}).run()

    assert engine.spoken == ["two"]


def test_busy_engines_and_damaged_audio_are_retried(tmp_path):
    answers = [SpeechError("busy", retryable=True), b"nonsense"]

    def synthesize(text):
        answer = answers.pop(0) if answers else tone(10)
        if isinstance(answer, Exception):
            raise answer
        return answer

    messages = []
    runner = JobRunner(tmp_path, [Group("a", [Segment("x")])], synthesize, {},
                       retry_delays=(0, 0))

    runner.run(on_progress=lambda p: messages.append(p.message))

    assert not answers
    assert any("busy" in m for m in messages)


def test_retries_run_out(tmp_path):
    engine = Engine(fail_on={"one"}, error=SpeechError("still busy", retryable=True))

    with pytest.raises(JobFailed, match="still busy"):
        JobRunner(tmp_path, groups(), engine, {}, retry_delays=(0,)).run()


def test_stop_keeps_what_was_spoken(tmp_path):
    cancel = threading.Event()

    def synthesize(text):
        cancel.set()
        return tone(10)

    with pytest.raises(Cancelled):
        JobRunner(tmp_path, groups(), synthesize, {}).run(cancel=cancel)

    # "one" occurs twice, so two of the four are done.
    assert JobRunner(tmp_path, groups(), synthesize, {}).progress().done == 2
    assert '"stopped"' in (tmp_path / "status.json").read_text()


def test_one_process_per_job(tmp_path):
    with FileLock(tmp_path / "job.lock"):
        with pytest.raises(Locked):
            JobRunner(tmp_path, groups(), Engine(), {}).run()
    JobRunner(tmp_path, groups(), Engine(), {}).run()
