// What the office shows. The data layer builds it from real state; the shell draws it and never invents a field.
// A null field means no real source has it, and the shell leaves that line out.
import type { BotOnHost } from '@/lib/bot-hosts'
import type { PixelPeople, PixelPersonSpec } from '@/lib/pixel-people/pixel-people-contract'
import type { Bot } from '../../../../shared/bot-types'
import type { TowerCollabEvent } from '../../../../shared/tower/tower-collab-contract'
import type {
  TowerMemberProfile,
  TowerMemberSource,
  TowerSeatIndex,
  TowerSeatRef
} from '../../../../shared/tower/tower-state-contract'
import type { TowerStatus } from '../../../../shared/tower/tower-status-contract'
import type { TowerSceneModule } from './scene/tower-scene-contract'

/** What <BotAvatar> takes: the member's own picture, an upload included. For a session member the id is the member id. */
export type TowerAvatarSubject = Pick<
  Bot,
  'id' | 'name' | 'avatar' | 'avatarColor' | 'avatarOutfit'
> &
  BotOnHost

export type TowerSessionView = {
  /** Opaque; pass it to TowerActions.openSession. */
  id: string
  title: string
  kind: 'chat' | 'terminal'
  /** home is a session in the member own workspace, group is its seat in a group room, worker is a worker it started, in another workspace. */
  origin: 'home' | 'group' | 'worker'
  /** True for the bot's main chat; the UI shows its title in the interface language. */
  homeChat: boolean
  status: TowerStatus
  workspace: string
  model: string | null
  pendingQuestion: string | null
  updatedAt: number | null
  /** The tab in front right now. */
  active: boolean
}

export type TowerTaskState =
  | 'running'
  | 'needs-input'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelled'

export type TowerTaskRecord = {
  id: string
  title: string
  state: TowerTaskState
  /** When it last changed. */
  at: number | null
  /** Who is doing it, when that is a member of the office. */
  assigneeMemberId: string | null
  /** Shown when the assignee is not a member, such as a worker's agent name. */
  assigneeLabel: string | null
  source: 'bot-item' | 'worker' | 'session'
  /** Execution host owning this task, used for host-qualified React render keys. */
  hostId?: string
  /** Host-qualified `(hostId, dispatchId)` key used to deduplicate live session rows against persisted worker rows. */
  dispatchKey?: string
  /** True only when backed by a real persisted orchestration dispatch DB record. */
  persisted?: boolean
}

export type TowerMemberView = {
  memberId: string
  /** Formatted, such as AL-0001. */
  employeeNo: string
  isCommander: boolean
  source: TowerMemberSource
  name: string
  /** The owner's override, else the bot template's title. The shell adds the commander's title itself, in the UI language. */
  role: string | null
  /** What the bot says it is for. */
  specialty: string | null
  agent: string | null
  agentLabel: string | null
  /** The model a live session reports, else the one picked for the bot. */
  model: string | null
  /** Set only for a member on another computer. */
  hostLabel: string | null
  floor: number
  /** Null for the commander. */
  seat: TowerSeatIndex | null
  avatar: TowerAvatarSubject
  /** The character drawn at the desk: the bot's own pixel avatar, or a stable stand-in when its picture is an upload, an emoji or missing. */
  person: PixelPersonSpec
  status: TowerStatus
  paused: boolean
  task: string | null
  pendingQuestion: string | null
  /** What the member says it is waiting on, from its own records; null when nothing real says. */
  waitingOn: string | null
  workspace: string | null
  updatedAt: number | null
  /** Most urgent first. */
  sessions: readonly TowerSessionView[]
  /** Newest first. */
  recentTasks: readonly TowerTaskRecord[]
}

/** Each list is null when nothing real can supply it, and empty when the source says there is none. */
export type TowerCommanderBoard = {
  coordinating: readonly TowerTaskRecord[] | null
  subtasks: readonly TowerTaskRecord[] | null
  completed: readonly TowerTaskRecord[] | null
  failed: readonly TowerTaskRecord[] | null
  /** Tasks the commander gave out, newest first. */
  dispatches: readonly TowerTaskRecord[] | null
  /** Collaboration events seen while the office was open, newest first. */
  events: readonly TowerCollabEvent[]
}

export type TowerRegularFloorView = {
  kind: 'regular'
  floor: number
  /** Five entries, indexed by seat. */
  seats: readonly (TowerMemberView | null)[]
}

export type TowerCommanderFloorView = {
  kind: 'commander'
  floor: number
  commander: TowerMemberView | null
  board: TowerCommanderBoard | null
}

export type TowerFloorView = TowerRegularFloorView | TowerCommanderFloorView

export type TowerBotCandidate = {
  kind: 'bot'
  hostId: string
  botId: string
  name: string
  avatar: TowerAvatarSubject
  agentLabel: string | null
  /** Its number from before, when it was in the office and taken out. */
  employeeNo: string | null
}

export type TowerSessionCandidate = {
  kind: 'session'
  sessionKey: string
  hostId: string
  worktreeId: string
  agent: string
  agentLabel: string
  title: string
  workspace: string
  model: string | null
  status: TowerStatus
}

export type TowerAddCandidate = TowerBotCandidate | TowerSessionCandidate

export type TowerView = {
  /** False until the tower state and every host's bot list have been read: show loading, never an empty office. */
  ready: boolean
  /** Set when the office cannot load: unsupported has no tower service in this client, unreadable could not read the tower state; the shell then explains instead of showing loading. */
  error: 'unsupported' | 'unreadable' | null
  /** False while the Bots feature is turned off: bots are neither listed nor added. */
  botsEnabled: boolean
  /** Top first: the commander's floor, then regular floors from the highest down to 1. */
  floors: readonly TowerFloorView[]
  /** The commander first, then by floor and seat. */
  members: readonly TowerMemberView[]
  counts: { members: number; working: number; needsInput: number; failed: number }
  /** Bots and sessions that can be added now. */
  candidates: readonly TowerAddCandidate[]
}

export type TowerActionFailure = 'cancelled' | 'gone' | 'seat-taken' | 'unavailable' | 'failed'

export type TowerActionResult =
  | { ok: true; memberId: string | null }
  | {
      ok: false
      reason: TowerActionFailure
      /** Text for the user, already in their language, or null so the screen picks its sentence for `reason`; never an error code or exception text. */
      message: string | null
    }

/** None of these deletes a bot, a workspace, a session or a process. */
export type TowerActions = {
  /** Reads the tower state again after error unreadable. */
  retry(): void
  /** False when the session is gone. */
  openSession(sessionId: string): boolean
  /** The member's own conversation: a bot's home chat, or a session member's first live session. */
  openHome(memberId: string): boolean
  /** The seat is used only when the bot is not seated yet; a bot already in the office is left where it is. */
  addBot(bot: { hostId: string; botId: string }, seat?: TowerSeatRef): Promise<TowerActionResult>
  /**
   * A session is named by its host and key together; the same key on two hosts is two sessions.
   * worktreeId is where the owner picked it: it only chooses among places when the same session is open in several, and is no part of its identity.
   */
  addSession(
    session: { hostId: string; sessionKey: string; worktreeId: string },
    profile: TowerMemberProfile,
    role: string | null,
    seat?: TowerSeatRef
  ): Promise<TowerActionResult>
  removeFromOffice(memberId: string): Promise<TowerActionResult>
  setCommander(memberId: string | null): Promise<TowerActionResult>
  setRole(memberId: string, role: string | null): Promise<TowerActionResult>
  /** Session members only; a bot's name and picture are changed on the bot. */
  setProfile(memberId: string, profile: Partial<TowerMemberProfile>): Promise<TowerActionResult>
  moveSeat(memberId: string, seat: TowerSeatRef): Promise<TowerActionResult>
}

export type TowerCollabSubscribe = (listener: (event: TowerCollabEvent) => void) => () => void

/** The whole office as one component: PixelOffice feeds it real data, fixtures feed it samples. */
export type TowerShellProps = {
  view: TowerView
  actions: TowerActions
  scene: TowerSceneModule
  people: PixelPeople
  /** Real collaboration events, when a source exists. */
  subscribeCollab?: TowerCollabSubscribe
  onLeave: () => void
  /** Starts with this member's badge open. */
  initialSelection?: string | null
}
