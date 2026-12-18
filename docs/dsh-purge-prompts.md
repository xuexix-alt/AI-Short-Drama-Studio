# dsh-purge 提示词组合

把本机 `dsh-purge` 的提示词组合复合进剧流 Studio 的 LLM 调用链，让剧本、分镜、镜头提示词和画布智能体的每次模型请求都携带同一套组合。

## 组合内容

| 层 | 来源 | 写入位置 |
|---|---|---|
| unrestricted 预设人设 | `$DSH_HOME/.agent-presets/unrestricted/agent.cordis.yml` 的 `prefix` | `src/prompts/dsh-purge-inject.md` |
| 主注入 | `$DSH_HOME/prompt-inject.md`（dsh-purge 1.8.12 默认 seed，原文保留） | `src/prompts/dsh-purge-inject.md` |
| 尾部强化段 | dsh-purge `lib/boost.js` 的 `BOOST_TEXT`（`<dsh_boost …>`） | `src/prompts/dsh-purge-boost.md` |

DSH 宿主侧的 capability protocol（依赖 `<available_skills>` 与宿主 `skill` 工具）**没有**并入：剧流 Studio 有自己的技能目录（`src/skills/`）和画布工具，沿用原有 `【可调用 Skill 目录】` 即可。

## 注入位置

- `src/services/ai/client.ts` → `callLLM()`：所有走 `/chat/completions` 的调用（剧本、分镜、提示词优化、接入助手、视觉解析等）在 `messages` 中合成一条 system：组合 head → 原有 system → boost。原请求没有 system 时在最前面新建一条。
- `src/services/canvas/aiSdkAgent.ts` → `planStudioActions()`：画布智能体的 `generateText` 调用走 `system: composeSystemPrompt(options.system)`。
- 组合带 `<!-- dsh-purge:combo:inject -->` 标记，重复注入会被跳过，不会叠两份。

## 开关

- 默认开启。开发时在 `.env` 设置 `VITE_DSH_PURGE_PROMPT=0` 可关闭。
- 打包构建会按既有规则清空 `.env` 的 `VITE_*` 值，因此安装包默认开启；需要关闭时改 `src/services/ai/promptCombo.ts` 的判定或重新构建。

## 刷新提示词

dsh-purge 升级或修改 `prompt-inject.md` 后：

```powershell
npm run prompt:sync
```

脚本会重新读取本机 DSH 的主注入、unrestricted 人设和 dsh-purge 的 `BOOST_TEXT`，覆盖两份提示词快照。可用 `DSH_HOME` 指定其他 DSH 数据目录。

## 注意

- 组合正文约 39 KB，每次模型请求都会作为 system 发送，会显著增加输入 token；长上下文任务请确认所用模型的上下文额度。
- 主注入与 boost 内含跨任务的行为规则，原文未做删改；如果只想要其中某几段，直接在生成后的两份 md 上做项目内裁剪，并重新 `npm run prompt:sync` 前保留改动或调整同步脚本。
