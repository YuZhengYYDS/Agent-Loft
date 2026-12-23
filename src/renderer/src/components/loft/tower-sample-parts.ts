// Sample data for component fixtures only. Production code must never import this file.
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { BASE_TIME, MINUTE, type SampleLanguage } from './tower-sample-members'
import type {
  TowerActionResult,
  TowerActions,
  TowerAddCandidate,
  TowerCommanderBoard,
  TowerMemberView,
  TowerTaskRecord,
  TowerTaskState
} from './tower-view-contract'

export function buildBoard(
  members: readonly TowerMemberView[],
  lang: SampleLanguage
): TowerCommanderBoard {
  const owners = members.length > 0 ? members : []
  const task = (
    id: string,
    zh: string,
    en: string,
    state: TowerTaskState,
    minutes: number,
    assignee: TowerMemberView | undefined
  ): TowerTaskRecord => ({
    id,
    title: lang === 'zh' ? zh : en,
    state,
    at: BASE_TIME - minutes * MINUTE,
    assigneeMemberId: assignee?.memberId ?? null,
    assigneeLabel: assignee ? null : 'Codex',
    source: 'worker'
  })
  const coordinating = [
    task(
      'board-c1',
      '协调团队开发进度',
      "Coordinating the team's progress",
      'running',
      1,
      undefined
    )
  ]
  const subtasks = [
    task(
      'board-s1',
      '绘制 1F 办公室像素场景',
      'Draw the 1F office pixel scene',
      'running',
      3,
      owners[0]
    ),
    task('board-s2', '实现楼层分配', 'Build floor assignment', 'running', 6, owners[1]),
    task('board-s3', '搭建楼层导航', 'Build floor navigation', 'waiting', 9, owners[2])
  ]
  const completed = [
    task(
      'board-d1',
      '确认需求与契约',
      'Settled the requirements and contracts',
      'completed',
      90,
      owners[3]
    )
  ]
  const dispatches = [
    task('board-p3', '搭建楼层导航', 'Build floor navigation', 'waiting', 9, owners[2]),
    task('board-p2', '实现楼层分配', 'Build floor assignment', 'running', 6, owners[1]),
    task(
      'board-p1',
      '绘制 1F 办公室像素场景',
      'Draw the 1F office pixel scene',
      'running',
      3,
      owners[0]
    )
  ]
  return { coordinating, subtasks, completed, failed: [], dispatches, events: [] }
}

export function buildCandidates(lang: SampleLanguage, regularCount: number): TowerAddCandidate[] {
  const bot = (id: string, name: string, mascot: string, employeeNo: string | null) =>
    ({
      kind: 'bot',
      hostId: LOCAL_EXECUTION_HOST_ID,
      botId: id,
      name,
      avatar: {
        id,
        name,
        avatar: `mascot:${mascot}`,
        avatarColor: null,
        avatarOutfit: null,
        hostId: LOCAL_EXECUTION_HOST_ID
      },
      agentLabel: 'Codex',
      employeeNo
    }) satisfies TowerAddCandidate
  return [
    bot('sample-bot-a', 'Marlin', 'A1', null),
    bot('sample-bot-b', 'Quill', 'B1', `AL-${String(regularCount + 2).padStart(4, '0')}`),
    {
      kind: 'session',
      sessionKey: 'sample-session-key',
      hostId: LOCAL_EXECUTION_HOST_ID,
      worktreeId: 'sample-worktree',
      agent: 'claude',
      agentLabel: 'Claude',
      title: lang === 'zh' ? '临时排查会话' : 'Ad-hoc debugging session',
      workspace: 'agent-loft-desktop',
      model: 'Sonnet 5.5',
      status: 'idle'
    }
  ]
}

export function sampleTowerActions(log: (line: string) => void = () => {}): TowerActions {
  const done = (line: string, memberId: string | null = null): Promise<TowerActionResult> => {
    log(line)
    return Promise.resolve({ ok: true, memberId })
  }
  return {
    retry: () => log('retry'),
    openSession: (sessionId) => (log(`openSession ${sessionId}`), true),
    openHome: (memberId) => (log(`openHome ${memberId}`), true),
    addBot: (bot, seat) =>
      done(`addBot ${bot.hostId} ${bot.botId} ${JSON.stringify(seat ?? null)}`),
    addSession: (session, profile, role, seat) =>
      done(
        `addSession ${session.hostId} ${session.sessionKey} ${session.worktreeId} ${profile.name} ${role ?? ''} ${JSON.stringify(seat ?? null)}`
      ),
    removeFromOffice: (memberId) => done(`removeFromOffice ${memberId}`, memberId),
    setCommander: (memberId) => done(`setCommander ${memberId ?? 'none'}`, memberId),
    setRole: (memberId, role) => done(`setRole ${memberId} ${role ?? 'null'}`, memberId),
    setProfile: (memberId, profile) =>
      done(`setProfile ${memberId} ${JSON.stringify(profile)}`, memberId),
    moveSeat: (memberId, seat) => done(`moveSeat ${memberId} ${JSON.stringify(seat)}`, memberId)
  }
}
