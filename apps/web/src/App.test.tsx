import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('workbench shell', () => {
  it('shows the empty project entry state', () => {
    render(<App />)
    expect(screen.getByText('从一张图片开始')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '打开示例' })).toBeInTheDocument()
  })
})
