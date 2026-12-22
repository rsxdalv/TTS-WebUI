"""SpectroStream decoder of Magenta RealTime 3 (JAX) -> ONNX with jax2onnx, checked against JAX. See magenta-rt3-onnx.md.

uv venv --python 3.12 v && uv pip install --python v/bin/python magenta-rt jax2onnx onnx onnxruntime
mkdir -p out && MAGENTA_HOME=... T=25 v/bin/python spectrostream_decoder_to_onnx.py
"""
import os, sys, time, json, struct
# MAGENTA_HOME must hold magenta-rt-v3/checkpoints/mrt3_base.safetensors (mrt checkpoints download mrt3_base --a2a), set before magenta_rt is imported
assert os.environ.get("MAGENTA_HOME"), "set MAGENTA_HOME"
import numpy as np, jax, jax.numpy as jnp
import sequence_layers.jax as sl
import flax.traverse_util as flaxtu
from safetensors import safe_open
from magenta_rt.jax import spectrostream as ss
import magenta_rt.jax.model as M
CK = os.path.join(os.environ["MAGENTA_HOME"], "magenta-rt-v3", "checkpoints", "mrt3_base.safetensors")
model = M.get_model_class("mrt3_base")()
cfg = ss.stft_spectrostream_40ms_generic_48khz_stereo_config(rvq_truncation_level=model.spectrostream.rvq_truncation_level, use_unique_codes=False)
mod = cfg.make()
flat = {}
with safe_open(CK, "numpy") as f:
    for k in f.keys():
        if k.startswith("params/soundstream/"):
            flat[tuple(k.split("/")[2:])] = jnp.asarray(f.get_tensor(k))
params = {"params": flaxtu.unflatten_dict(flat)}
print("decoder params", f"{sum(v.size for v in flat.values()):,}", flush=True)

def full_method(self, codes):  # codes int32 [B, T, 12] -> waveform [B, T*1920, 2]
    x = sl.Sequence.from_values(codes)
    x = self.quantizer.codes_to_embeddings_layer.layer(x, training=False, constants=None)
    x = self.embeddings_to_waveform_layer.layer(x, training=False, constants=None)
    return x.values
def nn_method(self, codes):  # the neural part only: codes -> the decoder's [B, T, bins, channels] real spectrogram
    x = sl.Sequence.from_values(codes)
    x = self.quantizer.codes_to_embeddings_layer.layer(x, training=False, constants=None)
    x = self.decoder.layer(x, training=False, constants=None)
    return x.values
def istft_method(self, spec):  # the rest: complex bitcast + inverse STFT + overlap-add
    x = sl.Sequence.from_values(spec)
    x = self.inverse_stft.layer(x, training=False, constants=None)
    return x.values
def full(codes): return mod.apply(params, codes, method=full_method)
def decode(codes): return mod.apply(params, codes, method=nn_method)
def istft(spec): return mod.apply(params, spec, method=istft_method)

T = int(os.environ.get("T", "25"))
rng = np.random.RandomState(0)
codes = jnp.asarray(rng.randint(0, 1024, size=(1, T, model.spectrostream.rvq_truncation_level)), dtype=jnp.int32)
full_ref = np.asarray(jax.jit(full)(codes)); print("JAX full decode", full_ref.shape, full_ref.dtype, "rms", float(np.sqrt((full_ref.astype(np.float64)**2).mean())), flush=True)
t = time.time(); ref = np.asarray(jax.jit(decode)(codes)); print("JAX nn part", ref.shape, ref.dtype, f"{time.time()-t:.1f}s", "rms", float(np.sqrt((ref**2).mean())), flush=True)
np.save("out/dec_codes.npy", np.asarray(codes)); np.save("out/dec_ref.npy", ref)


# jax2onnx replaces jnp.shape by a primitive that returns a traced array; sequence_layers does Python arithmetic on shapes.
# Give these modules a jnp whose shape/ndim/size are static and everything else the real jnp (so jax2onnx's other patches stay).
import types, importlib, pkgutil
import jax.numpy as _jnp
class _StaticShapeJnp:
    def __getattr__(self, name): return getattr(_jnp, name)
    @staticmethod
    def shape(x): return tuple(np.shape(x)) if not hasattr(x, "shape") else tuple(x.shape)
    @staticmethod
    def ndim(x): return len(_StaticShapeJnp.shape(x))
    @staticmethod
    def size(x): return int(np.prod(_StaticShapeJnp.shape(x)))
_SHIM = _StaticShapeJnp()
import sequence_layers.jax as _slj
for pkg in (_slj, ss, M):
    base = pkg.__name__
    for m in list(sys.modules.values()):
        if m is not None and getattr(m, "__name__", "").startswith(("sequence_layers.jax", "magenta_rt.jax")) and getattr(m, "jnp", None) is _jnp:
            m.jnp = _SHIM
print("shimmed", sum(1 for m in sys.modules.values() if getattr(m, "jnp", None) is _SHIM), "modules", flush=True)
from jax2onnx import to_onnx
t = time.time()
try:
    m = to_onnx(decode, [jax.ShapeDtypeStruct(codes.shape, jnp.int32)], model_name="spectrostream_decoder", return_mode="proto")
except Exception as e:
    import traceback; traceback.print_exc(); print("FAILED after", round(time.time()-t), "s:", type(e).__name__, str(e)[:1500], flush=True); sys.exit(1)
import onnx, collections
print("CONVERTED in", round(time.time()-t), "s; nodes", len(m.graph.node), flush=True)
print("ops", dict(collections.Counter(n.op_type for n in m.graph.node).most_common(30)), flush=True)
onnx.save(m, "out/spectrostream_decoder.onnx")
import onnxruntime as ort
sess = ort.InferenceSession("out/spectrostream_decoder.onnx", providers=["CPUExecutionProvider"])
iname = sess.get_inputs()[0].name
t = time.time(); out = sess.run(None, {iname: np.asarray(codes)})[0]; print("ORT", out.shape, out.dtype, f"{time.time()-t:.2f}s", flush=True)
d = np.abs(out.astype(np.float64) - ref.astype(np.float64)); print("max abs diff", d.max(), "mean", d.mean(), "ref rms", float(np.sqrt((ref.astype(np.float64)**2).mean())), flush=True)

hyb = np.asarray(jax.jit(istft)(jnp.asarray(out)))
dd = np.abs(hyb.astype(np.float64) - full_ref.astype(np.float64))
print("HYBRID (ONNX neural part + JAX inverse STFT) vs full JAX decode: max abs diff", dd.max(), "ref rms", float(np.sqrt((full_ref.astype(np.float64)**2).mean())), flush=True)
print("params in onnx (initializers):", sum(int(np.prod(t.dims)) for t in m.graph.initializer), flush=True)
