// Sample data for component fixtures only. Production code must never import this file.
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import {
  TOWER_SEAT_FILL_ORDER,
  TOWER_SEATS_PER_FLOOR,
  type TowerSeatIndex
} from '../../../../shared/tower/tower-state-contract'
import {
  TOWER_WORKING_STATUSES,
  type TowerStatus
} from '../../../../shared/tower/tower-status-contract'
import {
  BASE_TIME,
  MINUTE,
  SAMPLE_COMMANDER,
  SAMPLE_QUESTION_FALLBACK,
  SAMPLE_TOWER_MEMBER_IDS,
  sampleRegularSpec,
  type SampleLanguage,
  type SampleSpec
} from './tower-sample-members'
import type {
  TowerAvatarSubject,
  TowerFloorView,
  TowerMemberView,
  TowerSessionView,
  TowerTaskRecord,
  TowerTaskState,
  TowerView
} from './tower-view-contract'
import { buildBoard, buildCandidates } from './tower-sample-parts'
import { TOWER_IN_PROGRESS_STATUSES } from './data/tower-status'

export { sampleTowerActions } from './tower-sample-parts'

export { SAMPLE_TOWER_MEMBER_IDS }

export type TowerSampleOptions = {
  /** Regular members besides the commander. Default 4. */
  regular?: number
  /** Default true. False leaves the commander's office vacant. */
  commander?: boolean
  /** Default 'zh'. Roles, tasks and questions come in this language. */
  language?: 'zh' | 'en'
  /** Status by member id, replacing the built-in one. */
  statuses?: Readonly<Record<string, TowerStatus>>
  /** Default null. */
  error?: TowerView['error']
  /** Default true. */
  botsEnabled?: boolean
}

const TASK_STATE: Partial<Record<TowerStatus, TowerTaskState>> = {
  running: 'running',
  thinking: 'running',
  reviewing: 'running',
  'needs-input': 'needs-input',
  waiting: 'waiting',
  failed: 'failed',
  cancelled: 'cancelled'
}

// Sample session names are data, not interface copy.
const SAMPLE_GROUP_ROOM = 'Agent Loft开发'
const sampleShellTitle = (name: string): string => `${name} shell`

const WORKER_SESSIONS: Record<
  string,
  { title: Record<SampleLanguage, string>; status: TowerStatus }
> = {
  [SAMPLE_TOWER_MEMBER_IDS.helium]: {
    title: { zh: '生成办公室贴图', en: 'Generating office sprites' },
    status: 'running'
  },
  [SAMPLE_TOWER_MEMBER_IDS.opus]: {
    title: { zh: '校验工号迁移', en: 'Checking employee-number migration' },
    status: 'running'
  },
  [SAMPLE_TOWER_MEMBER_IDS.neon]: {
    title: { zh: '预览工卡面板', en: 'Previewing the badge panel' },
    status: 'running'
  },
  [SAMPLE_TOWER_MEMBER_IDS.astra]: {
    title: { zh: '整理验收记录', en: 'Collecting acceptance notes' },
    status: 'idle'
  }
}

const WAITING_ON: Record<SampleLanguage, string> = {
  zh: '等待上游评审结果',
  en: 'Waiting for the upstream review result'
}

const HISTORY: readonly { zh: string; en: string }[] = [
  { zh: '整理上一轮评审意见', en: 'Sorted out the last round of review notes' },
  { zh: '补齐接口说明', en: 'Filled in the interface notes' }
]

function avatarSubject(spec: SampleSpec): TowerAvatarSubject {
  return {
    id: spec.memberId,
    name: spec.name,
    avatar: `mascot:${spec.mascot}`,
    avatarColor: null,
    avatarOutfit: null,
    hostId: LOCAL_EXECUTION_HOST_ID
  }
}

function sessionsFor(
  spec: SampleSpec,
  status: TowerStatus,
  question: string | null,
  taskText: string | null,
  position: number,
  lang: SampleLanguage
): TowerSessionView[] {
  const updatedAt = BASE_TIME - position * MINUTE
  const first: TowerSessionView = {
    id: `${spec.memberId}-s1`,
    title: taskText ?? spec.name,
    kind: 'chat',
    origin: 'home',
    // The first session stands for the bot's main chat.
    homeChat: true,
    status,
    workspace: 'agent-loft-desktop',
    model: spec.model,
    pendingQuestion: question,
    updatedAt,
    active: position % 2 === 0
  }
  const worker = WORKER_SESSIONS[spec.memberId]
  const second: TowerSessionView = {
    id: `${spec.memberId}-s2`,
    title: sampleShellTitle(spec.name),
    kind: 'terminal',
    origin: 'home',
    homeChat: false,
    status: 'idle',
    workspace: 'agent-loft-desktop',
    model: null,
    pendingQuestion: null,
    updatedAt: updatedAt - 5 * MINUTE,
    active: false
  }
  if (spec.memberId === SAMPLE_TOWER_MEMBER_IDS.commander) {
    return [first, { ...second, kind: 'chat', origin: 'group', title: SAMPLE_GROUP_ROOM }]
  }
  if (worker) {
    return [
      first,
      {
        ...second,
        kind: 'chat',
        origin: 'worker',
        title: worker.title[lang],
        status: worker.status,
        workspace: 'agent-loft-desktop/lpt-sample'
      }
    ]
  }
  return position % 3 === 2 ? [first] : [first, second]
}

function tasksFor(
  spec: SampleSpec,
  status: TowerStatus,
  taskText: string | null,
  lang: SampleLanguage,
  position: number
): TowerTaskRecord[] {
  const tasks: TowerTaskRecord[] = []
  const at = BASE_TIME - position * MINUTE
  if (taskText) {
    tasks.push({
      id: `${spec.memberId}-t1`,
      title: taskText,
      state: TASK_STATE[status] ?? 'completed',
      at,
      assigneeMemberId: spec.memberId,
      assigneeLabel: null,
      source: 'bot-item'
    })
  }
  const older = taskText ? position % 3 : 1 + (position % 3)
  for (let i = 0; i < Math.min(older, HISTORY.length); i++) {
    tasks.push({
      id: `${spec.memberId}-t${i + 2}`,
      title: HISTORY[i][lang],
      state: 'completed',
      at: at - (i + 1) * 30 * MINUTE,
      assigneeMemberId: spec.memberId,
      assigneeLabel: null,
      source: 'bot-item'
    })
  }
  return tasks
}

function buildMember(
  spec: SampleSpec,
  options: {
    lang: SampleLanguage
    status: TowerStatus
    commander: boolean
    floor: number
    seat: TowerSeatIndex | null
    position: number
  }
): TowerMemberView {
  const { lang, status, position } = options
  const taskText = spec.task ? spec.task[lang] : null
  const question =
    status === 'needs-input' ? (spec.question ?? SAMPLE_QUESTION_FALLBACK)[lang] : null
  return {
    memberId: spec.memberId,
    employeeNo: `AL-${String(spec.employeeNo).padStart(4, '0')}`,
    isCommander: options.commander,
    source: { kind: 'bot', hostId: LOCAL_EXECUTION_HOST_ID, botId: `bot-${spec.memberId}` },
    name: spec.name,
    role: spec.role ? spec.role[lang] : null,
    specialty: null,
    agent: spec.agent,
    agentLabel: spec.agentLabel,
    model: spec.model,
    hostLabel: null,
    floor: options.floor,
    seat: options.seat,
    avatar: avatarSubject(spec),
    person: { mascotId: spec.mascot, outfit: null },
    status,
    paused: false,
    // As with real data, an ended request is a recent task only.
    task: TOWER_IN_PROGRESS_STATUSES.includes(status) ? taskText : null,
    pendingQuestion: question,
    waitingOn: status === 'waiting' ? WAITING_ON[lang] : null,
    workspace: 'agent-loft-desktop',
    updatedAt: BASE_TIME - position * MINUTE,
    sessions: sessionsFor(spec, status, question, taskText, position, lang),
    recentTasks: tasksFor(spec, status, taskText, lang, position)
  }
}

export function sampleTowerView(options: TowerSampleOptions = {}): TowerView {
  const regularCount = Math.max(0, Math.floor(options.regular ?? 4))
  const lang = options.language ?? 'zh'
  const statusOf = (spec: SampleSpec): TowerStatus =>
    options.statuses?.[spec.memberId] ?? spec.status

  const regularFloors = Math.max(1, Math.ceil(regularCount / TOWER_SEATS_PER_FLOOR))
  const commanderFloor = regularFloors + 1

  const regulars: TowerMemberView[] = []
  const rows: (TowerMemberView | null)[][] = Array.from({ length: regularFloors }, () =>
    Array.from({ length: TOWER_SEATS_PER_FLOOR }, () => null)
  )
  for (let i = 0; i < regularCount; i++) {
    const spec = sampleRegularSpec(i)
    const floorIndex = Math.floor(i / TOWER_SEATS_PER_FLOOR)
    const seat = TOWER_SEAT_FILL_ORDER[i % TOWER_SEATS_PER_FLOOR]
    const member = buildMember(spec, {
      lang,
      status: statusOf(spec),
      commander: false,
      floor: floorIndex + 1,
      seat,
      position: i + 1
    })
    rows[floorIndex][seat] = member
    regulars.push(member)
  }

  const commander =
    options.commander === false
      ? null
      : buildMember(SAMPLE_COMMANDER, {
          lang,
          status: statusOf(SAMPLE_COMMANDER),
          commander: true,
          floor: commanderFloor,
          seat: null,
          position: 0
        })

  const floors: TowerFloorView[] = [
    { kind: 'commander', floor: commanderFloor, commander, board: buildBoard(regulars, lang) }
  ]
  for (let floor = regularFloors; floor >= 1; floor--) {
    floors.push({ kind: 'regular', floor, seats: rows[floor - 1] })
  }

  const seated = [...regulars].sort((a, b) => a.floor - b.floor || (a.seat ?? 0) - (b.seat ?? 0))
  const members = commander ? [commander, ...seated] : seated
  const count = (statuses: readonly TowerStatus[]) =>
    members.filter((m) => statuses.includes(m.status)).length
  return {
    ready: true,
    error: options.error ?? null,
    botsEnabled: options.botsEnabled ?? true,
    floors,
    members,
    counts: {
      members: members.length,
      working: count(TOWER_WORKING_STATUSES),
      needsInput: count(['needs-input']),
      failed: count(['failed'])
    },
    candidates: buildCandidates(lang, regularCount)
  }
}
