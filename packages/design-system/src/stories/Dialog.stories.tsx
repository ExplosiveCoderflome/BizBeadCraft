import type { Meta, StoryObj } from '@storybook/react'
import { Button } from '../components/Button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '../components/Dialog'

function DialogCatalog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>打开导出设置</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>导出图纸</DialogTitle>
        <DialogDescription>选择图纸格式并确认是否包含材料清单。</DialogDescription>
        <Button>确认导出</Button>
      </DialogContent>
    </Dialog>
  )
}

const meta = { title: '基础/Dialog', component: DialogCatalog } satisfies Meta<typeof DialogCatalog>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
