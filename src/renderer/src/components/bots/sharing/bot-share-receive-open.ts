export type BotShareReceiveRequest = { shareId: string | null; key: number }

export function openBotShareLink(_shareId: string | null): void {}
export function closeBotShareLink(): void {}
export function useBotShareReceiveRequest(): BotShareReceiveRequest | null {
  return null
}
