"""Apply Agent Loft's display identity and Studio Loft assets to the patched desktop sources."""
import json
from pathlib import Path
import re
import shutil


HERE = Path(__file__).resolve().parent
CORE = HERE.parents[0] / ".loft-core"
SRC = CORE / "src"
ASSETS = HERE / "assets"
NAME = "Agent Loft"
THEME_BRAND = "Studio Loft"
APP_ID = "com.yuzheng.agentloft.studio"
REPO_SLUG = "github.com/YuZhengYYDS/Agent-Loft"

# Shared with the injected runtime JS in shared/i18n/orca-i18n-instance.ts.
# ASCII boundaries allow Japanese, Chinese and Korean text directly beside the product name.
# Keep cloud service names (Cloud, Mobile, Relay, Agents, account(s)), theme tokens (handled
# explicitly), paths, env vars, URLs and code samples intact. "Orca CLI" IS renamed to
# "Agent Loft CLI" to match Patch 10's `agent-loft` CLI identity.
COPY = (
    r"https?://[^\s<>]+|\x60[^\x60\n]*\x60|\{\{[^{}]*\}\}|"
    r"(?<![A-Za-z0-9_./\\@$])("
    r"(?:Orca|ORCA)(?![A-Za-z0-9_/]|-(?!created|managed)|\.[A-Za-z0-9]|://|"
    r"\s+(?:Cloud|Mobile|Relay|Agents|Dark|Light|[Aa]ccounts?)(?![A-Za-z0-9_]))"
    r")"
)

# German compound nouns (Orca-Server, Orca-Version, Orca-CLI, ...) and genitive (Orcas)
# while strictly protecting excluded cloud/account/service compounds.
DE_PROTECTED = (
    r"Orca-(?:Konto[A-Za-zÄÖÜäöüß]*|Cloud(?:-[A-Za-zÄÖÜäöüß]+)?|Relay(?:-[A-Za-zÄÖÜäöüß]+)?|"
    r"Mobile(?:-[A-Za-zÄÖÜäöüß]+)?|Agents(?:-[A-Za-zÄÖÜäöüß]+)?)|"
    r"Orca\s+(?:Cloud|Mobile|Relay|Agents|Dark|Light|Dunkel|Hell|Konto|Kontos|[Aa]ccounts?)(?![A-Za-z0-9_])"
)
DE_COPY = (
    r"https?://[^\s<>]+|\x60[^\x60\n]*\x60|\{\{[^{}]*\}\}|"
    + DE_PROTECTED
    + r"|"
    r"(?<![A-Za-z0-9_./\\@$])("
    r"Orcas(?![A-Za-z0-9_/-])|"
    r"(?:Orca|ORCA)(?=(?:-(?:[A-ZÄÖÜ]|(?=[,\s]))|(?![A-Za-z0-9_/]|-(?!created|managed)|\.[A-Za-z0-9]|://)))"
    r")"
)

# Protect localized phrases for Orca account / Orca Cloud / Orca Relay / Orca Mobile inside
# mixed-language keys (where English has both an in-scope "Orca" and an excluded cloud term).
LOCALE_PROTECTED = (
    r"Orca\s*(?:账户|账号|帳戶|帳號|アカウント|계정|云|雲|クラウド|클라우드|hesab[ıi]n?[a-zğüşıöç]*|hesap[a-zğüşıöç]*)|"
    r"(?:cuenta|contas?|compte|учётн[а-яё]+\s+запис[а-яё]+|аккаунт[а-яё]*|облак[а-яё]+)"
    r"(?:\s+(?:de|d'|del|du))?\s+Orca(?![A-Za-z0-9_])|"
    r"Orca\s+(?:Cloud|Mobile|Relay|Agents|Dark|Light|[Aa]ccounts?)(?![A-Za-z0-9_])"
)
LOCALE_COPY = (
    r"https?://[^\s<>]+|\x60[^\x60\n]*\x60|\{\{[^{}]*\}\}|"
    + LOCALE_PROTECTED
    + r"|"
    r"(?<![A-Za-z0-9_./\\@$])("
    r"(?:Orca|ORCA)(?![A-Za-z0-9_/]|-(?!created|managed)|\.[A-Za-z0-9]|://)"
    r")"
)

# Keep the `^(?:settings` prefix so check_orca_residue.py's load_runtime_rule() recognizes it.
# Local theme plugin titles (plugins.displayText.*) and open-source star copy are branded to
# Agent Loft; disabled cloud-account/dev-preview keys are neutralized via KEY_TEMPLATE below.
UPSTREAM = r"^(?:settings\.deleteAccount\.|auto\.components\.settings\.DevToolsPane\.orcaCloudDescription$)"

COPY_RE = re.compile(COPY)
DE_COPY_RE = re.compile(DE_COPY)
LOCALE_COPY_RE = re.compile(LOCALE_COPY)
UPSTREAM_RE = re.compile(UPSTREAM)

THEME_LOOK_KEYS = {
    "components.onboarding.theme.looks.orcaDark",
    "components.onboarding.theme.looks.orcaLight",
}

# Fix Chinese capitalization typos for technical compat identifiers (`orca.yaml`, `orca-linear`).
ZH_COMPAT_OVERRIDES = {
    "auto.components.settings.RepositoryHooksSection.d88b6ff88f": "仅 orca.yaml",
    "auto.components.settings.repository.search.9cad92fe77": "orca.yaml 挂钩",
    "auto.components.settings.linear.agent.skill.search.orcaLinear": "orca-linear",
}

# Accurate 11-locale copy for:
#   (1) disabled cloud/account/cloud-sharing/cloud-bot/delete-account keys (explicitly
#       stating these features are disabled in local Agent Loft rather than claiming support),
#   (2) active local Lark credential privacy notes ("Never sent to the cloud").
# Mobile / phone-pairing / Orca Mobile keys are intentionally skipped because mobile features
# are being removed completely in a separate patch.
# Every template keeps exact placeholder & XML-tag parity across all 11 locales and avoids
# English generic UI terms in non-English locales so locale-glossary-checks.mjs stays clean.
LOCALIZED_TEMPLATES = {
    # --- Active local Lark privacy notes ---
    "lark_storage_note": {
        "en": "Stored on {{host}}. Never sent to the cloud. After connecting, Agent Loft shows the remaining console steps.",
        "de": "Auf {{host}} gespeichert. Wird niemals an die Cloud gesendet. Nach dem Verbinden zeigt Agent Loft die restlichen Konsolenschritte an.",
        "es": "Se guarda en {{host}}. Nunca se envía a la nube. Tras conectar, Agent Loft muestra los pasos restantes de la consola.",
        "fr": "Enregistré sur {{host}}. Jamais envoyé dans le cloud. Après la connexion, Agent Loft affiche les étapes restantes dans la console.",
        "ja": "{{host}} に保存されます。クラウドには送信されません。接続後、残りのコンソール手順が Agent Loft に表示されます。",
        "ko": "{{host}}에 저장됩니다. 클라우드로 전송되지 않습니다. 연결 후 남은 콘솔 단계가 Agent Loft에 표시됩니다.",
        "pt": "Armazenado em {{host}}. Nunca enviado para a nuvem. Após conectar, o Agent Loft mostra as etapas restantes do console.",
        "ru": "Хранится на {{host}}. Никогда не отправляется в облако. После подключения Agent Loft покажет оставшиеся шаги в консоли.",
        "tr": "{{host}} üzerinde saklanır. Buluta asla gönderilmez. Bağlandıktan sonra Agent Loft kalan konsol adımlarını gösterir.",
        "zh": "保存在 {{host}} 上，绝不会发送到云端。连接后，Agent Loft 会显示剩余的控制台步骤。",
        "zh-Hant": "儲存在 {{host}} 上，絕不會傳送到雲端。連線後，Agent Loft 會顯示剩餘的主控台步驟。",
    },
    "lark_update_storage_note": {
        "en": "Stored on {{host}}. Never sent to the cloud.",
        "de": "Auf {{host}} gespeichert. Wird niemals an die Cloud gesendet.",
        "es": "Se guarda en {{host}}. Nunca se envía a la nube.",
        "fr": "Enregistré sur {{host}}. Jamais envoyé dans le cloud.",
        "ja": "{{host}} に保存されます。クラウドには送信されません。",
        "ko": "{{host}}에 저장됩니다. 클라우드로 전송되지 않습니다.",
        "pt": "Armazenado em {{host}}. Nunca enviado para a nuvem.",
        "ru": "Хранится на {{host}}. Никогда не отправляется в облако.",
        "tr": "{{host}} üzerinde saklanır. Buluta asla gönderilmez.",
        "zh": "保存在 {{host}} 上，绝不会发送到云端。",
        "zh-Hant": "儲存在 {{host}} 上，絕不會傳送到雲端。",
    },
    # --- Disabled cloud account deletion (removes help@stably.ai & Orca account claims) ---
    "del_acct_label": {
        "en": "Cloud account (disabled)",
        "de": "Cloud-Konto (deaktiviert)",
        "es": "Cuenta en la nube (desactivada)",
        "fr": "Compte cloud (désactivé)",
        "ja": "クラウドアカウント（無効）",
        "ko": "클라우드 계정(비활성화됨)",
        "pt": "Conta em nuvem (desativada)",
        "ru": "Облачная учётная запись (отключено)",
        "tr": "Bulut hesabı (devre dışı)",
        "zh": "云端账户（已禁用）",
        "zh-Hant": "雲端帳戶（已停用）",
    },
    "del_acct_title": {
        "en": "Cloud account deletion unavailable",
        "de": "Löschen des Cloud-Kontos nicht verfügbar",
        "es": "Eliminación de cuenta en la nube no disponible",
        "fr": "Suppression du compte cloud indisponible",
        "ja": "クラウドアカウント削除は利用できません",
        "ko": "클라우드 계정 삭제를 사용할 수 없습니다",
        "pt": "Exclusão de conta em nuvem indisponível",
        "ru": "Удаление облачной учётной записи недоступно",
        "tr": "Bulut hesabı silme kullanılamıyor",
        "zh": "云端账户删除不可用",
        "zh-Hant": "雲端帳戶刪除無法使用",
    },
    "del_acct_toast": {
        "en": "Cloud account deletion is disabled",
        "de": "Das Löschen von Cloud-Konten ist deaktiviert",
        "es": "La eliminación de cuentas en la nube está desactivada",
        "fr": "La suppression des comptes cloud est désactivée",
        "ja": "クラウドアカウント削除は無効です",
        "ko": "클라우드 계정 삭제가 비활성화되어 있습니다",
        "pt": "A exclusão de conta em nuvem está desativada",
        "ru": "Удаление облачных учётных записей отключено",
        "tr": "Bulut hesabı silme devre dışı",
        "zh": "云端账户删除已禁用",
        "zh-Hant": "雲端帳戶刪除已停用",
    },
    "del_acct_desc": {
        "en": "Cloud account deletion is disabled in local Agent Loft.",
        "de": "Das Löschen von Cloud-Konten ist im lokalen Agent Loft deaktiviert.",
        "es": "La eliminación de cuentas en la nube está desactivada en Agent Loft local.",
        "fr": "La suppression de compte cloud est désactivée dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウドアカウント削除は無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 계정 삭제가 비활성화되어 있습니다.",
        "pt": "A exclusão de conta em nuvem está desativada no Agent Loft local.",
        "ru": "Удаление облачной учётной записи отключено в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut hesabı silme devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端账户删除功能。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端帳戶刪除功能。",
    },
    "del_acct_desc_email": {
        "en": "Cloud account deletion (<email>{{email}}</email>) is disabled in local Agent Loft.",
        "de": "Das Löschen des Cloud-Kontos (<email>{{email}}</email>) ist im lokalen Agent Loft deaktiviert.",
        "es": "La eliminación de la cuenta en la nube (<email>{{email}}</email>) está desactivada en Agent Loft local.",
        "fr": "La suppression du compte cloud (<email>{{email}}</email>) est désactivée dans Agent Loft en local.",
        "ja": "クラウドアカウント（<email>{{email}}</email>）の削除はローカル版 Agent Loft では無効です。",
        "ko": "클라우드 계정(<email>{{email}}</email>) 삭제는 로컬 Agent Loft에서 비활성화되어 있습니다.",
        "pt": "A exclusão da conta em nuvem (<email>{{email}}</email>) está desativada no Agent Loft local.",
        "ru": "Удаление облачной учётной записи (<email>{{email}}</email>) отключено в локальном Agent Loft.",
        "tr": "Bulut hesabı (<email>{{email}}</email>) silme işlemi yerel Agent Loft içinde devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端账户（<email>{{email}}</email>）删除功能。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端帳戶（<email>{{email}}</email>）刪除功能。",
    },
    "del_acct_support": {
        "en": "Cloud account support is disabled in local Agent Loft",
        "de": "Cloud-Kontosupport ist im lokalen Agent Loft deaktiviert",
        "es": "El soporte de cuentas en la nube está desactivado en Agent Loft local",
        "fr": "L’assistance de compte cloud est désactivée dans Agent Loft en local",
        "ja": "ローカル版 Agent Loft ではクラウドアカウントサポートは無効です",
        "ko": "로컬 Agent Loft에서는 클라우드 계정 지원이 비활성화되어 있습니다",
        "pt": "O suporte de conta em nuvem está desativado no Agent Loft local",
        "ru": "Поддержка облачных учётных записей отключена в локальном Agent Loft",
        "tr": "Yerel Agent Loft içinde bulut hesabı desteği devre dışıdır",
        "zh": "本地版 Agent Loft 已禁用云端账户支持",
        "zh-Hant": "本機版 Agent Loft 已停用雲端帳戶支援",
    },
    # --- Disabled cloud / account / relay / sharing / cloud-bots ---
    "cloud_disabled": {
        "en": "Cloud account features are disabled in local Agent Loft.",
        "de": "Cloud-Kontofunktionen sind im lokalen Agent Loft deaktiviert.",
        "es": "Las funciones de cuenta en la nube están desactivadas en Agent Loft local.",
        "fr": "Les fonctionnalités de compte cloud sont désactivées dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウドアカウント機能は無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 계정 기능이 비활성화되어 있습니다.",
        "pt": "Os recursos de conta em nuvem estão desativados no Agent Loft local.",
        "ru": "Функции облачной учётной записи отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut hesabı özellikleri devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端账户功能。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端帳戶功能。",
    },
    "cloud_disabled_label": {
        "en": "Cloud features (disabled)",
        "de": "Cloud-Funktionen (deaktiviert)",
        "es": "Funciones en la nube (desactivadas)",
        "fr": "Fonctions cloud (désactivées)",
        "ja": "クラウド機能（無効）",
        "ko": "클라우드 기능(비활성화됨)",
        "pt": "Recursos em nuvem (desativados)",
        "ru": "Облачные функции (отключено)",
        "tr": "Bulut özellikleri (devre dışı)",
        "zh": "云端功能（已禁用）",
        "zh-Hant": "雲端功能（已停用）",
    },
    "cloud_disabled_host": {
        "en": "Cloud account features are disabled on {{host}} in local Agent Loft.",
        "de": "Cloud-Kontofunktionen sind auf {{host}} im lokalen Agent Loft deaktiviert.",
        "es": "Las funciones de cuenta en la nube están desactivadas en {{host}} en Agent Loft local.",
        "fr": "Les fonctionnalités de compte cloud sont désactivées sur {{host}} dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{host}} のクラウドアカウント機能は無効です。",
        "ko": "로컬 Agent Loft에서는 {{host}}의 클라우드 계정 기능이 비활성화되어 있습니다.",
        "pt": "Os recursos de conta em nuvem estão desativados em {{host}} no Agent Loft local.",
        "ru": "Функции облачной учётной записи отключены на {{host}} в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{host}} üzerindeki bulut hesabı özellikleri devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{host}} 上的云端账户功能。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{host}} 上的雲端帳戶功能。",
    },
    "cloud_disabled_value0": {
        "en": "Cloud account sign-in ({{value0}}) and remote sharing are disabled in local Agent Loft.",
        "de": "Cloud-Kontoanmeldung ({{value0}}) und Remote-Freigabe sind im lokalen Agent Loft deaktiviert.",
        "es": "El inicio de sesión en la nube ({{value0}}) y el uso compartido remoto están desactivados en Agent Loft local.",
        "fr": "La connexion au compte cloud ({{value0}}) et le partage à distance sont désactivés dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウドログイン（{{value0}}）とリモート共有は無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 로그인({{value0}})과 원격 공유가 비활성화되어 있습니다.",
        "pt": "O login na conta em nuvem ({{value0}}) e o compartilhamento remoto estão desativados no Agent Loft local.",
        "ru": "Облачный вход ({{value0}}) и удалённый доступ отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut oturumu ({{value0}}) ve uzaktan paylaşım devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端登录（{{value0}}）和远程共享功能。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端登入（{{value0}}）與遠端分享功能。",
    },
    "cloud_relay_label": {
        "en": "Cloud relay (disabled)",
        "de": "Cloud-Relay (deaktiviert)",
        "es": "Retransmisión en la nube (desactivada)",
        "fr": "Relais cloud (désactivé)",
        "ja": "クラウド リレー（無効）",
        "ko": "클라우드 릴레이(비활성화됨)",
        "pt": "Relay em nuvem (desativado)",
        "ru": "Облачный ретранслятор (отключено)",
        "tr": "Bulut rölesi (devre dışı)",
        "zh": "云端中继（已禁用）",
        "zh-Hant": "雲端中繼（已停用）",
    },
    "cloud_relay_disabled": {
        "en": "Cloud relay is disabled in local Agent Loft.",
        "de": "Cloud-Relay ist im lokalen Agent Loft deaktiviert.",
        "es": "La retransmisión en la nube está desactivada en Agent Loft local.",
        "fr": "Le relais cloud est désactivé dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウド リレーは無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 릴레이가 비활성화되어 있습니다.",
        "pt": "O relay em nuvem está desativado no Agent Loft local.",
        "ru": "Облачный ретранслятор отключён в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut rölesi devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端中继。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端中繼。",
    },
    "cloud_sharing_disabled": {
        "en": "Cloud sharing is disabled in local Agent Loft.",
        "de": "Cloud-Freigabe ist im lokalen Agent Loft deaktiviert.",
        "es": "El uso compartido en la nube está desactivado en Agent Loft local.",
        "fr": "Le partage cloud est désactivé dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウド共有は無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 공유가 비활성화되어 있습니다.",
        "pt": "O compartilhamento em nuvem está desativado no Agent Loft local.",
        "ru": "Облачный обмен отключён в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut paylaşımı devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端分享功能。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端分享功能。",
    },
    "cloud_webhooks_disabled": {
        "en": "Cloud webhooks and event relays are disabled in local Agent Loft.",
        "de": "Cloud-Webhooks und Ereignis-Relays sind im lokalen Agent Loft deaktiviert.",
        "es": "Los webhooks y eventos en la nube están desactivados en Agent Loft local.",
        "fr": "Les webhooks et événements cloud sont désactivés dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウド Webhook とイベント中継は無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 웹훅과 이벤트 릴레이가 비활성화되어 있습니다.",
        "pt": "Webhooks e eventos em nuvem estão desativados no Agent Loft local.",
        "ru": "Облачные вебхуки и ретрансляция событий отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut webhook ve olay aktarımları devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端 Webhook 和事件中继。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端 Webhook 與事件中繼。",
    },
    "cloud_connectors_disabled": {
        "en": "Cloud connectors are disabled in local Agent Loft.",
        "de": "Cloud-Konnektoren sind im lokalen Agent Loft deaktiviert.",
        "es": "Los conectores en la nube están desactivados en Agent Loft local.",
        "fr": "Les connecteurs cloud sont désactivés dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウド コネクターは無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 커넥터가 비활성화되어 있습니다.",
        "pt": "Os conectores em nuvem estão desativados no Agent Loft local.",
        "ru": "Облачные коннекторы отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut bağlayıcıları devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端连接器。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端連接器。",
    },
    "cloud_events_source": {
        "en": "{{source}} cloud events are disabled in local Agent Loft.",
        "de": "Cloud-Ereignisse für {{source}} sind im lokalen Agent Loft deaktiviert.",
        "es": "Los eventos en la nube de {{source}} están desactivados en Agent Loft local.",
        "fr": "Les événements cloud {{source}} sont désactivés dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{source}} のクラウドイベントは無効です。",
        "ko": "로컬 Agent Loft에서는 {{source}} 클라우드 이벤트가 비활성화되어 있습니다.",
        "pt": "Eventos em nuvem de {{source}} estão desativados no Agent Loft local.",
        "ru": "Облачные события {{source}} отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{source}} bulut olayları devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{source}} 云端事件。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{source}} 雲端事件。",
    },
    "cloud_events_source_host": {
        "en": "{{source}} cloud events on {{host}} are disabled in local Agent Loft.",
        "de": "Cloud-Ereignisse für {{source}} auf {{host}} sind im lokalen Agent Loft deaktiviert.",
        "es": "Los eventos en la nube de {{source}} en {{host}} están desactivados en Agent Loft local.",
        "fr": "Les événements cloud {{source}} sur {{host}} sont désactivés dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{host}} の {{source}} クラウドイベントは無効です。",
        "ko": "로컬 Agent Loft에서는 {{host}}의 {{source}} 클라우드 이벤트가 비활성화되어 있습니다.",
        "pt": "Eventos em nuvem de {{source}} em {{host}} estão desativados no Agent Loft local.",
        "ru": "Облачные события {{source}} на {{host}} отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{host}} üzerindeki {{source}} bulut olayları devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{host}} 上的 {{source}} 云端事件。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{host}} 上的 {{source}} 雲端事件。",
    },
    "cloud_name_disabled": {
        "en": "Cloud features for {{name}} are disabled in local Agent Loft.",
        "de": "Cloud-Funktionen für {{name}} sind im lokalen Agent Loft deaktiviert.",
        "es": "Las funciones en la nube para {{name}} están desactivadas en Agent Loft local.",
        "fr": "Les fonctionnalités cloud pour {{name}} sont désactivées dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{name}} のクラウド機能は無効です。",
        "ko": "로컬 Agent Loft에서는 {{name}}의 클라우드 기능이 비활성화되어 있습니다.",
        "pt": "Recursos em nuvem para {{name}} estão desativados no Agent Loft local.",
        "ru": "Облачные функции для {{name}} отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{name}} için bulut özellikleri devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{name}} 的云端功能。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{name}} 的雲端功能。",
    },
    "cloud_server_disabled": {
        "en": "Cloud connector sync for {{server}} is disabled in local Agent Loft.",
        "de": "Die Cloud-Konnektor-Synchronisierung für {{server}} ist im lokalen Agent Loft deaktiviert.",
        "es": "La sincronización de conectores en la nube para {{server}} está desactivada en Agent Loft local.",
        "fr": "La synchronisation cloud pour {{server}} est désactivée dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{server}} のクラウド連携は無効です。",
        "ko": "로컬 Agent Loft에서는 {{server}}의 클라우드 커넥터 동기화가 비활성화되어 있습니다.",
        "pt": "A sincronização em nuvem para {{server}} está desativada no Agent Loft local.",
        "ru": "Облачная синхронизация для {{server}} отключена в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{server}} için bulut bağlayıcı eşitlemesi devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{server}} 的云端连接器同步。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{server}} 的雲端連接器同步。",
    },
    "cloud_server_name_disabled": {
        "en": "Cloud connector sync for {{name}} in {{server}} is disabled in local Agent Loft.",
        "de": "Die Cloud-Konnektor-Synchronisierung für {{name}} in {{server}} ist im lokalen Agent Loft deaktiviert.",
        "es": "La sincronización en la nube para {{name}} en {{server}} está desactivada en Agent Loft local.",
        "fr": "La synchronisation cloud pour {{name}} dans {{server}} est désactivée dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{server}} の {{name}} のクラウド連携は無効です。",
        "ko": "로컬 Agent Loft에서는 {{server}}의 {{name}} 클라우드 커넥터 동기화가 비활성화되어 있습니다.",
        "pt": "A sincronização em nuvem para {{name}} em {{server}} está desativada no Agent Loft local.",
        "ru": "Облачная синхронизация для {{name}} в {{server}} отключена в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{server}} üzerindeki {{name}} bulut eşitlemesi devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{server}} 中 {{name}} 的云端连接器同步。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{server}} 中 {{name}} 的雲端連接器同步。",
    },
    "cloud_host_service_disabled": {
        "en": "Cloud connector setup for {{service}} on {{host}} is disabled in local Agent Loft.",
        "de": "Die Cloud-Konnektor-Einrichtung für {{service}} auf {{host}} ist im lokalen Agent Loft deaktiviert.",
        "es": "La configuración en la nube de {{service}} en {{host}} está desactivada en Agent Loft local.",
        "fr": "La configuration cloud de {{service}} sur {{host}} est désactivée dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{host}} での {{service}} クラウド連携は無効です。",
        "ko": "로컬 Agent Loft에서는 {{host}}의 {{service}} 클라우드 커넥터 설정이 비활성화되어 있습니다.",
        "pt": "A configuração em nuvem de {{service}} em {{host}} está desativada no Agent Loft local.",
        "ru": "Облачная настройка {{service}} на {{host}} отключена в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{host}} üzerindeki {{service}} bulut kurulumu devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{host}} 上的 {{service}} 云端连接器配置。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{host}} 上的 {{service}} 雲端連接器設定。",
    },
    "cloud_host_code_disabled": {
        "en": "Cloud sign-in for {{host}} (code {{code}}) is disabled in local Agent Loft.",
        "de": "Die Cloud-Anmeldung für {{host}} (Code {{code}}) ist im lokalen Agent Loft deaktiviert.",
        "es": "El inicio de sesión en la nube para {{host}} (código {{code}}) está desactivado en Agent Loft local.",
        "fr": "La connexion cloud pour {{host}} (code {{code}}) est désactivée dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{host}} のクラウドサインイン（コード {{code}}）は無効です。",
        "ko": "로컬 Agent Loft에서는 {{host}}의 클라우드 로그인(코드 {{code}})이 비활성화되어 있습니다.",
        "pt": "O login em nuvem para {{host}} (código {{code}}) está desativado no Agent Loft local.",
        "ru": "Облачный вход для {{host}} (код {{code}}) отключён в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{host}} için bulut oturumu (kod {{code}}) devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{host}} 的云端登录（验证码 {{code}}）。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{host}} 的雲端登入（驗證碼 {{code}}）。",
    },
    "cloud_host_time_disabled": {
        "en": "Cloud Slack approval for {{host}} (valid until {{time}}) is disabled in local Agent Loft.",
        "de": "Cloud-Slack-Freigabe für {{host}} (gültig bis {{time}}) ist im lokalen Agent Loft deaktiviert.",
        "es": "La aprobación en la nube de Slack para {{host}} (hasta {{time}}) está desactivada en Agent Loft local.",
        "fr": "L’approbation cloud Slack pour {{host}} (jusqu’à {{time}}) est désactivée dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{host}} のクラウド Slack 承認（期限 {{time}}）は無効です。",
        "ko": "로컬 Agent Loft에서는 {{host}}의 클라우드 Slack 승인({{time}}까지)이 비활성화되어 있습니다.",
        "pt": "A aprovação em nuvem do Slack para {{host}} (até {{time}}) está desativada no Agent Loft local.",
        "ru": "Облачное подтверждение Slack для {{host}} (до {{time}}) отключено в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{host}} için bulut Slack onayı ({{time}} saatine kadar) devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{host}} 的云端 Slack 审批（有效期至 {{time}}）。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{host}} 的雲端 Slack 核准（有效期至 {{time}}）。",
    },
    "cloud_account_slack_disabled": {
        "en": "Cloud Slack workspace tokens for {{account}} are disabled in local Agent Loft.",
        "de": "Cloud-Slack-Workspace-Tokens für {{account}} sind im lokalen Agent Loft deaktiviert.",
        "es": "Los tokens en la nube de Slack para {{account}} están desactivados en Agent Loft local.",
        "fr": "Les jetons cloud Slack pour {{account}} sont désactivés dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft では {{account}} のクラウド Slack トークンは無効です。",
        "ko": "로컬 Agent Loft에서는 {{account}}의 클라우드 Slack 토큰이 비활성화되어 있습니다.",
        "pt": "Tokens em nuvem do Slack para {{account}} estão desativados no Agent Loft local.",
        "ru": "Облачные токены Slack для {{account}} отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde {{account}} için bulut Slack belirteçleri devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用 {{account}} 的云端 Slack 令牌托管。",
        "zh-Hant": "本機版 Agent Loft 已停用 {{account}} 的雲端 Slack 權杖託管。",
    },
    "cloud_bot_discord_ask": {
        "en": "Cloud Discord bot mentions (<code>@bot</code> / <code>@bot {{handle}}</code>) are disabled in local Agent Loft.",
        "de": "Cloud-Discord-Bot-Erwähnungen (<code>@bot</code> / <code>@bot {{handle}}</code>) sind im lokalen Agent Loft deaktiviert.",
        "es": "Las menciones del bot de Discord en la nube (<code>@bot</code> / <code>@bot {{handle}}</code>) están desactivadas en Agent Loft local.",
        "fr": "Les mentions du bot Discord cloud (<code>@bot</code> / <code>@bot {{handle}}</code>) sont désactivées dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウド Discord ボットのメンション（<code>@bot</code> / <code>@bot {{handle}}</code>）は無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 Discord 봇 멘션(<code>@bot</code> / <code>@bot {{handle}}</code>)이 비활성화되어 있습니다.",
        "pt": "Menções ao bot do Discord em nuvem (<code>@bot</code> / <code>@bot {{handle}}</code>) estão desativadas no Agent Loft local.",
        "ru": "Облачные упоминания бота Discord (<code>@bot</code> / <code>@bot {{handle}}</code>) отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut Discord bot bahsetmeleri (<code>@bot</code> / <code>@bot {{handle}}</code>) devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端 Discord 机器人提及（<code>@bot</code> / <code>@bot {{handle}}</code>）。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端 Discord 機器人提及（<code>@bot</code> / <code>@bot {{handle}}</code>）。",
    },
    "cloud_bot_linear_ask": {
        "en": "Cloud Linear bot mentions (<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>) are disabled in local Agent Loft.",
        "de": "Cloud-Linear-Bot-Erwähnungen (<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>) sind im lokalen Agent Loft deaktiviert.",
        "es": "Las menciones del bot de Linear en la nube (<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>) están desactivadas en Agent Loft local.",
        "fr": "Les mentions du bot Linear cloud (<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>) sont désactivées dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではクラウド Linear ボットのメンション（<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>）は無効です。",
        "ko": "로컬 Agent Loft에서는 클라우드 Linear 봇 멘션(<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>)이 비활성화되어 있습니다.",
        "pt": "Menções ao bot do Linear em nuvem (<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>) estão desativadas no Agent Loft local.",
        "ru": "Облачные упоминания бота Linear (<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>) отключены в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde bulut Linear bot bahsetmeleri (<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>) devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用云端 Linear 机器人提及（<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>）。",
        "zh-Hant": "本機版 Agent Loft 已停用雲端 Linear 機器人提及（<code>@bot {{handle}}</code> / <code>bot:{{handle}}</code>）。",
    },
    "cloud_team_placeholder": {
        "en": "Cloud account sharing is disabled",
        "de": "Cloud-Kontofreigabe ist deaktiviert",
        "es": "El uso compartido por cuenta en la nube está desactivado",
        "fr": "Le partage par compte cloud est désactivé",
        "ja": "クラウドアカウント共有は無効です",
        "ko": "클라우드 계정 공유가 비활성화됨",
        "pt": "Compartilhamento por conta em nuvem desativado",
        "ru": "Совместный доступ через облачную учётную запись отключён",
        "tr": "Bulut hesabı paylaşımı devre dışı",
        "zh": "云端账户共享已禁用",
        "zh-Hant": "雲端帳戶分享已停用",
    },
    "cloud_github_app_disabled": {
        "en": "GitHub App · Cloud features disabled",
        "de": "GitHub App · Cloud-Funktionen deaktiviert",
        "es": "GitHub App · Funciones en la nube desactivadas",
        "fr": "GitHub App · Fonctions cloud désactivées",
        "ja": "GitHub App · クラウド機能は無効です",
        "ko": "GitHub App · 클라우드 기능 비활성화됨",
        "pt": "GitHub App · Recursos em nuvem desativados",
        "ru": "GitHub App · Облачные функции отключены",
        "tr": "GitHub App · Bulut özellikleri devre dışı",
        "zh": "GitHub App · 云端功能已禁用",
        "zh-Hant": "GitHub App · 雲端功能已停用",
    },
    # --- Disabled mobile pairing & cloud relay ---
    "paired_relay_body": {
        "en": "{{deviceName}} connected via cloud relay.",
        "de": "{{deviceName}} hat sich über das Cloud-Relay verbunden.",
        "es": "{{deviceName}} se conectó a través de la retransmisión en la nube.",
        "fr": "{{deviceName}} s’est connecté via le relais cloud.",
        "ja": "{{deviceName}} がクラウド リレー経由で接続しました。",
        "ko": "{{deviceName}}이(가) 클라우드 릴레이를 통해 연결되었습니다.",
        "pt": "{{deviceName}} conectou-se via relay em nuvem.",
        "ru": "Устройство {{deviceName}} подключилось через облачный ретранслятор.",
        "tr": "{{deviceName}}, bulut rölesi üzerinden bağlandı.",
        "zh": "{{deviceName}} 已通过云端中继连接。",
        "zh-Hant": "{{deviceName}} 已透過雲端中繼連線。",
    },
    "mobile_pairing_disabled_label": {
        "en": "Mobile pairing (disabled)",
        "de": "Mobilkopplung (deaktiviert)",
        "es": "Vinculación móvil (desactivada)",
        "fr": "Appairage mobile (désactivé)",
        "ja": "モバイルペアリング（無効）",
        "ko": "모바일 페어링(비활성화됨)",
        "pt": "Pareamento móvel (desativado)",
        "ru": "Сопряжение с мобильным устройством (отключено)",
        "tr": "Mobil eşleştirme (devre dışı)",
        "zh": "移动端配对（已禁用）",
        "zh-Hant": "行動端配對（已停用）",
    },
    "mobile_pairing_disabled": {
        "en": "Mobile pairing is disabled in local Agent Loft.",
        "de": "Die Mobilkopplung ist im lokalen Agent Loft deaktiviert.",
        "es": "La vinculación móvil está desactivada en Agent Loft local.",
        "fr": "L’appairage mobile est désactivé dans Agent Loft en local.",
        "ja": "ローカル版 Agent Loft ではモバイルペアリングは無効です。",
        "ko": "로컬 Agent Loft에서는 모바일 페어링이 비활성화되어 있습니다.",
        "pt": "O pareamento móvel está desativado no Agent Loft local.",
        "ru": "Сопряжение с мобильным устройством отключено в локальном Agent Loft.",
        "tr": "Yerel Agent Loft içinde mobil eşleştirme devre dışıdır.",
        "zh": "本地版 Agent Loft 已禁用移动端配对功能。",
        "zh-Hant": "本機版 Agent Loft 已停用行動端配對功能。",
    },
}

KEY_TEMPLATE = {
    # Active local Lark privacy notes (2)
    "bots.lark.manual.storageNote": "lark_storage_note",
    "bots.lark.manual.updateStorageNote": "lark_update_storage_note",
    # Disabled cloud account deletion (14 — removes help@stably.ai & Orca account claims)
    "settings.deleteAccount.groupTitle": "del_acct_label",
    "settings.deleteAccount.title": "del_acct_title",
    "settings.deleteAccount.dialogTitle": "del_acct_title",
    "settings.deleteAccount.toast.title": "del_acct_toast",
    "settings.deleteAccount.description": "del_acct_desc",
    "settings.deleteAccount.dialogDescription": "del_acct_desc_email",
    "settings.deleteAccount.dialogDescriptionNoEmail": "del_acct_desc",
    "settings.deleteAccount.blocker.emailSupport": "del_acct_support",
    "settings.deleteAccount.error.afterFreezeDetail": "cloud_disabled",
    "settings.deleteAccount.error.afterFreezeToast": "cloud_disabled",
    "settings.deleteAccount.error.alreadyFrozenDetail": "cloud_disabled",
    "settings.deleteAccount.error.previewDetail": "cloud_disabled",
    "settings.deleteAccount.error.startDetail": "cloud_disabled",
    "settings.deleteAccount.error.unknownOutcomeDetail": "cloud_disabled",
    # Disabled cloud relay & signout notices (mobile-only pairing/UI keys intentionally skipped)
    "auto.components.UnexpectedSignoutCard.4b7d2e8f1a": "cloud_relay_disabled",
    "auto.components.UnexpectedSignoutCard.5a1c8d3e6f": "cloud_disabled",
    "auto.components.UnexpectedSignoutCard.6e3f1a9c5b": "cloud_relay_label",
    "auto.components.UnexpectedSignoutCard.7b4d9e1f2a": "cloud_disabled_value0",
    # Disabled cloud accounts, profiles, dev-tools, artifacts, skill sharing
    "auto.components.artifacts.ArtifactPublishButton.accountTitle": "del_acct_label",
    "auto.components.artifacts.ArtifactsPage.shareSignInCopy": "cloud_sharing_disabled",
    "auto.components.artifacts.ArtifactsPage.unconfiguredCopy": "cloud_disabled",
    "auto.components.orca.profiles.signout.confirm.description": "cloud_disabled",
    "auto.components.orca.profiles.signout.confirm.title": "cloud_disabled",
    "auto.components.settings.DevToolsPane.orcaCloud": "cloud_disabled_label",
    "auto.components.settings.DevToolsPane.orcaCloudDescription": "cloud_disabled",
    "auto.components.settings.DevToolsPane.orcaCloudNotConfigured": "cloud_disabled",
    "auto.components.settings.artifacts.signInDescription": "cloud_sharing_disabled",
    "auto.components.settings.orcaAccount.account": "del_acct_label",
    "auto.components.settings.orcaAccount.description": "cloud_disabled",
    "auto.components.settings.orcaAccount.relayDescription": "cloud_relay_disabled",
    "auto.components.settings.orcaAccount.relayTitle": "cloud_relay_label",
    "auto.components.settings.orcaAccount.searchDescription": "cloud_disabled",
    "auto.components.settings.orcaAccount.signedOut": "cloud_disabled",
    "auto.components.settings.orcaAccount.title": "del_acct_label",
    "auto.components.settings.shareSkills.signInDescription": "cloud_sharing_disabled",
    "auto.components.skills.SkillShareDialog.reconnect": "cloud_sharing_disabled",
    "auto.components.skills.SkillShareDialog.unconfigured": "cloud_sharing_disabled",
    "auto.components.skills.SkillShareReviewContent.c15d90c10b": "cloud_sharing_disabled",
    "auto.components.skills.install.reconnectBeforeInstalling": "cloud_disabled",
    "auto.components.skills.install.reconnectBeforeVersionChange": "cloud_disabled",
    "auto.components.skills.install.reconnectForVersionHistory": "cloud_disabled",
    "auto.store.slices.orca.profiles.8b8fa73174": "cloud_disabled",
    "auto.store.slices.orca.profiles.a37b5e6d37": "cloud_disabled",
    "components.settings.orcaAccount.server.sectionDescription": "cloud_disabled_host",
    "components.settings.orcaAccount.server.unread": "cloud_disabled_host",
    "components.settings.orcaAccount.server.wslNotConnected": "cloud_disabled_host",
    "orcaProfiles.auth.errors.differentAccount": "cloud_disabled",
    "orcaProfiles.session.errors.decryptFailed": "cloud_disabled",
    "orcaProfiles.session.errors.readFailed": "cloud_disabled",
    "orcaProfiles.session.errors.savedByDesktopApp": "cloud_disabled",
    "orcaProfiles.session.errors.savedByHeadlessServer": "cloud_disabled",
    "settings.bots.group.noAccount": "del_acct_label",
    "settings.linkedAccounts.unreachable": "cloud_disabled",
    "settings.project.members.connectGitHubRepoSoon": "cloud_github_app_disabled",
    # Disabled cloud automations / webhooks / bots / cloud connectors
    "automations.botTarget.resultsToThreadUnsupported": "cloud_webhooks_disabled",
    "automations.webhooksOff": "cloud_webhooks_disabled",
    "automations.webhooksOffScheduled": "cloud_webhooks_disabled",
    "bots.accessRequest.notOwner": "cloud_disabled",
    "bots.cloudSignIn.discord": "cloud_connectors_disabled",
    "bots.cloudSignIn.eventsChat": "cloud_events_source",
    "bots.cloudSignIn.eventsHostChat": "cloud_events_source_host",
    "bots.cloudSignIn.github": "cloud_connectors_disabled",
    "bots.cloudSignIn.linear": "cloud_connectors_disabled",
    "bots.cloudSignIn.slack": "cloud_connectors_disabled",
    "bots.cloudSignIn.toldBot": "cloud_disabled",
    "bots.cloudSignIn.webhooksChat": "cloud_webhooks_disabled",
    "bots.cloudSignIn.webhooksHostChat": "cloud_disabled_host",
    "bots.cloudSignIn.webhooksNotReaching": "cloud_name_disabled",
    "bots.discord.account.description": "cloud_connectors_disabled",
    "bots.discord.account.descriptionOnHost": "cloud_disabled_host",
    "bots.discord.account.disconnectNote": "cloud_server_disabled",
    "bots.discord.connection.removeLastNote": "cloud_server_name_disabled",
    "bots.discord.errors.notAllowed": "cloud_connectors_disabled",
    "bots.discord.errors.signedOut": "cloud_connectors_disabled",
    "bots.discord.errors.unreachable": "cloud_connectors_disabled",
    "bots.discord.errors.wrongAccount": "cloud_connectors_disabled",
    "bots.discord.howToAsk": "cloud_bot_discord_ask",
    "bots.github.account.linked": "cloud_connectors_disabled",
    "bots.github.account.linkedOnHost": "cloud_disabled_host",
    "bots.github.errors.alreadyLinked": "cloud_connectors_disabled",
    "bots.github.errors.signedOut": "cloud_connectors_disabled",
    "bots.github.errors.unreachable": "cloud_connectors_disabled",
    "bots.github.errors.wrongAccount": "cloud_connectors_disabled",
    "bots.host.errors.signedOut": "cloud_host_service_disabled",
    "bots.host.notice.linksBelongElsewhere": "cloud_name_disabled",
    "bots.host.notice.unreachable": "cloud_disabled_host",
    "bots.host.signIn.unconfigured": "cloud_disabled_host",
    "bots.host.signIn.waitingFirstSystemBrowser": "cloud_host_code_disabled",
    "bots.linear.account.linkHelp": "cloud_connectors_disabled",
    "bots.linear.errors.alreadyLinked": "cloud_connectors_disabled",
    "bots.linear.errors.signedOut": "cloud_connectors_disabled",
    "bots.linear.errors.unreachable": "cloud_connectors_disabled",
    "bots.linear.errors.wrongAccount": "cloud_connectors_disabled",
    "bots.linear.howToAsk": "cloud_bot_linear_ask",
    "bots.settingsView.orcaAccount": "del_acct_label",
    "bots.share.error.avatarRefused": "cloud_sharing_disabled",
    "bots.share.error.unavailable": "cloud_sharing_disabled",
    "bots.share.error.unreachable": "cloud_sharing_disabled",
    "bots.slack.approve.note": "cloud_disabled_host",
    "bots.slack.approve.noteUntil": "cloud_host_time_disabled",
    "bots.slack.errors.signedOut": "cloud_connectors_disabled",
    "bots.slack.errors.unknownBot": "cloud_connectors_disabled",
    "bots.slack.errors.unreachable": "cloud_connectors_disabled",
    "bots.slack.errors.wrongAccount": "cloud_connectors_disabled",
    "bots.slack.reconnect.kept": "cloud_connectors_disabled",
    "bots.slack.token.kept": "cloud_connectors_disabled",
    "bots.slack.workspaces.description": "cloud_connectors_disabled",
    "bots.slack.workspaces.descriptionFor": "cloud_account_slack_disabled",
    "bots.teamShare.addPlaceholderOrca": "cloud_team_placeholder",
    "bots.telegram.setup.signedOutError": "cloud_connectors_disabled",
    # Disabled mobile pairing & cloud relay keys retained in en-runtime-required.json / notifications
    "auto.components.mobile.DesktopPairingNotificationToast.pairedRelayBody": "paired_relay_body",
    "auto.components.settings.AppearancePane.61d842eca0": "mobile_pairing_disabled",
    "auto.components.settings.AppearancePane.d2b4ddbea0": "mobile_pairing_disabled_label",
    "auto.components.settings.MobilePairingConnectionOptions.anywhereTitle": "cloud_relay_label",
    "auto.components.settings.MobilePairingConnectionOptions.relayUnavailable": "cloud_relay_disabled",
    "auto.components.settings.MobileSettingsPane.49089c92b3": "mobile_pairing_disabled_label",
    "auto.components.settings.MobileSettingsPane.682293cadf": "mobile_pairing_disabled",
    "auto.components.settings.MobileSettingsPane.d4f2b65f30": "mobile_pairing_disabled",
    "auto.components.settings.MobileSettingsPane.installIntro": "mobile_pairing_disabled",
    "auto.components.settings.appearance.search.1b404ee6ad": "mobile_pairing_disabled_label",
    "auto.components.settings.appearance.search.682293cadf": "mobile_pairing_disabled",
    "auto.components.sidebar.SidebarNav.1b5c41caee": "mobile_pairing_disabled_label",
    "components.settings.mobile.remote.relayDescription": "cloud_disabled_host",
    "components.settings.mobile.remote.relayNotEntitled": "cloud_disabled_host",
    "components.settings.mobile.remote.relayOnlyNote": "cloud_disabled_host",
    "menu.showMobileButton": "mobile_pairing_disabled_label",
    "settings.mobile.teamDisabledRelay": "cloud_relay_disabled",
}

# Renderer-bundled user-visible copy & plugin schema files in src/shared/ (strictly excludes
# main/cli-only files, wire/transcript markers `[Orca: ...]`, legacy regexes, exact-match
# lookup tables, font names, data paths, and `orca-i18n-instance.ts`).
SHARED_RENDERER_COPY_FILES = [
    "shared/agent-accounts/claude/claude-sign-in-link.ts",
    "shared/agent-accounts/host-account-sign-in-types.ts",
    "shared/agent-launch/startup/automation-extra-agent-args.ts",
    "shared/agent-launch/startup/host-account-launch-env.ts",
    "shared/agent-launch/startup/setup-agent-sequencing.ts",
    "shared/agent-session/conversation-context/agent-session-continuation.ts",
    "shared/agent-session/failures/agent-session-failure-copy.ts",
    "shared/agent-session/failures/agent-session-write-notice-copy.ts",
    "shared/agent-session/identity/orca-session-address.ts",
    "shared/agent-session/lifecycle/stopping/agent-session-restart-continuation.ts",
    "shared/agent-status/presentation/migration-unsupported-agent-entry.ts",
    "shared/ai-vault/scanning/ai-vault-scan-issue-copy.ts",
    "shared/automations/automation-runtime-capabilities.ts",
    "shared/automations/history/automation-run-failure-copy.ts",
    "shared/automations/ownership/automation-list-response.ts",
    "shared/automations/ownership/automation-owner-conflict.ts",
    "shared/bot-tool-paste.ts",
    "shared/bots/bot-access-link-copy.ts",
    "shared/bots/bot-failure-copy.ts",
    "shared/bots/bot-template-catalog/coding.ts",
    "shared/execution-host/execution-host-registry.ts",
    "shared/feature-education/explore/agents-orchestration-steps.ts",
    "shared/feature-education/explore/feature-wall-setup-steps.ts",
    "shared/feature-education/explore/feature-wall-tiles.ts",
    "shared/feature-education/explore/feature-wall-workflows.ts",
    "shared/feature-education/explore/workbench-steps.ts",
    "shared/file-access/files-runtime-capabilities.ts",
    "shared/file-write/file-bytes-write.ts",
    "shared/git/paths/git-stage-worktree-scope.ts",
    "shared/jira/jira-detail-capabilities.ts",
    "shared/native-chat/transcript/agent-session-handoff-context.ts",
    "shared/plugins/capabilities/plugin-capabilities.ts",
    "shared/plugins/catalog/plugin-catalog-release.ts",
    "shared/plugins/contributions/plugin-content-pack-contributions.ts",
    "shared/plugins/contributions/plugin-contribution-points.ts",
    "shared/plugins/contributions/plugin-contribution-summary.ts",
    "shared/plugins/contributions/plugin-custom-editor-contribution.ts",
    "shared/plugins/contributions/plugin-font-contribution.ts",
    "shared/plugins/contributions/plugin-hook-contribution.ts",
    "shared/plugins/contributions/plugin-mcp-server-contribution.ts",
    "shared/plugins/contributions/plugin-panel-contribution.ts",
    "shared/plugins/images/plugin-image-fields.ts",
    "shared/plugins/installation/plugin-file-validation.ts",
    "shared/plugins/installation/plugin-install-source-info.ts",
    "shared/plugins/manifest/plugin-manifest-v2-rules.ts",
    "shared/plugins/manifest/plugin-manifest.ts",
    "shared/plugins/workers/plugin-host-api-agent-history.ts",
    "shared/plugins/workers/plugin-host-api-automation-methods.ts",
    "shared/plugins/workers/plugin-host-api-editor-typography.ts",
    "shared/plugins/workers/plugin-host-api-major.ts",
    "shared/plugins/workers/plugin-host-api-project-visibility.ts",
    "shared/plugins/workers/plugin-host-api-status-bar.ts",
    "shared/plugins/workers/plugin-host-api-workspace-create.ts",
    "shared/plugins/workers/plugin-host-api-workspace-methods.ts",
    "shared/plugins/workers/plugin-host-api.ts",
    "shared/project/host-setup/project-host-setup-target.ts",
    "shared/remote-runtime/host-status/runtime-host-status-owner.ts",
    "shared/remote-runtime/pairing/remote-server-pairing-failure-copy.ts",
    "shared/remote-runtime/protocol/worktree-runtime-capabilities.ts",
    "shared/remote-runtime/remote-runtime-connect-bound.ts",
    "shared/remote-runtime/wsl-hosts/wsl-distro-stopped-hold.ts",
    "shared/remote-runtime/wsl-hosts/wsl-host-failure-copy.ts",
    "shared/skills/capabilities/skill-install-capability.ts",
    "shared/skills/deletion/skill-deletion-eligibility.ts",
    "shared/source-control/ai/recipes/source-control-ai-action-variables.ts",
    "shared/source-control/runtime/source-control-runtime-capabilities.ts",
    "shared/speech/dictation/host-dictation-error-messages.ts",
    "shared/text-generation/output/agent-output-failure-copy.ts",
    "shared/text-generation/text-generation-failure-copy.ts",
    "shared/workspace-view/workspace-view-options.ts",
]

# Files with exact-match upstream lookup strings handled line-by-line in 60-brand-cleanup.patch,
# plus mobile/phone-pairing UI paths skipped because mobile is being removed separately.
SKIP_RENDERER_SOURCE_BRAND = {
    "renderer/src/lib/cli/cli-user-facing-detail.ts",
    "renderer/src/components/editor/git-graph/git-graph-commit-action-copy.ts",
    "renderer/src/web/preload-api/host-capabilities/web-mobile-api.ts",
}
SKIP_RENDERER_SOURCE_PREFIXES = (
    "renderer/src/components/mobile/",
    "renderer/src/components/settings/mobile/",
)
# Active local settings/toast paths inside skipped mobile directories that DO ship in desktop bundles.
INCLUDE_RENDERER_SOURCE_PATHS = {
    "renderer/src/components/mobile/pairing/DesktopPairingNotificationToast.tsx",
}
INCLUDE_RENDERER_SOURCE_PREFIXES = (
    "renderer/src/components/settings/mobile/emulator/",
)

LOOKUP_PREFIX_RE = re.compile(
    r"(?:[{,]\s*(?:test|match|exact|raw|source)\s*:|(?:===|!==)\s*|\.(?:startsWith|endsWith|includes)\(\s*)$"
)


def replace_brand(value, locale="en"):
    if locale == "de":
        return DE_COPY_RE.sub(
            lambda m: (f"{NAME}s" if m[1] == "Orcas" else NAME) if m[1] else m[0],
            value,
        )
    if locale != "en":
        return LOCALE_COPY_RE.sub(lambda m: NAME if m[1] else m[0], value)
    return COPY_RE.sub(lambda m: NAME if m[1] else m[0], value)


def override_for_key(key, locale="en"):
    if locale == "zh" and key in ZH_COMPAT_OVERRIDES:
        return ZH_COMPAT_OVERRIDES[key]
    template_id = KEY_TEMPLATE.get(key)
    if template_id is not None:
        table = LOCALIZED_TEMPLATES[template_id]
        return table.get(locale, table["en"])
    return None


def branded(value, key="", english=None, locale="en"):
    if isinstance(value, dict):
        source = english if isinstance(english, dict) else {}
        return {
            k: branded(v, f"{key}.{k}" if key else k, source.get(k), locale=locale)
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [branded(item, key, locale=locale) for item in value]
    if not isinstance(value, str):
        return value
    override = override_for_key(key, locale=locale)
    if override is not None:
        return override
    # Keep the local icon search terms when catalog values take precedence over defaults.
    if locale == "en" and key == "auto.components.settings.appearance.search.468448bba4":
        return "paper"
    if locale == "en" and key == "auto.components.settings.appearance.search.f586abfa35":
        return "copper"
    # Disabled share dialogs have empty defaults. Never restore an upstream URL from a catalog.
    if key in ("auto.components.skills.SkillInstallReviewContent.66cff7a804",
               "bots.share.receive.linkPlaceholder"):
        return "…"
    if key in THEME_LOOK_KEYS:
        return value.replace("Orca", THEME_BRAND)
    if key == "auto.components.stats.share.card.utils.19f4b4dc75":
        return value.replace("github.com/stablyai/orca", REPO_SLUG)
    if key == "auto.components.settings.appearance.search.1f2880a9d5" and value == "orca":
        return "agent loft"
    if "Orca" not in value and "ORCA" not in value:
        return value
    if UPSTREAM_RE.match(key):
        return value
    # Keep the translation untouched when the English source names only excluded cloud products.
    if (
        locale != "en"
        and isinstance(english, str)
        and ("Orca" in english or "ORCA" in english)
        and branded(english, key, locale="en") == english
    ):
        return value
    return replace_brand(value, locale=locale)


def edit(path, changes):
    """Apply exact anchors, failing loudly if a new upstream needs attention."""
    path = SRC / path
    original = text = path.read_text(encoding="utf-8")
    for old, new in changes:
        if new in text and old in new:
            continue
        if old in text:
            text = text.replace(old, new)
        elif new not in text:
            raise ValueError(f"Missing branding anchor in {path}: {old!r}")
    if text != original:
        path.write_text(text, encoding="utf-8")


def _encode_js_string(value, quote):
    if quote == '"':
        return json.dumps(value, ensure_ascii=False)
    if quote == "'":
        escaped = (
            value.replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\n", "\\n")
            .replace("\r", "\\r")
        )
        return f"'{escaped}'"
    escaped = value.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")
    return f"`{escaped}`"


def _sync_keyed_fallbacks(text):
    """Align inline English defaults for KEY_TEMPLATE keys with en.json."""
    # Match t('key', 'fallback') / translate('key', "fallback") (including multi-line calls).
    call_re = re.compile(
        r"""(\b(?:t|translate|translateSearchKeyword)\s*\(\s*)(['"])([A-Za-z0-9_.-]+)\2(\s*,\s*)(['"])((?:[^\\]|\\.)*?)\5""",
        re.S,
    )

    def repl_call(m):
        key = m.group(3)
        override = override_for_key(key, "en")
        if override is None:
            return m.group(0)
        quote = m.group(5)
        return f"{m.group(1)}{m.group(2)}{key}{m.group(2)}{m.group(4)}{_encode_js_string(override, quote)}"

    text = call_re.sub(repl_call, text)

    # Match <Trans ... i18nKey="key" ... defaults="fallback" ... /> (either prop order).
    trans_re = re.compile(r"<Trans\b[^>]*?>", re.S)
    key_attr_re = re.compile(r"""i18nKey=(['"])([A-Za-z0-9_.-]+)\1""")
    def_attr_re = re.compile(r"""(defaults=)(['"])((?:[^\\]|\\.)*?)\2""", re.S)

    def repl_trans(m):
        tag = m.group(0)
        km = key_attr_re.search(tag)
        if not km:
            return tag
        override = override_for_key(km.group(2), "en")
        if override is None:
            return tag
        return def_attr_re.sub(
            lambda dm: f"{dm.group(1)}{_encode_js_string(override, dm.group(2))}",
            tag,
            count=1,
        )

    return trans_re.sub(repl_trans, text)


def _brand_ts_string_literals(text):
    """Replace local-feature 'Orca' prose inside TS/TSX string/template literals only."""
    if "Orca" not in text and "ORCA" not in text:
        return text
    out = []
    i = 0
    n = len(text)
    prev_non_ws = ""

    def can_start_regex(ch):
        return ch in ("", "(", "[", "{", ",", ";", ":", "=", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">", "\n")

    while i < n:
        ch = text[i]
        # Line comment
        if ch == "/" and i + 1 < n and text[i + 1] == "/":
            end = text.find("\n", i)
            if end == -1:
                end = n
            out.append(text[i:end])
            i = end
            continue
        # Block comment
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            end = text.find("*/", i + 2)
            end = n if end == -1 else end + 2
            out.append(text[i:end])
            i = end
            continue
        # Regex literal (skip untouched)
        if ch == "/" and can_start_regex(prev_non_ws):
            j = i + 1
            in_class = False
            valid = False
            while j < n:
                c = text[j]
                if c == "\\":
                    j += 2
                    continue
                if c == "\n":
                    break
                if c == "[":
                    in_class = True
                elif c == "]":
                    in_class = False
                elif c == "/" and not in_class:
                    j += 1
                    while j < n and text[j].isalpha():
                        j += 1
                    valid = True
                    break
                j += 1
            if valid:
                out.append(text[i:j])
                prev_non_ws = "/"
                i = j
                continue
        # Single or double quoted string literal
        if ch in ("'", '"'):
            j = i + 1
            while j < n:
                c = text[j]
                if c == "\\":
                    j += 2
                    continue
                if c == ch or c == "\n":
                    j += 1
                    break
                j += 1
            lit = text[i:j]
            if lit.endswith(ch) and ("Orca" in lit or "ORCA" in lit):
                prefix = text[max(0, i - 80): i]
                if not LOOKUP_PREFIX_RE.search(prefix):
                    inner = lit[1:-1]
                    branded_inner = replace_brand(inner, locale="en")
                    lit = ch + branded_inner + ch
            out.append(lit)
            prev_non_ws = ch
            i = j
            continue
        # Template literal: only brand static text chunks, never `${...}` expressions
        if ch == "`":
            prefix = text[max(0, i - 80): i]
            allow_brand = not LOOKUP_PREFIX_RE.search(prefix)
            out.append("`")
            i += 1
            seg_start = i
            while i < n:
                c = text[i]
                if c == "\\":
                    i += 2
                    continue
                if c == "`":
                    seg = text[seg_start:i]
                    if allow_brand and ("Orca" in seg or "ORCA" in seg):
                        seg = replace_brand(seg, locale="en")
                    out.append(seg)
                    out.append("`")
                    i += 1
                    break
                if c == "$" and i + 1 < n and text[i + 1] == "{":
                    seg = text[seg_start:i]
                    if allow_brand and ("Orca" in seg or "ORCA" in seg):
                        seg = replace_brand(seg, locale="en")
                    out.append(seg)
                    out.append("${")
                    i += 2
                    depth = 1
                    expr_start = i
                    while i < n and depth > 0:
                        ec = text[i]
                        if ec in ("'", '"', "`"):
                            q = ec
                            i += 1
                            while i < n:
                                if text[i] == "\\":
                                    i += 2
                                    continue
                                if text[i] == q:
                                    i += 1
                                    break
                                i += 1
                            continue
                        if ec == "{":
                            depth += 1
                        elif ec == "}":
                            depth -= 1
                            if depth == 0:
                                out.append(text[expr_start:i])
                                out.append("}")
                                i += 1
                                break
                        i += 1
                    seg_start = i
                    continue
                i += 1
            prev_non_ws = "`"
            continue
        out.append(ch)
        if not ch.isspace():
            prev_non_ws = ch
        i += 1
    return "".join(out)


def renderer_sources():
    """Brand renderer UI fallbacks/literals and allowlisted renderer-bundled shared copy."""
    targets = []
    for path in sorted((SRC / "renderer/src").rglob("*")):
        if not path.is_file() or path.suffix not in (".ts", ".tsx"):
            continue
        name = path.name
        if any(tag in name for tag in (".test.", ".spec.", ".fixture.", ".test-fixture.", ".test-support.")):
            continue
        rel = path.relative_to(SRC).as_posix()
        if rel in SKIP_RENDERER_SOURCE_BRAND:
            continue
        if (
            rel.startswith(SKIP_RENDERER_SOURCE_PREFIXES)
            and rel not in INCLUDE_RENDERER_SOURCE_PATHS
            and not rel.startswith(INCLUDE_RENDERER_SOURCE_PREFIXES)
        ):
            continue
        targets.append((path, True))
    for rel in SHARED_RENDERER_COPY_FILES:
        path = SRC / rel
        if path.is_file():
            targets.append((path, False))

    for path, sync_keys in targets:
        original = text = path.read_text(encoding="utf-8")
        if sync_keys:
            text = _sync_keyed_fallbacks(text)
        text = _brand_ts_string_literals(text)
        # Keep shared main/renderer key fallback identical to main/orca-profiles/cloud-auth/profile-cloud-callback-page.ts
        # so verify-localization-catalog.mjs stays clean without editing out-of-scope main-process non-locale code.
        if path.name == "NativeChatSignInOffer.tsx":
            text = text.replace(
                "t('bots.cloudSignIn.signedIn', 'Signed in to Agent Loft')",
                "t('bots.cloudSignIn.signedIn', 'Signed in to Orca')",
            )
        if text != original:
            path.write_text(text, encoding="utf-8")

    # Neutralize shared cloud-account copy and escaped-backtick plugin schema prose.
    edit("shared/bots/bot-access-link-copy.ts", [(
        "This request is for another Orca account. Sign in as the bot’s owner to review it.",
        LOCALIZED_TEMPLATES["cloud_disabled"]["en"],
    )])
    edit("shared/plugins/contributions/plugin-panel-contribution.ts", [(
        "inline SVG path data that Orca draws in the theme color",
        f"inline SVG path data that {NAME} draws in the theme color",
    )])
    edit("shared/plugins/manifest/plugin-manifest.ts", [(
        "because older Orca requires it; if you keep it for older Orca",
        f"because older {NAME} requires it; if you keep it for older {NAME}",
    )])


def assets():
    """Install Studio Loft Logo Option A static assets before electron-vite compiles."""
    if not ASSETS.is_dir():
        return
    for src_path in sorted(ASSETS.rglob("*")):
        if not src_path.is_file() or src_path.name == "generate_assets.py":
            continue
        rel = src_path.relative_to(ASSETS)
        dest = CORE / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_path, dest)


def catalogs():
    folder = SRC / "renderer/src/i18n"
    en_path = folder / "locales/en.json"
    english = json.loads(en_path.read_text(encoding="utf-8"))

    # Process non-English locales and runtime catalog BEFORE mutating en.json so `english`
    # remains the pristine upstream reference during the entire pass.
    targets = [
        (folder / "en-runtime-required.json", "en"),
        *[
            (path, path.stem)
            for path in sorted((folder / "locales").glob("*.json"))
            if path != en_path
        ],
        (en_path, "en"),
    ]
    for path, locale in targets:
        data = json.loads(path.read_text(encoding="utf-8"))
        result = branded(data, english=english if locale != "en" else None, locale=locale)
        # The local language picker no longer has the online catalog link.
        result.get("languages", {}).pop("browseOnlineLabel", None)
        if data != result:
            path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Keep shared bot-template English copy aligned in mobile/src/i18n/locales/en.json
    # so bot-template-text.test.ts matches src/shared/bots/bot-template-catalog/coding.ts.
    mobile_en = CORE / "mobile/src/i18n/locales/en.json"
    if mobile_en.is_file():
        mob_data = json.loads(mobile_en.read_text(encoding="utf-8"))
        mob_templates = mob_data.get("bots", {}).get("templates")
        if isinstance(mob_templates, dict):
            changed = False
            for tid, node in list(mob_templates.items()):
                if isinstance(node, dict) and tid != "category":
                    updated = branded(node, key=f"bots.templates.{tid}", locale="en")
                    if updated != node:
                        mob_templates[tid] = updated
                        changed = True
            if changed:
                mobile_en.write_text(
                    json.dumps(mob_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
                )

    # Most English text comes from inline defaults. Apply the same rule to
    # static copy before i18next interpolates user titles, paths and messages.
    definitions = f"""const loftDisplayName = new RegExp({json.dumps(COPY)}, 'g')
const loftExternalName = new RegExp({json.dumps(UPSTREAM)})
"""
    call = """const defaults = withEnglishPluralDefault(fallback, translateOptions)
      const copy = defaults.defaultValue
      if (typeof copy === 'string' && (copy.includes('Orca') || copy.includes('ORCA')) && !loftExternalName.test(key)) {
        defaults.defaultValue = copy.replace(loftDisplayName, (text, product) =>
          product ? 'Agent Loft' : text
        )
      }
      const value = i18n.t(key, defaults)"""
    anchor = "const value = i18n.t(key, withEnglishPluralDefault(fallback, translateOptions))"
    edit("shared/i18n/orca-i18n-instance.ts", [
        ("export type OrcaI18n = {", definitions + "\nexport type OrcaI18n = {"),
        (anchor, call),
    ])


def desktop():
    # Exact UI literals only. Keep executable names, protocol handlers, command examples,
    # auth identifiers, helper app paths, and exact-match lookup keys (cli-user-facing-detail.ts,
    # git-graph-commit-action-copy.ts) untouched.
    labels = {
        "main/window/createMainWindow.ts": ["'Orca'"],
        "main/window/window-title-status.ts": ["'Orca'", "{{title}} — Orca"],
        "main/window/ownership/secondary-full-window-opener.ts": ["'Orca'", "{{title}} — Orca"],
        "main/window/main-window/main-window-close-lifecycle.ts": [
            "'Orca'", "Orca is still running in the system tray"
        ],
        "main/window/desktop-integration/app-icon.ts": [
            "Orca app icon image could not be loaded",
            "Orca app icon could not be persisted",
            "Orca app icon could not be cleared",
        ],
        "main/window/clipboard/generated-note-image-admission.ts": [
            "Notes image is not a PNG Orca can save."
        ],
        "main/menu/register-app-menu.ts": [
            "Explore Orca", "Getting Started with Orca", "About Orca", "Hide Orca"
        ],
        "main/menu/app-menu-quit-item.ts": ["so Orca reattaches"],
        "main/tray/system-tray-menu.ts": ["Open Orca"],
        "main/tray/system-tray.ts": ["'Orca'", "Orca DEV", "Orca - activity waiting"],
        "main/ipc/notifications/notification-options.ts": [
            "Orca notifications are on", "test notification from Orca."
        ],
        "main/ipc/notifications/notification-permission-probe.ts": [
            "Orca notifications are on"
        ],
        "main/ipc/runtime-environments/pairing/runtime-environment-pairing-verification.ts": [
            "Orca reached ${endpoint}", "Cannot reach Orca at ${endpoint}."
        ],
        "main/runtime/push/mobile-push-delivery-policy.ts": ["title: 'Orca'", "Open Orca to view."],
        "main/runtime/push/push-dispatcher.ts": ["title: 'Orca'"],
        "main/runtime/push/push-badge-delivery.ts": ["title: 'Orca'"],
        "main/orca-profiles/cloud-auth/profile-cloud-callback-page.ts": ["pageStart('Orca')"],
        "main/codex/app-server/codex-app-server-session.ts": ["title: 'Orca'"],
        "main/codex/app-server/codex-app-server-handshake.ts": ["title: 'Orca'"],
        "main/codex/hooks/installation/codex-hook-wsl-runtime.ts": [
            "Orca installs these hooks once it runs.",
            "before Orca could write it. Orca writes it once the distro runs.",
        ],
        "main/text-generation/models/codex-model-list-discovery.ts": ["title: 'Orca'"],
        "main/telegram/telegram-reply-drain.ts": ["?? 'Orca'"],
        "main/telegram/telegram-bridge.ts": ["?? 'Orca'"],
        "main/lark/lark-host-service.ts": ["?? 'Orca'"],
        "main/lark/lark-prompt-delivery.ts": [" in Orca", "'Answered in Orca'"],
        "main/external-conversations/slack-mirror-cloud.ts": ["|| 'Orca'"],
        "main/external-conversations/local-connector-replies.ts": ["outcomeSentence(outcome, 'Orca'"],
        "main/browser/identity/mode/browser-identity-mode-store.ts": [
            "Browser identity data was written by a newer Orca; update Orca,"
        ],
        "main/claude/structured/permissions/claude-structured-inbound-control.ts": [
            "Orca could not decode this permission request."
        ],
        "main/github/project-view/project-view-table.ts": [
            "Orca renders table, board, and roadmap views."
        ],
        "main/gitlab/merge-requests/merge-request-list.ts": [
            "Orca couldn't identify this repository's GitLab project"
        ],
        "main/managed-server/lifecycle/orcad-managed-tunnel-manager.ts": [
            "'Orca on this host'", "`Orca on ${environment.name}`"
        ],
        "main/managed-server/lifecycle/orcad-managed-tunnel-resume.ts": [
            "`Orca on ${current.environment.name}`"
        ],
        "main/managed-server/lifecycle/orcad-managed-tunnel-identity.ts": [
            "this host’s Orca server no longer accepts",
            "This host’s Orca server published an invalid pairing.",
        ],
        "main/managed-server/lifecycle/orcad-managed-tunnel-serving.ts": [
            "The tunnel to this host’s Orca server"
        ],
        "main/wsl/orcad/wsl-orcad-connect-pairing.ts": [
            "Orca couldn't confirm the server in ${distro}"
        ],
        "main/wsl/orcad/wsl-orcad-connection.ts": ["`Orca server in WSL: ${label}`"],
        "main/wsl/orcad/wsl-orcad-incumbent.ts": [
            "`Orca server in WSL: ${target.label} (update check)`"
        ],
        "main/wsl/orcad/wsl-orcad-pairing-identity.ts": [
            "The Orca server in WSL published an invalid pairing offer."
        ],
        "main/zcode/hook-service.ts": ["Orca hooks are missing from this file"],
        "renderer/src/app-shell/appearance/document-theme.ts": ["keep Orca's colors"],
        "renderer/src/components/automations/hosts/automation-capability-probe.ts": [
            "Update Orca on the destination host",
            "Update Orca on this host to run automations in Chat.",
        ],
        "renderer/src/components/bots/slack/BotSlackPostAs.tsx": [
            "When you reply to a Slack thread from Orca,"
        ],
        "renderer/src/components/github/github-image-upload.ts": [
            "This Orca server cannot upload images yet."
        ],
        "renderer/src/components/native-chat/media/text/native-chat-text-attachment-error.ts": [
            "Update Orca on that host, then retry."
        ],
        "renderer/src/components/native-chat/media/text/native-chat-text-attachment-read.ts": [
            "Update Orca on that host, then retry."
        ],
        "renderer/src/components/native-chat/mcp/native-chat-mcp-server-text.ts": ["return 'Orca'"],
        "renderer/src/components/plugins/view/plugin-view-chrome-capture.ts": [
            "Orca's status bar is hidden;",
            "Orca's window has no area to capture.",
        ],
        "renderer/src/components/plugins/view/plugin-view-editor-capture.ts": [
            "so Orca did not reload it for the shot.",
            "The editor stopped responding to Orca.",
        ],
        "renderer/src/components/plugins/view/plugin-view-host-actions.ts": [
            "Orca cannot open that agent's Home.",
            "Orca cannot open that folder's path.",
        ],
        "renderer/src/components/plugins/view/plugin-view-replay.ts": [
            "Orca did not draw the scenario preview in time."
        ],
        "renderer/src/components/plugins/view/plugin-view-request-handler.ts": [
            "Orca shows plugin panels and editors",
            "and Orca could not open its folder as a folder workspace.",
        ],
        "renderer/src/components/plugins/view/plugin-view-shown.ts": [
            "Orca is not showing a workspace"
        ],
        "renderer/src/components/settings/browser/use/BrowserUseExamples.tsx": [
            "Using Orca CLI,",
            "with the Orca CLI",
            "With Orca CLI,",
        ],
        "renderer/src/components/settings/mobile/emulator/MobileEmulatorExamples.tsx": [
            "Using Orca CLI,",
            "With Orca CLI,",
        ],
        "renderer/src/components/sidebar/project-admission/host-selection/AddRepoHostSelector.tsx": [
            "Add remote host SSH host Orca server"
        ],
        "renderer/src/components/terminal-pane/provider-notices/codex-backfill/codex-backfill-error-detector.ts": [
            "Keep Orca open for a few minutes, then retry this pane. Orca attempts background recovery"
        ],
        "renderer/src/components/terminal-pane/pty-connection/output-restore/hidden-output-restore-limits.ts": [
            "[Orca skipped hidden terminal output",
            "[Orca could not restore this terminal's history",
        ],
        "renderer/src/hooks/skills/freshness/useSkillFreshness.ts": [
            "Could not inspect Orca skills."
        ],
        "renderer/src/lib/agent-session/messaging/agent-send-disabled-reason-label.ts": [
            "Update Orca on this host to send to this agent"
        ],
        "renderer/src/lib/agent-session/messaging/notes-send-agent-targets.ts": [
            "Update Orca on this host to send to this agent"
        ],
        "renderer/src/lib/agent-session/messaging/running-agent-targets.ts": [
            "Update Orca on this host to send to this agent"
        ],
        "renderer/src/lib/browser/documents/workspace-file-browser-open-target.ts": [
            "so Orca cannot tell which copy to open."
        ],
        "renderer/src/lib/pane-manager/terminal-output/pane-terminal-output-queue-registry.ts": [
            "[Orca skipped hidden terminal output",
            "[Orca skipped a burst of terminal output",
        ],
        "renderer/src/lib/remote-pairing/remote-pairing-copy.ts": ["endpoint ?? 'Orca'"],
        "renderer/src/lib/source-control/ai/source-control-generation-plan.ts": [
            "This checks Orca’s planner only."
        ],
        "renderer/src/runtime/ephemeral-vm/ephemeral-vm-workspace-target.ts": [
            "The recipe-created Orca server does not support project setup."
        ],
        "renderer/src/runtime/files/grants/runtime-terminal-artifact-grant.ts": [
            "Update Orca on this host to keep editing files outside its workspaces."
        ],
        "renderer/src/runtime/files/grants/runtime-terminal-artifact-write.ts": [
            "Orca can't recreate it there."
        ],
        "renderer/src/runtime/files/mutations/runtime-file-mutation-client.ts": [
            "File is too large to save to a remote Orca server ("
        ],
        "renderer/src/runtime/files/reads/runtime-file-default-app-open.ts": [
            "Downloading this file requires a newer Orca server."
        ],
        "renderer/src/runtime/files/reads/runtime-file-range-client.ts": [
            "Large CSV previews require a newer Orca server."
        ],
        "renderer/src/runtime/files/reads/runtime-paged-file-read.ts": [
            "this Orca server can send."
        ],
        "renderer/src/runtime/hosted-terminals/streams/transport/remote-runtime-terminal-multiplexer-base.ts": [
            "Remote Orca runtime closed the connection."
        ],
        "renderer/src/runtime/hosts/ssh/runtime-ssh-target-management.ts": [
            "Update this Orca server to manage its SSH hosts from here."
        ],
        "renderer/src/runtime/native-chat/requests/structured-agent-session-call.ts": [
            "Rewinding requires a newer Orca server."
        ],
        "renderer/src/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client.ts": [
            "Update Orca on that host.",
            "Update Orca on this host to reorder",
            "Update Orca on this host to configure",
            "Update Orca on this host to sign",
        ],
        "renderer/src/runtime/provider-accounts/sign-in/runtime-host-account-sign-in-client.ts": [
            "This server runs an older Orca that cannot re-authenticate accounts from here. Update Orca on that server,",
            "This server runs an older Orca that cannot add accounts from here. Update Orca on that server,",
        ],
        "renderer/src/runtime/provider-accounts/usage/runtime-usage-credentials-client.ts": [
            "This host needs a newer Orca to save usage keys."
        ],
        "renderer/src/runtime/skills/bundled/runtime-bundled-skills-client.ts": [
            "Update Orca on the server to install renamed Orca skills."
        ],
        "renderer/src/store/project-groups/project-group-mutations.ts": [
            "Project remained in Orca after removeProject completed."
        ],
        "renderer/src/store/projects/project-host-routing.ts": [
            "The selected Orca server does not support project host setup yet. Update Orca on the server and try again.",
            "Update Orca on this host to link folder projects.",
            "The selected Orca server does not support explicit workspace run hosts yet. Update Orca on the server and try again.",
        ],
        "renderer/src/store/slices/agent-inventory/runtime-agent-detection-request.ts": [
            "Update Orca on this server to list this workspace's agents."
        ],
        "renderer/src/store/slices/worktrees/create/create-worktree.ts": [
            "Update Orca on the workspace host to reuse a branch"
        ],
        "renderer/src/store/terminals/quick-commands/terminal-quick-command-hosts.ts": [
            "Remote Orca returned invalid quick commands."
        ],
        "renderer/src/web/main.tsx": ["'Orca Server'"],
        "renderer/src/web/pairing/WebConnect.tsx": ["'Orca Server'"],
        "renderer/src/web/pairing/web-runtime-environment.ts": ["'Orca Server'"],
        "renderer/src/web/preload-api/app/web-app-api.ts": ["name: 'Orca'"],
        "renderer/src/web/preload-api/agents/web-agent-accounts-api.ts": [
            "on the computer running Orca."
        ],
        "renderer/src/web/preload-api/agents/web-agent-session-attachment-upload.ts": [
            "The paired Orca server changed while the request was in progress."
        ],
        "renderer/src/web/preload-api/browser/web-browser-api.ts": [
            "Browser extensions run only in the Orca desktop app."
        ],
        "renderer/src/web/preload-api/clipboard/web-clipboard-api.ts": [
            "Notes image is not a PNG Orca can save."
        ],
        "renderer/src/web/preload-api/host-capabilities/web-host-capability-api.ts": [
            "Computer-use permissions are managed on the Orca server.",
            "Updating Orca skills requires the desktop app.",
        ],
        "renderer/src/web/preload-api/runtime/web-runtime-environments-api.ts": [
            "Invalid Orca pairing code."
        ],
        "renderer/src/web/preload-api/workspaces/web-workspace-cleanup-api.ts": [
            "The paired Orca server is disconnected."
        ],
        "renderer/src/web/runtime/client/web-runtime-calls.ts": [
            "The paired Orca server changed while the request was in progress."
        ],
        "renderer/src/web/runtime/client/web-runtime-connection-transport.ts": [
            "Remote Orca runtime connection closed.",
            "Remote Orca runtime connection interrupted.",
        ],
        "renderer/src/web/runtime/client/web-runtime-connection-waiters.ts": [
            "Remote Orca runtime connection closed.",
            "Timed out while connecting to the remote Orca runtime.",
            "Could not connect to the remote Orca runtime.",
        ],
        "renderer/src/web/runtime/client/web-runtime-dedicated-subscription.ts": [
            "Remote Orca runtime is not connected."
        ],
        "renderer/src/web/runtime/client/web-runtime-request-registry.ts": [
            "Remote Orca runtime is not connected."
        ],
        "renderer/src/web/runtime/client/web-runtime-session.ts": [
            "Unknown Orca runtime environment: ",
            "The paired Orca server changed while the request was in progress.",
        ],
    }
    for path, literals in labels.items():
        edit(path, [(s, s.replace("Orca", NAME)) for s in literals])
    for path in (SRC / "renderer").glob("*.html"):
        if path.name != "index.html":
            edit(path, [("<title>Orca ", f"<title>{NAME} ")])
    for path in [
        "main/notifications/macos-notification-bundle-id.ts",
        "main/macos-permissions/macos-tcc-prompt-watch.ts",
    ]:
        edit(path, [("com.stablyai.orca", APP_ID)])


def icons():
    # assets() replaces resources/logo.svg and app-icons/* with Logo Option A; remove
    # upstream monochrome-logo CSS inversion so the full-color Studio Loft tile renders cleanly.
    edit("renderer/src/components/settings/page/orca-logo-settings-icon.tsx", [
        ("object-contain invert dark:invert-0", "object-contain"),
    ])


def main():
    assets()
    catalogs()
    desktop()
    renderer_sources()
    icons()


if __name__ == "__main__":
    main()
