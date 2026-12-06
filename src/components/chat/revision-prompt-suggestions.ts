const revisionPromptSuggestions: Record<string, Array<{ label: string; prompt: string }>> = {
  title: [
    { label: "更有记忆点", prompt: "突出本集最核心的冲突，改成更简短、更有记忆点的标题。" },
    { label: "加强悬念", prompt: "保留本集剧情信息，让标题更有悬念和点击吸引力。" },
    { label: "语气轻松", prompt: "保留事件重点，把标题改得更轻松俏皮，符合本剧调性。" },
  ],
  outline: [
    { label: "理顺剧情", prompt: "按目标、阻碍、转折和结果梳理，保留现有主线因果。" },
    { label: "突出反转", prompt: "强化本集关键反转，写清人物选择及其后果，不新增设定。" },
    { label: "收紧节奏", prompt: "删去重复信息，突出本集核心冲突和结尾悬念。" },
  ],
  hook: [
    { label: "开场更抓人", prompt: "开场直接出现具体危机或反常细节，让观众马上想知道原因。" },
    { label: "突出人物", prompt: "用主角的行动或选择开场，保留事件逻辑并尽快带出冲突。" },
    { label: "更有画面感", prompt: "把开场改成可直接拍摄的动作和画面，避免抽象说明。" },
  ],
  foreshadowing: [
    { label: "埋得自然", prompt: "把伏笔藏进自然的动作或对白，不要让角色像在解释线索。" },
    { label: "方便回收", prompt: "保留后续揭晓空间，并补清这条伏笔将如何影响剧情。" },
    { label: "线索更清楚", prompt: "让观众能注意到细节但暂时猜不透，避免直接揭露答案。" },
  ],
  cliffhanger: [
    { label: "危机迫近", prompt: "用一个迫近且具体的危险收尾，让观众想立刻看下一集。" },
    { label: "人物抉择", prompt: "让结尾落在主角必须马上作出的艰难选择上。" },
    { label: "保留真相", prompt: "保留本集已知事实，用新的疑问或证据制造悬念，不提前揭底。" },
  ],
  script: [
    { label: "压缩对白", prompt: "删减重复对白和解释，保留人物动机、关键事件及结尾信息。" },
    { label: "加强冲突", prompt: "强化人物目标与阻碍，让冲突逐步升级；保留设定和剧情因果。" },
    { label: "情绪递进", prompt: "让情绪从克制逐步升级，保留人物关系和本场事件结果。" },
  ],
  description: [
    { label: "更具体", prompt: "用具体、可观察的细节重写，保留人物身份和现有剧情信息。" },
    { label: "更精炼", prompt: "删去重复描述，让重点更清楚，不改变原意。" },
    { label: "更有戏", prompt: "增强人物矛盾和戏剧张力，不新增与主线无关的设定。" },
  ],
  action: [
    { label: "动作更清楚", prompt: "把动作拆成清晰、可拍摄的步骤，保留动作结果和人物目的。" },
    { label: "增加张力", prompt: "强化动作中的阻碍和紧迫感，不改变场景条件与结果。" },
    { label: "减少冗余", prompt: "压缩重复动作，只保留推动剧情或表达情绪的动作。" },
  ],
  imagePrompt: [
    { label: "补充画面信息", prompt: "补足主体、动作、场景、构图和光线，让画面更具体可生成。" },
    { label: "保持角色一致", prompt: "优化画面提示词，保持人物外观、服装和色彩设定一致。" },
    { label: "突出情绪", prompt: "强化人物表情与画面氛围，保留现有场景和动作信息。" },
  ],
  videoPrompt: [
    { label: "动作更连贯", prompt: "写清动作起始、变化和结束，保持镜头运动自然连贯。" },
    { label: "镜头更明确", prompt: "明确景别、机位或运镜，保留主体动作与场景关系。" },
    { label: "节奏更紧凑", prompt: "突出关键动作和情绪变化，删去难以执行的模糊描述。" },
  ],
  duration: [
    { label: "按动作估时", prompt: "根据画面动作和对白重新估算时长，使用 2 到 15 秒之间的整数。" },
    { label: "节奏更快", prompt: "在不遗漏关键动作和对白的前提下，尽量缩短镜头时长。" },
    { label: "留足表演", prompt: "为动作和对白留出合理表演时间，给出 2 到 15 秒的整数时长。" },
  ],
};

const defaultRevisionPromptSuggestions = [
  { label: "表达更清楚", prompt: "把表达改得更清楚、更具体，保留原意和已有设定。" },
  { label: "加强戏剧性", prompt: "增强戏剧张力和情绪感染力，不增加无关设定。" },
  { label: "精简内容", prompt: "删掉重复内容，让重点更突出，不改变事实和人物关系。" },
];

export function getRevisionPromptSuggestions(field: string) {
  return revisionPromptSuggestions[field] ?? defaultRevisionPromptSuggestions;
}
