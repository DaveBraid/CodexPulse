# Codex Pulse

**在 macOS 的 Codex 输入框下方查看输出速率、缓存命中率和上下文构成。** 两个入口直接放在模型选择器旁边，悬停高亮，点击展开。无需 Codex++、管理面板或额外账号。

<p align="center"><img src="docs/pulse.gif" width="620" alt="依次打开速率、上下文和工具结果明细"></p>

> GIF 和截图由实际 Pulse 渲染器在模拟底栏中生成，使用虚构数据。界面为简体中文。独立社区项目，与 OpenAI 无隶属关系。

## 开始使用

适用于 macOS，需已安装官方桌面客户端、Node.js 22.13+ 和 Xcode Command Line Tools。已在 Apple Silicon、Node 24 和客户端 26.1209.32027 上测试。使用系统自带的 /usr/bin/sqlite3，分词器已随源码提供。

1. 等待正在运行的任务完成，按 ⌘Q 完全退出 Codex / ChatGPT。使用 Codex++ 的用户请先退出其管理器并关闭自动接管。两套增强程序不要同时加载。
2. 在终端运行以下命令。无需 npm install。

```sh
git clone https://github.com/DaveBraid/CodexPulse.git
cd CodexPulse
npm start
```

3. 保持终端打开，进入一个已有用量记录的本地 Codex 会话。等待原生上下文圆环出现。新对话通常需要先完成一次请求。

### 直接打开官方图标，自动加载 Pulse

安装 Xcode Command Line Tools 后，在项目目录运行一次。此模式不需要单独安装 Pulse 启动器。

```sh
npm run auto:enable
npm run auto:status
```

完全退出当前客户端后，照常从 Dock、访达或 Spotlight 打开官方应用即可。私有调试管道必须在进程启动时创建，因此冷启动会自动正常退出并重新打开一次，图标可能短暂跳动。已经打开的窗口不受安装影响。首次启动时携带的深链接可能丢失。

自动模式安装一个用户级 LaunchAgent，登录时启动 Swift 监听器 `CodexPulseAutoStart`（可在活动监视器中搜索），空闲时等待系统事件。仅处理安装时指定路径的普通启动，跳过带额外参数的实例。退出遭拒或超时后不会强制关闭客户端。按住 Shift 直到窗口出现可临时跳过。更新 Node、移动项目或客户端改名后，重新执行启用命令。

启动保护只在启动阶段生效。客户端在 30 秒内异常退出时最多重试一次，两次都失败就打开一次原版。正常退出、系统终止或已有客户端运行时不重试。自动模式下，若连续两次在 30 秒内还没加载 Pulse 就正常退出，下一次普通启动会直接保留原版。保护不会强制关闭卡住的窗口。更换监听器源码后执行 `npm run auto:enable` 重新安装。

停用并移除自动启动项请运行 `npm run auto:disable`，再完全退出并重新打开客户端。

### 手动启动器（可选）

安装 Xcode Command Line Tools 后，在项目目录执行以下命令。

```sh
npm run install:mac
open "$HOME/Applications/Codex Pulse.app"
```

将个人「应用程序」中的 **Codex Pulse** 拖入 Dock。每次从这个入口启动官方客户端，Pulse 会随客户端退出。启动器只记录当前 Node 和源码路径，请保留项目目录。移动项目、切换 Node 安装位置或更新启动器后，重新执行安装命令。

## 模型选择器中的 CodexRadar 评分

打开模型选择器，鼠标悬停在推理档位上时才显示对应的 [CodexRadar](https://codexradar.com/#iq) IQ，移开即收起。点击「全部模型」查看热力图。每行以该模型最高分为基准，★ 标记所有并列最高档，其他档按相差 2、5、10 分划分颜色。跨模型请比较数字。描边表示当前选择，缺测项显示「—」。悬停查看测评日期和获取时间，点右侧刷新按钮立即重新查询。分数来自第三方基准测试，不能代表单次对话的质量。最新批次缺少对应档位时显示「暂无评分」。

首次打开时读取公开榜单，缓存 6 小时。到期后在面板打开时自动更新，失败时标记历史缓存，5 分钟后可自动重试。请求只访问固定的 [公开数据地址](https://codexradar.com/data/intelligence-trends.json)，不发送模型选择、对话或账号信息。榜单缓存位于 `~/Library/Caches/Codex Pulse/radar.json`，不依赖 DeCodex。

## 两个气泡

| 速率和缓存 | 上下文和分类 | 工具调用明细 |
| --- | --- | --- |
| ![速率与缓存](docs/speed.png) | ![上下文](docs/context.png) | ![工具明细](docs/details.png) |

- **绿色速率**显示最近完成请求的估算输出速度。点击查看加权平均、峰值、首 Token 延迟、最近 14 次请求曲线，以及最近、本轮和会话的缓存命中率。
- **彩色圆环**旁显示窗口占用。低于 70% 为蓝色，70% 起为橙色，90% 起为红色。点击查看缓存输入、新增输入、输出、剩余空间和压缩次数。
- **分类明细**按占用排序。点开用户与助手消息、工具定义、工具调用与结果、技能目录、已识别的技能正文、规则与环境等分类，按页查看。点击工具名可继续查看各轮调用。目录条目只说明该技能可用。
- 再次点击、点击外部或按 Esc 收起。系统开启「减少动态效果」时跳过展开动画。

## 统计口径与隐私

首次启动会在项目的 `.build/` 下编译一个小型启动程序。它通过 macOS 的非公开接口 `responsibility_spawnattrs_setdisclaim` 让官方客户端自行承担权限请求。系统升级后若接口不可用，启动器会尝试打开原版客户端。切换版本后需完全退出并重新打开客户端，已授予的系统权限不会自动变化。Pulse 的统计功能无需本地网络权限。

Pulse 用私有调试管道启动客户端，在 app://-/index.html 的隔离环境中运行底栏脚本。无需监听 TCP 端口，不改官方应用文件或请求，不上传日志。调试管道具备访问客户端页面的能力，请仅运行可信的本地代码。

- 默认只读 ~/.codex 下的会话索引、当前日志和计时数据库，也支持 CODEX_HOME。每 3 秒检查一次可见窗口，增量解析日志。消息预览只在本机显示，分享截图前请检查内容。
- 用量来自客户端日志。缓存命中率按缓存输入除以总输入计算。速率优先使用首个输出项到响应结束的时间，缺少记录、区间太短或集中返回时回退到整次请求。该数值包含客户端计时误差。
- 分类使用 o200k_base 在本地分词，按请求输入总量校准。图片、消息封装和不可见输入可能留在「未归类」。分项属于估算。切换日志分段后，曲线、分项与时间统计仅覆盖当前分段，累计值以客户端记录为准。
- 仅支持能定位到本地会话和原生圆环的窗口。远程、归档、隐藏侧栏、缺少日志或新版本更改页面结构时，数据可能缺失。若无入口，先检查客户端是否已完全退出并由 Pulse 启动，再展开侧栏进入本地会话。

## 更新、停用与测试

```sh
git pull --ff-only
npm test
npm run install:mac
```

自动模式先执行 `npm run auto:disable`。退出客户端，直接打开原版应用即可停用。需要卸载时移走 ~/Applications/Codex Pulse.app 和项目目录即可，无需清理 Codex 的会话数据。

## 开源许可

项目采用 [MIT](LICENSE)。离线分词器 [gpt-tokenizer](https://github.com/niieani/gpt-tokenizer) 4.1.2 的 o200k_base 入口通过 esbuild 打包至 backend/tok.mjs，保留[原许可](backend/tokenizer-license.txt)。界面设计与计时思路参考 [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools)。原型在 [Codex++](https://github.com/BigPizzaV3/CodexPlusPlus) 的拓展环境中开发，独立版自带启动与通信实现。
