import { useLayoutEffect, useRef } from 'react'
import type { CaptionLines } from './mediaCommands'
import type { CSSProperties } from 'react'
import {
  ArrowLeft,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Button, IconButton } from '../ui/Button'
import { setVolumePercent, toggleMute, seekTo } from './mediaCommands'
import { useControls } from './useControls'
import { Timeline } from './Timeline'
import { Preferences } from './Preferences'
import styles from './Controls.module.css'

interface ControlsProps {
  video: HTMLVideoElement
  lines: CaptionLines
  onLines: (lines: CaptionLines) => void
  captionError: boolean
  loadingPaused: boolean | null
  onToggle: () => void
  onNotice: (message?: string) => void
  onBack: () => void
}
export const Controls = ({
  video,
  lines,
  onLines,
  captionError,
  onBack,
  loadingPaused,
  onToggle,
  onNotice,
}: ControlsProps) => {
  const {
    idle,
    paused: mediaPaused,
    expanded,
    volumePercent,
    onFullscreen,
  } = useControls(video, onToggle, onNotice)
  const restorePercent = useRef(video.volume * 100)
  const paused = loadingPaused ?? mediaPaused
  useLayoutEffect(() => {
    // Chrome may still report the disabled seek control until its deferred blur.
    const active = document.activeElement
    if (loadingPaused !== null && (active === document.body || active?.matches(':disabled'))) {
      video.focus({ preventScroll: true })
    }
  }, [loadingPaused, video])
  return (
    <div className={styles.controls} data-idle={idle}>
      <div className={styles.top}>
        <Button className={styles.back} onClick={onBack} aria-label="Back to Umbra">
          <ArrowLeft /> Umbra
        </Button>
      </div>
      <Preferences
        video={video}
        idle={idle}
        lines={lines}
        onLines={onLines}
        captionError={captionError}
      />
      <div
        className={styles.bottom}
        onClick={(event) => {
          if (event.detail > 0) {
            video.focus({ preventScroll: true })
          }
        }}
        onMouseDown={(event) => {
          if (event.target instanceof Element && !event.target.closest('button, input')) {
            event.preventDefault()
          }
        }}
      >
        <Timeline video={video} loading={loadingPaused !== null} />
        <div className={styles.bar}>
          <div className={styles.sound}>
            <IconButton
              aria-label={volumePercent ? 'Mute' : 'Unmute'}
              icon={volumePercent ? Volume2 : VolumeX}
              onClick={() => toggleMute(video)}
            />
            <input
              type="range"
              aria-label="Volume"
              className={styles.volume}
              style={{ '--level': volumePercent + '%' } as CSSProperties}
              value={volumePercent}
              onPointerDown={() => {
                restorePercent.current = video.volume * 100
              }}
              onKeyDown={(event) => {
                if (!event.repeat) {
                  restorePercent.current = video.volume * 100
                }
              }}
              onChange={(event) => {
                if (event.nativeEvent.type === 'input') {
                  setVolumePercent(video, event.currentTarget.valueAsNumber, restorePercent.current)
                }
              }}
            />
          </div>
          <div className={styles.transport}>
            <Button
              aria-label="Back 10 seconds"
              disabled={loadingPaused !== null}
              onClick={() => seekTo(video, video.currentTime - 10)}
            >
              <RotateCcw />
              <span>10</span>
            </Button>
            <IconButton
              className={styles.play}
              aria-label={paused ? 'Play' : 'Pause'}
              icon={paused ? Play : Pause}
              onClick={onToggle}
            />
            <Button
              aria-label="Forward 10 seconds"
              disabled={loadingPaused !== null}
              onClick={() => seekTo(video, video.currentTime + 10)}
            >
              <RotateCw />
              <span>10</span>
            </Button>
          </div>
          <IconButton
            aria-label={expanded ? 'Exit fullscreen' : 'Enter fullscreen'}
            icon={expanded ? Minimize : Maximize}
            disabled={!document.fullscreenEnabled}
            onClick={onFullscreen}
          />
        </div>
      </div>
    </div>
  )
}
