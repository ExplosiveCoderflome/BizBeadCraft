import type { PropsWithChildren } from 'react'

export function Application({ children }: PropsWithChildren) {
  return <>{children}</>
}

// Test-only hook export required by the @pixi/react module contract.
// eslint-disable-next-line react-refresh/only-export-components
export function useApplication() {
  return { app: null, isInitialised: false }
}
