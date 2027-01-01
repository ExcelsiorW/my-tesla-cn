import json
import subprocess


def battery_health() -> float | None:
    try:
        response = subprocess.run(
            ["docker", "exec", "my-tesla-dashboard-1",
             "node", "/app/battery-health.mjs", "1"],
            capture_output=True, text=True, timeout=20, check=True)
        data = json.loads(response.stdout)
        value = data.get("healthPercent") if isinstance(data, dict) else None
        if type(value) in (int, float) and 0 <= value <= 100:
            return float(value)
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    return None


def render_battery_health(health: float | None) -> str:
    health_col = "#73BF69" if health is not None and health >= 90 else "#f0b429"
    health_text = f"{health:.1f}" if health is not None else "—"
    health_unit = "<small>%</small>" if health is not None else ""
    return f'<div title="与 My Tesla 同步，按近期有效充电记录估算"><span>电池健康度</span><strong class="battery-health" style="color:{health_col}">{health_text}{health_unit}</strong></div>'
