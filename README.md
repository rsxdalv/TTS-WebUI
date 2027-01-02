<h1 align="center">TTS WebUI</h1>

<div align="center">

  <h4 align="center">

  [Download Installer](https://github.com/rsxdalv/TTS-WebUI/releases/download/v0.0.0/tts-webui-installer.zip) ||
  [Installation](#installation) ||
  [Docker Setup](#docker-setup) ||
  [Silly Tavern](#integrations) ||
  [Extensions](#extensions) ||
  [Feedback / Bug reports](https://forms.gle/2L62owhBsGFzdFBC8)

  </h4>

  [![banner](./documentation/screenshots/banner.png)](https://github.com/rsxdalv/tts-webui)

  [![GitHub stars](https://img.shields.io/github/stars/rsxdalv/tts-webui?style=social)](https://github.com/rsxdalv/tts-webui/stargazers)
  [![GitHub](https://img.shields.io/github/license/rsxdalv/tts-webui)](https://github.com/rsxdalv/tts-webui/blob/main/LICENSE)
  [![Discord](https://img.shields.io/discord/1258772280071295018?label=discord&logo=discord&logoColor=white)](https://discord.gg/V8BKTVRtJ9)
  [![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/rsxdalv/tts-webui/blob/main/documentation/notebooks/google_colab.ipynb)
  [![GitHub forks](https://img.shields.io/github/forks/rsxdalv/tts-webui?style=social)](https://github.com/rsxdalv/tts-webui/network/members)
  [![YouTube](https://img.shields.io/badge/YouTube-%23FF0000.svg?logo=YouTube&logoColor=white)](https://www.youtube.com/@TTS-WebUI)

</div>

<div align="center">

## Videos

</div>

| [![Watch the video](https://img.youtube.com/vi/JXojhFjZ39k/sddefault.jpg)](https://youtu.be/JXojhFjZ39k) | [![Watch the video](https://img.youtube.com/vi/YvM3DdRHDsI/sddefault.jpg)](https://youtu.be/YvM3DdRHDsI) | [![Watch the video](https://img.youtube.com/vi/_0rftbXPJLI/sddefault.jpg)](https://youtu.be/_0rftbXPJLI) |
| :------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------: |

<div align="center">

## Examples

</div>


| <video src="https://github.com/user-attachments/assets/16ac948a-fe98-49ad-ad87-19c41fe7e65e" width="300"></video> | <video src="https://github.com/user-attachments/assets/55bde4f7-bbcc-4ecf-8f94-b315b9d22e74" width="300"></video> | <video src="https://github.com/user-attachments/assets/fcee8906-a101-400d-8499-4e72c7603042" width="300"></video> |
| :-----------------------------------------: | :-----------------------------------------: | :-------------------------------: |

<div align="center">

## Screenshots

</div>

| ![react_1](./documentation/screenshots/react_ui%20(1).png) | ![react_2](./documentation/screenshots/react_ui%20(2).png) | ![react_3](./documentation/screenshots/react_ui%20(3).png) |
| :-----------------------------------------: | :-----------------------------------------: | :-------------------------------: |

<div align="center">

## Supported Models

| Text-to-speech                                                                      | Audio/Music Generation                                                                | Audio Conversion/Tools                                                       |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [Bark](https://github.com/suno-ai/bark)                                             | [MusicGen](https://github.com/facebookresearch/audiocraft/blob/main/docs/MUSICGEN.md) | [RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) |
| [Tortoise](https://github.com/neonbjb/tortoise-tts)                                 | [MAGNeT](https://github.com/facebookresearch/audiocraft/blob/main/docs/MAGNET.md)     | [Demucs](https://github.com/facebookresearch/demucs)                         |
| [Maha TTS](https://github.com/dubverse-ai/MahaTTS)                                  | [Stable Audio](https://github.com/Stability-AI/stable-audio-tools)                    | [Vocos](https://github.com/gemelo-ai/vocos)                                  |
| [MMS](https://github.com/facebookresearch/fairseq/blob/main/examples/mms/README.md) | [Riffusion\*](https://github.com/riffusion/riffusion-hobby)                           | [Whisper](https://github.com/openai/whisper)                                 |
| [Vall-E X](https://github.com/Plachtaa/VALL-E-X)                                    | [AudioCraft Mac\*](https://github.com/trizko/audiocraft)                              | [AP BWE](https://github.com/yxlu-0102/AP-BWE)                                |
| [StyleTTS2](https://github.com/sidharthrajaram/StyleTTS2)                           | [AudioCraft Plus\*](https://github.com/GrandaddyShmax/audiocraft_plus)                | [Resemble Enhance](https://github.com/resemble-ai/resemble-enhance)          |
| [SeamlessM4T](https://github.com/facebookresearch/seamless_communication)           | [ACE-Step\*](https://github.com/ACE-Step/ACE-Step)                                    | [Audio Separator](https://github.com/nomadkaraoke/python-audio-separator)    |
| [XTTSv2\*](https://github.com/coqui-ai/TTS)                                         | [Song Bloom\*](https://github.com/rsxdalv/tts_webui_extension.song_bloom)             | [PyRNNoise\*](https://github.com/rsxdalv/tts_webui_extension.pyrnnoise)      |
| [MARS5\*](https://github.com/camb-ai/mars5-tts)                                     |                                                                                       | [MiMo Audio\*](https://github.com/rsxdalv/tts_webui_extension.mimo_audio)    |
| [F5-TTS\*](https://github.com/SWivid/F5-TTS)                                        |                                                                                       |                                                                              |
| [Parler TTS\*](https://github.com/huggingface/parler-tts)                           |                                                                                       |                                                                              |
| [OpenVoice\*](https://github.com/myshell-ai/OpenVoice)                              |                                                                                       |                                                                              |
| [OpenVoice V2\*](https://github.com/myshell-ai/OpenVoice)                           |                                                                                       |                                                                              |
| [Kokoro TTS\*](https://github.com/hexgrad/kokoro)                                   |                                                                                       |                                                                              |
| [DIA\*](https://github.com/nari-labs/dia)                                           |                                                                                       |                                                                              |
| [CosyVoice\*](https://github.com/FunAudioLLM/CosyVoice)                             |                                                                                       |                                                                              |
| [GPT-SoVITS\*](https://github.com/X-T-E-R/GPT-SoVITS-Inference)                     |                                                                                       |                                                                              |
| [Piper TTS\*](https://github.com/rhasspy/piper)                                     |                                                                                       |                                                                              |
| [Kimi Audio 7B Instruct\*](https://github.com/Dao-AILab/Kimi-Audio)                 |                                                                                       |                                                                              |
| [Chatterbox\*](https://github.com/rsxdalv/chatterbox)                               |                                                                                       |                                                                              |
| [VibeVoice\*](https://github.com/rsxdalv/tts_webui_extension.vibevoice)             |                                                                                       |                                                                              |
| [Kitten TTS\*](https://github.com/rsxdalv/tts_webui_extension.kitten_tts)           |                                                                                       |                                                                              |
| [Index-TTS2\*](https://github.com/rsxdalv/tts_webui_extension.index_tts)            |                                                                                       |                                                                              |
| [VoxCPM\*](https://github.com/rsxdalv/tts_webui_extension.vox_cpm)                  |                                                                                       |                                                                              |
| [FireRedTTS2\*](https://github.com/rsxdalv/tts_webui_extension.fireredtts2)         |                                                                                       |                                                                              |
| [MegaTTS3\*](https://github.com/rsxdalv/tts_webui_extension.megatts3)               |                                                                                       |                                                                              |
| [MiniMax Cloud TTS](https://www.minimaxi.com) (built-in)                            |                                                                                       |                                                                              |

\* These models are not installed by default, instead they are available as extensions.

</div>


## Installation

### Using winget (Windows, recommended)

```powershell
winget install tts-webui
```

Open a new terminal, then start it with the folder you want TTS WebUI installed in:

```powershell
tts-webui --root "$HOME\tts-webui"
```

The launcher page opens and downloads the app into that folder. Pass the same `--root` every time: without it, the files end up in winget's own `Links` folder.

This replaces TTS WebUI Ignition. If you installed Ignition through winget, `winget upgrade TTS-WebUI.Ignition` moves you to `tts-webui`.

For Linux and macOS, download the binary for your system from the [tts-webui release](https://github.com/rsxdalv/TTS-WebUI/releases/tag/core-v3.0.0), put it in the folder you want to install into, make it executable and run it.

### Using the zip

* Download the [latest version](https://github.com/rsxdalv/TTS-WebUI/releases/download/v0.0.0/tts-webui-installer.zip) and extract it.
* Start the launcher: run `tts-webui.exe` on Windows, `./tts-webui launch --start` on Linux (`tts-webui-linux-<amd64|arm64>` if the binary has that name), or double-click `start_tts_webui.command` on macOS. It starts the app and opens the React UI at http://localhost:7770.
* There is no base environment to install. Each engine is installed from the launcher's Extensions page into its own venv: it asks for the GPU/Chip you are using, then fetches uv and the engine. Each model needs 2-8 GB on top of that.
* Coming from the old installer (micromamba, `installer_files/`)? Its environment is not used any more. Extract the zip into a new folder and install your engines there, then, with both stopped, copy over `outputs/`, `favorites/`, `collections/`, `voices/`, `data/`, `config.json`, `.env` and `.env.user`, whichever you have. A Hugging Face cache outside the old folder is reused as it is. Nothing deletes the old folder for you.

### Manual installation

Prerequisites:
* git
* Go 1.27 (to build the launcher; the zip ships it built)
* (Optional) NodeJS 22.9.0 to build the React UI yourself

1. Clone the repository:
   ```bash
   git clone https://github.com/rsxdalv/tts-webui.git
   cd tts-webui
   ```

2. Get the Go launcher, which runs the app (the zip ships `tts-webui.exe` and `tts-webui-<linux|macos>-<amd64|arm64>`; or build it):
   ```bash
   cd core && go build -o ../tts-webui ./cmd/tts-webui && cd ..
   ```

3. Build the React UI (the zip has it built):
   ```bash
   cd frontend
   npm install
   npm run build:static
   cd ..
   ```

4. Start the app, and install the engines you use from the Extensions page. Python, uv and ffmpeg are fetched into the folder; each engine gets its own venv:
   ```bash
   ./tts-webui launch --start
   ```

### Docker Setup

tts-webui can also be ran inside of a Docker container. Using CUDA inside of docker requires [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html). To get started, pull the image from GitHub Container Registry:

```
docker pull ghcr.io/rsxdalv/tts-webui:main
```

Once the image has been pulled it can be started with Docker Compose:
One port, 7770 (env:TTS_PORT): the React UI is at `/`, engine pages are under `/<package>/`.

```
docker compose up -d
```

The first generation with a model downloads it, which can take a long time. See [Following model downloads](#following-model-downloads).

#### Installing engines in Docker

The image ships no engine. Installing one is done on the control port (7999), which listens inside the container only until you open it:

1. Start the container once, then add this to `data/config/config.json` (keep the rest of the file):
   ```json
   "proxy": { "control_loopback_only": false }
   ```
2. In `docker-compose.yml`, uncomment `- 127.0.0.1:7999:7999`.
3. Run `docker compose up -d --force-recreate` and open http://127.0.0.1:7999.

The control port has no password and can install and run code. With this setting other containers on the same Docker network can reach it too, and with `network_mode: host` your whole network can, so leave it off in those setups.

#### Following model downloads

A container has no terminal to watch, so the app shows it:

- While a page is generating, a notice says which model is being downloaded, how much has arrived and how fast. When Hugging Face gives the file's size it also says how far along it is (not for private or gated models, or offline). This covers the Hugging Face cache and torch.hub, on the React pages and the Mirror and Lite views; Gradio's own pages show what Gradio shows.
- The engine's console, with its progress bars and errors, is under **Settings** on the engine's page. It is answered only to the computer the app runs on, and a browser reaching a container's published port does not count as that, so in Docker it needs the control port: open it as under [Installing engines in Docker](#installing-engines-in-docker), then use the engine's page at http://127.0.0.1:7999.

`docker logs tts-webui` shows the app's own messages, not what the engines print while they work.

#### Updating, and what is kept

```
docker compose pull
docker compose up -d
```

This recreates the container. `data/` (with `config.json`, `.env` and `.env.user` in `data/config/`), `outputs/` and `favorites/` are folders on your machine and stay. Installed engines, installed extensions and the Hugging Face download cache are inside the container and are removed with it, unless you uncomment the named volumes in `docker-compose.yml`.

#### Building the image yourself
If you wish to build your own docker container, you can use the included Dockerfile:

```
docker build -t tts-webui .
```
Please note that the docker-compose needs to be edited to use the image you just built.


## Changelog

May:
* Add virtual environment system (uv), preventing extension conflicts.

April:
* Add torchcodec CPU to requirements
* Upgrade PyTorch to 2.11.0
* Update pin TorchAudio to 2.7.0

March:
* feat: Next.js 13.5 → 16.2.1 Upgrade

December:
* Minor bug fixes and improvements
* refactor: extract bark config loading to separate function from WebUI
* chore: remove postgres from tts-webui as it is a heavy dependency not needed for most users
* feat: add database API server to manage generated audio files and metadata

November:
* Add extension marketplace directly in the Gradio UI using iframe
* Move voices-tortoise to voices/tortoise/ (and maha-tts to voices/maha_tts/)
* feat: add comprehensive test suite for tts_webui modules
* feat: implement install button for extension marketplace
* feat: add button to check dependencies in extension management UI
* feat(cli): add extension-manager command to launch GUI tool
* chore: remove uv from google colab
* chore: move logging directory to installer_scripts/logs/
* feat: add ability to disable decorator extensions via config.json

October:
* Update Gradio to 5.49.1
* Update @gradio/client to 1.19.1
* Fix Chatterbox installation issues, paths and streaming errors in Silly Tavern
* Create new extension category - Conversational AI
* Reorganize environment variables, new dotenv manager
* Convert more of the UI into extensions and simplify base server
* Add API_KEY to OpenAI TTS API extension
* feat: support new extensions format - tabsInGroups
* feat: add External Extensions Installer to manage and install external extensions via JSON
* feat: Add links to TTS WebUI Extension Catalog in documentation and installer UI
* feat: Add Log Viewer extension to view and manage log files

## Past Changes

See the [2025 Changelog](./documentation/changelog-2025.md) for a detailed list of changes in 2025.

See the [2024 Changelog](./documentation/changelog-2024.md) for a detailed list of changes in 2024.

See the [2023 Changelog](./documentation/changelog-2023.md) for a detailed list of changes in 2023.

## Extensions

Extensions are available to install from the webui itself, or using React UI. They can also be installed using the launcher's Extensions page (`tts-webui launch`, then Extensions) or the External Extensions Installer (a built-in tool for adding custom extensions from JSON).

Internally, extensions are just python packages that are installed using pip. Multiple extensions can be installed at the same time, but there might be compatibility issues between them. After installing or updating an extension, you need to restart the app to load it.

For a curated list of community-created extensions, visit the [TTS WebUI Extension Catalog](https://rsxdalv.github.io/tts-webui-extension-catalog/). You can also find information on publishing your own extensions there.

To update an installed extension, press Check update, then Update, on its entry on the Extensions page, and restart the app.


## Integrations

### Silly Tavern

1. Install the engine you want to use (for example Kokoro) from the Extensions page. The OpenAI-compatible API itself is built in.
2. Open Settings > OpenAI TTS API, press "Start the API" and check it with "Try it". Turn on "Start the API with the app" to keep it on. Without an API key it listens on this computer only.

3. Once you can see the audio generates successfully, go to Silly Tavern, and add a new TTS API
   Default provider endpoint: `http://localhost:7778/v1/audio/speech`
   ![silly-tavern-tts-api](./documentation/screenshots/silly-tavern-tts-api.png)
4. Test it out!

### Text Generation WebUI (oobabooga/text-generation-webui)

1. Install https://github.com/rsxdalv/text-to-tts-webui extension in text-generation-webui
2. Start the API in TTS WebUI (steps 1 and 2 above)
3. Configure using the panel: ![oobaboooga-text-to-tts-webui](./documentation/screenshots/oobaboooga-text-to-tts-webui.png)

### OpenWebUI 

1. Install an engine in TTS WebUI
2. Start the API (steps 1 and 2 under Silly Tavern)
3. Once you can see the audio generates successfully, go to OpenWebUI, and add a new TTS API
   Default provider endpoint: `http://localhost:7778/v1/audio/speech`
4. Test it out!
![openwebui](./documentation/screenshots/openwebui.png)

### OpenAI Compatible APIs

Using the instructions above, you can start the built-in OpenAI compatible API, and use it with Silly Tavern or other OpenAI compatible clients.

`[pause:500]` in the input adds 500 ms of silence (`[pause:1.5s]` is in seconds) with any model the API serves; see [Pause tags](./documentation/core-rewrite/OPENAI-API.md#pause-tags).

## Compatibility / Errors

### Red messages in console
These messages:
```
---- requires ----, but you have ---- which is incompatible.
```
Are completely normal. It's both a limitation of pip and because this Web UI combines a lot of different AI projects together. Since the projects are not always compatible with each other, they will complain about the other projects being installed. This is normal and expected. And in the end, despite the warnings/errors the projects will work together.
It's not clear if this situation will ever be resolvable, but that is the hope.


## Extra Voices for Bark, Prompt Samples
<div align="center">

[![PromptEcho](https://github.com/user-attachments/assets/d26f76e9-0edf-43b9-b958-1167a867b781)](https://ttswebui.com/promptecho/)

[![Bark Speaker Directory](https://github.com/user-attachments/assets/775bd2fe-cf69-44f3-b77a-427338f77848)](https://rsxdalv.github.io/bark-speaker-directory/)

</div>

## Bark Readme
[README_Bark.md](./documentation/README_Bark.md)

## Info about managing models, caches and system space for AI projects
https://github.com/rsxdalv/tts-webui/discussions/186#discussioncomment-7291274



## Open Source Libraries

<details>
<summary>This project utilizes the following open source libraries:</summary>

- **suno-ai/bark** - [MIT License](https://github.com/suno-ai/bark/blob/main/LICENSE)
  - Description: Inference code for Bark model.
  - Repository: [suno/bark](https://github.com/suno-ai/bark)

- **tortoise-tts** - [Apache-2.0 License](https://github.com/neonbjb/tortoise-tts/blob/master/LICENSE)
  - Description: A flexible text-to-speech synthesis library for various platforms.
  - Repository: [neonbjb/tortoise-tts](https://github.com/neonbjb/tortoise-tts)

- **ffmpeg** - [LGPL License](https://github.com/FFmpeg/FFmpeg/blob/master/LICENSE.md)
  - Description: A complete and cross-platform solution for video and audio processing.
  - Repository: [FFmpeg](https://github.com/FFmpeg/FFmpeg)
  - Use: Encoding Vorbis Ogg files

- **ffmpeg-python** - [Apache 2.0 License](https://github.com/kkroening/ffmpeg-python/blob/master/LICENSE)
  - Description: Python bindings for FFmpeg library for handling multimedia files.
  - Repository: [kkroening/ffmpeg-python](https://github.com/kkroening/ffmpeg-python)

- **audiocraft** - [MIT License](https://github.com/facebookresearch/audiocraft/blob/main/LICENSE)
  - Description: A library for audio generation and MusicGen.
  - Repository: [facebookresearch/audiocraft](https://github.com/facebookresearch/audiocraft)

- **vocos** - [MIT License](https://github.com/charactr-platform/vocos/blob/master/LICENSE)
  - Description: An improved decoder for encodec samples
  - Repository: [charactr-platform/vocos](https://github.com/charactr-platform/vocos)

- **RVC** - [MIT License](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI/blob/main/LICENSE)
  - Description: An easy-to-use Voice Conversion framework based on VITS.
  - Repository: [RVC-Project/Retrieval-based-Voice-Conversion-WebUI](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI)
</details>

## Ethical and Responsible Use
This technology is intended for enablement and creativity, not for harm.

By engaging with this AI model, you acknowledge and agree to abide by these guidelines, employing the AI model in a responsible, ethical, and legal manner.
- Non-Malicious Intent: Do not use this AI model for malicious, harmful, or unlawful activities. It should only be used for lawful and ethical purposes that promote positive engagement, knowledge sharing, and constructive conversations.
- No Impersonation: Do not use this AI model to impersonate or misrepresent yourself as someone else, including individuals, organizations, or entities. It should not be used to deceive, defraud, or manipulate others.
- No Fraudulent Activities: This AI model must not be used for fraudulent purposes, such as financial scams, phishing attempts, or any form of deceitful practices aimed at acquiring sensitive information, monetary gain, or unauthorized access to systems.
- Legal Compliance: Ensure that your use of this AI model complies with applicable laws, regulations, and policies regarding AI usage, data protection, privacy, intellectual property, and any other relevant legal obligations in your jurisdiction.
- Acknowledgement: By engaging with this AI model, you acknowledge and agree to abide by these guidelines, using the AI model in a responsible, ethical, and legal manner.

## License

### Codebase and Dependencies

The codebase is licensed under MIT. However, it's important to note that when installing the dependencies, you will also be subject to their respective licenses. Although most of these licenses are permissive, there may be some that are not. Therefore, it's essential to understand that the permissive license only applies to the codebase itself, not the entire project.

That being said, the goal is to maintain MIT compatibility throughout the project. If you come across a dependency that is not compatible with the MIT license, please feel free to open an issue and bring it to our attention.

Known non-permissive dependencies:
| Library     | License           | Notes                                                                                     |
|-------------|-------------------|-------------------------------------------------------------------------------------------|
| encodec     | CC BY-NC 4.0      | Newer versions are MIT, but need to be installed manually                                  |
| diffq       | CC BY-NC 4.0      | Optional in the future, not necessary to run, can be uninstalled, should be updated with demucs |
| lameenc     | GPL License       | Future versions will make it LGPL, but need to be installed manually                      |
| unidecode   | GPL License       | Not mission critical, can be replaced with another library, issue: https://github.com/neonbjb/tortoise-tts/issues/494 |


### Model Weights
Model weights have different licenses, please pay attention to the license of the model you are using.

Most notably:
- Bark: MIT
- Tortoise: *Unknown* (Apache-2.0 according to repo, but no license file in HuggingFace)
- MusicGen: CC BY-NC 4.0
- AudioGen: CC BY-NC 4.0
