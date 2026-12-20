import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { LEGACY_LINEAR_MODE } from '../../legacy/orca-persisted-names'
import { LOFT_STORED_VALUES } from '../../loft-persisted-names'

/** Strict state behind ui.set’s field catch: a future key drops the whole state while reporting success.
 * Only add cross-version state here; per-device view preferences belong in local storage. */
export const TaskResumeState = lazyZodSchema(() =>
  z
    .object({
      githubMode: z.enum(['items', 'project']).optional(),
      githubItemsPreset: z.string().nullable().optional(),
      githubItemsQuery: z.string().optional(),
      githubProjectHiddenFieldIdsByView: z.record(z.string(), z.array(z.string())).optional(),
      // A 1.7.x client sends the old in-Agent Loft mode.
      linearMode: z
        .preprocess(
          (mode) => (mode === LEGACY_LINEAR_MODE ? LOFT_STORED_VALUES.linearMode : mode),
          z.enum(['issues', 'projects', 'views', LOFT_STORED_VALUES.linearMode])
        )
        .optional(),
      linearPreset: z.enum(['assigned', 'created', 'all', 'completed']).optional(),
      linearQuery: z.string().optional(),
      linearContext: z
        .object({
          kind: z.enum(['project', 'view']),
          id: z.string(),
          workspaceId: z.string(),
          model: z.enum(['issue', 'project']).optional()
        })
        .strict()
        .optional(),
      jiraPreset: z.enum(['assigned', 'reported', 'all', 'done']).optional(),
      jiraQuery: z.string().optional()
    })
    .strict()
)
