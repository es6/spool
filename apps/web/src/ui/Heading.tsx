import type { ComponentProps } from 'react'
import styles from './Heading.module.css'

interface HeadingProps extends ComponentProps<'h1'> {
  as: 'h1' | 'h2'
  variant: 'display' | 'panel' | 'message' | 'section'
}

export const Heading = ({ as: Element, variant, className, ...props }: HeadingProps) => {
  const classes = [styles[variant], className].filter(Boolean).join(' ')
  return <Element {...props} className={classes} />
}
