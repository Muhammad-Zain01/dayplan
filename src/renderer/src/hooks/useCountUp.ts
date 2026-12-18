import { useEffect, useRef, useState } from 'react'

export function useCountUp(target: number, duration = 650): number {
  const [value, setValue] = useState(target)
  const from = useRef(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target)
      from.current = target
      return
    }
    const origin = from.current
    let start: number | null = null
    let frame = 0
    const tick = (now: number): void => {
      start ??= now
      const progress = Math.min(1, Math.max(0, (now - start) / duration))
      const eased = 1 - (1 - progress) ** 3
      setValue(origin + (target - origin) * eased)
      if (progress < 1) frame = requestAnimationFrame(tick)
      else from.current = target
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration])
  return value
}
