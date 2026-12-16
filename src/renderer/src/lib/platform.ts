/** Platform checks for wording and window chrome. The renderer is sandboxed, so use the UA. */
export const IS_WIN = /Windows/i.test(navigator.userAgent)
export const IS_MAC = /Macintosh|Mac OS X/i.test(navigator.userAgent)
export const OS_NAME = IS_WIN ? 'Windows' : IS_MAC ? 'macOS' : 'your system'
