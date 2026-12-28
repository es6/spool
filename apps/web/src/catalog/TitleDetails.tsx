import styles from './TitleDetails.module.css'
import { Button } from '../ui/Button'
import type { Title } from './title'

interface TitleDetailsProps {
  title: Title
  onClose: () => void
}

const showDetails = (dialog: HTMLDialogElement | null) => dialog?.showModal()

export const TitleDetails = ({ title, onClose }: TitleDetailsProps) => (
  <dialog
    className={styles.dialog}
    aria-labelledby="details-title"
    ref={showDetails}
    onClose={onClose}
  >
    <h2 className={styles.title} id="details-title">
      {title.title}
    </h2>
    <p>{title.overview ?? 'No synopsis available.'}</p>
    <form method="dialog">
      <Button variant="primary" type="submit">
        Close
      </Button>
    </form>
  </dialog>
)
