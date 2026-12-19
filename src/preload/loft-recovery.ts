// Closed shadow DOM keeps the controls out of page scripts and renderer reset styles.
export function showRecovery(send: (action: 'retry' | 'exit') => void): void {
  const host = document.createElement('aside')
  host.style.cssText =
    'position:fixed;inset:auto 0 0;z-index:2147483647;pointer-events:auto;-webkit-app-region:no-drag'
  const shadow = host.attachShadow({ mode: 'closed' })
  const banner = document.createElement('div')
  banner.style.cssText =
    'display:flex;align-items:center;justify-content:center;gap:12px;padding:8px 12px;background:#713600;color:white;font:14px/1.5 system-ui'
  const warning = document.createElement('span')
  warning.setAttribute('role', 'alert')
  warning.textContent =
    '临时会话，原数据保留，本次改动不会合并。缺失密钥需先恢复原备份。重试迁移会退出并重新启动。'
  banner.append(warning)
  for (const action of ['retry', 'exit'] as const) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = action === 'retry' ? '重试迁移' : '退出'
    button.style.cssText =
      'flex:none;padding:6px 14px;border:1px solid white;border-radius:6px;background:white;color:#542700;font:600 14px system-ui;cursor:pointer;-webkit-app-region:no-drag'
    button.onfocus = () => {
      button.style.outline = '3px solid #76dcff'
      button.style.outlineOffset = '2px'
    }
    button.onblur = () => {
      button.style.outline = ''
    }
    button.onclick = (event) => {
      if (event.isTrusted) {
        send(action)
      }
    }
    banner.append(button)
  }
  shadow.append(banner)
  document.body.append(host)
  document.body.setAttribute('data-loft-recovery', '')
}
