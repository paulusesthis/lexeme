import React from 'react'
import { motion, type HTMLMotionProps } from 'framer-motion'

export const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

type RevealProps = HTMLMotionProps<'div'> & {
  delay?: number
  y?: number
}

/** Minimal scroll-triggered entrance for landing sections. */
export function Reveal({ children, delay = 0, y = 14, className, ...rest }: RevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.42, delay, ease: EASE_OUT }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

/** Immediate mount entrance for above-the-fold hero elements. */
export function FadeIn({ children, delay = 0, y = 10, className, ...rest }: RevealProps) {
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
