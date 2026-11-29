# History (Outputs) page and the generation metadata

The page is `frontend/src/pages/outputs/paged.tsx` (route `/outputs/<collection>`); a card is `GenerationCard.tsx`,
the field handling is `generationView.ts` (tested in `generationView.test.ts`). Data comes from the Go routes
`/api/go-data/outputs-page/<collection>` and the actions in `functions/historyActions.ts`. A generation is a folder
`outputs/<date>__<model>__<title>/` with `<same>.{wav|ogg,json,png}`; the card shows what the `.json` says.

## Where a generation was made: `_source`

A new generation may carry an optional object in its metadata, and its card then links back (the model badge, with an
arrow, opens the page):

```json
"_source": { "page": "/assistant", "package": "tts_webui_extension.kokoro" }
```

- `page` is written by the Go side, which knows its pages: `core/internal/platform/openai/save.go`, `pageOf(label)`
  (Assistant `/assistant`, OpenAI client `/openai`, ONNX `/onnx`, audio.cpp `/audiocpp`, MiniMax
  `/text-to-speech/minimax-tts`). A label no page owns leaves the field out.
- `package` is written by the Python decorator `tts_webui/decorators/decorator_save_metadata.py`: the extension whose module
  applied the decorator (`tts_webui_extension.<name>`), found when the extension is imported. Best effort; absent when
  the decorated function does not live in an extension. Test: `python tts_webui/decorators/test_save_metadata.py`
  (run by path: the package import needs numpy).
- Python cannot know the page, so the frontend maps `package` (and the model name) to a page: `sourceOf` in
  `generationView.ts`, using `MODEL_GROUPS` (`src/data/models.ts`). An engine with no model page gets
  `/tools/engine?pkg=<package>`. Where an engine has several pages (audiocraft: Musicgen and MAGNeT) the model name picks.
- Generations made before the field existed have no `_source`; their card works the page out from the model name in
  the metadata or the folder name (the same table), so engine pages and the Go pages still link. What they cannot say
  is which of several pages of an engine was used.
- The file may come from anywhere (a copied folder), so `page` is only followed when it is a plain path inside the app
  (`/a/b?x=y`), never `//host`, a scheme or odd characters; `package` must be dotted identifiers.

Not done: the generations of extensions in other repositories get `package` only if they use this repo's decorator; the
browser-made MiniMax clip (`generateWithMiniMaxTTS.ts`) writes its own metadata without `_source` (its `_type` still
links it); "regenerate with these settings" (opening the page with the parameters filled in) would need each page to
take parameters from the link.
