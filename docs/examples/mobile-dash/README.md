# 手机行车看板同步电池健康度

这个示例从手机行车看板中提取了[读取和显示健康度的代码](battery_health.py)。它调用 My Tesla 镜像内的[本地命令](../../decisions/0050-battery-health.md#local-consumers)，由 My Tesla 负责查询与计算。

将 `battery_health.py` 放到行车看板的 `build.py` 旁边。示例使用 Python 3.10 或更新版本。容器名默认为 `my-tesla-dashboard-1`，车辆编号为 `1`。如与本机配置不同，请按行车页使用的车辆调整这两个值。

```python
from battery_health import battery_health, render_battery_health
```

在 `collect_tesla()` 中用这一行替换原来的电池健康度查询。

```python
d["battery_health"] = battery_health()
```

在 `render_tesla(t)` 中生成这一行 HTML，放到原来显示电池健康度的位置。

```python
health_row = render_battery_health(t.get("battery_health"))
```

每次生成页面时读取一次结果。手动同步和定时刷新共用同一条路径。没有足够的充电记录、命令超时或返回值无效时，显示“—”。只在已有 Docker 访问权限的受信任主机上运行此脚本。

在 My Tesla 源码根目录运行以下命令可离线测试读取、异常处理和显示格式。

```sh
python3 -B -m unittest discover -s docs/examples/mobile-dash
```
