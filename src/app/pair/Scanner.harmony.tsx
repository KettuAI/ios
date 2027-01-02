export type Camera = 'asking' | 'on' | 'denied' | 'none'
/** Waits for the module that reads codes with HarmonyOS's own scanner. */
export const useCamera = (): Camera => 'none'
export const Scanner = (_: { onCode: (text: string) => void }) => null
