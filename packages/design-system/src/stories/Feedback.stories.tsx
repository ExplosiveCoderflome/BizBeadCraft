import type { Meta, StoryObj } from '@storybook/react'
import { CheckCircle2, FileImage } from 'lucide-react'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Progress } from '../components/Progress'
import { StatusBadge } from '../components/StatusBadge'

function FeedbackCatalog() {
  return (
    <div style={{ display: 'grid', gap: 24, maxWidth: 520 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <StatusBadge tone="success">
          <CheckCircle2 size={13} />
          已保存
        </StatusBadge>
        <StatusBadge tone="warning">保存中</StatusBadge>
        <StatusBadge tone="danger">保存失败</StatusBadge>
        <StatusBadge>未开始</StatusBadge>
      </div>
      <Progress label="转换进度" value={62} />
      <EmptyState
        icon={<FileImage size={28} />}
        title="还没有拼豆图纸"
        description="导入图片或打开示例开始设计。"
        action={<Button>打开示例</Button>}
      />
    </div>
  )
}

const meta = { title: '基础/Feedback', component: FeedbackCatalog } satisfies Meta<
  typeof FeedbackCatalog
>
export default meta
type Story = StoryObj<typeof meta>

export const States: Story = {}
