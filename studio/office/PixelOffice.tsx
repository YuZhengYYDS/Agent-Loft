import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronLeft, MessagesSquare, Monitor, TerminalSquare } from 'lucide-react'
import { DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useIntlLocale } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useOfficeSessions, type OfficeSession } from './office-state'
import { OfficeLaunch } from './office-launch'
import loft from './loft.svg'
import agy from './agy.svg'
import claude from './claude.svg'
import codex from './codex.svg'
import './office.js'

const staff = {
  codex: { name: 'Codex', avatar: codex },
  agy: { name: 'Antigravity', avatar: agy },
  claude: { name: 'Claude Code', avatar: claude }
}
type Member = keyof typeof staff
type Status = OfficeSession['status']
const desks: Member[] = ['codex', 'agy', 'claude']
const colors: Record<Status, string> = {
  running: 'bg-status-success',
  queued: 'bg-status-warning',
  failed: 'bg-destructive',
  succeeded: 'bg-status-success',
  cancelled: 'bg-muted-foreground',
  idle: 'bg-muted-foreground/50'
}

type Seat = { agent: Member; name: string; status: Status; label: string }
type Office = { update: (seats: Seat[]) => void; destroy: () => void }

const { mountOffice } = window as typeof window & {
  mountOffice: (canvas: HTMLCanvasElement, choose: (id: Member) => void) => Office
}

function Room({
  seats,
  choose
}: {
  seats: Seat[]
  choose: (id: Member) => void
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const office = useRef<Office | null>(null)
  const select = useRef(choose)
  useEffect(() => {
    select.current = choose
  }, [choose])
  useEffect(() => {
    if (!ref.current) {
      return
    }
    const mounted = mountOffice(ref.current, (agent) => select.current(agent))
    office.current = mounted
    return () => {
      mounted.destroy()
      office.current = null
    }
  }, [])
  useEffect(() => office.current?.update(seats), [seats])
  return (
    <canvas
      data-office-room=""
      className="aspect-video w-full rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
      tabIndex={0}
      ref={ref}
    />
  )
}

export default function PixelOffice({ onLeave }: { onLeave: () => void }): React.JSX.Element {
  const zh = useIntlLocale().startsWith('zh')
  const { sessions, openSession } = useOfficeSessions()
  const [selection, setSelection] = useState<Member | null>(null)
  const [query, setQuery] = useState('')
  const [gone, setGone] = useState(false)
  const labels: Record<Status, string> = zh
    ? {
        running: '工作中',
        queued: '等待中',
        failed: '失败',
        idle: '待命',
        succeeded: '已完成',
        cancelled: '已中断'
      }
    : {
        running: 'Busy',
        queued: 'Waiting',
        failed: 'Failed',
        idle: 'Idle',
        succeeded: 'Done',
        cancelled: 'Stopped'
      }
  // Sessions are sorted by activity, then by recency within each status.
  const seats = desks.map((agent) => {
    const status = sessions.find((session) => session.agent === agent)?.status ?? 'idle'
    return {
      agent,
      name: staff[agent].name,
      status,
      label: labels[status]
    }
  })
  const list = selection ? sessions.filter((s) => s.agent === selection) : sessions
  const term = query.trim().toLowerCase()
  const visible = term
    ? list.filter((s) =>
        [s.workspace, s.title, s.detail, s.agent, agentName(s.agent)].some((text) =>
          text.toLowerCase().includes(term)
        )
      )
    : list
  function agentName(id: string): string {
    const member = desks.find((a) => a === id)
    return member ? staff[member].name : id
  }
  function choose(agent: Member | null): void {
    setQuery('')
    setGone(false)
    setSelection(agent)
  }
  const busy = sessions.filter((s) => s.status === 'running').length
  const waiting = sessions.filter((s) => s.status === 'queued').length
  return (
    <DialogContent
      surface="opaque-panel"
      scrollable
      className="w-[calc(100vw-3rem)] gap-0 sm:max-w-6xl"
      data-office-view=""
    >
      <div className="flex items-center gap-3 border-b px-5 py-4 pr-12">
        <img className="size-8" src={loft} alt="" />
        <div className="min-w-0">
          <DialogTitle className="text-base font-semibold">
            {zh ? '像素办公室' : 'Pixel office'}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
            {zh
              ? '点工位启动智能体，点会话回到工作区'
              : 'Select a desk to launch an agent or open a session.'}
          </DialogDescription>
        </div>
        <div className="ml-auto hidden items-center gap-4 text-xs tabular-nums text-muted-foreground sm:flex">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-status-success" />
            {busy} {zh ? '工作中' : 'working'}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-status-warning" />
            {waiting} {zh ? '等待中' : 'waiting'}
          </span>
        </div>
      </div>
      <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
          <Room seats={seats} choose={choose} />
          <div className="grid min-w-0 grid-cols-3 gap-2">
            {[seats[1], seats[0], seats[2]].map(({ agent, name, label, status }) => (
              <button
                key={agent}
                type="button"
                aria-pressed={selection === agent}
                data-desk={agent}
                onClick={() => choose(selection === agent ? null : agent)}
                className={cn(
                  'flex min-w-0 items-center gap-2 rounded-lg border p-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:gap-3 sm:px-3',
                  selection === agent
                    ? 'border-ring bg-accent text-accent-foreground'
                    : 'border-border'
                )}
              >
                <img src={staff[agent].avatar} alt="" className="hidden size-9 shrink-0 sm:block" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                    <span className={cn('size-1.5 shrink-0 rounded-full', colors[status])} />
                    {label}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
        <aside className="flex min-w-0 flex-col gap-3 border-t bg-muted/20 p-4 lg:relative lg:border-t-0 lg:border-l">
          <div className="flex min-h-7 items-center gap-2">
            {selection && (
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => choose(null)}
                aria-label={zh ? '返回全部会话' : 'All sessions'}
              >
                <ChevronLeft className="size-4" />
              </Button>
            )}
            <h3 className="truncate text-sm font-semibold">
              {selection ? staff[selection].name : zh ? '全部会话' : 'All sessions'}
            </h3>
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">
              {list.length}
            </span>
          </div>
          {selection && <OfficeLaunch key={selection} agent={selection} onLeave={onLeave} />}
          {(list.length > 3 || query) && (
            <Input
              density="compact"
              placeholder={zh ? '搜索项目、成员或会话' : 'Find a workspace, agent or session'}
              aria-label={zh ? '搜索会话' : 'Search sessions'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {gone && (
            <p role="status" className="text-xs text-muted-foreground">
              {zh
                ? '会话已关闭或正在切换，请重新选择。'
                : 'The session moved or closed. Select it again.'}
            </p>
          )}
          <div className="relative min-h-0 flex-1">
            <div className="scrollbar-sleek flex max-h-80 flex-col gap-1 overflow-y-auto lg:absolute lg:inset-0 lg:max-h-none">
              {visible.map((s) => {
                const Icon = s.kind === 'terminal' ? TerminalSquare : MessagesSquare
                return (
                  <button
                    type="button"
                    key={s.id}
                    data-loft-session={s.agent}
                    data-loft-kind={s.kind}
                    onClick={() => {
                      if (openSession(s.id)) {
                        onLeave()
                      } else {
                        setGone(true)
                      }
                    }}
                    className={cn(
                      'group rounded-lg border border-transparent p-3 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                      s.active && 'border-border bg-background'
                    )}
                  >
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Icon className="size-3.5 shrink-0" />
                      <span className="truncate">{agentName(s.agent)}</span>
                      <span
                        className={cn('ml-auto size-1.5 shrink-0 rounded-full', colors[s.status])}
                      />
                      {labels[s.status]}
                    </div>
                    <div className="my-1.5 line-clamp-2 break-words text-sm font-medium">
                      {s.title || s.detail || agentName(s.agent)}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="truncate">{s.workspace}</span>
                      <ArrowUpRight className="ml-auto size-3.5 shrink-0" />
                    </div>
                  </button>
                )
              })}
              {!visible.length && (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 px-3 py-8 text-center text-sm">
                  {selection ? (
                    <img src={staff[selection].avatar} alt="" className="size-12" />
                  ) : (
                    <Monitor className="mb-1 size-6 text-muted-foreground" />
                  )}
                  <div className="font-medium">
                    {term
                      ? zh
                        ? '没有匹配的会话'
                        : 'No matches'
                      : zh
                        ? '暂无会话'
                        : 'No sessions yet'}
                  </div>
                  <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">
                    {term
                      ? zh
                        ? '试试其他名称或关键词。'
                        : 'Try a different name or keyword.'
                      : selection
                        ? zh
                          ? '在上方选择工作区或启动会话。'
                          : 'Choose a workspace or start a session above.'
                        : zh
                          ? '选择一个工位开始工作。其他 Agent 的会话也会显示在这里。'
                          : 'Pick a desk to get started. Sessions from other agents appear here too.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </DialogContent>
  )
}
