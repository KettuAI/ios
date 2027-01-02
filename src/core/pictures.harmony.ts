import type { UserContent } from '@shared/thread'

export interface Picked {
  uri: string
  base64: string
}
export type Source = 'photos' | 'camera'
/** Waits for the module that opens HarmonyOS's own picker. */
export const pickPictures = async (_: Source): Promise<Picked[] | null> => []
export const upload = async (..._: [string, Picked, number]): Promise<UserContent> => {
  throw new Error('No pictures yet')
}
