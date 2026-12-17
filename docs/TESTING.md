# Testing

## 首页兴趣推荐

`npm run test:desktop` 使用隔离客户端验证首页始终为两个不同英文词和一个中文短语，
推荐均能离线查询、点击直接查询、清空输入不换组，以及托盘打开和恢复窗口换组且保留已有查询。
词池为本地内容，不下载数据、不启动翻译模型；相邻两次打开避开上一轮的三个推荐。

## 主界面下拉菜单

`npm run test:ai-menu` 验证词库、句子翻译方案与翻译风格的应用内菜单。
通过真实坐标点击箭头与按钮空白处，检查选中标记、键盘切换与设置落盘，
以及 Esc / Tab / 点击外部关闭；覆盖中英文、深浅主题、150% DPI、小窗口和 150% 页面缩放。
截图位于 `test-results/*-menu-*.png`，不替代真实模型输出的 README 预览。
`npm run test:translation-ui` 与 `npm run test:speech` 通过真实菜单操作验证方案切换和发音回归，
`node scripts/auto-dictionary-smoke.mjs` 使用已有验证词库检查切换词库与查询同步。

## 翻译语言与快捷键录制

`node --test tests/ai-options.test.cjs tests/shortcuts.test.cjs` 验证明显输出语种错误的
有界重试、风格/润色失败回退与不缓存、平台默认键、旧 Mac 默认值迁移与自定义值保留，
以及全局注册的暂停、恢复、重复与占用回滚。语种校验只识别明显脚本不符，不用于区分英/西/法等同字母语言。

`npm run test:shortcuts` 通过实际 Electron IPC 和原生注册状态验证实时按键反馈、录入旧绑定不会隐藏窗口、
非法/重复/外部占用提示、Esc 撤销、Tab 切换、保存才应用、关闭/失焦/重载恢复。
该测试使用隔离配置及独立组合，不操作已安装客户端。Mac 默认主窗口为 Command+Shift+D，
迷你模式为 Command+Shift+E；Windows 默认不变。

真实模型回归：设置 `BESTDICT_REAL_TRANSLATION=1` 及 `BESTDICT_TEST_HY_MODEL` 指向已有 MT2 GGUF 后，
运行 `node --test tests/hy.test.cjs`。验证用户报告的中文原句、全部四种风格、自动/明确方向共用正确缓存，
中文润色要求及英文→中文。不会下载模型。`BESTDICT_PREVIEW_CHINESE=1` 可使预览脚本使用该中文→英文专业风格样例。

流式输出：`node --test tests/ai-options.test.cjs` 用模拟 SSE 响应验证增量片段拼接为最终译文、
分块边界不影响结果、目标语言校验失败时清空预览后再重试、长度截断仍报错、取消后不再推送预览且不写入缓存，
以及 `onPartial` 不参与缓存键（同一请求带与不带预览回调仍命中同一缓存）。
预览只是界面提示，最终译文始终以 `translation:run` 的返回值和目标语言校验为准。

## 模型与词库中心

`npm run test:resources-ui` 使用隔离客户端和本地 HTTP fixture，验证四个设置标签、
紧凑的统一资源列表、共享四语数据只下载一次、批量队列、失败后继续其他任务、
OCR 暂停与 Range 续传、系统音色、跨页下载入口及中英文界面。
模型下载与安装 fixture 不代表真实模型推理；截图只用于布局 QA，不用于 AI 输出宣传。
结果与截图在 `test-results/resource-center`。

`node --test tests/download-file.test.cjs tests/resource-queue.test.cjs tests/resources.test.cjs`
验证暂停保留数据、重启后手动继续、精确 Content-Range 校验、来源忽略 Range 时安全重下、
坏哈希/不可用来源自动切换、动态词库数据不跨 URL 拼接、停滞超时、队列去重和恢复，
以及四语索引批量建立、导入和只移除已知资源文件。
所有下载测试使用本地小型 fixture，不下载模型，也不改变已安装客户端。

下载缓存位于隔离资源库的 cache 目录，队列保存在 download-jobs.json。
OCR 直接存储模型文件，清理下载缓存只删除其未完成片段。
自定义源只能为 HTTPS、不得在 URL 中携带用户名/密码，文件数必须匹配资源清单。
混元提供 Hugging Face 原站及镜像；OCR 的 Hugging Face 社区镜像锁定提交，
两个文件的大小和 SHA-256 均与现有 ModelScope 清单一致。模型安装保持既有校验。

## 手动检查更新

`node --test tests/updates.test.cjs` 使用固定 Release 数据和本地 HTTP fixture，
验证数值版本比较、正式版本过滤、平台安装包匹配、并发合并、5 分钟缓存、
失败后重试、网络超时，以及只允许打开固定 GitHub 仓库的发布页和安装包。
测试不访问 GitHub，不下载或执行安装包。`npm run test:settings` 另通过真实 IPC
验证设置页按钮、检查状态、更新入口、缺少平台安装包和错误提示，打开浏览器的动作在隔离进程中替换。

## 紧凑设置与翻译提示

构建后运行 `npm run test:settings`，使用隔离配置验证翻译状态提示关闭后落盘，
页面重载、语言和外观切换不会重新显示；验证快捷键标题和输入框同行、说明默认折叠
且可展开，覆盖四个设置页、中英文、浅深色、780×580 小窗口与 150% 缩放。
结果和实际客户端截图保存在 `test-results/settings`。
`npm run test:translation-ui` 另验证关闭启用中的 Argos 提示不会关闭翻译引擎、
取消正在执行的翻译，或在切换引擎后重新显示提示；还覆盖短语查不到时的自动翻译兜底、
自动结果不选中输入框、手动查词模式不触发翻译，以及显式快捷键仍会自动全选。
仅设置 `BESTDICT_UPDATE_PREVIEWS=1` 时，设置测试会用真实离线查词界面更新 README 主界面预览。

## macOS Intel / Apple Silicon 打包

`.github/workflows/macos.yml` 在 Apple Silicon `macos-15` 和 Intel `macos-15-intel` 上分别运行，可手动触发，
也会在 main / codex/macos-* 分支代码推送和 PR 时运行。流程准备独立的
Python 3.12.10、ctranslate2、sentencepiece、sherpa-onnx 和固定版本 llama.cpp，
执行资源测试并生成临时签名的 DMG / ZIP。独立预览构建不创建 tag 或发布 Release；
Release 工作流通过 workflow_call 复用两个架构的构建，全部平台通过后统一发布三个安装包。

在 Mac 上本地复现（需要 Node 22、Python 3.12、uv）：

```sh
npm ci
python3 scripts/setup_assets.py
python3 scripts/setup_hy_runtime.py
python3 scripts/copy_licenses.py
npm test
npm run package
python3 scripts/verify_macos_bundle.py release/mac-arm64/BestDict.app
BESTDICT_TEST_EXE="$PWD/release/mac-arm64/BestDict.app/Contents/MacOS/BestDict" npm run test:desktop
```

CI 将 `.app` 复制到包含空格的独立目录后，校验签名、包内符号链接、模型权重排除、
Python 原生模块导入、77 万词条查询及 llama-server 启动；资源测试也验证系统语音生成 WAV，
不播放声音。随后执行打包后桌面、
查询模式、AI 样式/菜单、发音缓存和迷你模式交互测试。测试使用 BESTDICT_TEST 隔离配置。
macOS CI 的虚拟声卡播放速度可能慢于真实时间，发音测试最多等待 30 秒，
仍验证真实 WAV 解码、自然播放结束、取消及缓存，不模拟播放结束事件。
迷你窗口、设置和流式发音测试等待 macOS 正常退出最多 60 秒；超过 15 秒时，
对该隔离测试进程保存原生线程栈至 `test-results/shutdown`，不替换退出结果。
自动测试不下载真实翻译/语音模型，不能代替真实推理、Gatekeeper 下载隔离、
登录自启动、系统快捷键权限和硬件上的体验验收。Mac 不运行 Windows 截图测试。

成功时上传安装包、SHA256SUMS.txt，失败时仍上传已有测试证据。构建产物保留 30 天。
Intel 的解包目录为 `release/mac`，Apple Silicon 为 `release/mac-arm64`。
Mac 使用临时签名，未接入 Developer ID 签名和公证，仍需真机体验验收。
`node --test tests/release.test.cjs` 验证三个安装包缺失、校验不符和错误版本会阻止发布。

## 截图翻译

准备运行时：`.venv/Scripts/python.exe scripts/setup_ocr_runtime.py`。构建后运行
`npm.cmd run test:capture`，独立快捷键为 Ctrl+Alt+Shift+F8。
使用独立配置和模型目录验证缺模型引导、框选、真实 PP-OCRv6 中英文识别、复制、
原文编辑、自动/手动翻译、置顶、进入主界面、Escape 恢复与模型卸载。
翻译推理在此交互测试中替换，OCR 不替换。无物理显示器的 CI/服务会话会以实际
Electron 窗口截图作为屏幕输入，报告中的 nativeCapture 标明是否测试真实桌面捕获。
结果存放在 test-results/capture，仅保存合成测试内容。物理多屏、混合 DPI、
显示器断开及 Windows 桌面合成需要可见桌面验收；测试截图不可用作实际 AI 翻译宣传图。
`node --test tests/capture.test.cjs tests/ocr.test.cjs` 验证像素映射、非法选区及下载校验/取消。
`python -m unittest discover -s tests -p test_ocr_layout.py` 验证分栏及段落合并。
设置 `BESTDICT_REAL_CAPTURE=1` 后，截图交互测试会额外使用
`.cache/validation-library/hy-mt2` 中已有的真实 HY 模型验证翻译并保存截图。

## 迷你模式

构建后运行 `npm.cmd run test:mini`。使用隔离配置验证真实离线查询、复制释义、
主窗口与迷你窗共享查询、尺寸恢复、置顶、失焦隐藏、Escape、快捷键注册和冲突回退，
以及中英文、深浅色与 150% 缩放。通过注册回调测试窗口切换，不模拟系统键盘。
截图保存在 `test-results/mini`。迷你模式的独立测试快捷键为 Ctrl+Alt+Shift+F9。
发音使用实际服务、磁盘缓存和音频播放，仅替换模型推理为静音 WAV；
验证重复播放只调用一次推理。
末尾调整窗口尺寸后立即销毁窗口，等待位置保存的防抖周期，再正常退出，
验证延迟保存与退出处理不会访问已销毁的窗口；主进程异常保留原始错误日志。

## 发音缓存

`node --test tests/speech-stream.test.cjs` 验证中英分段保留全部文本、数字/URL/缩写、中文词表中的多音词、
首段长度、Windows 嵌入式 Python 的辅助模块导入、请求与窗口隔离、旧窗口不能误取消新请求、取消后丢弃旧片段，
以及流式请求的停滞超时（持续产生片段时不按固定总时长终止）。
`npm run test:speech` 同时执行流式播放交互测试，使用真实 PCM / Web Audio 时钟验证
完整音频生成前开始播放、PCM 符号/字节序/顺序正确、连续调度、不重复播放末尾 WAV、缓存重播、慢推理缓冲、
取消/改词/隐藏、生成中清理缓存和中途失败。推理使用静音 fixture，用户配置不变。
`npm run test:capture` 另验证截图结果窗口的真实分段 IPC 和自然播放结束。

真实 Kokoro 长文验证：设置 `BESTDICT_REAL_SPEECH=1` 后运行
`node scripts/speech-stream-ui-smoke.mjs`，使用已有模型验证英文段落、英文长单句、
中文段落、无标点中文、短问候接长句和两倍语速，测量点击到音频时钟开始、首段早于完整生成、
所有样本按顺序播放一次及额外段间空档。音频静音，使用隔离缓存，报告在
`test-results/speech-stream/real.json`。默认模型目录与下述耗时诊断相同；不下载权重。
同时设置 `BESTDICT_REAL_SPEECH_LONG=1` 可单独验证约 40 秒长文的预生成节奏和连续播放，
结果在 `test-results/speech-stream/real-long.json`。
`BESTDICT_REAL_SPEECH_CASE` 可指定逗号分隔的样本名，只验证有变化的场景，结果在 `real-selected.json`。

`node --test tests/speech-standby.test.cjs` 使用真实 Python 子进程及轻量 fixture，
验证并发激活和首次点击共用预热、可见期间保持模型、隐藏后延迟释放和快速唤醒复用、
再次激活重新加载、取消推理、预热期间取消点击、系统语音切换、模型替换及退出。
隐藏空闲超时仅在测试实例中缩短；正式客户端为 2 分钟。

Kokoro 真实耗时诊断：构建前端后运行 `node scripts/profile-speech.mjs`。
默认使用 `.cache/speech-validation/kokoro/model` 中已有模型；可用
`BESTDICT_PROFILE_KOKORO` 指向其他已有模型目录，脚本不会下载或修改模型。
使用临时 Python worker 副本记录依赖导入、模型初始化、合成及 WAV 编码耗时，
比较当前服务、保留进程、激活待命及 1/2/4/8 线程，并在隔离客户端中测量点击到真实音频
`playing` 事件的时间。播放静音，配置和音频缓存均隔离，不修改安装客户端。
另通过实际窗口隐藏/显示验证待命保留、超时释放及恢复预热，测试实例中缩短释放超时。
结果保存在 `test-results/speech-latency/report.json`；该诊断需要真实模型，常规 CI 不运行。

`node --test tests/speech-cache.test.cjs` 验证重复播放和重启复用、发音参数及模型隔离、
容量与条目数上限、LRU 淘汰、损坏缓存重建、磁盘失败回退，以及取消和清理期间的并发写入。
测试使用临时缓存目录和 WAV fixture，避免访问真实用户缓存。
`npm.cmd run test:speech` 使用真实 IPC、缓存服务和音频播放，替换推理响应为静音 WAV；
验证重播不调用推理、设置页显示占用与清理、清理保留语音模型和随后重新生成。
截图保存在 `test-results/speech-cache-settings.png`。

## 小型测试（不下载模型和完整词库）

```powershell
$env:BESTDICT_PYTHON = 'python'
npm.cmd run test:unit
```

使用 Python 3.12 标准库、临时 JSONL fixture 与 SQLite，验证语言过滤、
Unicode 规范化、日文读音索引、词库状态、错误资源、HY 翻译方向，
以及 Argos 双向模型下载、校验失败、原子安装与重试。
CI 只运行这组测试与 TypeScript / Vite 构建，不自动下载第三方数据。

## 常规客户端

按照 README 准备运行时和内置资源后：

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:desktop
```

Electron 测试使用临时 userData、独立快捷键 `Ctrl+Alt+Shift+F11`。
默认启动不加载任何翻译模型；验证单词、词组、未开启翻译的 UI 引导和 IPC 拒绝，
以及禁止选择尚未安装的引擎。常规 `npm test` 跳过需要真实权重的推理测试。
同时验证中文默认、英文切换与保存、原生托盘菜单语言、宣传文案移除、
最小化后托盘对象保留、单击 / 双击恢复以及托盘设置菜单。
托盘事件由独立测试进程触发；Windows 通知弹窗和系统任务栏设置不自动点击。
测试不会修改真实配置或开机启动，也不会关闭用户正在运行的旧版。

## 毛玻璃界面

构建后运行 `npm.cmd run test:glass`，验证浅深色与原生主题同步、透明窗口背景、
中英文界面、780×580 小窗口、150% 页面缩放，以及多行输入自动增高。
同时在隔离进程中模拟系统减少透明效果，验证不透明回退；检查减少动画设置。
截图与结果写入 `test-results/glass`。系统 Acrylic 的实际观感随桌面背景和 Windows 设置变化，
页面截图主要用于检查前端布局；发布前还需目视检查桌面合成、窗口移动和缩放。

## 完整资源验证（开发者显式下载）

可选资源不进入发行包。以下脚本仅在项目 `.cache` 中下载公开数据供验证：

```powershell
.venv\Scripts\python.exe scripts\research_dictionary.py
.venv\Scripts\python.exe scripts\research_hy.py
.venv\Scripts\python.exe scripts\research_argos.py
.venv\Scripts\python.exe scripts\prepare_validation.py
$env:BESTDICT_REAL_ASSETS = '1'
npm.cmd test
Remove-Item Env:BESTDICT_REAL_ASSETS
npm.cmd run test:multilingual
node scripts/import-smoke.mjs
```

会验证四个真实词库的中文释义、切换、Argos 中英双向与 HY-MT1.5 CPU 推理、五种源语言翻译与缓存。
桌面测试还验证已有模型不会自动启用、切换两种引擎、关闭后阻止翻译并保留文件。
常规桌面测试验证复制两套官方直链、复制不触发下载、非法资源不能改写剪贴板与导入取消。
`import-smoke.mjs` 使用真实中英模型包验证双文件选择、本地导入、首次安装默认启用和实际翻译。
`prepare_validation.py` 校验官方模型 SHA-256，在 `.cache/validation-library` 建立词库。
这是测试目录，不是用户的安装目录。

## 打包后验证

```powershell
npm.cmd run package
$env:BESTDICT_TEST_EXE = "$PWD\release\win-unpacked\BestDict.exe"
npm.cmd run test:desktop
npm.cmd run test:multilingual
Remove-Item Env:BESTDICT_TEST_EXE
```

截图和 JSON 结果位于 `test-results`。README 截图保存在 `docs/assets`，
更新时使用实际客户端截图，并确认其中没有个人信息。
打包流程扫描 `win-unpacked/resources/assets`，确认没有 `models`、`.argosmodel`、`.gguf` 或 `model.bin`。

自启动的真实登录流程与安装器交互应在独立 Windows 虚拟机中验证。
目前自动测试验证快捷键注册、隐藏与聚焦、打包后的资源访问，不模拟系统重启。

### 句子翻译方案二选一

`npm run test:translation-ui` 使用隔离配置和模拟推理，验证基础 / 混元共用入口和一个结果区、
安装与启用分离、设置和主界面选择同步落盘、下载第二套不切换、自动句子只调用当前方案、
切换 / 编辑 / 取消时拒绝旧结果、不可用模型引导、方向重置，以及卸载非当前模型不关闭翻译。
模拟推理截图只作布局 QA，不作公开 AI 输出宣传；真实词典和 IPC 使用实际客户端。
`test:ai-styles` / `test:ai-menu` 验证混元风格、默认折叠的润色、刷新失败保留译文与菜单键盘操作。
截图翻译自动使用相同方案，不能独立激活另一套引擎。
设置 `BESTDICT_PREVIEW_HY` 指向已有的 `hy-mt2` 模型目录后运行
`node scripts/translation-preview.mjs`，会在临时库中复用模型，执行真实推理并更新
`docs/assets/sentence-translation.png`；不下载权重，也不修改源模型和用户配置。

### 自动匹配回归

准备 `.cache/validation-library` 中的四种真实词库后运行 `node scripts/auto-dictionary-smoke.mjs`。可设置 `BESTDICT_TEST_EXE` 指向打包后的程序。覆盖默认英语下查询 perro、日语、韩语、同形词法语候选、关闭自动匹配、主界面下拉切换、设置落盘和页面重载；使用独立测试配置，不修改用户设置。
