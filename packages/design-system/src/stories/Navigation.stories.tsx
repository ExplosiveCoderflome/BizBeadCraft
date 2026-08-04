import type { Meta, StoryObj } from '@storybook/react'
import { Download, Rotate3d } from 'lucide-react'
import { IconButton } from '../components/IconButton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/Tabs'
import { Tooltip, TooltipProvider } from '../components/Tooltip'

function NavigationCatalog() {
  return (
    <TooltipProvider>
      <div style={{ display: 'grid', gap: 24, maxWidth: 420 }}>
        <Tabs defaultValue="2d">
          <TabsList>
            <TabsTrigger value="2d">2D 图纸</TabsTrigger>
            <TabsTrigger value="3d">3D 预览</TabsTrigger>
          </TabsList>
          <TabsContent value="2d">图纸视图内容</TabsContent>
          <TabsContent value="3d">3D 预览内容</TabsContent>
        </Tabs>
        <div style={{ display: 'flex', gap: 8 }}>
          <Tooltip label="导出图纸">
            <IconButton label="导出图纸">
              <Download size={18} />
            </IconButton>
          </Tooltip>
          <IconButton label="旋转预览" disabled>
            <Rotate3d size={18} />
          </IconButton>
        </div>
      </div>
    </TooltipProvider>
  )
}

const meta = { title: '基础/Navigation', component: NavigationCatalog } satisfies Meta<
  typeof NavigationCatalog
>
export default meta
type Story = StoryObj<typeof meta>

export const States: Story = {}
