/**
 * System audio capture via getDisplayMedia.
 *
 * When the renderer calls navigator.mediaDevices.getDisplayMedia(), we answer with
 * our own window (request.frame) as the video source, which is discarded, plus
 * 'loopback' audio. Using our own window avoids needing the full macOS Screen
 * Recording permission just to obtain a throwaway video track. On macOS 14.2+
 * Chromium implements loopback with the CoreAudio process-tap API, which captures
 * the system output mix before it reaches the output device, so headphones do not
 * matter. That requires the system-audio recording permission
 * (NSAudioCaptureUsageDescription).
 *
 * If capturing our own frame is not possible, we fall back to the primary screen,
 * which does require Screen Recording permission.
 */
import { desktopCapturer, type Session } from 'electron'

export function installDisplayMediaHandler(ses: Session, isTrustedUrl: (url: string) => boolean): void {
  ses.setDisplayMediaRequestHandler(
    (request, callback) => {
      const frame = request.frame
      const url = frame?.url ?? ''
      if (!frame || !isTrustedUrl(url) || frame.parent !== null) {
        callback(null)
        return
      }
      const audio = request.audioRequested ? ('loopback' as const) : undefined
      try {
        callback({ video: frame, audio })
        return
      } catch (err) {
        console.warn('[display-media] own-window video source failed, trying screen source', err)
      }
      desktopCapturer
        .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
        .then((sources) => {
          const screen = sources[0]
          if (!screen) {
            console.warn('[display-media] no screen sources (Screen Recording permission not granted?)')
            callback(null)
          } else callback({ video: screen, audio })
        })
        .catch((err) => {
          console.error('[display-media] getSources failed', err)
          callback(null)
        })
    },
    { useSystemPicker: false }
  )
}
