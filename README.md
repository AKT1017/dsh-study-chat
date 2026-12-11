# DeepSeek 对话

这个插件把 [DeepSeek 官方 Chat Demo](https://github.com/deepseek-ai/chat-demo) 接入 DeepSeek Harness 0.2.2-rc.5。官方 UI、样式、消息分支、Markdown、图表、附件、搜索、语音和历史管理源码位于 `upstream/src`，上游版本为 `cdf9617c5f265d58e0e1805635b2c10a3d41284d`，许可证见 `upstream/LICENSE`。

## 使用

重新打开 Harness 桌面端，从左侧进入「DeepSeek 对话」。在已有 Harness 会话的标题栏，也可以用聊天图标打开右侧标签。聊天使用 Chat Demo 的独立本地历史。

插件使用 Harness 模型设置中 DeepSeek API Key 提供商的凭证。自定义凭证引用读取 `llm-deepseek` 的 `apiKeyEnv`，默认引用是 `DEEPSEEK_API_KEY`。仅使用 DeepSeek 账号登录时，需要在模型设置中另外配置 API Key。

Host 在回环地址 `127.0.0.1:43187` 提供官方界面并转发到 DeepSeek API。聊天界面使用 Host 签发的本地地址，API Key 由 Host 在发送请求时读取。官方页面里的 API Key 编辑区改为显示「Harness · DeepSeek」。桌面录音通过 Harness 主窗口的麦克风权限中继，授权仍由系统控制。

新版使用官方 Chat Demo 的 IndexedDB 和 ZIP 导入导出。早先原型的会话仍位于原有本地存储，未自动迁入官方历史。

## 构建与安装

要求 Node.js 20 或更新版本，以及 DeepSeek Harness 0.2.2-rc.5 或兼容版本。插件使用 Harness 中已保存的 DeepSeek API Key；不会把 Key 写进插件文件。

```powershell
npm ci
npm run build
npx dsh plugin --profile desktop add 'link:.'
```

如果 Harness 自带的 CLI 没有加入 PATH，请把上面的 `npx dsh` 替换为 Harness 安装目录下的 `resources/runtime/cli/bin/dsh.cmd` 完整路径。重新构建后重启 Harness 即可加载新版。移除时运行 `dsh plugin --profile desktop remove dsh-study-chat`。

插件源码与构建产物一并保存在仓库中；改动 `upstream/src` 或 Host 代码后运行 `npm run build` 更新 `dist`。提交前可运行 `npm pack --dry-run` 查看 npm 发布包包含的文件。
## 每轮用量

每条助手回复底部以一行显示总 Token、美元估算、输入缓存命中率，以及最近一次请求开始时的输入上下文。续写会累加已收到用量的请求。上下文使用初始用量，避免将搜索或工具调用中的多步累计输入视为单次上下文占用。

用量来自 DeepSeek Messages API。价格采用官方公开美元费率。工作日可能适用峰时价格的时段显示区间，覆盖公共假日等适用谷价的情形。旧记录保留原先保存的用量字段，缺失项目显示为空。官方 ZIP 历史格式不包含插件新增的费用和上下文元数据。

## 斜杠命令与聊天快捷功能

在输入框键入 `/` 打开命令面板，方向键选择，Enter 执行或进入内容输入，Tab 补全，Esc 收起。除会话管理命令外，新增 18 个可直接发送的任务快捷方式：`/explain`、`/eli5`、`/summarize`、`/translate`、`/rewrite`、`/proofread`、`/email`、`/plan`、`/todo`、`/brainstorm`、`/compare`、`/quiz`、`/flashcards`、`/review`、`/debug`、`/mindmap`、`/flowchart`、`/chart`。

CLI 选择、网页搜索权限、CLI 等待时间、参与自动模式的 CLI 和历史附带设置都放在「设置 → 通用 → CLI 协作」。聊天输入框不再显示 CLI 模式切换器。CLI 结果会继续显示在对应回复的来源展开区，方便核对原文和用量。

## 图表、思维导图与 SVG

回复中的 `mermaid` 代码块会显示 Mermaid 图形，并可切换源码；支持 Mermaid 提供的 mindmap、flowchart、sequenceDiagram、classDiagram、timeline、pie 等语法。可用 `/mindmap`、`/flowchart` 或 `/chart` 要求模型生成可直接渲染的图。

以 `svg` 语言标记的代码块会在安全过滤后显示 SVG 图形，也可切回源码。图形画布适配聊天气泡宽度，可拖动平移、按钮缩放和复位，也支持 Ctrl/⌘ 加滚轮缩放。过滤器只保留常用图形元素、属性和本地图内引用，移除脚本、事件处理器、外部链接和嵌入式 HTML；普通 Markdown 图片仍按原版以链接形式显示。

## 自动协助与模型

自动模式先由 DeepSeek Flash 判断是否需要 CLI。普通问答直接生成最终回复，复杂题只调用路由选中的 CLI。调用结果作为资料交给最终模型汇总，回复底部可分别展开原文和用量。CLI 一路失败时，最终回答仍会继续。

「设置 → 通用」可选择 DeepSeek Flash、V4 Pro 或 OpenAI 兼容 Chat Completions API，并设置最大输出、自动模式可用的 CLI、是否附带旧对话。自定义 API 当前支持文本和 SSE，默认使用所填模型。其 Key 存入 Harness 凭证库，改变接口地址要重新提供 Key。自定义提供商不会启用 DeepSeek 的附件、联网搜索和深度思考协议。

自动协助默认使用较轻的推理设置，每路默认等待 40 秒，可改为 20 或 60 秒。双路并行时，已有一路给出答案后最多再等另一方 8 秒。手动选择 CLI 同样使用低推理强度和相同等待上限。回复用量行可查看分流、CLI 等待和首字耗时，来源卡片显示每路耗时。

直接回答时，搜索由 DeepSeek 负责。CLI 模式、网页搜索权限与等待时间都在设置中统一控制。自动模式按实际路线交给 DeepSeek 或 CLI 搜索。CLI 返回后，DeepSeek 关闭搜索、网页读取和深度思考，仅做精简总结。

## 开发检查

```powershell
npm ci
npm run build
npm pack --dry-run
```

`upstream/` 是基于 DeepSeek 官方 Chat Demo 的本地源码副本，修改或分发其代码时请保留 `upstream/LICENSE` 和上游版权声明。
