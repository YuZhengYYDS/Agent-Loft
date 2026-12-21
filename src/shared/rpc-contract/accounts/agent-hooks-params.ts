import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { withCurrentWireKeys } from '../../loft-property-keys'

// Read-both: a 1.7.x CLI in a pane that survived the upgrade still sends the 1.7.x key.
export const PrepareCodexForWslPaneParams = lazyZodSchema(() =>
  z.preprocess(
    withCurrentWireKeys,
    z
      .object({
        codexHome: z.string().max(4_096),
        loftCodexHome: z.string().max(4_096),
        wslDistro: z
          .string()
          .trim()
          .min(1)
          .max(255)
          .regex(/^[^\\/\r\n]+$/)
      })
      .strict()
  )
)
