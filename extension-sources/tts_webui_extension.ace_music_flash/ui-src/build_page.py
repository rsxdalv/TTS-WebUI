"""Writes tts_webui_extension/ace_music_flash/ui/page.json (the host's page format, schema 1).

Kept as Python because the page is plain data and needs no frontend toolchain; the field names are
the names of `generate()` in generation.py, which the host route forwards unchanged.
Run: python ui-src/build_page.py
"""
import json
from pathlib import Path

CAPTION = "Synth pop, bright female vocal, 118 BPM, shimmering arpeggios"
LYRICS = "[Verse]\nNeon on the water\nCity lights are low\n\n[Chorus]\nStay a little longer\nDon't let the night go\n"


def card(title, desc, *children):
    return {"type": "Card", "props": {"title": title, "description": desc}, "children": list(children)}


def col(*children):
    return {"type": "div", "props": {"className": "flex flex-col gap-4"}, "children": list(children)}


page = {
    "schema": 1,
    "id": "ace-music-flash",
    "title": "ACE Music v1 Flash",
    "state": {
        "caption": CAPTION,
        "lyrics": LYRICS,
        "audio_duration": 60,
        "seed": -1,
        "use_random_seed": True,
        "abc": False,
        "bpm": 0,
        "keyscale": "",
        "timesignature": 0,
        "audio_format": "flac",
    },
    "history": "ace-music-flash",
    "data": {},
    "calls": {"ext": ["generate"], "host": ["state.reset"], "logic": []},
    "root": {
        "type": "div",
        "children": [{
            "type": "div",
            "props": {"className": "grid w-full grid-cols-1 gap-4 p-4"},
            "children": [
                {"type": "div", "props": {"className": "grid grid-cols-1 gap-4 md:grid-cols-2"}, "children": [
                    col(
                        card("Caption", "Style, instruments, mood, voice and tempo.",
                             {"type": "TextArea", "props": {"bind": "caption", "rows": 3, "placeholder": CAPTION}}),
                        card("Lyrics", "Section tags like [Verse] and [Chorus]. Leave empty for an instrumental.",
                             {"type": "TextArea", "props": {"bind": "lyrics", "rows": 16, "placeholder": LYRICS}}),
                    ),
                    col(
                        card("Duration", "0 lets the model decide (up to 600 s).",
                             {"type": "Slider", "props": {"bind": "audio_duration", "min": 0, "max": 600, "step": 1, "decimals": 0}}),
                        card("Seed", "",
                             {"type": "div", "props": {"className": "flex items-end gap-2"}, "children": [
                                 {"type": "TextInput", "props": {"bind": "seed", "label": "Seed"}},
                                 {"type": "Toggle", "props": {"bind": "use_random_seed", "label": "Random seed"}},
                             ]}),
                        {"type": "Accordion", "props": {"title": "Advanced"}, "children": [
                            {"type": "Toggle", "props": {"bind": "abc", "label": "Write a musical score (ABC) first"}},
                            {"type": "Slider", "props": {"bind": "bpm", "label": "BPM (0 = from the plan)", "min": 0, "max": 240, "step": 1, "decimals": 0}},
                            {"type": "TextInput", "props": {"bind": "keyscale", "label": "Key", "placeholder": "B♭ major"}},
                            {"type": "Slider", "props": {"bind": "timesignature", "label": "Beats per bar (0 = from the plan)", "min": 0, "max": 12, "step": 1, "decimals": 0}},
                            {"type": "Radio", "props": {"bind": "audio_format", "label": "Format", "options": [
                                {"value": v, "label": v.upper()} for v in ("flac", "mp3", "wav")]}},
                        ]},
                        {"type": "Button", "props": {"variant": "secondary", "onClick": {"call": "host:state.reset"}},
                         "children": ["Reset Parameters"]},
                        {"type": "p", "props": {"className": "text-sm text-muted-foreground"}, "children": [
                            "Weights: ACE Music v1 Flash Community License (commercial use allowed; notify the licensor above USD 500k annual revenue). Install and start the service on the Gradio tab (Install & service)."]},
                    ),
                ]},
                {"type": "div", "props": {"className": "flex gap-2"}, "children": [
                    {"type": "AudioOutput", "props": {"label": "ACE Music Flash output"}},
                    {"type": "HyperParameters"},
                ]},
                {"type": "History", "props": {"filter": ["sendToAceMusicFlash"], "labelKey": "caption"}},
            ],
        }],
    },
}

out = Path(__file__).resolve().parent.parent / "tts_webui_extension" / "ace_music_flash" / "ui" / "page.json"
out.write_text(json.dumps(page, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("wrote", out)
