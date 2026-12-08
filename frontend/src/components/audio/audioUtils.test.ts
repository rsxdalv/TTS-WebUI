import { describe, expect, it } from "vitest";
import { concatPcm, cueAt, downloadName, encodeWav, formatTime, lengthProblem, nextRate, parseSubtitles, pcmSeconds, skipSeconds, slicePcm, stampedName } from "./audioUtils";
import { audioSources } from "./EnhancedAudioInput";

describe("player helpers", () => {
  it("writes times, steps the speed and sizes a skip", () => {
    expect([formatTime(0), formatTime(65.4), formatTime(3723), formatTime(NaN)]).toEqual(["0:00", "1:05", "1:02:03", "0:00"]);
    expect(formatTime(7.99998)).toBe("0:08");
    expect([nextRate(1), nextRate(2), nextRate(1.5)]).toEqual([1.5, 0.5, 2]);
    expect([skipSeconds(60), skipSeconds(60, 10), skipSeconds(0)]).toEqual([3, 6, 0]);
  });

  it("reads SRT, VTT and Gradio's JSON subtitles", () => {
    const want = [{ start: 1, end: 2.5, text: "Hello there" }];
    expect(parseSubtitles("1\r\n00:00:01,000 --> 00:00:02,500\r\nHello\r\nthere\r\n")).toEqual(want);
    expect(parseSubtitles("WEBVTT\n\n00:01.000 --> 00:02.500 align:start\n<v A>Hello there")).toEqual(want);
    expect(parseSubtitles([{ text: "Hello there", timestamp: [1, 2.5] }, { text: 3 }])).toEqual(want);
    expect(parseSubtitles('[{"text":"Hello there","start":1,"end":2.5}]')).toEqual(want);
    expect(parseSubtitles("[not json")).toEqual([]);
    expect([cueAt(want, 2), cueAt(want, 3)]).toEqual(["Hello there", ""]);
  });

  it("names a download after the file, never giving an mp3 the .wav ending", () => {
    expect(downloadName("/api/webui-generations/a%20b.flac?x=1")).toBe("a b.flac");
    expect(downloadName("/pkg/gradio_api/file=C:\\tmp\\take.mp3")).toBe("take.mp3");
    expect(downloadName("blob:http://x/123", "voice.ogg")).toBe("voice.ogg");
    expect(downloadName("blob:http://x/123", "Output")).toBe("Output.wav");
    expect(downloadName("blob:http://x/123")).toBe("audio.wav");
    expect(stampedName("my clip.mp3", new Date(2026, 11, 8, 3, 5, 9))).toBe("my clip-20261208-030509.wav");
  });

  it("checks the length limits", () => {
    expect(lengthProblem(5, 1, 10)).toBeNull();
    expect(lengthProblem(0.5, 1)).toContain("at least 1 s");
    expect(lengthProblem(11, null, 10)).toContain("at most 10 s");
  });

  it("cuts, joins and writes samples as a 16-bit WAV", () => {
    const pcm = { rate: 4, channels: [Float32Array.from([0, 1, -1, 0, 0.5, 0, 0, 0]), new Float32Array(8)] };
    const cut = slicePcm(pcm, 0.25, 1);
    expect(Array.from(cut.channels[0])).toEqual([1, -1, 0]);
    expect(pcmSeconds(concatPcm([cut, cut]))).toBe(1.5);
    const wav = encodeWav(cut);
    const view = new DataView(wav.buffer);
    expect(wav.length).toBe(44 + 3 * 2 * 2);
    expect([view.getUint16(22, true), view.getUint32(24, true), view.getInt16(44, true), view.getInt16(48, true)]).toEqual([2, 4, 32767, -32768]);
  });

  it("reads Gradio's sources", () => {
    expect(audioSources("upload")).toEqual(["upload"]);
    expect(audioSources(["microphone", "upload"])).toEqual(["microphone", "upload"]);
    expect(audioSources(undefined)).toEqual(["upload", "microphone"]);
  });
});
