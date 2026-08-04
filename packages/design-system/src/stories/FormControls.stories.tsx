import type { Meta, StoryObj } from '@storybook/react'
import { Input } from '../components/Input'
import { Select } from '../components/Select'
import { Slider } from '../components/Slider'

function FormControlsCatalog() {
  return (
    <div style={{ display: 'grid', gap: 24, maxWidth: 360 }}>
      <Input label="项目名称" defaultValue="晨光小屋 · 示例项目" />
      <Input label="错误状态" defaultValue="超出范围" error="请输入 1 到 256 之间的尺寸" />
      <Input label="禁用状态" disabled value="不可编辑" readOnly />
      <Select
        label="色卡"
        value="basic"
        onValueChange={() => undefined}
        options={[{ value: 'basic', label: '基础色卡 · 6 色' }]}
      />
      <Slider label="熨烫程度" valueLabel="轻熨" defaultValue={[0.35]} max={1} step={0.01} />
    </div>
  )
}

const meta = { title: '基础/Form Controls', component: FormControlsCatalog } satisfies Meta<
  typeof FormControlsCatalog
>
export default meta
type Story = StoryObj<typeof meta>

export const States: Story = {}
