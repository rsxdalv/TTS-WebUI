import pytest

from tts_webui_extension.ace_music_flash.platform_plan import GIB, Gpu, detect_amd, make_plan, recommended_staged
from tts_webui_extension.ace_music_flash.service import ServiceError, build_service_args
from tts_webui_extension.ace_music_flash.settings import Settings, load_settings, save_settings


def test_settings_roundtrip_and_validation(home):
    s = Settings(precision="int8", staged="on")
    save_settings(s)
    assert load_settings().precision == "int8"
    with pytest.raises(ValueError):
        save_settings(Settings(precision="int3"))
    assert (home / "settings.json").is_file()


def test_unknown_keys_in_settings_file_are_ignored(home):
    home.mkdir(parents=True)
    (home / "settings.json").write_text('{"precision": "int8", "future_key": 1}')
    assert load_settings().precision == "int8"


def test_apple_silicon_gets_mlx():
    p = make_plan("darwin", "arm64", None)
    assert (p.runtime, p.extras, p.asset) == ("mlx", ["mlx"], "acemusic-darwin-arm64.tar.gz")


def test_nvidia_linux_gets_vllm_and_staged_below_9_5_gib():
    p = make_plan("linux", "x86_64", Gpu("nvidia", "RTX 3070", 8 * GIB))
    assert p.runtime == "vllm" and p.extras == ["pytorch", "vllm"]
    assert recommended_staged(p)
    big = make_plan("linux", "x86_64", Gpu("nvidia", "RTX 5090", 32 * GIB))
    assert not recommended_staged(big)
    mid = make_plan("linux", "x86_64", Gpu("nvidia", "RTX 3080", 10 * GIB))
    assert mid.env == {"ACEMUSIC_LOW_VRAM": "1"}


def test_windows_nvidia_uses_vllm_extra_only():
    p = make_plan("windows", "x86_64", Gpu("nvidia", "RTX 4090", 24 * GIB))
    assert p.extras == ["vllm"] and p.asset.endswith(".zip")


def test_amd_windows_pins_nanovllm_and_amd_linux_vllm():
    assert make_plan("windows", "x86_64", Gpu("amd", "RX 9060 XT", 16 * GIB)).service_args[-2:] == ["--lm-backend", "nanovllm"]
    assert make_plan("linux", "x86_64", Gpu("amd", "MI", 16 * GIB)).runtime == "vllm"


def test_no_gpu_falls_back_to_transformers():
    p = make_plan("linux", "x86_64", None)
    assert p.runtime == "transformers" and "--lm-backend" in p.service_args


def test_no_prebuilt_program_for_other_machines():
    assert make_plan("linux", "arm64", None).asset is None


def test_detect_amd_reads_sysfs(tmp_path):
    dev = tmp_path / "card0" / "device"
    dev.mkdir(parents=True)
    (dev / "vendor").write_text("0x1002\n")
    (dev / "mem_info_vram_total").write_text(str(16 * GIB))
    (dev / "product_name").write_text("Radeon X\n")
    g = detect_amd(tmp_path)
    assert g and g.vram_bytes == 16 * GIB and g.name == "Radeon X"


def test_service_args_vllm_int4_staged_on_8gb(home):
    plan = make_plan("linux", "x86_64", Gpu("nvidia", "x", 8 * GIB))
    args = build_service_args(Settings(), plan)
    assert args[args.index("--precision") + 1] == "int4"
    assert "--staged" in args and "--bits" not in args
    assert args[args.index("--models") + 1].endswith("models")


def test_service_args_mlx_uses_bits_and_no_staged():
    plan = make_plan("darwin", "arm64", None)
    args = build_service_args(Settings(precision="int8"), plan)
    assert args[args.index("--bits") + 1] == "8" and "--staged" not in args and "--precision" not in args
    with pytest.raises(ServiceError):
        build_service_args(Settings(precision="fp8"), plan)


def test_service_args_user_overrides_beat_plan():
    plan = make_plan("linux", "x86_64", None)  # plan says transformers
    args = build_service_args(Settings(lm_backend="vllm", staged="off", precision="auto", port=23770), plan)
    assert args[args.index("--lm-backend") + 1] == "vllm"
    assert "--staged" not in args and "--precision" not in args
    assert args[args.index("--port") + 1] == "23770"
