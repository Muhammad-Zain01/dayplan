import { useState } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { ProductivityToolRegistry } from './ProductivityToolRegistry'
import { PageHeader } from '../../components/PageHeader'
import { Button } from '../../components/ui/button'
import { DataSourceSwitch } from '../sources/DataSourceSwitch'

export function ToolsPage({ registry, connected }: { registry: ProductivityToolRegistry; connected: boolean }) {
  const [activeToolId, setActiveToolId] = useState<string | null>(null)
  const activeTool = activeToolId ? registry.get(activeToolId) : undefined

  if (activeTool) {
    const ToolView = activeTool.View
    return <div key={activeTool.id} className="animate-rise">
      <Button variant="ghost" size="sm" className="-ml-2 mb-3" onClick={() => setActiveToolId(null)}><ArrowLeft size={14} />Tools</Button>
      <PageHeader title={activeTool.name} actions={activeTool.supportsBackupView && <DataSourceSwitch />} />
      <ToolView onBack={() => setActiveToolId(null)} connected={connected} />
    </div>
  }

  return <div className="animate-rise">
    <PageHeader title="Tools" />
    <div className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">{registry.list().map((tool) => {
      const Icon = tool.icon
      return <button key={tool.id} type="button" onClick={() => setActiveToolId(tool.id)} className="group lift rounded-2xl border border-border bg-card p-5 text-left shadow-card hover:border-border-strong focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
        <div className="flex items-start justify-between">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3"><Icon size={18} /></span>
          <ArrowUpRight size={16} className="text-subtle-foreground transition-[transform,color] duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
        </div>
        <h2 className="mt-5 text-sm font-semibold">{tool.name}</h2>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{tool.description}</p>
      </button>
    })}</div>
  </div>
}
