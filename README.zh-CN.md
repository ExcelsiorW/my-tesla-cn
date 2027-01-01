# My Tesla 使用与部署指南

[中文首页](README.md) · [English](README.en.md) · [本仓库改动](CHANGELOG.md#unreleased) · [升级前安全检查](docs/security-review.zh-CN.md)

My Tesla 是 [TeslaMate](https://github.com/teslamate-org/teslamate)（开源的 Tesla 数据记录器）的自托管看板，通过只读账号读取它已记录的行程、充电和电池数据。你可以在电脑或手机浏览器中切换简体中文与英文。原生 iOS、Android 应用和演示站介绍页仍使用英文。

本仓库由 [ExcelsiorW](https://github.com/ExcelsiorW/my-tesla-cn) 在 [woosal1337/my-tesla](https://github.com/woosal1337/my-tesla) 的 [`5fcdbcd`](https://github.com/woosal1337/my-tesla/commit/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66) 基础上修改，延续 [AGPL-3.0-or-later](LICENSE) 许可。上游的 `2.5.0` 镜像不包含这里的修改。请使用本仓库的源码构建。

> 本项目由社区独立维护，与 Tesla, Inc. 和 TeslaMate 官方没有隶属关系，未经二者背书或支持。
>
> This project is an unofficial community tool and is not affiliated with, endorsed by, or supported by the official TeslaMate project.

## 在本机预览

安装 Docker 后，可以直接运行[首页的演示命令](README.md#quick-start)。也可以使用 Node.js 24 和 Bun 1.4.3，在仓库根目录运行以下命令。

```sh
bun install --frozen-lockfile
DEMO_MODE=1 DISPLAY_TIME_ZONE=America/Phoenix bun run dev --hostname 127.0.0.1
```

打开 [Juniper 的车辆概览](http://127.0.0.1:3000/cars/2)。内置演示包含两辆车和 60 天的模拟记录，无需 Tesla 账号、数据库或 MQTT。演示模式会跳过登录，请勿使用真实数据、凭据或生产数据卷。按 `Ctrl+C` 停止演示，释放端口 3000。

## 切换语言

进入 **设置 → 语言 → 网页语言**，选择「简体中文」「English」或「跟随浏览器」。英文界面中的入口是 **Settings → Language → Web language**。

首次访问时，网页语言跟随浏览器。登录后，语言偏好随账号保存。演示模式下，偏好只保存在浏览器中。切换语言不会改变已选的单位、时区、货币、车辆名称、地址或自定义地点名称。

在简体中文界面，车辆概览和切换车辆的菜单会显示中文车漆名。电脑上的「Model 3 长续航全轮驱动版 · 星空灰」在手机上简写为「Model 3+ · 星空灰」。Model 3 和 Model Y 的长续航后驱和全驱都用「+」，高性能版用「P」。如果 TeslaMate 没有提供足够的版本信息，看板只显示能确认的内容。

选择简体中文后，地图上的城市、道路和地标会优先显示简体中文名。若底图没有提供简体中文名，看板会依次尝试其他中文名、当地名称和英文名。切回英文后恢复 CARTO 默认标注。两种配色都支持语言切换，无需另配地图服务。

## 连接自己的 TeslaMate

已有部署的用户请先阅读[升级清单](docs/security-review.zh-CN.md#上线前先做这几件事)。升级前在「账号」中撤销旧版日历链接并备份私有数据卷。确认新版本已运行后，再按车辆和事件类型生成新链接并重新订阅。

以下步骤在运行 TeslaMate 的 Docker 主机上单独启动看板。也可以[加入现有 Compose 项目](docs/installation.md#method-1-add-it-to-the-teslamate-compose-file)。

1. 按[数据库说明](docs/teslamate-database.md)创建只读账号 `teslamate_ro`。不要使用 `teslamate` 或 `postgres`。
2. 在仓库根目录构建镜像，查找 TeslaMate 所在的网络，再准备环境文件。如果源码有未提交的修改，请省略 `--build-arg SOURCE_REVISION=…`，以免版本标注不准确。

   ```sh
   docker build --build-arg SOURCE_REVISION="$(git rev-parse HEAD)" -t my-tesla:zh-cn .
   docker network ls --filter name=teslamate
   cd deploy
   test -e .env || cp .env.example .env
   chmod 600 .env
   ```

3. 编辑 `deploy/.env`，不要把密码填入[示例文件](deploy/.env.example)。根目录的 `.env.example` 供直接运行 Node.js 时参考。

   | 变量 | 如何填写 |
   |---|---|
   | `TESLAMATE_RO_PASSWORD` | 只读账号密码，特殊字符按 [URL 规则编码](docs/teslamate-database.md#3-set-database_url)，例如 `@` 写成 `%40` |
   | `TESLAMATE_NETWORK` | 已有的 Docker 网络名称，例如 `teslamate_default` |
   | `DISPLAY_TIME_ZONE` | 显示时区，例如 `Asia/Shanghai` |
   | `SITE_URL` | 浏览器访问看板时使用的 HTTPS 地址，含非默认端口 |

   [Compose 文件](deploy/compose.yaml)默认使用数据库主机 `database` 和数据库名 `teslamate`。如有不同，修改其中的 `DATABASE_URL`。不要启用 `DEMO_MODE`。

4. 在 `deploy/` 目录验证配置、启动看板并检查数据库连接。

   ```sh
   docker compose config --quiet
   docker compose up -d --wait dashboard
   curl -fsS http://127.0.0.1:3000/api/health
   ```

   成功时返回 `{"status":"ok","database":"ok"}`。如果返回 503，请查阅[故障排查](docs/troubleshooting.md#the-health-route-answers-503)。

5. 保持端口只对本机开放，配置 [HTTPS 反向代理](docs/configuration.md#proxy-and-storage-boundaries)。运行 `docker compose logs dashboard`，用最新的 `/setup?token=…` 链接[创建管理员](docs/authentication.md#the-first-start)。不要把含令牌的日志贴到 Issue。
6. 每个 `/data` 卷只运行一个看板进程。所有账号都可以查看全部车辆。隐藏地图不会限制车辆访问权限。可按需开启 [MQTT 实时状态](docs/live-status.md)，或在 **设置 → 手机应用 → 配对手机** 中扫码并核对两端的四位数字。

## 核对源码版本

打开 **设置 → 项目源码**。「查看源码」打开本次构建记录的提交，「与上游对比」显示相对于上游基线的改动。未记录构建提交时，链接指向 `main` 分支，分支内容可能与运行版本不同。仓库为私有时，访客需要相应的 GitHub 权限。向其他人提供服务前请核对[对应源码的访问方式](docs/publishing.zh-CN.md)。

## 电池健康度

**什么时候能看到健康度？** 至少需要 3 次有效充电。每次充入的电量要足以增加至少 100 公里的额定续航。

**怎么算当前容量？** 看板最多取最近 5 次有效充电记录。记录越新、采样时可用电量百分比越高，权重就越大。如果电池正在加热，或部分电量暂时不可用，这次记录的权重会降低。

**健康度和什么比？** 如果你在 TeslaMate 中填了新车可用容量，看板就以它为基准。否则，看板会取最早 10 次有效充电所估算容量的中位数。记录不足 10 次时，基准会标为「暂定」。如果车辆使用一段时间后才开始记录，这个基准只能反映记录初期的容量。

你可以结合最近一次有效充电的日期和近期估算值的范围来判断数据是否有参考价值。估算结果不能代替车辆的电池健康测试。

网页、原生应用和本地命令共用[同一套计算方法](docs/decisions/0050-battery-health.md)。在部署看板的主机上，进入 Compose 项目目录，运行以下命令即可读取 1 号车的估算结果。

```sh
docker compose exec -T dashboard node /app/battery-health.mjs 1
```

返回的 `healthPercent` 在样本不足时为 `null`。演示模式不支持此命令。另见 [Python 接入示例和离线测试](docs/examples/mobile-dash/README.md)。

[配置参考](docs/configuration.md) · [数据隐私](docs/privacy.md) · [API 与导出](docs/api.md) · [开发环境](docs/development.md) · [第三方声明](THIRD_PARTY_NOTICES.md)
