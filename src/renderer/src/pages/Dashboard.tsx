import { useEffect, useState } from 'react'
import type { AppInfo, SecretsStatus } from '@shared/ipc'
import { invoke } from '../api'
import { Button, Card, Notice, Page } from '../components/ui'
import type { PageId } from '../App'

export default function Dashboard({ go }: { go: (p: PageId) => void }) {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [secrets, setSecrets] = useState<SecretsStatus | null>(null)
  useEffect(() => {
    void invoke('app:getInfo').then(setInfo)
    void invoke('secrets:status').then(setSecrets)
  }, [])
  const missing = secrets ? (['deepgram', 'anthropic'] as const).filter((p) => !secrets.configured[p]) : []
  return (
    <Page title="Dashboard" subtitle="Interview preparation and authorised live assistance.">
      {missing.length > 0 && (
        <Notice tone="warn">
          Missing API key{missing.length > 1 ? 's' : ''}: {missing.join(', ')}.{' '}
          <button className="underline" onClick={() => go('settings')}>Add in Settings</button>
        </Notice>
      )}
      <Card title="Build status">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
          <li>Phase 1 foundation: secure shell, encrypted key storage, local database.</li>
          <li>Phase 2 audio capture: test it on the Live Interview page.</li>
          <li>Transcription, AI answers and the knowledge base come in later phases.</li>
        </ul>
        <div className="mt-4">
          <Button onClick={() => go('live')}>Open audio test</Button>
        </div>
      </Card>
      {info && (
        <Card title="Environment">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
            <dt className="text-slate-400">OS</dt><dd>{info.osVersion} ({info.arch})</dd>
            <dt className="text-slate-400">Electron / Chromium</dt><dd>{info.electron} / {info.chrome}</dd>
            <dt className="text-slate-400">Node</dt><dd>{info.node}</dd>
            <dt className="text-slate-400">Local data</dt><dd className="break-all">{info.dbPath}</dd>
          </dl>
        </Card>
      )}
    </Page>
  )
}
