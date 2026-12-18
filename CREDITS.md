# 参与者与来源

**大肥龙 · 大肥鱼 · MT**

- **大肥龙** 负责这一版的窗口观察实现、独立封装和测试。
- **大肥鱼** 参与早期跨客户端协作和工具使用实践，提供了观察方案的使用背景。
- **MT** 是项目发起人，提出捕捉短暂画面、减少重复截图的需求，确定了项目的使用方式和开源方向。

## 灵感与依赖

感谢 **SAOS-3624** 的 [dsh-see-now](https://github.com/SAOS-3624/dsh-see-now)。按画面变化筛选关键帧、把多个时刻拼成一张图的设计受到它的启发。

按[原项目说明](https://github.com/SAOS-3624/dsh-see-now#readme)，see-now 在 Windows 上通过 FFmpeg 采集屏幕。Dragon Vision 由用户在浏览器内选择窗口或标签页，通过 JavaScript 比较采样网格、筛选短暂提示，再由本机 stdio MCP 服务按需交付图片。运行包不包含 see-now 源码，也不依赖 DSH 或 FFmpeg。

可选的浏览器测试使用 [Playwright](https://github.com/microsoft/playwright) 和 [jpeg-js](https://github.com/jpeg-js/jpeg-js)。压缩包不含这些依赖或浏览器。文档中的截图来自合成测试画布。

[自动测试](https://github.com/MT-IS-REAL/dragon-vision/actions/workflows/check.yml)使用 GitHub 维护的 [checkout](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1) 和 [setup-node](https://github.com/actions/setup-node/commit/8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce)，按 [GitHub 建议](https://docs.github.com/en/actions/reference/security/secure-use)固定到完整提交。工作流仅读取仓库并运行检查，没有发布步骤。解压运行工具时不需要这些服务。

## 许可和发行

Dragon Vision 使用 [MIT 许可证](LICENSE)，版权声明使用项目贡献者的集体署名。完整许可也包含在安装后的 MCP 入口文件中。安装包和摘要通过 [GitHub Releases](https://github.com/MT-IS-REAL/dragon-vision/releases) 分发。package.json 中的 private 字段用于避免误发 npm。
