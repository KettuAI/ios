import { CameraView, useCameraPermissions } from 'expo-camera'
import { useEffect } from 'react'
import { StyleSheet } from 'react-native'

/** `none` where the app cannot read a code with the camera at all. */
export type Camera = 'asking' | 'on' | 'denied' | 'none'
/** Asks for the camera as soon as the page that needs it opens. */
export function useCamera(): Camera {
  const [permission, ask] = useCameraPermissions()
  const asks = permission && !permission.granted && permission.canAskAgain
  useEffect(() => {
    if (asks) void ask()
  }, [asks, ask])
  if (permission?.granted) return 'on'
  return permission && !permission.canAskAgain ? 'denied' : 'asking'
}

export const Scanner = ({ onCode }: { onCode: (text: string) => void }) => (
  <CameraView
    style={StyleSheet.absoluteFill}
    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
    onBarcodeScanned={({ data }) => onCode(data)}
  />
)
