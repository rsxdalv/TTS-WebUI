"""Zero-Gradio: serve an extension's Gradio tab without Gradio.

`shim/` holds stand-ins for `gradio` and `gradio_iconbutton`; `shim_harness.py` serves a tab built on
them. The Go core starts it as a second process of an engine (the "shim" variant, see
core/internal/serverpy/extprocs) with `shim/` first on PYTHONPATH, so the extension's own
`import gradio as gr` code runs unchanged. The frontend draws the tab from the description it serves
(src/zero-gradio). Nothing in this package is imported by the main app or the Gradio host.
"""
