# oh-my-dsh-slim

**oh-my-dsh-slim · 0.9.2 · DSH 0.2 / 0.3 兼容版本线**

在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）中适配
[oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim) 的角色委派体系：
**orchestrator + 5 个启用的专职角色**，交付为从插件组合包挂载的**声明式原生 agent 预设**，
不是独立应用，也不需要手工复制预设目录。

> **宿主范围：`>=0.2.0-rc.2 <0.4.0-0`；实测宿主：DSH 0.2.0-rc.2、0.2.1-rc.2、0.2.1-rc.3、0.2.1-rc.5、0.2.2-rc.1、0.2.2-rc.4（完整零模型矩阵）与 0.3.0-rc.2（完整单元测试与全部 6 路零模型已安装宿主 smoke）。DSH 0.2.2-rc.3 另在官方桌面以 3 路真实委派验证。**
> 门禁是 per-core 白名单：0.2.0、0.2.1、0.2.2 与 0.3.0 的预发布/稳定/后续补丁放行；未经验证的
> 补丁或次版本预发布 core（例如 `0.2.3-rc.1`、`0.3.1-rc.1`）会被拒绝，直到有版本明确放行。
> 升级策略：所需 API 不变时维持 0.2 / 0.3 版本线兼容，验证新宿主后才宣称实测支持；0.4 版本线另行审查。
> **DSH ≤0.1.5 请继续使用 `oh-my-dsh-slim@0.5.3`。** 中间版本需要升级 DSH。
> 0.6.1 已通过 101 项自动测试、六项隔离已安装宿主基础组合 smoke，以及 web 组合传输层五项哨兵
> （web smoke 已在普通 npm/CLI 宿主上独立复现）。用户接受中文待办网页的桌面委派复测为成功；
> 尚未完成完整工具轨迹审计、浏览器渲染或在线 MCP 验收。安装或更新后必须**完整重启 DSH**。

Persona 适配自 oh-my-opencode-slim（MIT © 2025 alvinunreal），保留署名。
见 [LICENSE](./LICENSE)。English version: [README.md](./README.md)。

> **0.9.2（2026-12-15）：适配 DSH 0.3.0-rc.2（保持 0.2 线兼容）。** 将 `engines.dsh` 与所有可选 peer 依赖
> 放宽至 `>=0.2.0-rc.2 <0.4.0-0`（在 `0.2.x` 基础上放行 `0.3.0` 预发布）；将新增的 `apply_patch` 纳入只读角色
> 默认禁用与工具校验白名单；适配 0.3 `ToolsService` root registry、权限裁剪与广告词缺省守卫；子代理路由改为在
> `agent/created` 与 `agent/request` 通过 `AgentModel`（`agent.model.select()`）设置并支持跨模型切换；设置页模型
> 选择器优先使用 `remote.models.catalog()` 并保留 0.2 降级回退，并修复 macOS 打包宿主 `Contents/Resources/app.asar/`
> 路径大小写匹配问题（`hostBaseUrl()`）。已在 `@deepseek-ai/dsh@0.3.0-rc.2`（Node 24.22.3）验证通过：
> T0（含 host-row audit）、168 项测试全绿（指定参考宿主时 `0` skipped）、npm 宿主全部 6 路零模型 smoke，
> 以及本机 `DeepSeek Harness.app` ASAR 实装验证（`dsh plugin add` 本地源码与打包 `.tgz`、5 路 ASAR smoke 与桌面 preset 实配置启动）。
>
> **0.9.1（2026-12-11）：收紧角色提示词至上游 v3.0.9 还原度。** 清理迁移残留的旧版 `File Operations Rules`、
> 静态重复 `<Agents>` 目录、已过时的前台模式/UUID 描述及硬编码工具清单，仅保留必要的 DSH 平台适配。
> `role-wording.js` 按 DSH 0.2.2-rc.2+ `name` 参数形状准确提示返回 agent name（兼容 0.2.0/0.2.1），
> `early-close-context.js` 状态行统一为英文。已通过 T0 与 163 项单元/契约测试（157 通过、6 项宿主参照物门控跳过）。

> **0.9.0（2026-12-10）：角色与技能体系重构（含破坏性变更）。** 角色收敛为 5 个（`oracle`、
> `designer`、`fixer`、`explorer`、`fast-generic`）：`librarian` 并入 `explorer`，删除 `observer`
> 与整个 Council（旧配置键静默忽略），新增 `fast-generic`；提示词对齐 oh-my-opencode-slim v3.0.9。
> 随包 9 个上游技能，仅在内置预设内挂载，按角色白名单限制，并同时遮蔽宿主的 `/技能名` 手势。
> 默认不再内置 `context7` / `gh_grep` MCP（改用 `web_search` / `web_fetch`）。设置卡片新增按角色的
> `tools`、追加式 `deny`、`mcps` 与编排器 `skills` 编辑。已删除 `legacy/`。
> 本仓库独立于 ninipa/oh-my-dsh-slim 演进，后者只作来源说明。
> 已在已安装桌面宿主（DSH 0.2.2-rc.5）验证：T0（含 host-row audit）、162 项测试（156 通过、
> 6 项需宿主参照物而跳过）、5 个已安装宿主 smoke，以及一次真实模型委派。

> **0.8.10（2026-11-18）：适配 DSH 0.2.2-rc.2–rc.4。** 从 0.2.2-rc.2 起，宿主把委派结果从 session id
> 改成子代理名字（`agent-1`），并扁平化 activation 参数、在自己的 base 组合里真正关闭了
> `interrupt_agent`。运行中 lane 账本改为从父会话的 `subagent/catalog` 记录里把名字解析回 id
> （宿主树查找作兜底，无需 sessionQuery）；`subagent_result` 同时接受 id 与名字；角色描述包装保留
> 宿主新的「省略 provider/model」句子；预设把
> `interrupt:true` 登记为有理由的偏离（orchestrator 契约依赖该工具）。已在 0.2.2-rc.4 与
> 0.2.2-rc.1 两线验证：T0、204 项测试、8 个 smoke 全绿。

> **0.8.9（2026-11-05）：适配 DSH 0.2.2-rc.1。** npm `next` 宿主线在 prompt 组装**之前**就解析本步
> 的工具集，且不再把 `tools` 暴露给 `system-prompt/assemble` 瀑布。版本白名单放行 0.2.2 core；
> 带 MCP 的角色改为在串行的 `agent/created` 派发里等待客户端就绪（仍是 20 秒上限、失败放行），
> 不再改写组装快照；角色描述包装保留宿主改名后的子模型选择文案；`tool-fs` 的新默认
> `applyPatch: false` 登记为有条件偏离。已在 0.2.2-rc.1 与 0.2.1-rc.5 两线验证：T0、194 项测试、
> 7 个 smoke 全绿。

> **0.8.8（2026-11-01）：原生下拉自己带上底色。** Windows/Linux 上设置卡曾整片纯白、文字要鼠标划过
> 才出现（[#12](https://github.com/ninipa/oh-my-dsh-slim/issues/12)）。这两个平台的 Blink 自己绘制
> `<select>` 弹层，并直接拿控件自身的 `background-color` 当底色；共享控件样式原来是 `transparent`，
> 弹层就合成到白底上，而文字仍是 `--dsw-alias-label-primary`（深色模式下近白）——白底白字。
> 现在控件统一画 `var(--dsw-alias-bg-layer-3)`（卡片本来就用的表面色），收起时外观不变，弹层有真正
> 的底色。macOS 不受影响：它走 AppKit 原生菜单，CSS 颜色不参与绘制。

> **0.8.7（2026-10-30）：一行被上游退休，代价只该是一个工具，不是整套预设。** 已验证 DSH
> **0.2.1-rc.5**：它的思考强度接口与 rc.3 逐字节相同（rc.4 只修了 ACP 模式下诊断输出混入 stdout，
> rc.5 只改了思考内容的展示方式），所以这一版没有 effort 相关改动。修的是
> [#10](https://github.com/ninipa/oh-my-dsh-slim/issues/10) 背后的故障模式：`resolvedDefinition`
> 用 `requireHost.resolve` 逐行解析，只要有一个 `@deepseek-ai/*` 子路径不在了，异常就从 `apply()`
> 抛出，整个预设条目不再激活——一个被退休的导出干掉了六个角色。现在「这一行在不在」由宿主决定的行
> （目前是 `list_agents`）会跟着宿主 base 补丁走：宿主不再声明就静默省掉，声明了但入口解析不到就
> 只跳过该行并警告一次；其它行仍然照旧硬失败——一个悄悄少了 `tool-fs` 的预设看起来健康，其实不是。

> **0.8.6（2026-10-28）：输出上限归模型，不再归角色。** 出厂不再给任何角色预置 `maxTokens`：
> 跟随会话时用主对话的上限，固定模型时用该模型自己的默认上限，只有你在「高级」里显式填了才按你的值
> （超过模型声明的默认值会被 clamp）。固定到另一个模型时，子代理不会再继承主对话的 token 上限。
> 原来的 oracle 128k / fixer 96k 等数字是本项目自造的（oh-my-opencode-slim 没有这个概念），
> 也是「角色预算超过模型上限」这类失败的根源。完整说明见 [CHANGELOG.md](./CHANGELOG.md)。

> **0.8.5（2026-10-28）：角色默认继承会话模型。** 随包不再给六个角色指定 provider/model，也不固定
> 思考强度：没有在卡片里选模型时，子代理跟随当前会话的主模型与档位；选了具体模型/档位才算覆盖。
> 模型下拉的第一项就是「继承会话模型」，选回它即清除两半路由并同时把档位切回跟随。路由必须成对
> 出现，只有一半的配置会被忽略并写一条提示。**跟随是实时的**：已存在的会话里改回继承，下一次
> 子代理请求就会改用主对话当前的模型、档位和 token 上限，不必新建会话。修复
> [#11](https://github.com/ninipa/oh-my-dsh-slim/issues/11)。完整说明见 [CHANGELOG.md](./CHANGELOG.md)。

> **0.8.4（2026-10-23）：换角色模型时的思考强度兼容。** 思考强度下拉不再显示配置里并不存在的档位：
> 已保存但不被新模型支持的档位会显示为「请选择」占位项，红字点名该档位，重选后一次点击即可生效。
> 已禁用的角色不再阻塞保存；已保存但挂载模型不支持的档位，会在请求时降级并写一条 warn，
> 而不是让委派失败。修复 [#9](https://github.com/ninipa/oh-my-dsh-slim/issues/9)。
> 完整说明见 [CHANGELOG.md](./CHANGELOG.md)。

## 角色与委派

| 角色 | 工具 | 模型 | 思考强度 | 权限 |
|---|---|---|---|---|
| oracle | subagent_oracle | 继承会话模型 | 跟随会话 | 只读 |
| designer | subagent_designer | 继承会话模型 | 跟随会话 | 可写 |
| fixer | subagent_fixer | 继承会话模型 | 跟随会话 | 可写 |
| explorer | subagent_explorer | 继承会话模型 | 跟随会话 | 只读 + 内置联网检索/抓取 |
| fast-generic | subagent_fast_generic | 继承会话模型 | 跟随会话 | 只读 + Shell 命令 |

- oracle 负责架构、复杂排障与评审；designer 负责 UI/UX；fixer 负责有边界的实现；explorer 合并负责
  代码勘察与外部调研，默认直接调用 DSH 内置的 `web_search` 与 `web_fetch`（免代理直连 DeepSeek
  联网检索与抓取；也可按需自行添加角色作用域 MCP）；fast-generic 负责轻量快速的通用只读/命令执行任务。
- **模型默认跟随当前会话的主模型**（0.8.5）：随包不预置 provider/model，在卡片的模型下拉里选一个
  具体模型才会固定；下拉第一项「继承会话模型」可随时切回。provider 与 model 必须成对配置，只有
  一半时会被忽略并按继承处理。跟随按**每次请求**重读主对话的当前配置，所以在运行中的会话里改回
  继承或换主模型，下一次委派就生效，不需要新建会话。真实请求需对应 provider 的凭据。
- **思考强度默认也跟随会话**：出厂不固定档位，在卡片里选了具体档位才算覆盖。换主模型后档位不被
  支持时委派仍会成功：先退回会话档位（该模型声明过时），再退回模型默认，并记一条 warn。档位下拉里
  `none` 显示为「跟随会话（不指定）」、`off` 显示为「关闭思考」；把模型切回继承时，该角色的固定
  档位会在同一次编辑里自动清为跟随。固定了模型的角色仍按该模型校验。
- **输出上限归模型，不归角色**（0.8.6）：角色不预置 `maxTokens`。跟随会话时用主对话的上限；
  固定模型时默认用该模型的默认上限，卡片「高级 → token 上限」留空即可，填了才生效（超过模型声明
  的默认值会被 clamp）；固定到另一个模型时不再继承主对话的上限。温度、工具、提示词、技能、
  MCP 等角色属性不跟随，它们与模型能力无关。
- 角色继承全局工具，只读角色 deny `edit`/`write`；全部角色 deny 控制类工具（`job_kill`、
  `job_list`、`job_output`、`todo_write`、`ask_user_question`），禁止继续委派（`maxDepth: 1`）。
  技能白名单为空的角色还会自动 deny `skill` 工具。

委派默认后台且可续聊。独立任务一起派发，主代理不能重做运行中子任务或把中间回报当成完成。
**reported 不等于 settled**；正式结束通知后再整合。`subagent_result` 只读已结束子代理最终消息，
不唤醒子代理、不消耗额外模型回合。

## 预设作用域技能与按角色白名单

- 本预设随包移植了 `oh-my-opencode-slim` 的 9 个技能（`ai-estimates`、`clonedeps`、`codemap`、
  `deanchor`、`deepwork`、`simplify`、`step-back`、`verification-planning`、`worktrees`），
  通过 `omds-bundled-skills` 与宿主 `skill-filesystem` / `tool-skill` 行挂载。
- **仅内置预设生效**：内置技能仅挂载在 `preset-oh-my-dsh-slim`（「极简角色委派」）内；切换到
  `standard` 或其他预设时不会加载这些内置技能；自定义命名配置（`profile-*`）同样剥离 `omds-bundled-skills`。
- **按角色技能白名单（`skills`）**：
  - `orchestrator` 默认 `["*"]`（放行全部可见技能）。
  - `oracle` 默认 `["simplify"]`（在子代理作用域屏蔽其余技能）。
  - `designer`、`fixer`、`explorer`、`fast-generic` 默认 `[]`（自动 deny `skill` 工具；如需启用，可在高级里填写具体技能名、`*` 或 `!名称` 排除项）。
  - 角色提示词还可在高级设置里通过字面量 `personaAppend` 追加（不做 `{{变量}}` 插值）。
- **设置卡片覆盖范围**：每个角色的「高级」里可编辑 `skills`、`tools`（整体白名单）、追加式 `deny`
  （默认禁用项只读展示，不能解除）与 `mcps`（须是 `mcpServers` 里已定义的名字）；编排器的 `skills`
  在角色列表上方单独一栏。`mcpServers` 本身仍需在 JSON 文档里编辑。

## 安装已发布版本（随后重启）

桌面 App 的 `desktop` profile **只能通过桌面插件管理器管理**，不能使用 `dsh plugin --profile desktop`。在管理器的安装入口填写固定版本：

```text
oh-my-dsh-slim@0.9.2
```

请按发布说明中的明确版本安装，不要依赖浮动 tag，也不要替换为持续变动的开发分支。
0.6.1 属于 DSH 0.2 版本线；DSH ≤0.1.5 用户继续留在 0.5.3。官方源码与发布标签见
[SummerTea/oh-my-dsh-slim](https://github.com/SummerTea/oh-my-dsh-slim/releases)。

以下 CLI 命令仅适用于非桌面管理的 profile：

```bash
dsh plugin --profile <profile> add oh-my-dsh-slim@0.9.2
```

本地 checkout 也可——安装仓库根目录即可，其 export map 提供与发布包相同的模块：

```bash
dsh plugin --profile <profile> add /path/to/oh-my-dsh-slim
```

`dsh plugin` 安装到 `$DSH_HOME/profiles/<profile>/`，并归并进 profile 的 `dsh.profile.bundles`
层列表。执行前请确认 `DSH_HOME` 是目标部署实际使用的 home；桌面 App 可能使用隔离 home 而非 `~/.dsh`。

安装或后续更新后**完整重启 DSH**，然后在原生 **设置 → Agent 预设** 中选择「极简角色委派」新建会话。
插件代码每宿主进程只挂载一次，仅新建会话不会加载更新代码。以上命令是操作说明，不代表本次已修改
正在运行的用户安装。

- **更新**：从官方发布说明选择已发布的明确版本。rc.2 桌面管理器可能要求先卸载再安装；
  请先备份设置，卸载时保留配置，完成后重启 DSH。
- **卸载**：`dsh plugin --profile <profile> remove oh-my-dsh-slim`，然后重启。
  不会播种预设目录；移除包不承诺删除原生用户设置或保留的旧 JSON。
- **DSH ≤0.1.5：** 使用 `oh-my-dsh-slim@0.5.3`，按该历史版本的说明安装。
  本 0.6.x 版本线要求 DSH ≥0.2.0-rc.2；0.1.6/0.1.7 用户需要升级宿主。

## 仓库结构

- 仓库根：本地 checkout 安装时使用的包清单，其 export map 提供与发布包相同的模块；
- `npm-package/`：发布包内容（npm 实际收到的就是这个目录）；
- `test/`：单元/契约测试，以及可选的已安装宿主 smoke。

## 原生预设与设置

组合包补丁声明 `preset-oh-my-dsh-slim`（`@deepseek-ai/dsh-agent-preset` 行）与 profile 平面的
伴生行 `omds-seeder`。预设的 `config.plugins` 就是其插件列表。各行以包的导出子路径命名
（`oh-my-dsh-slim/preset`、`oh-my-dsh-slim/profile-registry`、`oh-my-dsh-slim`），由宿主的
export map 解析；只有包根入口贡献浏览器客户端模块。
不会创建 `$DSH_HOME/.agent-presets/` 目录。

伴生行声明带 volatile 可编辑字段的宿主原生 `Config` schema，设置服务可描述并将修改持久化到当前
profile。**这不证明桌面 GUI 已自动渲染角色配置表单**；宿主文档说明 autoGenerate 元数据尚无随附客户端
使用。因此恢复的是历史自定义卡片，通过 rc.2 的 configForms 与设置外壳的 `settings.section` 插槽接入
（0.2 桌面就是用它渲染插件配置页），并保留原编辑助手与 revision 防冲突写入。卡片默认展开，
模型下拉取自宿主自己的模型目录。`/omds` 命名配置采用本包专有配置行持久化及原生 registry 重建；隔离真实宿主
已验证创建/保存、防冲突、既有上下文隔离、原生默认选择和重启恢复。卡片也支持删除配置：只有已持久化的
自定义配置显示该按钮，删除前有独立确认弹窗；宿主端点会拒绝内置预设、外部原生 id、当前新会话默认
以及过期的 revision。删除会从配置字典里移除记录，因此该预设也会从宿主 registry 中消失。浏览器渲染及在线模型/MCP 尚未
针对本纠正版重新验收。默认会话预设通过宿主原生 Agent 预设设置选择。
完整差异见 [兼容审计](./COMPATIBILITY-AUDIT.md)。

命名记录改存于当前 profile 的 patch，不再复制预设目录；卸载本包后不再注册其定义。这不会自动删除
旧 JSON 或旧预设目录，也不会自动导入/改写旧目录。新声明式记录没有旧 persona 重写问题，因此迁移
接口返回未变更结果；它不是旧目录导入器。

### 配置优先级

零配置使用随包默认值。覆盖来源按优先级从高到低：

1. `OH_MY_DSH_SLIM_CONFIG` 指定文件（测试/CI）。
2. 当前命名预设的持久化配置文档（包含空快照），或挂载副本旁存在的旧 `profile.json` 快照。
3. DSH 原生插件设置 `oh-my-dsh-slim`。
4. 无可用原生设置文档时回退到旧 `$DSH_HOME/oh-my-dsh-slim.json`。
5. 随包 defaults 与运行时基础值。

旧 JSON **仅在原生 user layer 为空时导入**，绝不覆盖已有原生用户设置。导入会校验内容及 revision，
失败只警告并跳过。原 JSON 无论成功与否都**不会被修改、改名、归档或删除**。
显式测试文件或旧 profile 快照可优先于原生表单；如期待 GUI 修改为权威值，请先移除这些覆盖。

旧命名配置与紧凑角色配置都接受，例如：

```json
{
  "preset": "my-dsh-normal",
  "roles": {
    "oracle": { "provider": "deepseek-official", "model": "deepseek-v4-pro", "effort": "max", "skills": ["simplify"] },
    "explorer": { "mcps": ["my_docs_mcp"] }
  },
  "mcpServers": {
    "my_docs_mcp": { "transport": "streamable-http", "url": "https://docs.example.test/mcp" }
  }
}
```

- 紧凑 `roles` 高于 `presets[<name>]`；`advanced.roles.<roleId>` 最后合并。
  局部覆盖保留随包角色字段；文档选择阶段数组整体替换，角色 deny 合并以保留限制。
- 角色键包括 `enabled`、`provider`、`model`、`effort`、`temperature`、`maxTokens`、`tools`、
  `deny`、`mcps`、`skills`、`personaAppend`。非空 `tools` 为穷举白名单；空数组表示未配置，
  不是禁止全部工具。`skills` 使用 kebab-case 技能名、`*` 或 `!名称` 排除项；空列表会自动 deny
  `skill` 工具并隐藏全部技能。`personaAppend` 按字面量渲染，不做 `{{变量}}` 插值。
- `provider` 与 `model` 必须成对出现：上例中的路由只是**示例**（随包不再预置）；省略两者或只写一半
  都表示继承会话模型，只有一半时会丢弃并写一条启动提示。
- effort 只校验 token 形状，不限于随包 `off`/`low`/`high`/`max`。委派时检查模型元数据并报告不匹配。
  修改 effort 时校验；模型元信息查询失败保留原版 fail-open 行为。`none` 保留宿主已解析的 effort。
- 模型、effort 与 temperature 在每次委派请求时重读：保存卡片后，当前会话的下一次子代理请求
  即使用新模型。token 上限与角色启停仍需新会话。这不意味着插件安装可以实时生效。

## 官方角色作用域 MCP 已恢复

原生角色 MCP 行可在配置后把宿主自己的 **`@deepseek-ai/dsh-mcp-client`** 挂载到对应角色的准确 Agent
context。默认情况下**随包不再预置任何远程 MCP 服务器**（`mcpServers: {}`，各角色 `mcps: []`），
外部文档与网页检索开箱即使用 DSH 内置的 `web_search` / `web_fetch`（避免无代理环境因等待远程
MCP 拖慢子代理启动）。当你在配置文件的 `mcpServers` 与角色 `mcps` 中自行声明服务时，挂载的仍是
实际的作用域原生客户端，**不再只是 persona 提示或配置声明**。官方客户端负责 transport、工具、
资源、prompt 与重连；预设只负责作用域选择、就绪屏障及释放。

MCP 启动语义按原版保留：仅可续聊后台子代理挂载，首次提示组装最多等待 20 秒，连接失败不阻断
首个模型请求；刷新首次工具快照，后续轮次不重复等待。8 项 scope 生命周期回归通过，覆盖快照刷新、
失败开放、超时及清理。**在线远程 MCP 连通性与 provider/MCP E2E 仍未验证**。
MCP 服务可用性、鉴权与定价不是本包保证。

**MCP 信任边界**：Agent 本层注册的 MCP 工具不受继承 `toolFilter` 限制。
只读角色策略限制的是继承的内置工具，**不会自动把任意配置的 MCP 服务器变成只读**。
为只读角色添加自定义 MCP 前需信任服务器并检查工具，不要把角色的「只读」标签当成防止远程副作用的
通用保证。

## 验证与边界

```bash
npm test
```

运行仓库的 `node --test test/*.test.mjs` **单元/契约测试**，涉及包结构、原生设置与导入安全、角色路由、
请求/结果处理、生命周期及 MCP 作用域。mock 宿主、provider 与 MCP 的测试不是真实 provider 验收。
需要已安装宿主参照物的集成用例在参照物缺失时显示明确跳过原因。
`semver` 固定为开发依赖，版本范围交叉校验不再依赖 npm 自带副本。

基础 smoke 直接调用 profile 后端，**不验证 `/omds` 的 HTTP 路由注册**。
传输层验收可单独运行 `test/web-host-smoke.cjs`：将 `DSH_HOST_ANCHOR` 设为已安装 DSH 的绝对 JS 入口，
使用该宿主 Node 运行时；打包 Electron 需 `ELECTRON_RUN_AS_NODE=1` 和 `--expose-internals`。
它组合真实 `dsh-web-app`，使用隔离 home/profile 与回环临时端口，不替换当前 GUI。
已安装 rc.2 的 web smoke 六项哨兵全通过：鉴权与 Host/Origin 栅栏、六个 profile RPC 方法（含删除）及冲突处理、
无效协议 envelope、完整重启后的持久化，以及路由卸载；两次启动均断言所有启用的宿主行处于 active 状态。
测试使用实际发布包 patch；非客户端导出子入口避免重复客户端模块所有权。
尚未验收浏览器视觉渲染、真实浏览器客户端执行或进行中的 HTTP 取消。

另行完成的**真实打包 DSH 0.2.0-rc.2 无网络 smoke 已通过**：使用已安装 ASAR 的 Electron 44 / Node 24，
隔离 `DSH_HOME`，启动 dsh-base、原生预设 registry、伴生行与预设；角色 roster 及完整组合
`registry.resolve` 健康、无 broken 行。没有修改桌面用户安装，也没有 LLM、provider 或 MCP 网络请求。
这只证明打包加载与原生宿主组合接入，不等于真实 provider E2E，也不证明在线远程 MCP 工具可用。
后续 E2E 需要凭据、网络及明确安装并重启过的目标 profile。

其他边界：

- `sandbox-strip` 剥离固定权限子代理中的无效升级字段；合法顶层升级仍受宿主审批控制。
  这是预设 workaround，不是上游权限模型修复。
- `early-close-context` 提供 running/reported/settled 事实与提醒，但不能强制模型等待或保证遵守。
- `web_search` 使用宿主搜索服务，可能产生独立辅助模型费用；`web_fetch` 走宿主抓取器，不产生模型调用。
- 宿主模块从 loader 自身 base 与模块实例导入，涵盖打包桌面解析。
  研究过 Lyrissonare 的 discovery workaround，但本包 **不依赖该 fork 或其包**。

## 署名与历史

- [oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim)（MIT © 2025 alvinunreal）：
  角色体系与 persona 来源。
- [ninipa/oh-my-dsh-slim](https://github.com/ninipa/oh-my-dsh-slim)：本仓库起步时基于的 DSH 移植版本。
  仅作来源说明：本仓库独立演进，不再跟随该项目。
- [E2E-AK-OI/oh-my-dsh-slim](https://github.com/E2E-AK-OI/oh-my-dsh-slim)：通过 cherry-pick 引入的
  native foundation，保留原作者署名。此为来源说明，不代表本次兼容性更新完成了 E2E 验证。
- [Lyrissonare/oh-my-dsh-slim](https://github.com/Lyrissonare/oh-my-dsh-slim)：研究 discovery workaround，
  未引入运行时或包依赖。
- [Henry-916/oh-my-dsh-slim](https://github.com/Henry-916/oh-my-dsh-slim)：0.6.x 原生兼容性更新的贡献者（已作为 PR #3 合并）。
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：宿主平台。

当前兼容性变更与明确标记的上游历史记录见 [CHANGELOG.md](./CHANGELOG.md)。许可证：[MIT](./LICENSE)。
