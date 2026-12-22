import { describe, expect, it } from "vitest";
import { speechBody } from "./speechBody";

const music = { id: "magenta-realtime-3-base-q8-0" };

describe("speechBody", () => {
  it("sends a prompted model's text with no voice", () => {
    expect(speechBody({ model: music, text: "flute", voice: "alba", prompted: true, options: { seed: 3 } })).toEqual({
      model: music.id,
      input: "flute",
      voice: "",
      options: { seed: 3 },
    });
  });

  it("sends the track as audio and the style clip as reference", () => {
    const body = speechBody({ model: music, text: "", voice: "", prompted: true, options: { target_role: "bass" }, track: "VFJBQ0s=", reference: "U1RZTEU=" });
    expect(body).toEqual({
      model: music.id,
      input: "",
      voice: "",
      options: { target_role: "bass" },
      audio: "VFJBQ0s=",
      reference: "U1RZTEU=",
      reference_text: "",
    });
  });

  it("leaves the duration out when there is a track: the track sets the length", () => {
    const withTrack = speechBody({ model: music, text: "", voice: "", prompted: true, options: { duration_sec: "20", seed: 1 }, track: "VFJBQ0s=" });
    expect(withTrack.options).toEqual({ seed: 1 });
    const bare = speechBody({ model: music, text: "", voice: "", prompted: true, options: { duration_sec: "20" } });
    expect(bare.options).toEqual({ duration_sec: "20" });
    // Not by changing the caller's options
    const mine = { duration_sec: "20" };
    speechBody({ model: music, text: "", voice: "", prompted: true, options: mine, track: "x" });
    expect(mine).toEqual({ duration_sec: "20" });
  });

  it("omits options when none is set and the track when there is none", () => {
    const body = speechBody({ model: music, text: "", voice: "", prompted: true, options: { duration_sec: "5" }, track: "x" });
    expect(body).not.toHaveProperty("options");
    expect(speechBody({ model: music, text: "hi", voice: "", prompted: true, options: {} })).not.toHaveProperty("audio");
  });

  it("keeps a speech model's voice, and a cloning reference replaces it with the transcript", () => {
    const tts = { id: "kokoro", reference_text: "optional" };
    expect(speechBody({ model: tts, text: "Hi", voice: "af_heart", prompted: false, options: {} })).toEqual({ model: "kokoro", input: "Hi", voice: "af_heart" });
    expect(speechBody({ model: tts, text: "Hi", voice: "af_heart", prompted: false, options: {}, reference: "UkVG", referenceText: " words " })).toMatchObject({
      voice: "",
      reference: "UkVG",
      reference_text: "words",
    });
  });
});
