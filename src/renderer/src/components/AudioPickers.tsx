import type { Settings } from '@shared/ipc'
import { IS_WIN } from '../lib/platform'
import { updateSetting } from '../lib/store'
import type { useAudioDevices } from '../hooks/useAudio'
import { Icon } from './icons'
import { Field, Select, Toggle } from './ui'

type Devices = ReturnType<typeof useAudioDevices>

export function SystemSourcePicker({ settings, dev, disabled }: { settings: Settings; dev: Devices; disabled?: boolean }) {
  const value = settings['audio.systemSource'] === 'native' ? 'native' : (settings['audio.systemDeviceId'] ?? '')
  return (
    <Field
      label="System audio (interviewer's voice)"
      hint={settings['audio.systemSource'] === 'native' ? (IS_WIN ? 'Captures what Zoom, Teams or your browser play on this PC, including through headphones. No extra software needed.' : 'Captures what Zoom, Teams or your browser play, including through wired or Bluetooth headphones. Needs macOS "System Audio Recording Only" permission.') : 'Virtual device: set a Multi-Output Device (headphones + BlackHole) as your Mac output.'}
    >
      <Select
        disabled={disabled}
        value={value}
        onChange={async (e) => {
          if (e.target.value === 'native') await updateSetting('audio.systemSource', 'native')
          else {
            await updateSetting('audio.systemDeviceId', e.target.value || null)
            await updateSetting('audio.systemSource', 'device')
          }
        }}
      >
        <option value="native">Mac System Audio (Recommended)</option>
        {dev.blackHoles.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label} (virtual device)</option>)}
        {dev.inputs.map((d) => <option key={d.deviceId} value={d.deviceId}>Input device: {d.label || 'Unnamed device'}</option>)}
      </Select>
    </Field>
  )
}

export function MicPicker({ settings, dev, disabled }: { settings: Settings; dev: Devices; disabled?: boolean }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] font-medium text-muted"><Icon name="mic" size={15} />Microphone (your voice)</span>
        <Toggle checked={settings['audio.micEnabled']} onChange={(v) => updateSetting('audio.micEnabled', v)} disabled={disabled} />
      </div>
      <Select disabled={disabled || !settings['audio.micEnabled']} value={settings['audio.micDeviceId'] ?? ''} onChange={(e) => updateSetting('audio.micDeviceId', e.target.value || null)}>
        <option value="">System default microphone</option>
        {dev.inputs.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Unnamed device'}</option>)}
      </Select>
      <p className="text-xs text-muted">Kept on its own channel so your words are labelled "Candidate". Optional for live interviews.</p>
    </div>
  )
}
