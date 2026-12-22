# External Extensions

This document explains how to use the external extensions feature to add custom extensions without modifying the main `extensions.json` file.

## Overview

The TTS WebUI supports loading extensions from multiple sources:

1. The main `extensions.json` file (included in the repository)
2. An optional `extensions.external.json` file (gitignored, for your custom extensions)

This allows you to add your own extensions without modifying the main extensions file, making it easier to update the application without conflicts.

## Discovering Extensions

You can browse and discover available extensions from the TTS WebUI Extension Catalog at [https://rsxdalv.github.io/tts-webui-extension-catalog/](https://rsxdalv.github.io/tts-webui-extension-catalog/).

This online catalog provides a curated list of community-created extensions that can be added to your TTS WebUI installation.

### Contributing Extensions

To add your own extension to the catalog, you can submit a pull request on the GitHub repository at [https://github.com/rsxdalv/tts-webui-extension-catalog/pulls](https://github.com/rsxdalv/tts-webui-extension-catalog/pulls). Follow the repository's contribution guidelines to submit your extension for review and inclusion.

## How to Use

### Creating the External Extensions File

You can create an `extensions.external.json` file in the root directory of the application. This file should have the same structure as the main `extensions.json` file.

### Structure of the External Extensions File

The external extensions file should have the following structure. You can define interface extensions in two equivalent
ways:

1) Flat list (legacy), here with a decorator beside it:

```json
{
    "tabs": [
        {
            "package_name": "extension_custom_example",
            "name": "Custom Example Extension",
            "version": "1.0.0",
            "requirements": "git+https://github.com/example/extension_custom_example@main",
            "description": "This is an example of a custom extension",
            "extension_type": "interface",
            "extension_class": "tools",
            "author": "Your Name",
            "extension_author": "Your Name",
            "license": "MIT",
            "website": "https://github.com/example/extension_custom_example",
            "extension_website": "https://github.com/example/extension_custom_example",
            "extension_platform_version": "0.0.1"
        }
    ],
    "decorators": [
        {
            "package_name": "extension_custom_decorator_example",
            "name": "Custom Decorator Example",
            "version": "1.0.0",
            "requirements": "git+https://github.com/example/extension_custom_decorator_example@main",
            "description": "This is an example of a custom decorator extension",
            "extension_type": "decorator",
            "extension_class": "outer",
            "author": "Your Name",
            "extension_author": "Your Name",
            "license": "MIT",
            "website": "https://github.com/example/extension_custom_decorator_example",
            "extension_website": "https://github.com/example/extension_custom_decorator_example",
            "extension_platform_version": "0.0.1"
        }
    ]
}
```

2) Grouped lists (new):

Use `tabsInGroups` to organize tabs into named groups. The app will automatically flatten all groups into a single list for rendering. If both `tabs` and `tabsInGroups` are present, they will be combined with duplicates removed by `package_name`.

```json
{
    "tabsInGroups": {
        "text_to_speech": [
            {
                "package_name": "extension_custom_example",
                "name": "Custom Example Extension",
                "version": "1.0.0",
                "requirements": "git+https://github.com/example/extension_custom_example@main",
                "description": "This is an example of a custom extension",
                "extension_type": "interface",
                "extension_class": "text-to-speech",
                "author": "Your Name",
                "extension_author": "Your Name",
                "license": "MIT",
                "website": "https://github.com/example/extension_custom_example",
                "extension_website": "https://github.com/example/extension_custom_example",
                "extension_platform_version": "0.0.1"
            }
        ],
        "audio_tools": []
    }
}
```

### Merging Behavior

The interface list is merged from three layers, the first entry per `package_name` winning:

1. `extensions.external.json` (your file, if it exists)
2. the web catalog: the copy built into the exe (`core/internal/serverpy/extcatalog/catalogdata/`) or the one fetched from GitHub
3. `extensions.json` in the project root

So an entry in your file replaces the same package from the other two. Editing an entry of the root `extensions.json`
that the web catalog also lists has no effect, except for the keys the app decides (`appFields` in
`core/internal/serverpy/extcatalog/appfields.go`: `proxy`, `python`, `torch`, `env`, `openai_model`, `validation`,
`react_page`, `extra_requirements` and the like), which the root file sets whichever layer the entry came from. A Go test
(`TestAppListAgreesWithTheEmbeddedCatalog`) fails when an entry that is in the root file and in `catalogdata/` differs in
any other key: change both. `"extra_requirements": ["librosa"]` lists packages an engine imports and does not declare;
they are added to the entry's `requirements`. Within a file, `tabs` and the groups of `tabsInGroups` are read as one list.
The code is `Store.Interface` in `catalog.go`.

### There is no Gradio host

Since 2026-11-29 there is no Gradio host (it drew no extension tabs before it was removed): the React UI lists every
interface entry of the catalog, external file included, and opens an own-venv engine (`"proxy": "native"`) through its
engine page. Starting the own-venv entries that are enabled, installed and set to autostart is the Go core's
(`core/internal/launcher/autostart.go`, at app start). An external entry that would run inside a Gradio host (no `"proxy": "native"`) has nothing to run in: make it
an own-venv extension. `react_page` below no longer changes what Python does (there is no host and no tab to skip); the React menu still reads it.

### Entries that have a React page, and planned entries

Two keys of the main `extensions.json` describe how the React UI shows an entry:

- `"react_page": "/onnx"` on an entry: the React UI has a page that replaces the entry's Gradio tab. The entry stays in the lists (install, uninstall, enable, disable) and the React menu shows the page, not an engine page. Used for Kitten TTS nano (`/onnx`) and the Huggingface Cache Manager (`/extensions/huggingface_cache_manager`).
- `"openai_model": "mms"` on an own-venv engine (`"proxy": "native"`): the model name the OpenAI TTS API serves from that engine. A request for that model starts the engine, which registers it through the harness (`OPENAI_PROXY_HOST`), and the model is listed while the engine is installed. Only engines that implement the harness should have it. How the request path uses it: `documentation/core-rewrite/OPENAI-API.md`.
- A top-level `"planned"` list: entries that are not available yet (the repository does not exist, or it is a job for the launcher). The app ignores the list; it is where an entry waits until it has an installer or a page, then moves into `tabsInGroups`. Each entry has a `note` saying what is missing.
