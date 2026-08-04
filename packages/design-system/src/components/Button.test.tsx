import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Button } from './Button'

describe('Button', () => {
  it('exposes the disabled and loading states', () => {
    render(<Button loading>导出</Button>)
    expect(screen.getByRole('button', { name: '处理中…' })).toBeDisabled()
  })
})
