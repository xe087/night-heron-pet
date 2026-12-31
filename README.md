# 夜鹭桌宠 · Night Heron Pet

0.2.2 macOS 源码版 / macOS source snapshot

透明置顶的夜鹭桌宠，具备生活、捕食、睡眠、飞行、停靠和互动行为；动画工坊用于预览和编辑动作。使用 Electron、Canvas 矢量绘制和 JavaScript，macOS 窗口辅助采用 Swift 与 Objective-C。

## 当前状态

- 本仓库保留 macOS 0.2.2 发布版的 27 个运行源码文件；辅助工具及开发测试来自相关开发快照。
- 附带的开发测试与此发布源码尚非完全匹配：98 项测试中 96 项通过，2 项失败（锁定状态交互插队、已吃饱提示）。还没有验证干净环境下的原生构建、Electron 打包及启动。
- Windows 0.2.2-win.1 为另一个平台适配版，本仓库未包含其完整原生辅助程序或启动器源码，不是完整可复现的 Windows 发行版。
- 不包含任何预编译二进制、图标文件、参考影像、录音、音乐或用户数据。声音模块为程序合成鸟类音效代码。矢量绘制代码中的风格参考不是第三方素材授权声明。

## macOS 开发准备

需要 macOS、Node.js / npm、Xcode Command Line Tools，以及与所锁定 Electron 版本匹配的 Node API headers。

1. 安装依赖：npm ci（依赖锁采用公开 npmmirror registry）。
2. 参考原生辅助源码准备本机组件（以下构建命令尚未在干净环境验证）：
   - xcrun swiftc -O -parse-as-library native/perches.swift -o native/perches
   - mkdir -p assets/helpers && xcrun swiftc -O tools/winlist.swift -o assets/helpers/winlist
   - xcrun clang -bundle -fobjc-arc -framework AppKit -undefined dynamic_lookup -I "$NODE_HEADERS" native/stage.m -o native/stage.node；将 NODE_HEADERS 设为对应 Electron 头文件目录。
3. assets/icons/ 不在本源码快照内。可使用项目矢量代码生成有权使用的图标：参考 tools/render-avatar.cjs，先创建图标输出目录并为该工具指定独立临时配置目录。AppIcon.icns 可由 macOS iconutil 生成。未补齐图标和原生组件前，不保证完整桌宠功能或打包成功。
4. npm test 运行开发测试；npm run preview 打开动画预览；npm start 启动桌宠。窗口内部线条识别可能需要 macOS 屏幕录制权限，由使用者自行选择授权。
5. npm run build:studio -- <新输出目录> 使用独立打包脚本创建新签名 App，不直接安装到系统；已有目标目录不会被覆盖。

## License / 许可证

本项目贡献者拥有权利的原始代码与相关文档依据 [MIT License](LICENSE) 发布。依赖项（包括 Electron 和 active-win）仍受各自上游许可证约束；本仓库不重新许可第三方作品、参考素材或商标。分发第三方二进制时应同时满足其版权声明与许可证要求。本仓库未包含未确认的图像资产。
