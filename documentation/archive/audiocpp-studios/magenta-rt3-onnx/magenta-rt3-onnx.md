# Magenta RealTime 3: can the JAX model go to ONNX? (spike, 2026-12-10)

Tools: `jax2onnx` 0.19.2 (onnx 1.23.2, onnxruntime), `magenta-rt` 3.0.0, jax 0.12.1, Linux CPU. Weights: the official `mrt3_base.safetensors` (fp32).

## Result in one table

| Piece | Converts? | Checked how |
|---|---|---|
| **SpectroStream decoder, neural part** (codes to the decoder's `[T, 480, 4]` spectrogram, 61.7M parameters) | **Yes**, 715 ONNX nodes (Conv 27, ConvTranspose 13, Elu 31 ...), runs in onnxruntime | vs JAX, 25 random frames: max abs diff 0.0066 on values of RMS 103 |
| **Inverse STFT** (the last stage) | **No as is**: it views float pairs as `complex64` (`v.view(complex)`) and ONNX has no complex type; the FFT plugin refuses | the hybrid (ONNX neural part, then JAX inverse STFT) matches the full JAX decode to a max abs diff of 4.3e-5 on a waveform of RMS 0.105 |
| **The whole per-frame step** (2.37B parameters, 22,106 operations, 61 distinct primitives) | **Not yet.** Traces after a workaround, then stops at `bitcast_convert_type` | see below |

## What had to be worked around
1. **`jnp.shape` is a traced array under jax2onnx.** jax2onnx replaces `jnp.shape` with a primitive, and `sequence_layers` does Python arithmetic on shapes (`in_features % groups != 0` in `convolution.py`), so tracing fails with `TracerBoolConversionError`. The script gives the `sequence_layers` and `magenta_rt.jax` modules a `jnp` whose `shape`, `ndim` and `size` are static and which delegates everything else. After that the whole step traces (13 s).
2. **Complex numbers.** The decoder's last stage must be split off (above). Not solved inside ONNX; ONNX's own `DFT` operator takes complex as a trailing dimension of 2, which is exactly the pair layout the model produces before the bitcast, so a hand-written inverse STFT graph looks possible. Not tried.
3. **Random sampling.** The full step stops at `lax.bitcast_convert_type`, which jax2onnx lowers to ONNX `BitCast` (opset 26; it ran at 23). The 12 `bitcast_convert_type` operations match the 12 `random_bits` ones: JAX turns threefry bits into uniform floats with a bitcast. The sampler's randomness has to leave the graph (take the uniform noise as an input); that means changing the sampling layer inside `magenta_rt`, not tried.

## What else would stand in the way of the whole step
- 9.5 GB of fp32 weights exceed ONNX's 2 GB protobuf limit: external data files, or weights passed as inputs as in the attempt here.
- 22 MiB of carried state in 206 arrays (the KV caches) become explicit inputs and outputs on every 40 ms frame.
- `sort`, `argmax`, `gather`, `cumsum`, `conv_general_dilated` and `fft` all occur in the step (jax2onnx has a plugin for each of the 61 primitives by name; correctness of each was not checked beyond the decoder).
- Speed was not measured beyond the decoder: onnxruntime CPU ran the 1 s decoder test in 0.76 s (JAX CPU: 1.2 s).

## Verdict
The neural vocoder half converts and is numerically faithful, so a SpectroStream-decoder-only ONNX is real. The transformer, which is 97% of the parameters and all of the cost, is not converted: it needs a modified sampler and external-data handling, and it would then have to beat audio.cpp (Q8_0: 3.3 GiB, 9x slower than real time on 4 CPU threads) to be worth it. Not a shortcut. A bounded next step is the depth decoder (6 layers, 1024 dims) and the temporal decoder converted with the noise fed in, compared with JAX layer by layer.

Reproduce the decoder result: `spectrostream_decoder_to_onnx.py` in this folder (about 25 s; 2 GiB of RAM).
