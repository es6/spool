import { useState, type CSSProperties } from 'react'
import { Button } from '../ui/Button'
import { formatPlaybackTime, formatRemainingTime } from './clock'
import { usePlaybackTimeline } from './usePlaybackTimeline'
import { useScrub } from './useScrub'
import styles from './Timeline.module.css'

interface TimelineProps {
  video: HTMLVideoElement
  loading: boolean
}

export const Timeline = ({ video, loading }: TimelineProps) => {
  const { duration, currentTime, buffered } = usePlaybackTimeline(video)
  const { scrub, handlers } = useScrub(video, duration)
  const [showTotalDuration, setShowTotalDuration] = useState(false)
  const trailingTime = showTotalDuration
    ? formatPlaybackTime(duration)
    : formatRemainingTime(duration, currentTime)
  const timeAction = showTotalDuration ? 'Show remaining time' : 'Show total duration'
  const sliderSeconds = scrub.phase === 'dragging' ? scrub.seconds : currentTime
  const fraction = (seconds: number) => (duration ? seconds / duration : 0)
  const percent = (seconds: number) => fraction(seconds) * 100 + '%'

  return (
    <div className={styles.clock}>
      <span>{formatPlaybackTime(currentTime)}</span>
      <div className={styles.track}>
        <div className={styles.line} aria-hidden="true">
          {buffered.map(({ start, end }) => (
            <span
              key={start}
              className={styles.bufferedRange}
              style={{ left: percent(start), width: percent(end - start) }}
            />
          ))}
          <span className={styles.playedRange} style={{ width: percent(currentTime) }} />
        </div>
        {'seconds' in scrub && (
          <span
            className={styles.preview}
            aria-hidden="true"
            style={{ '--position': fraction(scrub.seconds) } as CSSProperties}
          >
            {formatPlaybackTime(scrub.seconds)}
          </span>
        )}
        <input
          className={styles.slider}
          type="range"
          aria-label="Playback position"
          aria-valuetext={formatPlaybackTime(sliderSeconds)}
          min={0}
          max={duration}
          step={0.01}
          disabled={loading || !duration}
          value={sliderSeconds}
          {...handlers}
        />
      </div>
      <Button
        className={styles.remaining}
        aria-label={timeAction + ', ' + trailingTime}
        onClick={() => setShowTotalDuration(!showTotalDuration)}
      >
        {trailingTime}
      </Button>
    </div>
  )
}
