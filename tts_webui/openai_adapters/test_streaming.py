"""Streamed WAV answers of the engine server (``stream: true``).

    python -m unittest tts_webui.openai_adapters.test_streaming
"""

import http.client
import json
import os
import struct
import threading
import unittest
import urllib.error
from unittest import mock

import numpy as np

from tts_webui.openai_adapters import server
from tts_webui.openai_adapters.test_base import FakeCore, free_port, get, tts_fn, voices_fn, wait_until_up


def chunk(n, value=0.5, rate=24000):
    return {"audio_out": (rate, np.full(n, value, dtype=np.float32))}


class WavStreamTest(unittest.TestCase):
    def test_the_header_has_open_sizes_and_the_first_chunks_rate(self):
        h = server.wav_streaming_header(24000)
        self.assertEqual(len(h), 44)
        self.assertEqual(h[:4], b"RIFF")
        self.assertEqual(struct.unpack("<I", h[4:8])[0], 0xFFFFFFFF)
        channels, rate, byte_rate, align, bits = struct.unpack("<HIIHH", h[22:36])
        self.assertEqual((channels, rate, byte_rate, align, bits), (1, 24000, 48000, 2, 16))
        self.assertEqual(h[36:40], b"data")
        self.assertEqual(struct.unpack("<I", h[40:44])[0], 0xFFFFFFFF)

    def test_header_once_then_pcm_per_chunk(self):
        parts = list(server.wav_stream([chunk(10), {}, {"other": 1}, chunk(5, rate=16000)]))
        self.assertEqual(len(parts), 3)
        self.assertEqual(parts[0][:4], b"RIFF")
        self.assertEqual(struct.unpack("<I", parts[0][24:28])[0], 24000)  # the first chunk's rate
        self.assertEqual(len(parts[1]), 20)
        self.assertEqual(len(parts[2]), 10)
        self.assertEqual(np.frombuffer(parts[1], dtype=np.int16)[0], int(0.5 * 32767))

    def test_no_audio_is_no_bytes(self):
        self.assertEqual(list(server.wav_stream([])), [])
        self.assertEqual(list(server.wav_stream([None, {}])), [])

    def test_pcm_conversion(self):
        loud = np.array([2.0, -2.0], dtype=np.float32)
        self.assertEqual(list(np.frombuffer(server.to_pcm16(loud), dtype=np.int16)), [32767, -32767])
        ints = np.array([100000, -100000], dtype=np.int32)
        self.assertEqual(list(np.frombuffer(server.to_pcm16(ints), dtype=np.int16)), [32767, -32767])
        same = np.array([5, -5], dtype=np.int16)
        self.assertEqual(server.to_pcm16(same), same.tobytes())
        self.assertEqual(server.to_pcm16(np.array([], dtype=np.float32)), b"")


class StreamingServerTest(unittest.TestCase):
    def setUp(self):
        self.core = FakeCore()
        self.addCleanup(self.core.close)
        env = mock.patch.dict(os.environ, {}, clear=False)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("OAI_TTS_API_KEY", None)

    def start(self, stream_fn):
        port = free_port()
        server.serve_models(("m",), tts_fn, voices_fn, register_with=self.core.url, port=port, stream_fn=stream_fn)
        wait_until_up(port)
        return port

    def post(self, port, **body):
        body = {"model": "m", "input": "hi", **body}
        return get(
            f"http://127.0.0.1:{port}/v1/audio/speech",
            {"Content-Type": "application/json"},
            json.dumps(body).encode(),
        )

    def test_stream_true_is_answered_by_the_stream_fn(self):
        seen = {}

        def stream_fn(model, text, voice, speed, params):
            seen["args"] = (model, text, voice, speed, params)
            return server.wav_stream([chunk(100), chunk(50)])

        port = self.start(stream_fn)
        status, body, headers = self.post(port, stream=True, voice="v", speed=2.0, params={"k": 1})
        self.assertEqual(status, 200)
        self.assertEqual(headers["content-type"], "audio/wav")
        self.assertEqual(body[:4], b"RIFF")
        self.assertEqual(len(body), 44 + 200 + 100)
        self.assertEqual(seen["args"], ("m", "hi", "v", 2.0, {"k": 1}))

    def test_stream_false_still_answers_the_whole_wav(self):
        port = self.start(lambda *a: self.fail("stream_fn must not run"))
        status, body, _ = self.post(port)
        self.assertEqual(status, 200)
        self.assertEqual(struct.unpack("<I", body[4:8])[0], len(body) - 8)  # a real length

    def test_stream_true_without_a_stream_fn_answers_the_whole_wav(self):
        port = self.start(None)
        status, body, _ = self.post(port, stream=True)
        self.assertEqual(status, 200)
        self.assertEqual(struct.unpack("<I", body[4:8])[0], len(body) - 8)

    def test_a_failure_before_the_first_chunk_is_a_500_with_the_reason(self):
        def stream_fn(*a):
            raise RuntimeError("no gpu")
            yield  # a generator, like an engine's

        port = self.start(stream_fn)
        with self.assertRaises(urllib.error.HTTPError) as cm:
            self.post(port, stream=True)
        self.assertEqual(cm.exception.code, 500)
        self.assertIn("no gpu", cm.exception.read().decode())

    def test_chunks_reach_the_client_before_the_engine_has_finished(self):
        gate = threading.Event()

        def stream_fn(*a):
            def gen():
                yield chunk(100)
                if not gate.wait(5):
                    raise RuntimeError("the client did not get the first chunk while the engine was still running")
                yield chunk(50)

            return server.wav_stream(gen())

        port = self.start(stream_fn)
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
        conn.request("POST", "/v1/audio/speech", json.dumps({"model": "m", "input": "x", "stream": True}),
                     {"Content-Type": "application/json"})
        resp = conn.getresponse()
        self.assertEqual(resp.status, 200)
        first = resp.read(44 + 200)  # the header and the first chunk, with the engine still waiting
        self.assertEqual(len(first), 244)
        self.assertEqual(first[:4], b"RIFF")
        gate.set()
        self.assertEqual(len(resp.read()), 100)
        conn.close()

    def test_a_stream_with_no_audio_is_an_empty_200(self):
        port = self.start(lambda *a: server.wav_stream([]))
        status, body, _ = self.post(port, stream=True)
        self.assertEqual((status, body), (200, b""))


if __name__ == "__main__":
    unittest.main()
