import { useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { ProductivityToolRegistry } from './ProductivityToolRegistry'
import { Button } from '../../components/ui/button'

export function ToolsPage({ registry, connected }: { registry: ProductivityToolRegistry; connected: boolean }) {
  const [activeToolId, setActiveToolId] = useState<string | null>(null)
  const activeTool = activeToolId ? registry.get(activeToolId) : undefined

  if (activeTool) {
    const ToolView = activeTool.View
    return <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => setActiveToolId(null)}><ArrowLeft size={14} />Tools</Button>
      <div><h1 className="text-[30px] font-semibold tracking-[-0.045em]">{activeTool.name}</h1><p className="mt-1.5 text-sm text-muted-foreground">{activeTool.description}</p></div>
      <ToolView onBack={() => setActiveToolId(null)} connected={connected} />
    </div>
  }

  return <div>
    <div className="mb-6"><h1 className="text-[30px] font-semibold tracking-[-0.045em]">Tools</h1><p className="mt-1.5 text-sm text-muted-foreground">Useful shortcuts for work you do often.</p></div>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{registry.list().map((tool) => {
      const Icon = tool.icon
      return <button key={tool.id} type="button" onClick={() => setActiveToolId(tool.id)} className="group rounded-2xl border border-border bg-card p-5 text-left shadow-card transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
        <div className="flex items-start justify-between"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon size={20} /></span><ArrowRight size={17} className="text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" /></div>
        <h2 className="mt-5 text-base font-semibold">{tool.name}</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">{tool.description}</p>
      </button>
    })}</div>
  </div>
}
