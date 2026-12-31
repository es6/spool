import { useEffect, useReducer, useState } from 'react'
import { Button } from '../ui/Button'
import { seek } from './mediaCommands'
import styles from './Controls.module.css'

import { scrubTransition } from './scrub'
import { clock } from './clock'
const readClock = (video: HTMLVideoElement) => {
  const duration = Number.isFinite(video.duration) ? video.duration : 0
  const ranges = video.buffered
  const buffered = Array.from({ length: ranges.length }, (_, i) => ({
    start: ranges.start(i),
    end: ranges.end(i),
  }))
  return { duration, time: video.currentTime, buffered }
}
interface TimelineProps {
  video: HTMLVideoElement
  loading: boolean
}
export const Timeline = ({ video, loading }: TimelineProps) => {
  const [{ duration, time, buffered }, setClock] = useState(() => readClock(video))
  const [total, setTotal] = useState(false)
  const [scrub, dispatch] = useReducer(scrubTransition, { phase: 'idle' })
  const preview = 'seconds' in scrub ? scrub.seconds : null
  const dragging = scrub.phase === 'dragging'
  const release = () => dispatch({ type: 'release' })
  useEffect(() => {
    const update = () => {
      if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
        setClock(readClock(video))
      }
    }
    const events = [
      'timeupdate',
      'progress',
      'durationchange',
      'seeking',
      'seeked',
      'loadedmetadata',
    ]
    events.forEach((name) => video.addEventListener(name, update))
    update()
    return () => events.forEach((name) => video.removeEventListener(name, update))
  }, [video])
  const percent = (seconds: number) => (duration ? (100 * seconds) / duration + '%' : '0%')

  const endTime = total ? clock(duration) : '−' + clock(Math.ceil(Math.max(0, duration - time)))
  return (
    <div className={styles.clock}>
      <span>{clock(time)}</span>
      <div className={styles.track} data-scrubbing={dragging}>
        <div className={styles.line}>
          {buffered.map(({ start, end }) => (
            <span key={start} style={{ left: percent(start), width: percent(end - start) }} />
          ))}
          <strong style={{ width: percent(time) }} />
        </div>
        {preview !== null && (
          <span
            className={styles.peek}
            style={{ left: 'clamp(24px,' + percent(preview) + ',100% - 24px)' }}
          >
            {clock(preview)}
          </span>
        )}
        <input
          type="range"
          aria-label="Playback position"
          aria-valuetext={clock(dragging ? (preview ?? time) : time)}
          min={0}
          max={duration}
          step={0.01}
          disabled={loading || !duration}
          value={dragging ? (preview ?? time) : time}
          onPointerDown={(event) => {
            if (duration && event.button === 0) {
              event.currentTarget.setPointerCapture(event.pointerId)
              dispatch({ type: 'start', seconds: event.currentTarget.valueAsNumber })
            }
          }}
          onPointerMove={(event) => {
            if (event.pointerType === 'mouse' && !event.buttons) {
              const box = event.currentTarget.getBoundingClientRect()
              dispatch({
                type: 'hover',
                seconds:
                  duration * Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
              })
            }
          }}
          onPointerLeave={() => dispatch({ type: 'leave' })}
          onPointerCancel={release}
          onLostPointerCapture={release}
          onPointerUp={(event) => {
            if (dragging) {
              seek(video, event.currentTarget.valueAsNumber)
            }
            release()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              dispatch({ type: 'cancel' })
            }
            if (event.key.startsWith('Arrow')) {
              event.preventDefault()
              dispatch({ type: 'cancel' })
              const back = event.key === 'ArrowLeft' || event.key === 'ArrowDown'
              seek(video, video.currentTime + (back ? -10 : 10))
            }
          }}
          onChange={(event) => {
            // A touch release can send a trailing change with the old playback position.
            if (event.nativeEvent.type !== 'input') {
              return
            }
            if (dragging) {
              dispatch({ type: 'move', seconds: event.currentTarget.valueAsNumber })
            } else if (scrub.phase !== 'cancelled') {
              seek(video, event.currentTarget.valueAsNumber)
            }
          }}
        />
      </div>
      <Button
        className={styles.remaining}
        aria-label={(total ? 'Show remaining time' : 'Show total duration') + ', ' + endTime}
        onClick={() => setTotal(!total)}
      >
        {endTime}
      </Button>
    </div>
  )
}
