import type { CaptionLines } from './player/mediaCommands'
import { SUPPORTS_CUSTOM_CONTROLS } from './player/mediaCommands'
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch } from 'react'
import { ArrowLeft, LoaderCircle } from 'lucide-react'
import controls from './player/Controls.module.css'
import { Controls } from './player/Controls'
import type { BufferReport } from './buffering'
import { observeStartup } from './observeStartup'
import type { MediaReport } from './startup'
import type { PlaybackPlan } from './playbackPlan'
import { assertNever, type ActivePlayback } from './playbackState'
import { usePlaybackRecovery, isPlaybackExpectedToAdvance } from './usePlaybackRecovery'
import { Button } from './ui/Button'
import { Heading } from './ui/Heading'
import styles from './App.module.css'

interface SharedPlayerProps {
  onBack: () => void
  lines: CaptionLines
  onLines: (lines: CaptionLines) => void
  report: Dispatch<MediaReport>
  onProgress: (seconds: number) => void
}

interface PlayerProps extends SharedPlayerProps {
  state: ActivePlayback
  onRetry: () => void
}

export const Player = ({ state, onRetry, onBack, ...videoProps }: PlayerProps) => {
  switch (state.phase) {
    case 'resolving':
      return <LoadingPlayer onBack={onBack} />
    case 'plan-error':
      return <PlaybackError message="Could not load playback options." onAction={onRetry} />
    case 'source-error':
      return <PlaybackError message="Neither source could play." onAction={onRetry} />
    case 'interrupted':
      return (
        <PlaybackError
          message="Playback interrupted"
          actionLabel="Back to title"
          onAction={onBack}
        />
      )
    case 'starting':
    case 'selected':
      return <Video key={state.attempt} {...videoProps} {...state} onBack={onBack} />
    default:
      return assertNever(state)
  }
}

const LoadingStatus = () => {
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setWaiting(true), 350)
    return () => window.clearTimeout(timer)
  }, [])
  return waiting ? (
    <div role="status" className={controls.loading}>
      <LoaderCircle aria-hidden="true" /> Loading video…
    </div>
  ) : null
}

const LoadingPlayer = ({ onBack }: Pick<PlayerProps, 'onBack'>) => {
  return (
    <section className={styles.viewer} aria-label="Video player">
      {SUPPORTS_CUSTOM_CONTROLS && (
        <div className={controls.controls}>
          <div className={controls.top}>
            <Button className={controls.back} onClick={onBack} aria-label="Back to Umbra">
              <ArrowLeft /> Umbra
            </Button>
          </div>
        </div>
      )}
      <LoadingStatus />
    </section>
  )
}

interface PlaybackErrorProps {
  message: string
  actionLabel?: string
  onAction: () => void
}

const PlaybackError = ({ message, actionLabel = 'Try again', onAction }: PlaybackErrorProps) => {
  return (
    <section className={styles.viewer} aria-label="Video player">
      <div role="alert">
        <Heading as="h2" variant="message">
          {message}
        </Heading>
        <Button variant="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      </div>
    </section>
  )
}

interface VideoProps extends SharedPlayerProps {
  attempt: number
  startSeconds: number
  phase: 'starting' | 'selected'
  plan: PlaybackPlan
}

const NOTICE_DURATION_MS = 4000

const Video = (props: VideoProps) => {
  const { attempt, startSeconds, phase, plan, lines, report } = props
  const [waiting, setWaiting] = useState(true)
  const [captionError, setCaptionError] = useState(false)
  const playback = usePlaybackRecovery(props)
  const [notice, setNotice] = useState<{ source: 'playback' | 'fullscreen'; message: string }>()
  const reportNotice = (source: 'playback' | 'fullscreen', message?: string) => {
    if (message) {
      setNotice({ source, message })
    } else {
      setNotice((current) => (current?.source === source ? undefined : current))
    }
  }
  useEffect(() => {
    if (!notice) {
      return
    }
    const timer = window.setTimeout(() => setNotice(undefined), NOTICE_DURATION_MS)
    return () => clearTimeout(timer)
  }, [notice])
  const [media, setMedia] = useState<HTMLVideoElement | null>(null)
  useLayoutEffect(() => {
    const video = playback.element.current
    if (SUPPORTS_CUSTOM_CONTROLS) {
      setMedia(video)
    }
  }, [playback.element])
  const stopObserving = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    return () => stopObserving.current?.()
  }, [])

  const selectSource = (video: HTMLVideoElement, backup: string) => {
    if (phase === 'selected') {
      playback.handleMetadata(video)
      return
    }
    video.currentTime = startSeconds
    const source = video.currentSrc.endsWith(backup) ? 'backup' : 'primary'
    report({ type: 'source-selected', attempt, source })
    stopObserving.current?.()
    stopObserving.current = observeStartup(video, attempt, report)
  }

  const reportBuffering = (event: BufferReport['event'], atMs: number) => {
    if (playback.isRecovering()) {
      return
    }
    report({ type: 'buffer', attempt, event, atMs })
  }

  return (
    <section className={styles.viewer} aria-label="Video player">
      <video
        aria-label="Umbra"
        controls={!media}
        tabIndex={media ? -1 : undefined}
        ref={playback.element}
        autoPlay
        playsInline
        muted
        onErrorCapture={({ target, currentTarget: video, timeStamp }) => {
          if (target instanceof HTMLTrackElement) {
            setCaptionError(true)
          }
          if (target !== video) {
            return
          }
          stopObserving.current?.()
          playback.handleVideoError(video, timeStamp)
        }}
        onLoadedMetadata={(event) => selectSource(event.currentTarget, plan.backup)}
        onTimeUpdate={(event) => playback.recordProgress(event.currentTarget)}
        onWaiting={({ currentTarget: video, timeStamp }) => {
          if (!video.paused || video.seeking) {
            setWaiting(video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA)
          }
          if (isPlaybackExpectedToAdvance(video)) {
            reportBuffering('waiting', timeStamp)
          }
        }}
        onCanPlay={() => setWaiting(false)}
        onPlaying={({ timeStamp }) => {
          reportNotice('playback')
          setWaiting(false)
          reportBuffering('playing', timeStamp)
        }}
        onPause={({ currentTarget, timeStamp }) => {
          setWaiting(false)
          playback.handlePause(currentTarget)
          reportBuffering('interrupt', timeStamp)
        }}
        onSeeking={({ currentTarget, timeStamp }) => {
          setWaiting(currentTarget.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)
          playback.handleSeeking(currentTarget)
          reportBuffering('interrupt', timeStamp)
        }}
        onSeeked={({ currentTarget }) => {
          setWaiting(
            !currentTarget.paused && currentTarget.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
          )
          playback.handleSeeked(currentTarget)
        }}
        onEnded={({ currentTarget: video, timeStamp }) => {
          if (video.ended) {
            reportBuffering('interrupt', timeStamp)
            playback.recordProgress(video)
          }
        }}
      >
        <source src={plan.primary} type="video/mp4" />
        <source
          src={plan.backup}
          type="video/mp4"
          onError={() => report({ type: 'source-failed', attempt })}
        />
        <track
          kind="captions"
          label="English"
          srcLang="en"
          src={plan.englishCaptions}
          default={lines !== 0}
        />
      </video>
      {media && (
        <Controls
          video={media}
          loadingPaused={playback.loadingPaused}
          onNotice={(message) => reportNotice('fullscreen', message)}
          onToggle={() => {
            reportNotice('playback')
            void playback
              .requestPlaybackToggle()
              .then((message) => reportNotice('playback', message))
          }}
          lines={lines}
          onLines={props.onLines}
          captionError={captionError}
          onBack={() => {
            if (
              phase === 'selected' &&
              !playback.isRecovering() &&
              media.readyState >= HTMLMediaElement.HAVE_METADATA
            ) {
              props.onProgress(media.ended ? 0 : media.currentTime)
            }
            props.onBack()
          }}
        />
      )}
      {media && waiting && !playback.reconnecting && <LoadingStatus />}
      <div className={styles.messages}>
        {notice && <span role="alert">{notice.message}</span>}
        {playback.reconnecting && <span role="status">Reconnecting…</span>}
        {captionError && <span role="alert">English captions could not load.</span>}
      </div>
    </section>
  )
}
