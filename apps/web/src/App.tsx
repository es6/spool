import type { CaptionLines } from './player/mediaCommands'
import { SUPPORTS_CUSTOM_CONTROLS } from './player/mediaCommands'
import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Player } from './Player'
import { PlaybackDetails } from './PlaybackDetails'
import { TitleScreen } from './TitleScreen'
import { useBookmark } from './useBookmark'
import { usePlayback } from './usePlayback'
import { Button } from './ui/Button'
import controls from './player/Controls.module.css'
import styles from './App.module.css'

export const App = () => {
  const { playback, startup, buffering, play, retry, back, report } = usePlayback()
  const [lines, setLines] = useState<CaptionLines>(1)
  const captions = lines !== 0
  const bookmark = useBookmark('free-flow:umbra:v1:seconds', 24)

  const returnToTitle = () => {
    bookmark.refresh()
    back()
  }

  const watching =
    SUPPORTS_CUSTOM_CONTROLS &&
    (playback.phase === 'resolving' ||
      playback.phase === 'starting' ||
      playback.phase === 'selected')
  const details = <PlaybackDetails playback={playback} startup={startup} buffering={buffering} />
  return (
    <main className={styles.page}>
      <header className={watching ? controls.diagnostics : styles.header}>
        {playback.phase === 'idle' ? (
          <a href="/" aria-label="Spool home">
            <picture>
              <source media="(max-width: 680px)" srcSet="/brand/hub.svg" />
              <img className={styles.brand} src="/brand/leader.svg" alt="Spool" />
            </picture>
          </a>
        ) : (
          !watching && (
            <Button variant="text" className={styles.back} onClick={returnToTitle}>
              <ArrowLeft size={21} /> Umbra
            </Button>
          )
        )}
        {details}
      </header>

      {playback.phase === 'idle' ? (
        <TitleScreen
          resumeSeconds={bookmark.resumeSeconds}
          restoreFocus={playback.restoreFocus}
          captions={captions}
          onToggleCaptions={() => setLines(captions ? 0 : 1)}
          onPlay={play}
        />
      ) : (
        <Player
          state={playback}
          lines={lines}
          onLines={setLines}
          report={report}
          onRetry={retry}
          onBack={returnToTitle}
          onProgress={bookmark.save}
        />
      )}
    </main>
  )
}
