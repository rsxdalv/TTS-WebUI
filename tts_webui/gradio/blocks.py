import html
import os

import gradio as gr

from tts_webui.gradio import startup
from tts_webui.gradio.css import full_css
from tts_webui.gradio.get_theme import get_theme
from tts_webui.gradio.openai_api_endpoints import register_openai_api_endpoints

# The React UI shows the Gradio page in a frame: ?embed=1 hides the page header
# and tightens the layout (.tts-embed in tts_webui.css).
embed_head = r"""
<script>
(function () {
  var p = new URLSearchParams(location.search);
  // Embedded in the React UI: tts_webui.css (.tts-embed) uses the full width.
  if (p.get("embed") === "1") document.documentElement.classList.add("tts-embed");
})();
</script>
"""


def main_block(config):
    with gr.Blocks(
        css=full_css,
        title="TTS WebUI - Gradio",
        head=embed_head,
        analytics_enabled=False,  # it broke too many times
        theme=get_theme(config),
    ) as blocks:
        # Where the React UI is. The launcher sets TTS_REACT_UI_URL ("/" when the
        # router serves it on the same port as these pages).
        react_ui_url = html.escape(
            os.environ.get("TTS_REACT_UI_URL", "http://localhost:3000"), quote=True
        )
        gr.HTML(
            f"""
        <div style="display: flex; align-items: baseline; gap: 1rem; font-family: sans-serif;">
            <h1>TTS WebUI</h1>
            | <h4>(The Gradio UI has no tools of its own any more: use the React UI)</h4>
            | <h3><a href="{react_ui_url}">React UI</a></h3>
            | <h3><a href="https://forms.gle/2L62owhBsGFzdFBC8">Feedback / Bug reports</a></h3>
            | <h3><a href="https://discord.gg/V8BKTVRtJ9">Discord Server</a></h3>
        </div>
        """,
            elem_id="tts-header",
        )

        # No tabs: the host starts the legacy OpenAI TTS API server and the
        # autostart engines (startup.py).
        startup.start(config)

        # No tab: the endpoints the Go core calls for the OpenAI TTS API page.
        register_openai_api_endpoints()

    print("\nGradio UI loaded")

    return blocks


if __name__ == "__main__":
    from tts_webui.config.config import config

    main_block(config).launch(
        server_port=7770,
    )
