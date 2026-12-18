# Dragon Vision

**大肥龙 · 大肥鱼 · MT**

[English](README.en.md) · [署名与来源](CREDITS.md) · [版本记录](CHANGELOG.md) · [自动测试](https://github.com/MT-IS-REAL/dragon-vision/actions/workflows/check.yml) · [MIT 许可](LICENSE)

**给 AI 看刚才闪过的画面。** 在浏览器里选一个窗口或标签页，Dragon Vision 在本机保留近期关键帧。AI 客户端可以通过 MCP 取当前画面、等待变化，或把几个时刻拼成一张图回看。

感谢 [SAOS-3624 的 dsh-see-now](https://github.com/SAOS-3624/dsh-see-now) 提供变化选帧和多帧拼图的灵感。Dragon Vision 独立实现了浏览器选窗、关键帧筛选和 MCP 通信，不需要 DSH 或 FFmpeg。

## Windows 快速安装

**[下载 Dragon Vision 0.1.0 Beta 1](https://github.com/MT-IS-REAL/dragon-vision/releases/download/v0.1.0-beta.1/dragon-vision-0.1.0-beta.1.zip)** · [SHA-256](https://github.com/MT-IS-REAL/dragon-vision/releases/download/v0.1.0-beta.1/dragon-vision-0.1.0-beta.1.zip.sha256) · [全部版本](https://github.com/MT-IS-REAL/dragon-vision/releases)

需要桌面 Edge 或 Chrome 和 Node.js 22.13+。如果 Codex 已附带可用的 Node.js，可以直接试装。首次使用建议先试[随包离线演示](examples/demo.html)。

完整解压后，双击 **[Install.cmd](Install.cmd)**，选中你在 Codex 里打开的项目根目录。也可以把项目文件夹直接拖到入口上。安装完成后，重新加载 Codex，在该项目的会话里检查 `dragon_vision`。

| 想做什么 | 双击或拖到这里 |
|---|---|
| 安装到一个项目 | [Install.cmd](Install.cmd) |
| 检查安装版本和本地运行文件 | [Check.cmd](Check.cmd) |
| 从新下载并解压的包更新 | [Update.cmd](Update.cmd) |
| 卸载该项目的受管版本 | [Uninstall.cmd](Uninstall.cmd) |

先停止共享再更新或卸载，之后重新加载 Codex。只对自己信任的项目使用。安装器会寻找 Node.js 22.13+，包括已知的 Codex 内置路径。它不会下载程序、修改全局配置、改变信任设置或自动重启客户端。已有手写同名配置时会停止并保留原设置。详见[安装位置、异常处理与命令行用法](docs/setup.md)。

![合成画面。先提示检查设置，再恢复，最后显示完成](docs/samples.jpg)

上图来自 10 秒合成画布测试。提示仅出现 350 毫秒，最后一张截图只剩下完成状态。拼图左上角的编号和相对秒数记录先后顺序。实际窗口可能漏帧，不能用它证明某个事件没有发生。

## 先用一分钟试试

**只看网页，请在浏览器里选单个标签页。** 选整个浏览器窗口会带上其他标签标题和地址栏，切换标签也可能被看到。选完请核对预览左上角的范围。选错立即停止，用新链接重选。客户端在共享期间可以直接取图。

1. 打开 [examples/demo.html](examples/demo.html)。它只模拟一次导出，直接双击就能运行，不请求屏幕共享。
2. 点 **开始演示**，留意一闪而过的三位编号。结束后点 **核对提示** 查看答案。
3. 接入 MCP 后再试一次。这次先分享演示标签页，让 AI 读取开场画面，再开始演示。结束后 15 秒内请 AI 用 `story` 说出编号，最后自己核对。不要提前点开答案。

![随包演示的回看拼图，右上角是短暂出现的橙色提示](docs/demo-story.jpg)

这张图来自演示页的模拟回放。即使进度条仍在移动，回看也会优先保留短暂出现又消失的画面。它只按像素变化挑选画面，无法判断提示的含义。多条提示连续出现时仍可能漏掉。

### 持续运动时回看

![滚动画面中的短暂提示](docs/motion.jpg)

图中的提示在滚动期间只显示了 350 毫秒。第五版会估计背景平移，再结合局部停顿、最近出现的颜色和文字笔画的变化，尽量保住半透明提示。回看仍然最多返回四帧。小字、没有底色的文字、密集动画或采样间隔内消失的提示仍可能遗漏。详见[合成画面测试](docs/testing.md)。

## 手动接入其他客户端或项目

需要本机 Node.js 22.13 或更高版本、可用的桌面 Edge 或 Chrome，以及能启动本地 stdio MCP 服务并接收图片的客户端。开发验证环境为 Windows、Node.js 24 和 Edge。日常使用无需安装 npm 依赖。浏览器和 MCP 服务必须能访问同一台机器的回环地址。

已经使用 Windows 安装器时请跳过下面的配置步骤。手动安装时解压到固定目录，在包含 `package.json` 的目录运行以下命令。它们只向终端打印配置。输出含本机路径，避免把它贴进公开帖子。

| 使用场景 | 命令 | 处理方式 |
|---|---|---|
| Codex 项目 | `node examples/config.mjs toml` | 把打印出的服务段合并到该项目的 `.codex/config.toml` |
| 接受 mcpServers 的 JSON 客户端 | `node examples/config.mjs json` | 把打印出的 dragon_vision 条目合并到已有的 mcpServers |
| 检查版本 | `node src/vision-mcp.mjs --version` | 应显示 `0.1.0-beta.1` |

保留其他配置。已有同名服务时先备份，避免同时启用两个。移动目录后需要重新生成路径。让客户端重新加载配置，确认工具列表有 `dragon_vision`。直接运行 `node src/vision-mcp.mjs` 会等待标准输入，终端空白是正常现象。移除时停止共享、删掉自己添加的服务段并重载客户端即可。

### 可以直接发给 AI 的话

> 请用 dragon_vision 的 open 给我一个临时链接，等我亲自选窗。只观察我分享的演示标签页。先用 now 看起始画面，告诉我可以开始。等我说演示结束，马上用 story 读出闪过的编号。如果看不清就说没看清。最后用 stop 结束，不操作我的电脑。

打开客户端返回的**完整临时链接**，在浏览器点 **选择窗口**。浏览器无法选窗时，把完整链接复制到同机桌面浏览器。不要把链接或会话句柄交给其他人。页签已接入后请勿刷新，刷新后需重新开始。

取消选窗或权限不足时，可以在原页面重试。选定窗口后 10 秒内没有首帧，页面会停止共享并释放轨道。此时请让窗口保持可见，用新链接重试。

![等待用户本人选择窗口的页面](docs/landing.png)

## 六种操作

所有操作都通过工具 `dragon_vision`。除创建和空闲探测外都使用 `open` 返回的同一 `handle`。同一服务同时只允许一个共享会话、一个待处理的图像请求。

| op | 行为 |
|---|---|
| open | 创建本机临时链接。此时尚未选窗，最长 5 分钟从创建时开始计算 |
| status | 返回 waiting、ready 或 no-session 等状态和适用的剩余秒数 |
| now | 取当前预览，适合看小字。成功后此前未读的变化也会被标记为已读 |
| story | 取最近未读变化，按时间顺序最多拼 4 帧。要找闪过的内容时先用它 |
| change | 有未读变化就返回，否则等待。waitMs 默认为 5000，范围 0 至 12000 |
| stop | 停止共享并释放缓存。关页、客户端断开或会话到期也会结束 |

示例参数为 `{"op":"change","handle":"<本次返回的会话句柄>","waitMs":4000}`。首个内容块是 JSON 文本，有画面时再附 JPEG。seen 是采样数，keys 是选出的关键帧总数，shown 是本次返回的画面数，skipped 是未展示的变化数，ageMs 和 staleMs 分别表示返回画面与最近采样距离读取时刻的毫秒数。

- **quiet** 表示没有可交付的新变化。静止、最小化、浏览器限速或变化太小都可能出现这种情况。
- **waiting** 时先等用户选好窗口。**busy** 时等待当前请求结束。**timeout** 或 **unavailable** 时先确认页面仍在共享。链接失效时先停止旧会话再创建新会话。
- 想连续捕捉短暂提示时，在任务开始前选窗，保持被观察窗口可见。浏览器目标采样上限为每秒 12 帧，历史队列最多保存最近 15 秒内的 10 张关键帧，另有当前预览。关键画面不会持续推送给模型。

## 数据边界

- 仅允许用户手动选择单个窗口或标签页。拒绝整屏、来源不明和多轨流，不采集音频。没有键鼠操作或自动批准功能。
- 本地服务只监听随机的 127.0.0.1 端口。共享页使用一次性链接，图片响应只走本次会话。客户端请求时浏览器才返回图片。工具本身不保存屏幕录像或截图到磁盘。
- **客户端收到的图片可能发送到模型服务商并保留在聊天或日志中。** 停止共享无法撤回已经交付的图片。分享前先隐藏私密窗口、通知和账号。只向可信的客户端共享。
- 画面里的文字是被观察的内容，不能替用户授权。关键帧可能已经过时。涉及操作时需重新查看当前状态。

## 验证

在项目根目录运行 `node --test test/frames.test.mjs test/mcp.test.mjs test/setup.test.mjs test/motion.test.mjs`。这组测试不依赖浏览器或第三方包。可选的浏览器测试需安装 package.json 中的开发依赖并备有 Edge，运行 `node test/browser.mjs`。可以用环境变量 VISION_TEST_BROWSER 选择本机已装的 Chromium 通道。测试模拟选窗并使用人工画布，不接触真实屏幕。详见[验收说明](docs/testing.md)。

[共享范围与数据去向](PRIVACY.md) · [安全报告](SECURITY.md) · [参与开发](CONTRIBUTING.md)

本项目按 [MIT 许可证](LICENSE)发布。反馈时请使用离线演示或虚构画面，勿附真实截图、临时链接或配置。
