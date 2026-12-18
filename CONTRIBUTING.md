# 开发与检查

[首页](README.md) · [English](#english) · [测试说明](docs/testing.md) · [安全报告](SECURITY.md)

本项目采用 [MIT 许可证](LICENSE)。版本通过 [GitHub Releases](https://github.com/MT-IS-REAL/dragon-vision/releases) 分发。提交改动前，请确认自己有权按本项目许可提供相关内容。

1. 描述一个具体问题和期望结果。用离线演示、合成画面或空项目重现。涉及隐私时走私密报告流程。
2. 一次处理一类改动。选帧调整要保留原输入并报告漏选数，说明样本是否用于调参。界面改动核对中英文、窄屏和停止后的状态。
3. 在仓库根目录运行 `npm test` 和 `node test/check-release.mjs`。这两项检查不需要安装开发依赖。Windows 批处理入口和目录联接保护使用临时项目。
4. 需要浏览器时按[验收说明](docs/testing.md)运行合成测试。原生权限由本人选择，报告中只放版本、匿名步骤和统计量。
5. 提交前检查文件差异、署名与来源。不要包含个人路径、配置、真实画面、密钥、服务链接或未授权素材。

推送代码或提交、更新拉取请求时，[GitHub Actions](https://github.com/MT-IS-REAL/dragon-vision/actions/workflows/check.yml) 会在 Windows（Node.js 22.13.0 和 24.x）和 Ubuntu（Node.js 24.x）上运行第 3 步的两项检查。提交改动时请附上本地测试结果。浏览器选窗和版本发布仍由维护者手动完成。

## 维护者发布前复核

- 用同一版源码核对包版本、CLI、文档与变更记录。检查来源、许可证、公开范围、私密报告入口和发布渠道，获得发布者明确同意。
- 从干净的独立仓库导出，检查归档清单、摘要和解压后的测试。在隔离项目验证新装、更新、拒绝降级及卸载。先保留旧版以便恢复。
- 真实选窗只用离线演示。分别核对取消、浏览器停止及工具停止。记录未测平台。自动化只做检查，发布由维护者单独操作。

## English

Use synthetic scenes or an empty project. Describe expected behavior, observed behavior and a minimal reproduction. Keep unrelated changes separate. Run `npm test` and `node test/check-release.mjs` first. For viewer changes run the optional browser suite and check both languages, narrow screens and the stopped state. Report misses as well as hits.

Do not include private data, real screenshots or third-party material without permission. Follow [security reporting](SECURITY.md) for sensitive issues. Check the [MIT license](LICENSE) before contributing. Include local test results.

[GitHub Actions](https://github.com/MT-IS-REAL/dragon-vision/actions/workflows/check.yml) runs the two core checks on pushes and pull requests using Windows (Node.js 22.13.0 and 24.x) and Ubuntu (Node.js 24.x). Maintainers still check the browser window picker and publish releases manually.
