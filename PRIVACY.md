# 共享范围与数据去向

[中文首页](README.md) · [English](#english) · [报告问题](SECURITY.md)

**只看网页时，请在浏览器选择器中选单个标签页。** 共享整个浏览器窗口，可能把其他标签标题、地址栏和之后切换到的页面一并交给客户端。共享单个标签页时，在该页打开新内容仍会被看到。请先移开敏感内容，关闭通知。

| 阶段 | 发生的事 | 你可以做什么 |
|---|---|---|
| 创建链接 | 本机进程在 127.0.0.1 上临时监听。五分钟从创建时算起。选窗前没有画面。 | 只在同机浏览器打开。保护完整链接和会话句柄。 |
| 选择来源 | 浏览器负责选择。工具接受单窗口或单标签页，拒绝整屏、未知来源和多轨流。 | 核对预览左上角的共享范围。选错立刻停止。 |
| 共享中 | 网页在内存中保留当前预览、近期变化特征和最近 15 秒内最多 10 张关键帧。没有音频采集、后台上传录像或键鼠控制。 | 选中后客户端即可按需取图，每次取图不再弹窗。 |
| 客户端取图 | 浏览器经本机连接交付单张 JPEG 或最多四个时刻的拼图。MCP 客户端可能把图片发给模型服务商，保存在聊天或日志中。 | 先了解你使用的客户端和模型的处理方式。 |
| 停止 | 页面释放轨道和临时画面。工具结束连接。已交付的图片无法撤回。 | 点停止共享、关闭共享页或让客户端调用 `stop`。核对浏览器共享标志和工具状态。 |

如果选错窗口，先停止，再核对已经交付给客户端的内容。如果敏感信息已进入聊天，按该客户端的保留与删除选项处理。重新分享需要新链接。

工具本身不把共享画面写入截图或录像文件。浏览器、系统、MCP 客户端和模型服务各有独立的存储行为。本地安装器会写项目配置和运行文件，详见[安装位置](docs/setup.md)。开发测试可生成合成画面的样图。

## English

**For a web page, choose just one browser tab.** A window may include other tab titles, the address bar and any page you switch to. A shared tab continues to show content you open in that tab. Hide sensitive material and notifications first.

- The five-minute timer starts when the local link is created. Keep both the full link and the session handle private. No picture is available until you select a source.
- Check the badge on the preview. While sharing, the client can request pictures without another prompt. The browser keeps a current preview, recent change features and up to ten keyframes from the last 15 seconds in memory. No audio or input control is requested.
- Each successful image request sends a JPEG or a sheet of up to four moments over loopback to the MCP client. The client may retain it or forward it to a model provider.
- If the scope is wrong, stop immediately. Use the stop button, close the sharing page or call `stop`. Check the browser indicator and client status. A new session requires a new link. Stopping cannot recall delivered data.
- Dragon Vision does not save recordings or screenshots of the shared source to disk. Browser, OS, client and provider storage are separate. See [setup](docs/setup.md#english) for local project files.
