import { TooltipProvider } from '@bead/design-system'
import { Workspace } from './components/Workspace'
import { LocaleProvider } from './i18n/LocaleProvider'

export function App() {
  return (
    <LocaleProvider>
      <TooltipProvider>
        <Workspace />
      </TooltipProvider>
    </LocaleProvider>
  )
}
