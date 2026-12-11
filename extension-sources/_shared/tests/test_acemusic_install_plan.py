import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import acemusic_install_plan as ap  # noqa: E402


def facts(platform="linux", gpu="nvidia", vram=24.0, machine="x86_64", cap="8.9"):
    return {"platform": platform, "machine": machine, "gpu": gpu, "gpu_name": "x", "vram_gb": vram, "compute_cap": cap}


def test_linux_nvidia_big_card_uses_vllm_and_pytorch_extras():
    p = ap.plan(facts(vram=24))
    assert p["supported"] and not p["manual"]
    assert (p["backend"], p["lm_backend"]) == ("pytorch", "vllm")
    assert p["extras"] == ["pytorch", "vllm"] and p["python"] == "3.12"
    assert p["precision_dir"] is None and p["flags"] == [] and p["env"] == {}
    assert p["torch_row"] == "cu130"


def test_windows_nvidia_is_python_313_with_only_the_vllm_extra():
    p = ap.plan(facts(platform="win32", machine="AMD64", vram=16))
    assert p["python"] == "3.13" and p["extras"] == ["vllm"] and p["lm_backend"] == "vllm"


def test_ten_gb_card_gets_int8_and_low_vram():
    for gib in (9.7, 10.0, 11.0):
        p = ap.plan(facts(vram=gib))
        assert p["precision_dir"] == "lm-int8" and p["env"] == {"ACEMUSIC_LOW_VRAM": "1"}
        assert "--staged" not in p["flags"]
        assert "lm-int8" in p["models"]


def test_eight_gb_card_gets_int4_and_staged():
    for gib in (7.6, 8.0, 9.0):
        p = ap.plan(facts(vram=gib))
        assert p["precision_dir"] == "lm-int4" and p["flags"] == ["--staged"] and p["env"] == {}


def test_below_eight_gb_still_plans_int4_staged_but_warns():
    p = ap.plan(facts(vram=6.0))
    assert p["precision_dir"] == "lm-int4" and p["flags"] == ["--staged"]
    assert any("below the 8 GB" in n for n in p["notes"])


def test_twelve_gb_and_up_leaves_the_choice_to_the_service():
    p = ap.plan(facts(vram=12.0))
    assert p["precision_dir"] is None and p["flags"] == [] and p["env"] == {}


def test_unknown_vram_is_not_guessed():
    p = ap.plan(facts(vram=None))
    assert p["precision_dir"] is None and p["flags"] == []
    assert any("unknown" in n for n in p["notes"])


def test_pascal_card_is_refused_for_the_torch_214_cuda13_build():
    p = ap.plan(facts(cap="6.1", vram=8))
    assert p["supported"] is False and "Turing" in p["reason"]
    assert ap.plan(facts(cap="7.5", vram=8))["supported"]


def test_apple_silicon_is_mlx_with_four_bits():
    p = ap.plan(facts(platform="darwin", machine="arm64", gpu="apple", vram=36, cap=None))
    assert (p["backend"], p["lm_backend"], p["bits"]) == ("mlx", None, 4)
    assert p["extras"] == ["mlx"] and "drafter" in p["models"]
    assert ap.service_args(p) == ["--backend", "mlx", "--bits", "4"]


def test_intel_mac_is_unsupported():
    p = ap.plan(facts(platform="darwin", machine="x86_64", gpu="none", vram=None, cap=None))
    assert p["supported"] is False


def test_amd_linux_installs_the_rocm_vllm_wheel_on_python_314():
    p = ap.plan(facts(gpu="amd", vram=16, cap=None))
    assert p["python"] == "3.14" and (p["backend"], p["lm_backend"]) == ("pytorch", "vllm")
    assert p["pre_install"] and p["pre_install"][0].startswith("vllm==") and p["extra_index_url"].startswith("https://wheels.vllm.ai/rocm/")
    assert p["torch_row"] is None  # the ROCm vLLM wheel brings its own torch


def test_amd_windows_is_nanovllm_and_manual():
    p = ap.plan(facts(platform="win32", machine="AMD64", gpu="amd", vram=16, cap=None))
    assert p["manual"] and p["lm_backend"] == "nanovllm" and p["python"] == "3.14"


def test_moore_threads_is_manual():
    p = ap.plan(facts(gpu="musa", vram=None, cap=None))
    assert p["manual"] and p["extras"] == []


def test_no_gpu_falls_back_to_the_cpp_backend():
    p = ap.plan(facts(gpu="none", vram=None, cap=None))
    assert p["backend"] == "cpp" and p["lm_backend"] is None and p["extras"] == []


def test_service_args_for_nvidia_low_vram():
    p = ap.plan(facts(vram=8))
    assert ap.service_args(p) == ["--backend", "pytorch", "--lm-backend", "vllm", "--staged"]


def test_plan_does_not_mutate_or_share_state_between_calls():
    a = ap.plan(facts(vram=8))
    a["flags"].append("x")
    a["notes"].append("y")
    b = ap.plan(facts(vram=8))
    assert b["flags"] == ["--staged"] and "y" not in b["notes"]


def test_detect_facts_has_every_key_and_never_raises():
    f = ap.detect_facts()
    assert set(f) == {"platform", "machine", "gpu", "gpu_name", "vram_gb", "compute_cap"}
    assert ap.plan(f)["backend"] in ("mlx", "pytorch", "cpp")
