import { useEffect, useState } from 'react'
import type { SecretProvider, SecretsStatus } from '@shared/ipc'
import { errorMessage, invoke } from '../api'
import { Button, Card, Notice, Page } from '../components/ui'

const LABELS: Record<SecretProvider, string> = { deepgram: 'Deepgram API key', anthropic: 'Anthropic API key' }

function KeyRow({ provider, status, onChange }: { provider: SecretProvider; status: SecretsStatus; onChange: (s: SecretsStatus) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const configured = status.configured[provider]
  async function save() {
    setError(null)
    try {
      onChange(await invoke('secrets:set', { provider, value }))
      setValue('')
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">{LABELS[provider]}</label>
        <span className={`text-xs ${configured ? 'text-emerald-400' : 'text-slate-500'}`}>
          {configured ? 'Saved (encrypted)' : 'Not set'}
        </span>
      </div>
      <div className="flex gap-2">
        <input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={configured ? 'Enter a new key to replace' : 'Paste key'}
          className="flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm"
        />
        <Button onClick={save} disabled={value.trim().length < 8}>Save</Button>
        {configured && (
          <Button variant="secondary" onClick={async () => onChange(await invoke('secrets:clear', { provider }))}>
            Remove
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-rose-400">{error}</p>}
    </div>
  )
}

export default function Settings() {
  const [status, setStatus] = useState<SecretsStatus | null>(null)
  useEffect(() => {
    void invoke('secrets:status').then(setStatus)
  }, [])
  // Runtime check that the renderer is isolated from Node.
  const g = globalThis as Record<string, unknown>
  const isolated = typeof g['require'] === 'undefined' && typeof g['process'] === 'undefined'

  return (
    <Page title="Settings">
      <Card title="API keys">
        {!status ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : (
          <div className="space-y-5">
            {!status.encryptionAvailable && (
              <Notice tone="error">Secure storage is unavailable, so keys cannot be saved.</Notice>
            )}
            <p className="text-sm text-slate-400">
              Keys are encrypted with macOS Keychain-backed storage and only used by the app's background process.
              They are never shown again or sent to this window.
            </p>
            <KeyRow provider="deepgram" status={status} onChange={setStatus} />
            <KeyRow provider="anthropic" status={status} onChange={setStatus} />
          </div>
        )}
      </Card>
      <Card title="Privacy">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
          <li>Raw audio is never saved. Only the explicit 5-second test recording on the Live Interview page writes audio, to a folder you pick.</li>
          <li>Profiles, transcripts and history are stored locally in SQLite.</li>
          <li>Live assistance requires participant consent and employer permission.</li>
        </ul>
      </Card>
      <Card title="Security self-check">
        <Notice tone={isolated ? 'ok' : 'error'}>
          {isolated ? 'Renderer is isolated: no Node.js require or process available.' : 'Renderer can reach Node.js APIs. This is a security bug.'}
        </Notice>
      </Card>
    </Page>
  )
}
