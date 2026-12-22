# winget package for tts-webui.exe

Package id: `TTS-WebUI.Ignition` (kept from the retired Ignition launcher so `winget upgrade` moves its users to
`tts-webui.exe`; ids cannot be renamed). Display name `TTS WebUI`, moniker `tts-webui`, command alias `tts-webui`,
so users type `winget install tts-webui`. The last Ignition version was 2.2.0.0; this package starts at 3.0.0.

## Where it installs

winget puts the program in `WinGet\Packages\...` with a link in `WinGet\Links`. Run without `--root`, it installs the
app into `%LOCALAPPDATA%\TTS-WebUI`, not into either of those (3.0.0 used `WinGet\Links`). The program carries the
app's files and writes them there. The in-app update never replaces a program winget installed; it says to run
`winget upgrade`, so winget users get changes through a new release here. `winget uninstall` removes the program and
leaves `%LOCALAPPDATA%\TTS-WebUI`.

## Release and submit

1. Tag and push: `git tag core-v3.0.0 && git push origin core-v3.0.0`. The `Release core (tts-webui.exe)` workflow
   tests, builds the six binaries, attaches them with `SHA256SUMS.txt` to a release (not marked Latest), and uploads
   the generated manifests as the workflow artifact `winget-manifests-3.0.0`.
2. Download that artifact. Check the installer URLs open and the hashes match `SHA256SUMS.txt`.
3. Submit a PR to `microsoft/winget-pkgs` with the three files in
   `manifests/t/TTS-WebUI/Ignition/3.0.0/`. Either copy them into a fork by hand, or
   `wingetcreate submit <artifact folder>` (needs a GitHub token).
4. Once merged (the bot validates, then a moderator approves), change the README install section to
   `winget install tts-webui` and add the "retired" note to the `tts-webui-ignition` repo.

Later versions: run the same release. The id already exists, so these are plain version updates; automation
(e.g. a `winget-releaser` action with a token secret) can be added once one has merged.

File names matter to the validator: the version manifest is `TTS-WebUI.Ignition.yaml`, the others are
`.installer.yaml` and `.locale.en-US.yaml`. `winget validate` does not check this.

## Try the generator locally

```sh
bash packaging/winget/generate.sh 3.0.0 core-v3.0.0 <dir with tts-webui-windows-{amd64,arm64}.exe> out
winget validate --manifest out
```
