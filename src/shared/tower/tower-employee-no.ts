export function formatTowerEmployeeNo(n: number): string {
  return `AL-${String(Math.trunc(n)).padStart(4, '0')}`
}
