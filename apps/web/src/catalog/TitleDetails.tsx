import type { SyntheticEvent } from 'react'
import { Ratings } from './Ratings'
import { titleKey, type Title } from './title'
import styles from './TitleDetails.module.css'
import { Button } from '../ui/Button'
import { Heading } from '../ui/Heading'

interface TitleDetailsProps {
  title: Title
  showRatings: boolean
  onClose: () => void
}

const showDetails = (dialog: HTMLDialogElement | null) => dialog?.showModal()

export const TitleDetails = ({ title, showRatings, onClose }: TitleDetailsProps) => {
  const dismiss = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault()
    // Restore native focus before unmounting. The queued close event can outlive this selection.
    event.currentTarget.close()
    onClose()
  }
  return (
    <dialog
      className={styles.dialog}
      aria-labelledby="details-title"
      ref={showDetails}
      onCancel={dismiss}
      onSubmit={dismiss}
    >
      <div className={styles.body}>
        <Heading as="h2" variant="section" id="details-title">
          {title.title}
        </Heading>
        <p>{title.overview ?? 'No synopsis available.'}</p>
        <div aria-live="polite" aria-atomic="true">
          {showRatings && <Ratings key={titleKey(title)} title={title} />}
        </div>
      </div>
      <form method="dialog">
        <Button variant="primary" type="submit">
          Close
        </Button>
      </form>
    </dialog>
  )
}
