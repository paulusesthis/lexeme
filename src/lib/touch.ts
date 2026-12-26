/** Phones and tablets. Focusing a text field there opens the keyboard over half the screen, so only do it when asked. */
export const isTouch = () => window.matchMedia('(pointer: coarse)').matches
