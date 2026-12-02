/** Money in whole pounds, for example "£12,500" or "-£300". Shared by the simulation and the HUD. */
export function formatPounds(value: number): string {
  const amount = `£${Math.abs(value).toLocaleString('en-GB')}`;
  return value < 0 ? `-${amount}` : amount;
}
