"""Shim of the gradio_iconbutton component package: a Button with an icon prop."""

import gradio as gr


class IconButton(gr.Button):
    _type = "iconbutton"  # what Gradio calls it in /config
    _config_defaults = {"variant": "secondary"}

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
