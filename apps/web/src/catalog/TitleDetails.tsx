import { Ratings } from './Ratings'
import { titleKey } from './title'
import styles from './TitleDetails.module.css'
import { Button } from '../ui/Button'
import type { Title } from './title'

interface TitleDetailsProps {
  title: Title
  showRatings: boolean
  onClose: () => void
}

const showDetails = (dialog: HTMLDialogElement | null) => dialog?.showModal()

export const TitleDetails = ({ title, showRatings, onClose }: TitleDetailsProps) => (
  <dialog
    className={styles.dialog}
    aria-labelledby="details-title"
    ref={showDetails}
    onClose={onClose}
  >
    <div className={styles.body}>
      <h2 className={styles.title} id="details-title">
        {title.title}
      </h2>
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
