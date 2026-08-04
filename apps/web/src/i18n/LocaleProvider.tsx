import { createContext, type ReactNode } from 'react'
import { messages, type MessageKey } from './messages/zh-CN'

export type TFunction = (key: MessageKey, variables?: Record<string, string | number>) => string

export const LocaleContext = createContext<TFunction>(() => '')

export function LocaleProvider({ children }: { children: ReactNode }) {
  const t: TFunction = (key, variables) => {
    let text: string = messages[key]
    for (const [name, value] of Object.entries(variables ?? {})) {
      text = text.replace(`{${name}}`, String(value))
    }
    return text
  }
  return <LocaleContext.Provider value={t}>{children}</LocaleContext.Provider>
}
