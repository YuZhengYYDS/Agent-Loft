import { TerminalSquare } from 'lucide-react'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { TooltipProvider } from '../../../ui/tooltip'
import { ServerListRow, ServerRowChip } from '../../host-rows/ServerListRow'
import { WslHostConnectOnLaunchSwitch } from './WslHostConnectOnLaunchSwitch'
import { WslHostLoftAccountNoticeView } from './WslHostLoftAccountNotice'

const noop = (): void => {}
const KEYCHAIN = { kind: 'os-keychain' as const }
const SIGNED_OUT = { state: 'signed-out' as const, storage: KEYCHAIN }
const EXPIRED = { state: 'reconnect-required' as const, storage: KEYCHAIN }
const IDLE = { phase: 'idle' as const }
const WAITING = {
  phase: 'waiting' as const,
  prompt: {
    kind: 'approve-in-browser' as const,
    verificationUrl: 'https://login.example.com/device?code=WXYZ-4821',
    userCode: 'WXYZ-4821',
    machineLabel: 'Ubuntu',
    expiresAt: 1796839200000
  }
}
const ACTIONS = { onSignIn: noop, onCancel: noop, onCopyLink: noop }
export const rowStates = defineFixture({
  width: 620,
  render: () => (
    <TooltipProvider>
      <div className="p-4">
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
          {[
            { name: 'Ubuntu', account: SIGNED_OUT, signIn: IDLE },
            { name: 'Debian', account: SIGNED_OUT, signIn: WAITING },
            {
              name: 'Ubuntu-24.04',
              account: EXPIRED,
              signIn: {
                phase: 'failed' as const,
                error: 'The server sent a sign-in link for another site, so it wasn’t opened.'
              }
            }
          ].map(({ name, account, signIn }) => (
            <ServerListRow
              key={name}
              name={name}
              icon={<TerminalSquare className="size-4" />}
              chips={<ServerRowChip>WSL</ServerRowChip>}
              meta={<span className="truncate">WSL distro · {name}</span>}
              status={{ label: 'Connected', tone: 'success' }}
              footer={
                <>
                  <WslHostConnectOnLaunchSwitch checked disabled={false} onCheckedChange={noop} />
                  <WslHostLoftAccountNoticeView
                    account={account}
                    signIn={signIn}
                    updateRequired={false}
                    {...ACTIONS}
                  />
                </>
              }
            />
          ))}
        </div>
      </div>
    </TooltipProvider>
  )
})
