import json
import subprocess
import unittest
from unittest.mock import patch

import battery_health as dashboard


class TestBatteryHealth(unittest.TestCase):
    @patch.object(dashboard.subprocess, "run")
    def test_uses_my_tesla_for_the_driving_car(self, run):
        for value in (0, 72.4, 99.9, 100):
            run.return_value.stdout = json.dumps({"healthPercent": value})
            self.assertEqual(dashboard.battery_health(), value)
        self.assertEqual(run.call_args.args[0], [
            "docker", "exec", "my-tesla-dashboard-1", "node",
            "/app/battery-health.mjs", "1"])
        self.assertTrue(run.call_args.kwargs["check"])
        self.assertLess(run.call_args.kwargs["timeout"], 90)

    @patch.object(dashboard.subprocess, "run")
    def test_unknown_or_invalid_health_stays_unavailable(self, run):
        for value in (None, False, True, 101, -1, float("nan"), "96", {}, []):
            run.return_value.stdout = json.dumps({"healthPercent": value})
            self.assertIsNone(dashboard.battery_health())
        for output in ("", "invalid", "{}", "[]", "null"):
            run.return_value.stdout = output
            self.assertIsNone(dashboard.battery_health())

    @patch.object(dashboard.subprocess, "run")
    def test_missing_container_or_timeout_does_not_break_driving(self, run):
        for error in (FileNotFoundError(), subprocess.TimeoutExpired("docker", 20),
                      subprocess.CalledProcessError(1, "docker")):
            run.side_effect = error
            self.assertIsNone(dashboard.battery_health())

    def test_renders_one_decimal_or_a_dash(self):
        for health, display in ((95.2, "95.2<small>%</small>"),
                                (100, "100.0<small>%</small>"), (None, "—")):
            row = dashboard.render_battery_health(health)
            self.assertIn("与 My Tesla 同步", row)
            self.assertIn(display + "</strong>", row)


if __name__ == "__main__":
    unittest.main()
