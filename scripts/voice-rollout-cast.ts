// Voice colours, not story identities. Each row is a listening exchange in
// turn order, the author of the reading, then the model for the speaking task.
import type { Role } from './vertex-plan'
type Pair = readonly [Role, Role]
type Message = readonly [Role] | Pair
type Day = readonly [Role, Role, Role, Role]
type ChapterCast = { letter: Role; call: Message; later: Role }

export const dayCast: Record<number, Day> = {
  // 那霸 — 窗口、电话、展厅、港口
  12: ['clerk', 'rin', 'clerk', 'guide'],
  13: ['young', 'rin', 'young', 'rin'],
  14: ['rin', 'guide', 'guide', 'guide'],
  15: ['tanaka', 'rin', 'rin', 'rin'],
  // 神户
  16: ['young', 'clerk', 'young', 'rin'],
  17: ['guide', 'rin', 'guide', 'young'],
  18: ['rin', 'young', 'young', 'rin'],
  19: ['young', 'rin', 'rin', 'rin'],
  20: ['young', 'clerk', 'guide', 'guide'],
  21: ['rin', 'guide', 'guide', 'clerk'],
  // 奈良
  22: ['young', 'rin', 'rin', 'rin'],
  23: ['rin', 'young', 'rin', 'young'],
  24: ['clerk', 'young', 'young', 'young'],
  25: ['young', 'rin', 'rin', 'young'],
  26: ['rin', 'guide', 'guide', 'clerk'],
  27: ['young', 'rin', 'young', 'rin'],
  28: ['tanaka', 'guide', 'guide', 'guide'],
  // 大阪
  29: ['guide', 'rin', 'rin', 'rin'],
  30: ['rin', 'young', 'young', 'young'],
  31: ['young', 'rin', 'rin', 'young'],
  32: ['rin', 'young', 'young', 'rin'],
  33: ['rin', 'young', 'young', 'rin'],
  34: ['rin', 'guide', 'guide', 'clerk'],
  35: ['tanaka', 'guide', 'guide', 'guide'],
  // 仓敷
  36: ['young', 'clerk', 'rin', 'clerk'],
  37: ['rin', 'chiyo', 'rin', 'rin'],
  38: ['young', 'tanaka', 'young', 'tanaka'],
  39: ['guide', 'clerk', 'guide', 'clerk'],
  // 蓝染工房
  40: ['guide', 'clerk', 'reporter', 'clerk'],
  41: ['rin', 'young', 'reporter', 'young'],
  42: ['young', 'elder', 'young', 'elder'],
  // 飞驒
  43: ['young', 'rin', 'rin', 'young'],
  44: ['tanaka', 'guide', 'guide', 'tanaka'],
  45: ['rin', 'young', 'young', 'young'],
  46: ['guide', 'clerk', 'rin', 'guide'],
  47: ['rin', 'chiyo', 'reporter', 'young'],
  48: ['clerk', 'guide', 'guide', 'clerk'],
  49: ['rin', 'guide', 'guide', 'clerk'],
  // 金泽
  50: ['clerk', 'guide', 'tanaka', 'guide'],
  51: ['guide', 'tanaka', 'reporter', 'rin'],
  52: ['rin', 'guide', 'reporter', 'guide'],
  53: ['young', 'clerk', 'tanaka', 'young'],
  54: ['rin', 'young', 'reporter', 'rin'],
  55: ['young', 'rin', 'young', 'rin'],
  56: ['guide', 'clerk', 'guide', 'young'],
  // 五箇山
  57: ['rin', 'guide', 'guide', 'clerk'],
  58: ['young', 'tanaka', 'young', 'young'],
  59: ['young', 'rin', 'rin', 'rin'],
  60: ['tanaka', 'guide', 'guide', 'guide'],
  // 横滨
  61: ['clerk', 'chiyo', 'reporter', 'guide'],
  62: ['young', 'tanaka', 'guide', 'clerk'],
  63: ['young', 'tanaka', 'guide', 'clerk'],
  64: ['rin', 'young', 'young', 'guide'],
  65: ['tanaka', 'guide', 'guide', 'tanaka'],
  66: ['guide', 'clerk', 'reporter', 'clerk'],
  67: ['young', 'rin', 'rin', 'young'],
  68: ['clerk', 'guide', 'reporter', 'guide'],
  69: ['clerk', 'guide', 'tanaka', 'guide'],
  70: ['guide', 'clerk', 'guide', 'guide'],
  // 青森 — 第 74 课第二位说「僕」。
  71: ['young', 'clerk', 'guide', 'guide'],
  72: ['guide', 'clerk', 'reporter', 'guide'],
  73: ['rin', 'young', 'young', 'rin'],
  74: ['young', 'clerk', 'tanaka', 'clerk'],
  75: ['rin', 'young', 'young', 'young'],
  76: ['young', 'clerk', 'reporter', 'guide'],
  77: ['young', 'rin', 'rin', 'rin'],
  // 小樽 — 第 81 课第一位说「僕」。
  78: ['rin', 'guide', 'reporter', 'clerk'],
  79: ['guide', 'clerk', 'guide', 'clerk'],
  80: ['rin', 'young', 'guide', 'guide'],
  81: ['rin', 'young', 'young', 'rin'],
  // 群马
  82: ['clerk', 'chiyo', 'reporter', 'elder'],
  83: ['guide', 'rin', 'guide', 'guide'],
  84: ['young', 'rin', 'tanaka', 'tanaka'],
  85: ['clerk', 'guide', 'guide', 'guide'],
  // 东京小剧场 — 第 91 课中 A 想坐后排，B 想坐前排。
  86: ['clerk', 'guide', 'reporter', 'clerk'],
  87: ['guide', 'clerk', 'clerk', 'young'],
  88: ['young', 'rin', 'reporter', 'guide'],
  89: ['rin', 'young', 'reporter', 'reporter'],
  90: ['clerk', 'guide', 'reporter', 'guide'],
  91: ['rin', 'young', 'reporter', 'guide'],
  // 东京教室 — 第 100 课保留林与田中的声线。
  92: ['clerk', 'chiyo', 'guide', 'clerk'],
  93: ['clerk', 'guide', 'guide', 'clerk'],
  94: ['guide', 'clerk', 'reporter', 'clerk'],
  95: ['clerk', 'guide', 'guide', 'guide'],
  96: ['young', 'tanaka', 'guide', 'guide'],
  97: ['tanaka', 'guide', 'clerk', 'guide'],
  98: ['rin', 'tanaka', 'reporter', 'rin'],
  99: ['guide', 'clerk', 'reporter', 'clerk'],
  100: ['rin', 'tanaka', 'rin', 'rin'],
}

// The author, callers and new person leaving tomorrow's message can differ.
export const chapterCast: Record<string, ChapterCast> = {
  naha: { letter: 'guide', call: ['rin', 'guide'], later: 'guide' },
  kobe: { letter: 'clerk', call: ['young', 'clerk'], later: 'clerk' },
  nara: { letter: 'guide', call: ['young', 'guide'], later: 'guide' },
  osaka: { letter: 'guide', call: ['guide', 'tanaka'], later: 'young' },
  kurashiki: { letter: 'chiyo', call: ['rin', 'chiyo'], later: 'chiyo' },
  aizome: { letter: 'young', call: ['young'], later: 'young' },
  hida: { letter: 'chiyo', call: ['chiyo', 'guide'], later: 'guide' },
  kanazawa: { letter: 'guide', call: ['guide', 'chiyo'], later: 'chiyo' },
  gokayama: { letter: 'tanaka', call: ['tanaka', 'guide'], later: 'tanaka' },
  yokohama: { letter: 'guide', call: ['guide', 'elder'], later: 'young' },
  aomori: { letter: 'young', call: ['young', 'chiyo'], later: 'elder' },
  otaru: { letter: 'clerk', call: ['clerk'], later: 'guide' },
  gunma: { letter: 'chiyo', call: ['chiyo'], later: 'chiyo' },
  theatre: { letter: 'guide', call: ['guide'], later: 'clerk' },
  tokyo: { letter: 'rin', call: ['rin', 'tanaka'], later: 'tanaka' },
}

// Weekly listening tasks use a different setting from their source lessons.
export const weeklyCast: Record<number, Message> = {
  17: ['young', 'rin'],
  20: ['rin', 'guide'],
  24: ['clerk', 'young'],
  27: ['guide', 'clerk'],
  31: ['rin', 'young'],
  34: ['clerk', 'guide'],
  38: ['young', 'elder'],
  41: ['rin', 'chiyo'],
  45: ['rin', 'young'],
  48: ['young', 'clerk'],
  52: ['clerk', 'chiyo'],
  55: ['guide', 'clerk'],
  59: ['young', 'chiyo'],
  62: ['guide'],
  66: ['tanaka'],
  69: ['young', 'elder'],
  73: ['rin', 'guide'],
  76: ['guide', 'clerk'],
  80: ['rin', 'guide'],
  83: ['clerk', 'young'],
  87: ['guide', 'clerk'],
  90: ['young', 'tanaka'],
  94: ['clerk', 'guide'],
  97: ['young', 'rin'],
}
