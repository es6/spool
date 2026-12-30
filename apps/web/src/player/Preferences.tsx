import type { CaptionLines } from './mediaCommands'
import { Captions, Settings } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, IconButton } from '../ui/Button'
import styles from './Controls.module.css'

const LINES = ['Off', 'One line', 'Two lines']
const RATES = [0.75, 1, 1.25, 1.5, 2]
interface PreferencesProps {
  video: HTMLVideoElement
  lines: CaptionLines
  onLines: (lines: CaptionLines) => void
  captionError: boolean
  idle: boolean
}
export const Preferences = ({ video, lines, onLines, captionError, idle }: PreferencesProps) => {
  const [rate, setRate] = useState(video.playbackRate)
  const [menu, setMenu] = useState<'captions' | 'speed' | null>(null)
  const [cue, setCue] = useState('')
  const group = useRef<HTMLDivElement>(null)
  const track = video.textTracks[0]
  const available = !!track && !captionError
  useEffect(() => {
    if (!track) {
      return
    }
    track.mode = lines && available ? 'hidden' : 'disabled'
    const update = () => {
      const cues = Array.from(track.activeCues ?? [])
      setCue(
        cues
          .filter(
            (cue): cue is VTTCue =>
              cue instanceof VTTCue &&
              cue.startTime <= video.currentTime &&
              video.currentTime < cue.endTime,
          )
          .map((cue) => cue.getCueAsHTML().textContent)
          .join(' '),
      )
    }
    update()
    track.addEventListener('cuechange', update)
    video.addEventListener('seeking', update)
    video.addEventListener('seeked', update)
    return () => {
      track.removeEventListener('cuechange', update)
      video.removeEventListener('seeking', update)
      video.removeEventListener('seeked', update)
    }
  }, [video, track, lines, available])
  useEffect(() => {
    const sync = () => setRate(video.playbackRate)
    video.addEventListener('ratechange', sync)
    return () => video.removeEventListener('ratechange', sync)
  }, [video])
  useEffect(() => {
    if (!menu) {
      return
    }
    const outside = (event: Event) => {
      if (event.type === 'focusin' && event.target === video) {
        return
      }
      if (event.target instanceof Node && !group.current?.contains(event.target)) {
        setMenu(null)
      }
    }
    group.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus()
    document.addEventListener('click', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('click', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [menu, video])
  const close = () => {
    group.current?.querySelector<HTMLElement>('[aria-expanded=true]')?.focus()
    setMenu(null)
  }
  const english = menu === 'captions'
  useEffect(() => {
    if (english && !available) {
      video.focus({ preventScroll: true })
      setMenu(null)
    }
  }, [english, available, video])
  return (
    <>
      {available && lines > 0 && cue && (
        <div className={styles.words} data-lines={lines} data-idle={idle}>
          <span>{cue}</span>
        </div>
      )}
      <div
        ref={group}
        className={styles.preferences}
        onKeyDown={(event) => {
          if (!menu) {
            return
          }
          if (event.key === 'Escape') {
            event.stopPropagation()
            close()
          }
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            const items = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>('[aria-pressed]'),
            )
            const index = items.findIndex((item) => item === event.target)
            items[
              (index + items.length + (event.key === 'ArrowLeft' ? -1 : 1)) % items.length
            ]?.focus()
          }
        }}
      >
        <IconButton
          icon={Captions}
          aria-label={available ? 'English captions' : 'English captions unavailable'}
          aria-disabled={!available}
          aria-expanded={english}
          onClick={() => {
            if (available) {
              setMenu(english ? null : 'captions')
            }
          }}
        />
        <IconButton
          icon={Settings}
          aria-label="Playback speed"
          aria-expanded={menu === 'speed'}
          onClick={() => setMenu(menu === 'speed' ? null : 'speed')}
        />
        {menu && (
          <div
            role="group"
            aria-label={english ? 'Caption display' : 'Speed'}
            className={styles.sheet}
            data-menu={menu}
          >
            {english
              ? ([0, 1, 2] as const).map((index) => (
                  <Button
                    key={index}
                    disabled={!available}
                    aria-pressed={lines === index}
                    onClick={() => {
                      onLines(index)
                      close()
                    }}
                  >
                    {LINES[index]}
                  </Button>
                ))
              : RATES.map((value) => (
                  <Button
                    key={value}
                    aria-pressed={rate === value}
                    onClick={() => {
                      video.playbackRate = value
                      close()
                    }}
                  >
                    {value}×
                  </Button>
                ))}
          </div>
        )}
      </div>
    </>
  )
}
