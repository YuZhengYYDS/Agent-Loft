import { expect, it } from 'vitest'
import { APP_RAIL_DESTINATION_IDS } from '../../app-rail/app-rail-layout'
import { readFileSync } from 'node:fs'

it('keeps phone pairing out of the desktop even for previously enabled profiles', () => {
  expect(APP_RAIL_DESTINATION_IDS).not.toContain('mobile')
  for (const path of [
    './SidebarNav.tsx',
    '../../settings/appearance/AppearanceWindowSidebarSection.tsx',
    '../../settings/appearance/appearance-sidebar-search.ts',
    '../../settings/navigation/settings-navigation-capability-sections.ts',
    '../../../app-shell/AppWorkspaceShell.tsx',
    '../../../../../main/menu/register-app-menu.ts'
  ]) {
    expect(readFileSync(new URL(path, import.meta.url), 'utf8')).not.toMatch(
      /showMobileButton(?!: boolean)|Show Agent Loft Mobile|MobilePage|MobileSettingsPane/
    )
  }
})
