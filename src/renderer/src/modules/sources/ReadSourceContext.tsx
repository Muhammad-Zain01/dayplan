import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { ReadSource } from '../../../../shared/domain'

interface ReadSourceState {
  source: ReadSource
  setSource: (source: ReadSource) => void
}

const ReadSourceContext = createContext<ReadSourceState>({ source: 'local', setSource: () => undefined })

export function ReadSourceProvider({ children }: { children: ReactNode }) {
  const [source, setSource] = useState<ReadSource>('local')
  const value = useMemo(() => ({ source, setSource }), [source])
  return <ReadSourceContext.Provider value={value}>{children}</ReadSourceContext.Provider>
}

export function useReadSource(): ReadSourceState {
  return useContext(ReadSourceContext)
}
