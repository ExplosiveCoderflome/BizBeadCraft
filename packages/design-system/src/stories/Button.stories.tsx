import type { Meta, StoryObj } from '@storybook/react'
import { Button } from '../components/Button'

const meta = { title: '基础/Button', component: Button, tags: ['autodocs'] } satisfies Meta<
  typeof Button
>
export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = { args: { children: '生成图纸', variant: 'primary' } }
export const Secondary: Story = { args: { children: '保存草稿', variant: 'secondary' } }
export const Loading: Story = { args: { children: '导出', loading: true } }
export const Disabled: Story = { args: { children: '不可用', disabled: true } }
export const LongText: Story = {
  args: { children: '应用当前色卡并重新计算全部材料用量', variant: 'secondary' },
}
export const Focused: Story = { args: { autoFocus: true, children: '键盘焦点' } }
