import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const SIZE = 224
const TICKS = 60
const OUTER = SIZE / 2 - 6
const TICK_LENGTH = 13

/** A ring of 60 ticks that fills as time passes. The tick in progress glows while the timer runs. */
export function TimerDial({ progress, color, running, children }: { progress: number; color: string; running: boolean; children: ReactNode }) {
  const filled = Math.min(TICKS, Math.floor(progress * TICKS))
  return <div className="relative" style={{ width: SIZE, height: SIZE }}>
    <svg width={SIZE} height={SIZE} aria-hidden="true" className="overflow-visible">
      {Array.from({ length: TICKS }, (_, index) => {
        const current = running && index === filled
        const lit = index < filled || current
        return <line
          key={index}
          x1={SIZE / 2}
          x2={SIZE / 2}
          y1={SIZE / 2 - OUTER}
          y2={SIZE / 2 - OUTER + TICK_LENGTH}
          strokeWidth={4}
          strokeLinecap="round"
          stroke={lit ? color : 'var(--chart-track)'}
          transform={`rotate(${index * 360 / TICKS} ${SIZE / 2} ${SIZE / 2})`}
          className={cn('transition-[stroke] duration-700', current && 'animate-pulse')}
          style={current ? { filter: `drop-shadow(0 0 5px ${color})` } : undefined}
        />
      })}
    </svg>
    <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
  </div>
}
