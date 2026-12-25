import React from 'react'
import { motion, type HTMLMotionProps } from 'framer-motion'

export const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

type FadeInProps = HTMLMotionProps<'div'> & {
  delay?: number
  y?: number
}

/** Immediate mount entrance for above-the-fold hero elements. */
export function FadeIn({ children, delay = 0, y = 10, className, ...rest }: FadeInProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, delay, ease: EASE_OUT }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  )
}
