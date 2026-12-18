# NSFW 场景检测与描写规范

参考 `D:\STOBJECT\实时编写角色卡和世界书\lianhua-video-director` 的 `src/nsfwPromptRules.ts`、`src/nsfwActVarietyRules.ts` 及相关测试，取其中与直接词汇、解剖细节、动作阶段、词汇轮换、人物反应相关的规则，压成一段适合剧流 Studio 的通用规范，在每次模型请求前自动检测并追加。

## 触发

`src/services/ai/nsfwPrompt.ts` 的 `detectNsfwScene(text)`：

- 明确的成人请求词（NSFW、R18、色情、露骨、性描写、黄文等）直接命中。
- 强信号词（性交、口交、阴茎、肉棒、小穴、精液、射精、抽插、后入等中文词，以及 penis、vagina、clitoris、orgasm、thrust 等英文词）任一命中。
- 中等信号词（亲吻、褪下、腿间、喘息、湿滑、高潮、裸露等）需命中至少 2 个不同词，避免「叙事高潮」「裸露的岩石」这类误报。
- 只扫描非 system 消息（user / assistant 的历史文本）；system 里的术语表不参与检测。
- 检测文本超过 20 万字符时只取最后 20 万字符。

## 注入位置

- `src/services/ai/client.ts` 的 `callLLM()`：`applyPromptCombo(applyNsfwPromptSpec(req.messages))`，所有 `/chat/completions` 调用（剧本、分镜、提示词优化、接入助手、视觉解析等）在检测到 NSFW 时会在 system 尾部追加规范；没有 system 时新建一条。
- `src/services/canvas/aiSdkAgent.ts` 的 `planStudioActions()`：从 `options.messages` 检测，命中后把规范并入 system，再交给 `composeSystemPrompt()`（dsh-purge 组合在最外层包裹）。
- 规范带 `<!-- nsfw-scene-guidance -->` 标记，不重复追加；SFW 请求原样返回。

## 规范内容（摘要）

- **条件生效**：只有当前确实是成人情节才启用；SFW 完全忽略，不主动把普通剧情升级为 NSFW，不补造原文没有的进入、高潮、射精、分离或新姿势。
- **词汇库**：中文身体、动作、触感、节奏、声音、神态六类词表 + 英文 H3/视频提示词解剖与动作词表；禁止用「很舒服、很激烈、亲密互动、sexual activity、close contact」一类泛词概括。
- **词汇轮换**：同段不连续重复同一动词或句式；每个描写句至少落在一个具体感官锚点上；一拍只聚焦一个主动作或状态变化；避免形容词堆砌和重复比喻。
- **细节与阶段**：写清形状/比例、颜色、纹理、边缘、体毛、湿润、姿势、朝向、接触点、方向、幅度、速度、深浅与反馈；按「姿势建立 → 首次接触/进入 → 连续动作与变化 → 生理反应 → 分离与余韵」推进，不抢跑。
- **人物与声音**：器官写明所属人物；多人不串位；保留性格、关系阶段与对白原话；私密接触写很轻的贴耳湿滑黏连，不按每一下配声。
- **格式保真**：不改变任务要求的 JSON 字段、分镜结构、H3 英文格式、时长和对白；中文稿已有的具体动作在英文/H3 里保留，不概括成泛词。

## 测试

```powershell
npm run test:nsfw
```

覆盖：SFW 不误报、单一中信号不触发、明确 NSFW 命中、明确请求命中、规范关键句存在、system 词不参与检测、追加不修改入参、不重复注入、无 system 时新建。

## 调整

- 关闭：把 `src/services/ai/nsfwPrompt.ts` 的 `NSFW_GUIDANCE_ENABLED` 改为 `false`。
- 增删词表或规范正文：直接改同一文件，然后重新跑 `npm run test:nsfw`、`npm run build`。
