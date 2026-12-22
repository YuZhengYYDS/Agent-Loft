// Living Pixel Tower: one thing that really happened between two members. Never synthesized.

export type TowerCollabEventKind =
  /** The sender gave the receiver a task. */
  | 'dispatch'
  /** The receiver started on a task it was given. */
  | 'accept'
  /** The sender returned a result to whoever gave it the task. */
  | 'result'
  /** The sender asked the receiver for help or an answer. */
  | 'help-request'
  /** The sender handed its own work over to the receiver. */
  | 'handoff'
  /** A whole team task finished; from is the commander, to is null. */
  | 'team-complete'

/** Where the fact was read from, shown with the event so it can be checked. */
export type TowerCollabEvidence = 'orchestration-message' | 'worker-state' | 'bot-item'

export type TowerCollabEvent = {
  /** Stable for the real event, so a repeat is played at most once. */
  id: string
  kind: TowerCollabEventKind
  /** When it happened, not when it was seen. Events older than a few seconds are logged, not animated. */
  at: number
  /** Null when that side is not a member of the office. */
  fromMemberId: string | null
  toMemberId: string | null
  title: string | null
  evidence: TowerCollabEvidence
}
