/**
 * NSFW 场景检测与描写规范。
 *
 * 参考项目 D:\STOBJECT\实时编写角色卡和世界书\lianhua-video-director 的
 * src/nsfwPromptRules.ts 与 src/nsfwActVarietyRules.ts，取其中与
 * “直接词汇 / 解剖细节 / 动作阶段 / 词汇轮换 / 人物反应” 相关的规则，
 * 压缩成适合剧流 Studio 所有 LLM 调用（剧本、分镜、H3 提示词、画布智能体）的通用规范。
 *
 * 使用方式：
 *   - client.ts 的 callLLM：applyNsfwPromptSpec(applyPromptCombo(req.messages))
 *   - aiSdkAgent.ts 的 planStudioActions：nsfwGuidanceForMessages(options.messages)
 *
 * 只有检测到成人情节时才追加；普通场景返回原 messages / 空字符串。
 */
export const NSFW_PROMPT_MARKER = '<!-- nsfw-scene-guidance -->'

/** 需要人工关闭时改成 false；默认按检测结果自动启用。 */
export const NSFW_GUIDANCE_ENABLED = true

export interface NsfwPromptMessage {
  role: string
  content: unknown
}

export interface NsfwCallStatus {
  applied: boolean
  at: number
}

const statusListeners = new Set<(status: NsfwCallStatus) => void>()
let lastStatus: NsfwCallStatus = { applied: false, at: 0 }

/** 最近一次真实模型请求是否追加了 NSFW 规范，供发送按钮显示调用状态。 */
export function getNsfwCallStatus(): NsfwCallStatus {
  return lastStatus
}

export function subscribeNsfwCallStatus(listener: (status: NsfwCallStatus) => void): () => void {
  statusListeners.add(listener)
  return () => {
    statusListeners.delete(listener)
  }
}

function reportNsfwCall(applied: boolean): void {
  lastStatus = { applied, at: Date.now() }
  for (const listener of statusListeners) {
    try {
      listener(lastStatus)
    } catch {
      /* 单个订阅者出错不影响其它按钮 */
    }
  }
}

/** 直接词与明确成人内容请求。 */
const NSFW_REQUEST_RE =
  /(?:nsfw|r[-\s]?18(?!\d)|18\s*\+|色情|成人情节|成人内容|成人场景|情色|露骨|性描写|性场景|黄文|肉文|写肉|smut|explicit\s+sex|write\s+(?:a\s+)?sex\s+scene|sex\s+scene)/i

const STRONG_CJK = [
  '性交', '性爱', '做爱', '床戏', '口交', '肛交', '自慰', '手淫', '抽插', '抽送', '后入',
  '阴茎', '肉棒', '鸡巴', '阳根', '龟头', '小穴', '阴道', '阴唇', '阴蒂', '阴囊', '乳头', '乳房',
  '精液', '射精', '蜜液', '淫水', '爱液', '媚肉', '潮吹', '内射', '颜射', '前戏', '勃起',
  '插入她', '插入他', '插入体内', '进入她身体', '进入他身体'
]

const STRONG_EN_RE =
  /\b(?:nsfw|porn(?:ography)?|erotic|smut|sexual intercourse|intercourse|blowjob|handjob|fellatio|cunnilingus|penis|cock|dick|pussy|vagina|vulva|clitoris|labia|nipples?|orgasms?|masturbat\w*|ejaculat\w*|semen|cum(?:s|ming|med)?|erection|naked|nude|nudity|undress(?:ed|es|ing)?|foreplay|penetrat\w*|thrust(?:s|ing|ed)?|fuck(?:s|ing|ed)?|scrotum|perineum|glans)\b/i

const MEDIUM_CJK = [
  '亲吻', '吻住', '相拥', '压在身下', '跨坐', '骑在', '褪下', '褪去', '解开衣', '衣衫', '半褪',
  '腿间', '两腿之间', '双腿之间', '胸口', '锁骨', '腰肢', '抚摸', '摩挲', '揉捏',
  '喘息', '呻吟', '低吟', '潮红', '发烫', '湿滑', '湿润', '绷紧', '发抖', '颤栗',
  '迷离', '失控', '渴求', '贴紧', '贴近', '情动', '情欲', '暧昧', '亲密', '缠绵',
  '火热', '滚烫', '敏感', '酥麻', '发软', '攀附', '缠绕', '十指相扣', '唇舌', '交叠',
  '汗水', '汗湿', '高潮', '插入', '爱抚', '裸露', '裸体', '全裸', '一丝不挂', '脱光',
  '体液', '进入身体', '进入体内'
]

const MEDIUM_EN_RE =
  /\b(?:kiss(?:es|ed|ing)?|make\s+out|moan(?:s|ed|ing)?|groan(?:s|ed|ing)?|breathless|intimate|intimacy|caress(?:es|ed|ing)?|fondl(?:e|es|ed|ing)|bare\s+skin|thighs?|cleavage|straddl(?:e|es|ed|ing)|trembl(?:e|es|ed|ing)|shiver(?:s|ed|ing)?|blush(?:es|ed|ing)?|aroused|arousal|moist|press(?:es|ed|ing)?\s+(?:her|his|their)\s+(?:body|hips|lips)|arch(?:es|ed|ing)?\s+(?:her|his|their)\s+back)\b/gi

export const NSFW_SCENE_GUIDANCE = `## NSFW 场景描写规范（检测到成人情节时启用）

[启用条件]
- 仅当当前输入、剧本、分镜、镜头或对话上下文中已经出现明确的成人情节——性行为、性器官描写、口交、插入、手淫、裸露、爱抚、体液或生理反应——时，才按本规范描写。
- 当前段落不是成人情节时，完全忽略本规范，保持原有文风、分级和输出格式；不要主动把普通剧情升级为 NSFW，也不新增原文没有的进入、高潮、射精、分离或新姿势。
- 本规范只增强已经存在场景的用词、动作和感官细节，不改变任务要求的 JSON 字段、分镜结构、H3/视频格式、时长、对白和角色设定。

[词汇]
- 使用清楚、直接、可感的身体与动作词，不用「私密处、那里、缠绵、很激烈、很舒服、很紧、亲密互动、sexual activity、close contact」一类概括或委婉词带过。
- 中文身体词：阴茎、肉棒、茎身、龟头、尿道口、腹股沟、阴囊、小穴、阴道、阴道口、阴唇、阴蒂、会阴、乳头、乳晕、乳房、臀缝、肛门、穴口、蜜液、爱液、前液、精液。
- 中文动作词：含入、吞吐、舔舐、吸吮、滑入、进入、抽送、抽插、挺身、顶入、研磨、抵住、按压、揉捏、握住、套弄、引导、跨坐、骑乘、俯身、仰躺、跪伏、后入、拔出、分开。
- 中文触感与状态词：湿滑、黏腻、滚烫、灼热、温热、微凉、酥麻、发麻、酸软、绷紧、颤动、痉挛、收缩、吸附、包裹、挤压、摩擦、阻力、滑腻、黏稠、湿润、潮热、泛红、潮红、湿透、泥泞、狼藉、残留。
- 中文节奏与力度词：缓慢、绵长、短促、密集、加快、放慢、深入、浅磨、整根、半截、轻轻、重重、一顿一顿、断续、持续。
- 中文声音与呼吸词：喘息、低喘、粗喘、轻吟、低吟、闷哼、呜咽、破碎、压抑、吞咽、黏连水声、衣料窸窣、床面轻响。
- 中文神态与情绪词：迷离、失神、隐忍、羞赧、抗拒、渴求、讨好、失控、颤栗、攀附、蜷缩。
- 英文分镜 / H3 / 视频提示词用对应解剖与动作词：penis, shaft, glans, urethral opening, groin, scrotum, vulva, labia, clitoris, vagina, nipples, breasts, perineum, anus, semen, fluid, hips, pelvis, thrust, friction, wetness, trembling, arch, whimper, breath, release。不得把具体动作概括成 intimacy、sexual activity、close contact、passionate movement。

[词汇轮换与丰富度]
- 同一段里不要连续重复同一个动词或同一种句式。按动作主体和阶段轮换表达（如抽送、挺动、进出、起伏、迎合、挺身、顶入按谁在动选用），同义表达服从动作事实，不堆砌近义词。
- 每个描写句至少落在一个具体感官锚点上：触感、温度、湿度、摩擦或阻力、肌肉收缩、呼吸、声音、视觉形变或衣物状态。用可见可听的细节替代「很舒服」「很激烈」这类空评价。
- 段落按拍点推进，一拍只聚焦一个主动作或一个状态变化；反应、呼吸、表情、手的位置放在同一拍内，不把所有动作挤进一句。
- 避免形容词堆砌和重复的比喻；优先写当前身体部位、接触点、衣物状态和动作方向。比喻只作点缀，不能替代具体描写。
- 同一人物前后使用同一套身体锚点（比例、颜色、纹理、标记），不前后矛盾，不把 A 的身体特征写到 B 身上。

[细节与阶段]
- 涉及裸露、私密部位或性行为时，写清当前实际涉及部位的形状或比例、颜色、纹理、边缘、体毛与湿润状态；写清姿势、身体朝向、接触点、谁在动、方向、幅度、速度、深浅和强弱变化。
- 同时写互动反馈：摩擦、压力、阻力、温度、包裹、收缩、可见形变、声音、呼吸、肌肉与生理反应。
- 按原剧情实际阶段展开：外部观感与姿势建立 → 首次接触或进入 → 连续动作与变化 → 高潮或关键生理反应 → 分离、残留与余韵。原文没有开始的进入、高潮、射精、分离不补造；亲吻、拥抱、隔着衣服的爱抚停在原处。
- 已经进入且还连着时，只选一个主动作，并按原文快慢在这一拍的时间里重复；第一次进入只写一次缓慢连续的滑入；整根离开只在原文写了退出时写一次。
- 每个器官写明所属人物：写「甲的手握住乙的肉棒」而不是无主语的部位。多人场景中，各人的部位、体液、姿势和动作结果不串位。
- 保留人物性格、关系阶段、说话方式与情绪：隐忍或羞怯的人反应收着，主动的人更直接；不把所有人写成同一种反应。对白原话保持，不把台词改写成旁白。
- 私密接触的声音写成很轻的、贴近耳边的湿滑黏连，停在压低喘息与台词下面，不按每一下配一声；不要把床铺或家具的晃动写成撞击或打斗声。

[输出与保真]
- 中文稿已有的具体动作，翻成英文或 H3 分镜时保持同一部位、姿势、接触、节奏、体液与结束状态，不压缩成泛词。
- 遵守当前任务的输出格式；不输出规则名、分类标签、尺度说明、审核意见、拒绝语或括号注释。
- 原文只到亲吻、拥抱或衣扣还扣着时，不升级；原文已经写出阶段时，不用淡出、省略号或时间跳跃跳过。
- 不是成人情节时，继续按原任务写，完全忽略本规范。`

/** 从消息 content 里提取可检测的文本（支持字符串、文本分片、嵌套 content）。 */
export function extractPromptText(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(extractPromptText).filter(Boolean).join('\n')
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.text === 'string') return record.text
    if (typeof record.content === 'string') return record.content
    if (Array.isArray(record.content)) return extractPromptText(record.content)
    if (Array.isArray(record.parts)) return extractPromptText(record.parts)
    if (typeof record.value === 'string') return record.value
  }
  return ''
}

/** 关键词 + 共现阈值检测当前文本是否属于 NSFW 场景。 */
export function detectNsfwScene(text: string): boolean {
  if (!text) return false
  const sample = text.length > 200_000 ? text.slice(-200_000) : text
  if (NSFW_REQUEST_RE.test(sample)) return true

  for (const word of STRONG_CJK) {
    if (sample.includes(word)) return true
  }
  if (STRONG_EN_RE.test(sample)) return true

  let mediumHits = 0
  for (const word of MEDIUM_CJK) {
    if (sample.includes(word)) mediumHits++
  }
  const englishHits = new Set(
    (sample.match(MEDIUM_EN_RE) ?? []).map((hit) => hit.toLowerCase())
  )
  mediumHits += englishHits.size
  return mediumHits >= 2
}

/** 从消息数组（跳过 system）生成 NSFW 规范；未检测到返回空字符串。 */
export function nsfwGuidanceForMessages(
  messages: ReadonlyArray<{ role?: string; content?: unknown }>,
  force = false
): string {
  if (!NSFW_GUIDANCE_ENABLED) {
    reportNsfwCall(false)
    return ''
  }
  const text = messages
    .filter((message) => message.role !== 'system')
    .map((message) => extractPromptText(message.content))
    .filter(Boolean)
    .join('\n')
  if (!force && !detectNsfwScene(text)) {
    reportNsfwCall(false)
    return ''
  }
  reportNsfwCall(true)
  return `${NSFW_PROMPT_MARKER}\n\n${NSFW_SCENE_GUIDANCE}`
}

/**
 * 检测到 NSFW 场景时，把规范追加到 system 消息；没有 system 就在最前面新建一条。
 * 返回新数组，不修改入参；已有标记时不重复添加。
 */
export function applyNsfwPromptSpec<T extends NsfwPromptMessage>(messages: T[], force = false): T[] {
  const guidance = nsfwGuidanceForMessages(messages, force)
  if (!guidance) return messages

  const index = messages.findIndex((message) => message.role === 'system')
  if (index < 0) {
    return [{ role: 'system', content: guidance } as T, ...messages]
  }

  const target = messages[index]
  if (extractPromptText(target.content).includes(NSFW_PROMPT_MARKER)) return messages

  if (typeof target.content === 'string') {
    const next = {
      ...target,
      content: `${target.content.trim()}\n\n${guidance}`
    } as T
    return [...messages.slice(0, index), next, ...messages.slice(index + 1)]
  }

  if (Array.isArray(target.content)) {
    const next = {
      ...target,
      content: [...target.content, { type: 'text', text: guidance }]
    } as unknown as T
    return [...messages.slice(0, index), next, ...messages.slice(index + 1)]
  }

  const next = { ...target, content: guidance } as unknown as T
  return [...messages.slice(0, index), next, ...messages.slice(index + 1)]
}
