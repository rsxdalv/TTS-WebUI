import unittest
from unittest import mock

from tts_webui.config import config_utils
from tts_webui.config.config import config


class RefreshTest(unittest.TestCase):
    def setUp(self):
        self.saved = dict(config)
        config.clear()
        config["ns"] = {"key": "old", "gone": 1}

    def tearDown(self):
        config.clear()
        config.update(self.saved)

    def test_a_change_made_by_the_core_is_seen(self):
        config_utils._last_refresh = 0
        with mock.patch.object(
            config_utils._load_config_module,
            "load_config",
            return_value={"ns": {"key": "new"}},
        ):
            self.assertEqual(config_utils.get_config_value("ns", "key"), "new")
            self.assertEqual(
                config_utils.get_config_value("ns", "gone", "default"), "default"
            )

    def test_not_more_often_than_the_interval(self):
        with mock.patch.object(config_utils._load_config_module, "load_config") as load:
            config_utils._last_refresh = config_utils.time.monotonic()
            self.assertEqual(config_utils.get_config_value("ns", "key"), "old")
            load.assert_not_called()

    def test_an_unreachable_core_keeps_the_copy(self):
        config_utils._last_refresh = 0
        with mock.patch.object(
            config_utils._load_config_module,
            "load_config",
            side_effect=RuntimeError("down"),
        ):
            self.assertEqual(config_utils.get_config_value("ns", "key"), "old")


if __name__ == "__main__":
    unittest.main()
