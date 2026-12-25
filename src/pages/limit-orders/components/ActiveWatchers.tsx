import React, { useState } from 'react'

import { Button } from '../../../components/ui/Button'
import { LoadingState } from '../../../components/ui/LogoLoader'
import { EmptyState, Section } from '../../../components/ui/Section'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import type { Watcher } from '../../../data/mockData'

import { WatcherList } from './WatcherList'

type Props = {
  watchers: Watcher[]
  onChange: React.Dispatch<React.SetStateAction<Watcher[]>>
}

export function ActiveWatchers({ watchers, onChange }: Props) {
  const { loading } = useTaoRoute()
  const [cancelled, setCancelled] = useState<Watcher | null>(null)
  const paused = watchers.filter((watcher) => watcher.status === 'paused').length

  const togglePause = (id: string) =>
    onChange((current) =>
      current.map((watcher) =>
        watcher.id === id ? { ...watcher, status: watcher.status === 'paused' ? 'watching' : 'paused' } : watcher
      )
    )

  const cancel = (watcher: Watcher) => {
    onChange((current) => current.filter(({ id }) => id !== watcher.id))
    setCancelled(watcher)
  }

  const undo = () => {
    if (!cancelled) return
    onChange((current) => (current.some(({ id }) => id === cancelled.id) ? current : [...current, cancelled]))
    setCancelled(null)
  }

  return (
    <Section
      title="Active watchers"
      aside={
        <div className="flex min-h-8 items-center gap-3" aria-live="polite">
          {cancelled ? (
            <>
              {cancelled.label} cancelled
              <Button size="sm" onClick={undo}>
                Undo
              </Button>
            </>
          ) : watchers.length > 0 ? (
            `${watchers.length - paused} watching${paused ? `, ${paused} paused` : ''}`
          ) : null}
        </div>
      }
    >
      {watchers.length === 0 && loading ? (
        <LoadingState>Loading your watchers</LoadingState>
      ) : watchers.length === 0 ? (
        <EmptyState title="Nothing being watched">
          Set a target price and create a watcher. Lexeme checks the price for you and sends the order when it gets there.
        </EmptyState>
      ) : (
        <div className="mt-2">
          <WatcherList
            watchers={watchers}
            actions={(watcher) => (
              <>
                <Button
                  size="sm"
                  className="max-sm:flex-1"
                  aria-label={`${watcher.status === 'paused' ? 'Resume' : 'Pause'} watcher ${watcher.label}`}
                  onClick={() => togglePause(watcher.id)}
                >
                  {watcher.status === 'paused' ? 'Resume' : 'Pause'}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  className="max-sm:flex-1"
                  aria-label={`Cancel watcher ${watcher.label}`}
                  onClick={() => cancel(watcher)}
                >
                  Cancel
                </Button>
              </>
            )}
          />
        </div>
      )}
    </Section>
  )
}
