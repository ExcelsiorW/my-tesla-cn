# 公开仓库与发布检查清单

[中文首页](../README.md) · [英文首页](../README.en.md) · [本仓库改动](../CHANGELOG.md#unreleased) · [许可证](../LICENSE) · [第三方声明](../THIRD_PARTY_NOTICES.md)

公开 GitHub 源码、提供在线服务、分发镜像或安装包是三个不同的操作。按实际发布范围检查。公开源码无需开放看板、数据库或 MQTT 服务。

## 公开 GitHub 仓库前

- [ ] **来源和署名。** 保留 [woosal1337/my-tesla](https://github.com/woosal1337/my-tesla) 的贡献历史、许可和免责声明。本仓库的基线是 [`5fcdbcd`](https://github.com/woosal1337/my-tesla/commit/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66)，比上游 `v2.5.0` 多 4 个提交。核对 [README](../README.md)、[修改日期和变更记录](../CHANGELOG.md#unreleased)、[实际差异](https://github.com/ExcelsiorW/my-tesla-cn/compare/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66...main)。整个修改版继续采用 AGPL-3.0-or-later。见 [AGPL 第 4、5 条](https://opensource.org/license/agpl-3.0)。
- [ ] **TeslaMate 署名与集成范围。** 部分查询改编自 Grafana 面板，包括 [v4.6.0 电池面板](decisions/0050-battery-health.md)。保留完整的 [NOTICE.TeslaMate.txt](../NOTICE.TeslaMate.txt)，按实际来源核对其他版本。项目直接读取 PostgreSQL，而 [TeslaMate 的说明](https://github.com/teslamate-org/teslamate/blob/v4.6.0/README.md#license)仅支持 MQTT 集成。[商标政策第 4 至 6 节](https://github.com/teslamate-org/teslamate/blob/main/TRADEMARK.md)对第三方工具描述中使用名称的免许可条件包括仅使用 MQTT。本项目不满足这一条件。保留政策要求的英文原句并核对 README、项目介绍、设置页和应用商店文案。对超出允许范围的名称或标识，公开前按第 5 节取得书面许可，或移除对应使用。许可声明本身不能解决集成支持或商标授权问题。
- [ ] **第三方素材。** 核对 [界面组件的 MIT 声明](../THIRD_PARTY_NOTICES.md)、地图署名及所有图片的使用范围。特别检查 [T 形标识](decisions/0007-silver-logo.md)、网页和手机图标、预览图及含车辆渲染图的截图。项目许可证和非官方声明不能替代第三方授权。无法确认使用依据时，改用有明确许可的素材或移除。参阅 [Tesla 知识产权说明](https://www.tesla.com/legal/additional-resources)。[社交预览图](demo-site.md#link-previews-and-icons)还写有上游域名，修改 `SITE_URL` 不会替换图片里的文字。
- [ ] **文件与历史。** 检查拟公开的每个分支、标签、提交作者信息和历史文件。重点看环境文件、数据库备份、VIN、坐标、真实行程、截图、配对码、日历链接、签名材料和私人路径。当前文件中删除的内容仍可能存在于历史中。若发现有效凭据，先[撤销或轮换](https://docs.github.com/en/code-security/tutorials/remediate-leaked-secrets/remediating-a-leaked-secret)，再评估如何清理历史和副本。
- [ ] **GitHub 上的记录。** 逐项复核公开后能看到的 Actions 日志、构建产物、Issue、PR、评论、发布附件、Wiki 和仓库简介。GitHub 明确说明[转为公开后工作流历史和日志可见](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)。不要将含隐私的原始检查报告提交到仓库。
- [ ] **自动发布。** [检查工作流](../.github/workflows/checks.yml)在推送和 PR 上运行。[镜像工作流](../.github/workflows/image.yml)会在推送 `v*` 标签或手动触发时发布。[Cloudflare 工作流](../.github/workflows/deploy-cloudflare.yml)仅可手动触发。发布静态首页前，请按[发布说明](demo-site.md#publish-a-static-landing-page-on-cloudflare)配置自己的站点地址、Worker 和凭据。
- [ ] **干净环境。** 按[开发说明](development.md)安装两份锁文件，执行项目检查和构建。在空目录按首页步骤启动演示，切换中英文，确认浏览器使用的都是模拟数据。用占位密码运行 `docker compose config --quiet`，避免打印真实环境配置。

在完整的本地副本中，可用下列命令辅助核对。先确认 Git 引用属于准备公开的仓库。这里的 `HEAD` 只覆盖当前提交可达的历史。其他待公开的引用也要检查。

```sh
git status --short --branch
git remote
git log --oneline 5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66..HEAD
git diff --stat 5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66...HEAD
git ls-remote --heads --tags origin
gitleaks git --redact=100 --log-opts="HEAD" .
```

[Gitleaks](https://github.com/gitleaks/gitleaks) 是可选工具。扫描通过也要人工查看图片、真实车辆数据和工作区中尚未提交的内容。

## 提供在线服务或分发构建时

- [ ] **在线服务。** 按 [AGPL 第 13 条](https://opensource.org/license/agpl-3.0)，修改版需要向通过网络与其交互的用户显著提供免费取得该版本对应源码的途径。核对 **设置 → 项目源码** 中的提交和链接。无仓库权限的用户无法访问私有链接。分支会移动，部署含未提交修改时，需另行提供实际版本的源码和构建脚本。仅使用 API 或手机端的用户以及尚无车辆的账号可能无法进入车辆设置。也要在这些用户可见的位置提供源码入口。
- [ ] **镜像与安装包。** 记录版本、提交和构建方式。在下载处同时提供相应版本的完整源码、构建与安装脚本、许可和第三方声明，核对 [AGPL 第 6 条](https://opensource.org/license/agpl-3.0)。检查各依赖和 [Inter 字体](../public/licenses/Inter-OFL.txt)的许可文件是否随包提供。用目标用户的权限测试下载。切勿把真实密码、签名私钥或部署数据打包。
- [ ] **原生应用。** [Expo 配置](../mobile/app.config.ts)保留上游默认项目和应用标识，[演示地址](../mobile/src/app/connect.tsx)也指向上游站点。分发自己的应用前设置独立的 Expo 项目、包名、签名、推送凭据和可用的演示地址。参考[手机端构建说明](mobile.md#store-builds)。
- [ ] **真实车辆。** 阅读[安全升级清单](security-review.zh-CN.md)，复核 HTTPS、只读连接、数据卷和旧日历订阅。真实服务移除 `DEMO_MODE`。公开演示只用模拟数据。

## 切换可见性后

1. 用未登录浏览器验证 README、上游来源、提交差异、许可证和对应源码是否可以访问。换一个干净目录重跑快速体验。
2. 启用 [GitHub 私密漏洞报告](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository)，核对 [SECURITY.md](../SECURITY.md) 和 Issue 模板指向本仓库。检查[凭据扫描](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning)和[推送保护](https://docs.github.com/en/code-security/concepts/secret-security/push-protection)设置。
3. 在默认分支和发布流程中保持最小权限。再次核查日志和发布附件，确认没有暴露部署环境或车辆数据。
