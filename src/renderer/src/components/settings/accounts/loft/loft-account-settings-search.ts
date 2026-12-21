import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../../search/settings-search-keywords'

export const getLoftAccountSettingsSearchEntries = createLocalizedCatalog(() => [
  {
    title: translate('auto.components.settings.loftAccount.account', 'Cloud account (disabled)'),
    description: translate(
      'auto.components.settings.loftAccount.searchDescription',
      'Cloud account features are disabled in local Agent Loft.'
    ),
    keywords: [
      ...translateSearchKeyword('auto.components.settings.loftAccount.keywordAccount', 'account'),
      ...translateSearchKeyword('auto.components.settings.loftAccount.keywordLogin', 'login'),
      ...translateSearchKeyword('auto.components.settings.loftAccount.keywordLogout', 'logout'),
      ...translateSearchKeyword('auto.components.settings.loftAccount.keywordSignIn', 'sign in'),
      ...translateSearchKeyword('auto.components.settings.loftAccount.keywordSignOut', 'sign out'),
      ...translateSearchKeyword('auto.components.settings.loftAccount.keywordRelay', 'relay'),
      ...translateSearchKeyword('auto.components.settings.loftAccount.keywordCloud', 'cloud')
    ]
  }
])
