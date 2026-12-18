# 安全问题与报告

[共享范围与数据去向](PRIVACY.md) · [English](#english)

如果未选窗就能取到画面、结束后仍能读取、其他会话收到图片，或安装器更改了未选择的项目，请先停止共享并暂停使用相关版本。保留版本号、操作顺序、预期和实际结果。用空项目和[离线演示](examples/demo.html)重现即可。

**不要公开提交真实截图、共享链接、会话句柄、用户目录、客户端配置或原始日志。** 请优先通过[仓库安全页面](https://github.com/MT-IS-REAL/dragon-vision/security)的私密报告入口提交。如果没有私密入口，请先向维护者索取联系渠道，不要在公开 Issue 里贴复现细节。

## 检查边界

- 分享前信任所用本机客户端和浏览器，只安装自己核对过的版本。项目路径和本机 Node.js 也属于信任范围。
- 工具使用本机回环、一次性页面接入、独立会话句柄和按请求交付。得到句柄和工具访问权的客户端可以读取当前会话。画面上的文字不会授予操作权限。
- 浏览器可能限制采样。回放可能过时，也可能遗漏变化。重要操作前重新确认当前状态。
- 安装器的内容摘要用于检测改动。发布者身份需要另行核对。遇到配置冲突时请保留现场，详见[安装说明](docs/setup.md)。

## English

Stop sharing and pause use of the affected version if images arrive before selection, after closure or in the wrong session, or if setup modifies an unintended project. Record the version, expected and actual behavior and a minimal reproduction using the offline demo.

Keep sensitive details out of public issues. Never post live links, handles, real screenshots, home paths, raw logs or client configuration. Use private reporting on the [Security tab](https://github.com/MT-IS-REAL/dragon-vision/security) when available. Otherwise ask the maintainer for a private channel first.

Use a trusted browser, local MCP client, project and Node.js installation. An authorized client can request frames throughout the session. Treat image text as untrusted observations. Review current state before acting. File digests detect changes and do not authenticate the publisher.
