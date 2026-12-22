// Sample data for component fixtures only. Production code must never import this file.
import { BOT_MASCOT_IDS, type BotMascotId } from '../../../../shared/bot-avatar'
import { TOWER_DEFAULT_COMMANDER_NAME } from '../../../../shared/tower/tower-state-contract'
import type { TowerStatus } from '../../../../shared/tower/tower-status-contract'

export const BASE_TIME = Date.UTC(2026, 11, 22, 9, 0, 0)
export const MINUTE = 60_000

export type SampleLanguage = 'zh' | 'en'
type Text = Readonly<Record<SampleLanguage, string>>

export const SAMPLE_TOWER_MEMBER_IDS = {
  commander: 'sample-c',
  helium: 'sample-r01',
  opus: 'sample-r02',
  neon: 'sample-r03',
  astra: 'sample-r04'
}

export type SampleSpec = {
  memberId: string
  employeeNo: number
  name: string
  mascot: BotMascotId
  status: TowerStatus
  agent: string
  agentLabel: string
  model: string
  role: Text | null
  task: Text | null
  question: Text | null
}

const FIXED_REGULAR: readonly SampleSpec[] = [
  {
    memberId: SAMPLE_TOWER_MEMBER_IDS.helium,
    employeeNo: 2,
    name: 'Helium',
    mascot: 'L2',
    status: 'running',
    agent: 'codex',
    agentLabel: 'Codex',
    model: 'GPT-5.5',
    role: { zh: '像素美术总监', en: 'Pixel Art Director' },
    task: { zh: '绘制 1F 办公室像素场景', en: 'Drawing the 1F office pixel scene' },
    question: null
  },
  {
    memberId: SAMPLE_TOWER_MEMBER_IDS.opus,
    employeeNo: 3,
    name: 'Opus5.5',
    mascot: 'D1',
    status: 'running',
    agent: 'claude',
    agentLabel: 'Claude',
    model: 'Opus 5.5',
    role: { zh: '数据与架构工程师', en: 'Data & Architecture Engineer' },
    task: {
      zh: '实现楼层分配与工号持久化',
      en: 'Building floor assignment and employee-number storage'
    },
    question: null
  },
  {
    memberId: SAMPLE_TOWER_MEMBER_IDS.neon,
    employeeNo: 4,
    name: 'neon4',
    mascot: 'N1',
    status: 'running',
    agent: 'claude',
    agentLabel: 'Claude',
    model: 'Sonnet 5.5',
    role: { zh: '前端与交互工程师', en: 'Frontend & Interaction Engineer' },
    task: { zh: '搭建工卡面板与楼层导航', en: 'Building the badge panel and floor navigation' },
    question: null
  },
  {
    memberId: SAMPLE_TOWER_MEMBER_IDS.astra,
    employeeNo: 5,
    name: 'astra6.3',
    mascot: 'E1',
    status: 'needs-input',
    agent: 'codex',
    agentLabel: 'Codex',
    model: 'GPT-5.5',
    role: { zh: '独立质量审查', en: 'Independent QA' },
    task: { zh: '审查验收用例', en: 'Reviewing the acceptance cases' },
    question: {
      zh: '验收用例 12 的期望结果有两种读法，按哪一种验收？',
      en: 'Acceptance case 12 reads two ways. Which one should I check against?'
    }
  }
]

export const SAMPLE_COMMANDER: SampleSpec = {
  memberId: SAMPLE_TOWER_MEMBER_IDS.commander,
  employeeNo: 1,
  name: TOWER_DEFAULT_COMMANDER_NAME,
  mascot: 'R3',
  status: 'running',
  agent: 'claude',
  agentLabel: 'Claude',
  model: 'Fable 5.2',
  role: null,
  task: { zh: '协调团队开发进度', en: "Coordinating the team's progress" },
  question: null
}

const CYCLE_STATUSES: readonly TowerStatus[] = [
  'idle',
  'running',
  'waiting',
  'completed',
  'failed',
  'cancelled',
  'running',
  'idle',
  'offline',
  'running'
]

const FIXED_MASCOTS = new Set<BotMascotId>(['R3', 'L2', 'D1', 'N1', 'E1'])
const EXTRA_MASCOTS = BOT_MASCOT_IDS.filter((id) => !FIXED_MASCOTS.has(id))

const EXTRA_ROLES: readonly Text[] = [
  { zh: '通用助理', en: 'General Assistant' },
  { zh: '代码审查', en: 'Code Reviewer' },
  { zh: '文档整理', en: 'Documentation' }
]

/** The regular member at 0-based position `index`, as listed in the table or cycled after it. */
export function sampleRegularSpec(index: number): SampleSpec {
  const fixed = FIXED_REGULAR[index]
  if (fixed) {
    return fixed
  }
  const extra = index - FIXED_REGULAR.length
  const number = index + 2
  const status = CYCLE_STATUSES[extra % CYCLE_STATUSES.length]
  const working = status === 'running' || status === 'waiting' || status === 'failed'
  return {
    memberId: `sample-r${String(index + 1).padStart(2, '0')}`,
    employeeNo: number,
    name: `Agent ${String(number).padStart(2, '0')}`,
    mascot: EXTRA_MASCOTS[extra % EXTRA_MASCOTS.length],
    status,
    agent: 'codex',
    agentLabel: 'Codex',
    model: 'GPT-5.5',
    role: EXTRA_ROLES[extra % EXTRA_ROLES.length],
    task: working ? { zh: `处理任务 ${number}`, en: `Working on task ${number}` } : null,
    question: null
  }
}

export const SAMPLE_QUESTION_FALLBACK: Text = {
  zh: '这一步需要你确认后才能继续。',
  en: 'I need your confirmation before I can continue.'
}
