# 项目安装与维护

[中文首页](../README.md) · [English](#english)

## Windows

1. 完整解压。双击 **Install.cmd**，选择 Codex 项目的根目录。也可以把一个项目文件夹拖到对应的 .cmd 文件上。请勿选择插件解压目录或项目里面的 .codex 文件夹。
2. 看到“已安装”后，在方便时重载客户端。打开该项目的会话，查看工具列表中的 `dragon_vision`。安装器不自动开始共享。
3. **Check.cmd** 检查服务配置、Node 路径和本地副本。它无法判断某个正在运行的会话是否已经重载配置。可以让 AI 用 `status` 查询，没有活动共享时应返回 `no-session`。

更新时先停止共享，用新包里的 **Update.cmd** 选择同一项目。更新会先核对运行文件并启动版本检查，成功后才切换配置。重复运行不会重复注册。没有联网检查、下载或自动降级功能。

卸载时先停止共享，用 **Uninstall.cmd** 选择同一项目。它只移除本工具写入的段落和可核实的运行文件。手动改过的副本及无关文件会保留。更新或卸载后请重载客户端。移动或重命名项目时，建议先在原位置卸载，再在新位置安装。

从预览第六版起，版本先比较主、次和修订号。三者相同时，预览版早于 Beta，Beta 早于正式版，同一阶段按数字序号比较。升级时使用新包中的脚本。早期脚本无法识别 Beta 的版本标记。需要回退时，先用当前版本的工具卸载，核对项目配置后再安装已核实的旧包。

## 文件位置和边界

- 项目中的 `.codex/config.toml` 会新增带首尾标记的服务段。原有配置段不重新排版。配置可能包含本机路径和私人信息，请勿公开或随项目提交。
- 运行文件存入 `%LOCALAPPDATA%\DragonVision\<项目标识>\<内容摘要>`。安装完成后可以移走解压包。保留一个可用的安装包，方便更新和卸载。
- 需要 Node.js 22.13+。入口先尝试系统可用的 Node，再尝试 Codex 自带的本机运行时。找不到时请先安装 [Node.js](https://nodejs.org/) 并重新打开入口。无需 npm 安装依赖。
- 只处理选择的项目。按 [Codex 的 MCP 配置说明](https://developers.openai.com/codex/mcp/)，项目配置只会在受信任的项目生效。安装器不变更信任范围。
- 安装器比较文件内容以识别本地改动，不能鉴定下载包的来源。只运行来自可信渠道的包。

## 常见提示

| 现象 | 处理办法 |
|---|---|
| 已有同名服务 | 旧预览包手动配置和其他实现都会保留。继续使用原版即可。要迁移时，先私下备份并明确原配置的归属，移除原服务段后再用 Install。 |
| 配置冲突或已修改 | 检查手动改过的标记段、重复条目、多行字符串、Unicode 转义或内联服务表。安装器只支持常见的 UTF-8 配置，遇到不明确的写法会停止。复杂项目可用首页的手动配置方式。 |
| 安装器正忙 | 等另一项维护结束。如果之前异常退出，确认没有安装器正在写入后，检查项目里的 `.codex/.dragon-vision.lock`，仅移走遗留的锁文件。 |
| 已装但工具列表没有 | 确认选中的是同一个项目，使用项目会话，重新加载配置。若 Node 路径变化，用当前包的 Update 刷新。 |
| 无法打开目录选择器 | 拖动项目目录到对应入口，或使用下面的命令行方式。 |

## 命令行

在解压目录运行对应命令，把 PROJECT 换成实际项目目录。Windows 以外的平台使用个人主目录下的 `.dragon-vision`，本版仅在 Windows 验收。其他客户端继续使用 [JSON 配置生成器](../examples/config.mjs)。

```sh
node setup/cli.mjs install "PROJECT"
node setup/cli.mjs status "PROJECT"
node setup/cli.mjs update "PROJECT"
node setup/cli.mjs uninstall "PROJECT"
```

## English

Use the newer package for updates. For the same major, minor and patch numbers, preview builds precede beta builds, which precede stable releases. Older launchers may not recognize beta builds. To roll back, uninstall with the current package, check the project settings and install a verified older package.

Extract the complete package. On Windows, double-click **Install.cmd** and select the root of a trusted Codex project. You can also drop one project folder on a launcher. Reload the client and check for `dragon_vision` in a project session. An idle `status` call returns `no-session`. The installer never starts sharing.

**Check.cmd** checks local files and registration. **Update.cmd** installs the contents of a newer package you already downloaded. **Uninstall.cmd** removes the managed entry and matching runtime files. Stop sharing before updating or uninstalling, and reload afterwards. Uninstall before moving a project. The CLI examples above take the project path as the final argument.

Node.js 22.13+ is required. Launchers try Node on PATH and a known Codex runtime location. Runtime copies are stored per project under `%LOCALAPPDATA%\DragonVision`. Only the selected project's `.codex/config.toml` is edited. Keep it private. No global trust settings are changed.

Manual registrations, edited blocks and ambiguous TOML are left alone. Use the manual instructions for complex layouts. If a lock remains after interruption, verify that no installer is active before moving the stale lock. A modified runtime may be left behind to protect your changes.
