# APIOAI-ART

<img src="public/icons/apioai-192.png" alt="APIOAI-ART" width="64" height="64">

## 下载与安装

在 [GitHub Releases](https://github.com/mwyou/apioai-art/releases/latest) 下载对应设备的文件。

| 平台 | 安装方式 |
| --- | --- |
| Windows x64 | 运行安装程序，或解压便携 ZIP 后打开 `APIOAI-ART.exe`。 |
| macOS 14 及以上 | 打开通用 DMG，将 APIOAI-ART 拖入「应用程序」。支持 Apple 芯片和 Intel。 |
| Android 7.0 及以上 | 在 ARM64 手机或 x86_64 设备上安装签名 APK。 |

macOS 安装包使用本地签名，尚未经过 Apple 公证。macOS 和 Android 将画廊、对话和设置保存在当前用户的应用数据目录。跨设备迁移可在「设置 → 数据管理」中导出、导入 ZIP 备份。

点画廊右上角的 **EN** 或 **中文** 可以切换整个界面的语言。也可以在 **设置 → 外观配置 → 语言 / Language** 中选择。应用会记住你的选择。

Select **EN** at the top right of the gallery to use APIOAI-ART in English. Open **Settings → API profiles**, choose a channel, enter your API key and load a model. Enter a prompt in the gallery and select **Generate image**.

打开 `APIOAI-ART.exe` 进入画廊。在 **设置 → API 配置 → 服务商渠道** 选择 APIOAI 直连（推荐，`https://direct.apioai.com`）或 APIOAI 标准（`https://api.apioai.com`）。首次使用默认选中直连。填写该渠道的 API Key，点 **读取模型** 选择生图模型，也可以手动填写模型 ID。自己的接口地址可通过 **创建自定义配置** 添加。回到画廊输入提示词，点 **生成图像**。

画廊输入框的模型菜单会列出所有已保存的渠道，可搜索渠道名或模型 ID。点击某个渠道下的模型即可切换，空渠道可在菜单里点 **填写模型 ID**。

顶栏中央的 **画廊 / Agent** 可随时切换工作区。在 **设置 → API 配置 → Agent** 填写独立的 Base URL、API Key 和支持 Chat Completions 工具调用的文本模型。对话生图可使用同一接口，也可选择已保存的图像渠道，生图模型由 Agent 单独记住。可以上传参考图、一次生成多张图，或接着说“把第二张的背景改成蓝色”。结果也保存在画廊。

两个渠道都可以选择 GPT Image、Gemini、Grok 或 Seedream 5.5 协议。模型 ID 默认留空，可手动填写或从接口读取。

在「设置 → API 配置 → SVG 生成方式」选择生成路径。

- 默认选中第一项「图像模型原生输出」，由支持原生 SVG 的图像模型返回成品。
- 「根据底图编写」先生成底图，再交给可读图的编写模型。任务详情可对照并下载两份原文件，编写失败后也可保存底图。
- 「仅用提示词编写」把文字和画布尺寸直接交给 SVG 编写模型，每张图发起一次 Chat Completions 请求。

两种编写方式均可使用当前渠道，或在「为 SVG 编写模型单独设置渠道」中填写独立的 Base URL 和 API Key。

在画廊输入框点「＋ → 本地去背景」，选择一张背景颜色较统一的照片。工具会从边缘自动取色，也可以点击原图取色，调整颜色容差，预览并导出原尺寸透明 PNG。编辑参考图时，点画板底部的「本地去背景」即可处理当前底图，然后点「应用到画板」。整个过程在本机完成，无需 API Key。

画廊支持参考图、画板和遮罩编辑、批量生成、任务搜索、收藏夹和图片下载。**设置 → 数据管理** 可导入或导出备份。Windows 便携版默认使用相对于程序的 `.\art-data` 和 `.\downloads`。退出后移动整个程序文件夹，画廊和设置会一起迁移。

## 备份与本地构建

在 **设置 → 数据管理** 选择导出任务或配置。备份使用带有 `apioai-art` 标识的 ZIP 格式，分卷备份可一次选中所有分卷导入。配置备份可能包含填写的 API Key，请妥善保存。

运行 `npm ci` 安装依赖，`npm run dev` 启动网页开发版，`npm run mock:api` 启动本地模拟图像服务。使用 `npm test` 运行测试，`npm run build` 构建网页版。安装好 Rust、MSVC 和 WebView2 后，运行 `npm run tauri:build` 构建 Windows 程序和 NSIS 安装包。

在 macOS 上安装 Xcode 命令行工具和 Rust，添加 `aarch64-apple-darwin` 与 `x86_64-apple-darwin` 两个 Rust 目标，运行 `npm run tauri:build -- --target universal-apple-darwin --bundles dmg`。Android 构建使用 JDK 21、Android SDK 37 和 NDK r27c，配置 `JAVA_HOME`、`ANDROID_HOME`、`NDK_HOME` 后运行 `npm run android:build -- --target aarch64 x86_64`。发布流程使用项目的 Android 签名密钥签署 APK。

## 许可

APIOAI-ART 的原创代码及修改采用 PolyForm Noncommercial 1.0.0，仅许可非商业用途。商用需另行获得许可。继承自 CookSleep 的 GPT Image Playground 代码适用其原有 MIT 许可，依赖和字体适用各自的许可。详见 [项目许可](LICENSE)、[非商业许可全文](third-party-licenses/PolyForm-Noncommercial-1.0.0.txt) 和 [上游 MIT 许可](third-party-licenses/GPT-Image-Playground-MIT.txt)。
