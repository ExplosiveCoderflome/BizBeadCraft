import { useContext } from 'react'
import { LocaleContext, type TFunction } from './LocaleProvider'

export function useI18n(): { t: TFunction } {
  return { t: useContext(LocaleContext) }
}
