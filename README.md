<h1 align="center">My Tesla</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center">为开源 Tesla 数据记录器 <a href="https://github.com/teslamate-org/teslamate">TeslaMate</a> 打造的中英文自托管看板：回顾行程、核算充电费用、跟踪电池健康度。</p>

<p align="center">
  <a href="#quick-start">本机体验</a> ·
  <a href="README.zh-CN.md#连接自己的-teslamate">部署指南</a> ·
  <a href="docs/screenshots.md#bilingual-dashboard">更多截图</a> ·
  <a href="#documentation">文档</a>
</p>

<p align="center">
  <a href="docs/screenshots.md#bilingual-dashboard"><picture>
    <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/screenshots/mobile-zh-CN-dark.png">
    <source media="(max-width: 600px)" srcset="docs/images/screenshots/mobile-zh-CN-light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/overview-zh-CN-dark.png">
    <img src="docs/images/screenshots/overview-zh-CN-light.png" width="100%" alt="星空灰 Model 3 长续航全轮驱动版的车辆概览，显示当前电量、预计续航和充电进度">
  </picture></a>
</p>

<p align="center"><sub>车辆概览 · 车名、版本和行车数据均为示例</sub></p>

## 看板功能

- **深度分析**　查看电池健康度的充电样本，比较软件更新前后的相似记录，或在常用路线中分析通勤时段和可往返次数。[自定义异常提醒](README.zh-CN.md#深度分析与异常提醒)默认关闭。
- **用车报告**　从概览或统计进入[日报、周报、月报](README.zh-CN.md#用车报告)，对比上期，点开某一天查看明细。网页可保存汇总图片，手机应用可分享摘要。
- **个性化续航与驻车掉电**　根据近 90 天的行程估算可行驶距离。对比本车以往的驻车耗电，查看异常记录及休眠、离线时长。
- **行程**　按天查看路线和停留地点，按日期范围生成行程报告。单段轨迹可导出为 GPX，行程和充电记录可导出为 CSV。
- **地图**　查看车辆位置、常去地点和行驶轨迹。简体中文界面会优先显示中文地名和路名，浅色和深色模式均支持。
- **充电**　查看每次充电的电量和费用，对比交流充电与直流快充的成本，还能在曲线上看到快充功率随电量的变化。
- **电池**　累计 3 次有效充电（每次充入的电量足以增加至少 100 公里额定续航）后，看板会[估算电池健康度](README.zh-CN.md#电池健康度)。如果未设置新车可用容量，看板会以记录初期的容量为基准。
- **实时车况**　可选接入 [MQTT 实时状态](docs/live-status.md)，在概览页查看门锁、车窗、充电、空调、软件更新和行驶状态。
- **手机应用**　原生 [iOS 和 Android 应用](docs/mobile.md)，扫码配对后随时查看行程、充电和电池健康度，支持推送提醒。可在手机上独立选择简体中文或英文。

网页默认跟随浏览器语言。你可以在 **设置 → 语言 → 网页语言** 中选择简体中文、英文或跟随浏览器。中文界面会显示中文车漆名，手机上用「Model 3+ · 星空灰」这样的简称。

<a name="quick-start"></a>

## 在本机体验

安装 Git 和 Docker 后，运行以下命令即可体验两辆车 60 天的模拟记录，无需 Tesla 账号、数据库或 MQTT。演示模式会跳过登录，请勿使用真实数据库、凭据或生产环境的数据卷。

```sh
git clone https://github.com/ExcelsiorW/my-tesla-cn.git
cd my-tesla-cn
docker build --build-arg SOURCE_REVISION="$(git rev-parse HEAD)" -t my-tesla:zh-cn .
docker run --rm -p 127.0.0.1:3000:3000 -e DEMO_MODE=1 my-tesla:zh-cn
```

打开[车辆概览](http://127.0.0.1:3000/cars/2)，点击车名即可切换车辆。按 `Ctrl+C` 停止演示。也可以[用 Bun 启动](README.zh-CN.md#在本机预览)。

默认镜像包含演示用的 PGlite，支持 `DEMO_MODE=1`。只连接真实 TeslaMate 的生产镜像可在构建时追加 `--build-arg INCLUDE_DEMO_DB=0` 去掉演示数据库；这类镜像若误设 `DEMO_MODE=1`，会保持运行、在日志中说明原因并让 `/api/health` 返回 503，绝不会改为连接 `DATABASE_URL`。

## 连接自己的 TeslaMate

如果你已部署旧版，升级前请先[备份数据并撤销旧版日历链接](docs/security-review.zh-CN.md#上线前先做这几件事)。

1. 为 [TeslaMate](https://github.com/teslamate-org/teslamate) 的 PostgreSQL 数据库创建[专用只读账号](docs/teslamate-database.md)。浏览器和手机应用都通过看板服务器读取数据。
2. 按[中文部署指南](README.zh-CN.md#连接自己的-teslamate)配置 Docker 网络、HTTPS 和持久化的 `/data` 数据卷。移除 `DEMO_MODE` 以关闭演示模式。
3. 用启动日志中的私密链接[创建管理员账号](docs/authentication.md#the-first-start)。邀请其他人前请注意，**所有账号都能查看全部车辆**。

<a name="documentation"></a>

## 文档

- **使用与维护**　[中文指南](README.zh-CN.md) · [配置](docs/configuration.md) · [实时车况](docs/live-status.md) · [手机配对](docs/mobile.md#sign-in-to-a-real-server) · [故障排查](docs/troubleshooting.md)
- **账号与隐私**　[账号管理](docs/authentication.md) · [数据隐私](docs/privacy.md) · [报告安全问题](SECURITY.md) · [公开前检查](docs/publishing.zh-CN.md)
- **开发与集成**　[API 与导出](docs/api.md) · [行车看板接入示例](docs/examples/mobile-dash/README.md) · [架构](docs/architecture.md) · [开发环境](docs/development.md) · [质量检查](docs/quality.md) · [参与贡献](CONTRIBUTING.md)

## 项目来源与许可

[本仓库](https://github.com/ExcelsiorW/my-tesla-cn)基于 [woosal1337/my-tesla 的 `5fcdbcd`](https://github.com/woosal1337/my-tesla/commit/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66)，增加了简体中文界面和中文地图标注，调整了电池健康度算法和访问权限。请从本仓库构建镜像，上游发布的镜像不包含这些改动。

可在 **设置 → 项目源码** 核对构建版本，也可以查看[更新记录](CHANGELOG.md#unreleased)或[与上游的差异](https://github.com/ExcelsiorW/my-tesla-cn/compare/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66...main)。

感谢 My Tesla 原作者和所有贡献者。本项目采用 [GNU AGPL v3 或更高版本](LICENSE)，不提供担保。Tesla 及相关商标归 Tesla, Inc. 所有。本项目由社区独立维护，与 Tesla, Inc. 和 TeslaMate 官方均无隶属关系，也未获得双方的认可或支持。

> This project is an unofficial community tool and is not affiliated with, endorsed by, or supported by the official TeslaMate project.

[第三方声明](THIRD_PARTY_NOTICES.md) · [TeslaMate NOTICE](NOTICE.TeslaMate.txt) · [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright) · [CARTO](https://carto.com/attributions)
