export type PaletteColor = {
  id: number
  brandCode: string
  displayName: string
  hex: string
  materialTags: string[]
}

export const basicPalette: PaletteColor[] = [
  { id: 1, brandCode: 'B01', displayName: '珊瑚红', hex: '#e66d62', materialTags: ['solid'] },
  { id: 2, brandCode: 'B02', displayName: '向日黄', hex: '#f3bd4d', materialTags: ['solid'] },
  { id: 3, brandCode: 'B03', displayName: '青绿色', hex: '#2f9e89', materialTags: ['solid'] },
  { id: 4, brandCode: 'B04', displayName: '天蓝色', hex: '#64a7d9', materialTags: ['solid'] },
  { id: 5, brandCode: 'B05', displayName: '莓果紫', hex: '#8d6aa8', materialTags: ['solid'] },
  { id: 6, brandCode: 'B06', displayName: '石墨色', hex: '#35413d', materialTags: ['solid'] },
  { id: 7, brandCode: 'B07', displayName: '暖白色', hex: '#fffdf5', materialTags: ['solid'] },
  { id: 8, brandCode: 'B08', displayName: '云灰色', hex: '#d6d9d5', materialTags: ['solid'] },
  { id: 9, brandCode: 'B09', displayName: '深黑色', hex: '#1e2522', materialTags: ['solid'] },
  { id: 10, brandCode: 'B10', displayName: '奶油黄', hex: '#f7df87', materialTags: ['solid'] },
  { id: 11, brandCode: 'B11', displayName: '橘子橙', hex: '#ef9346', materialTags: ['solid'] },
  { id: 12, brandCode: 'B12', displayName: '砖红色', hex: '#b94f4a', materialTags: ['solid'] },
  { id: 13, brandCode: 'B13', displayName: '酒红色', hex: '#893b46', materialTags: ['solid'] },
  { id: 14, brandCode: 'B14', displayName: '樱花粉', hex: '#f1a7b5', materialTags: ['solid'] },
  { id: 15, brandCode: 'B15', displayName: '蜜桃粉', hex: '#f5c0a4', materialTags: ['solid'] },
  { id: 16, brandCode: 'B16', displayName: '裸杏色', hex: '#d99f79', materialTags: ['solid'] },
  { id: 17, brandCode: 'B17', displayName: '焦糖棕', hex: '#a86d49', materialTags: ['solid'] },
  { id: 18, brandCode: 'B18', displayName: '巧克力棕', hex: '#6f4738', materialTags: ['solid'] },
  { id: 19, brandCode: 'B19', displayName: '草地绿', hex: '#73a95b', materialTags: ['solid'] },
  { id: 20, brandCode: 'B20', displayName: '森林绿', hex: '#3f7654', materialTags: ['solid'] },
  { id: 21, brandCode: 'B21', displayName: '松柏绿', hex: '#245a52', materialTags: ['solid'] },
  { id: 22, brandCode: 'B22', displayName: '薄荷绿', hex: '#96cfb4', materialTags: ['solid'] },
  { id: 23, brandCode: 'B23', displayName: '海盐青', hex: '#72c9c0', materialTags: ['solid'] },
  { id: 24, brandCode: 'B24', displayName: '湖蓝色', hex: '#3b9db6', materialTags: ['solid'] },
  { id: 25, brandCode: 'B25', displayName: '钴蓝色', hex: '#4179b8', materialTags: ['solid'] },
  { id: 26, brandCode: 'B26', displayName: '深海蓝', hex: '#2d547f', materialTags: ['solid'] },
  { id: 27, brandCode: 'B27', displayName: '薰衣草紫', hex: '#afa1d4', materialTags: ['solid'] },
  { id: 28, brandCode: 'B28', displayName: '葡萄紫', hex: '#735998', materialTags: ['solid'] },
  { id: 29, brandCode: 'B29', displayName: '深紫色', hex: '#4e3b6f', materialTags: ['solid'] },
  { id: 30, brandCode: 'B30', displayName: '浅沙色', hex: '#e5d1a8', materialTags: ['solid'] },
  { id: 31, brandCode: 'B31', displayName: '燕麦色', hex: '#c9b58f', materialTags: ['solid'] },
  { id: 32, brandCode: 'B32', displayName: '暖灰色', hex: '#9c958b', materialTags: ['solid'] },
  { id: 33, brandCode: 'B33', displayName: '冷灰色', hex: '#727b7e', materialTags: ['solid'] },
  { id: 34, brandCode: 'B34', displayName: '浅肤色', hex: '#f3c6a3', materialTags: ['solid'] },
  { id: 35, brandCode: 'B35', displayName: '中肤色', hex: '#d8956d', materialTags: ['solid'] },
  { id: 36, brandCode: 'B36', displayName: '深肤色', hex: '#9c624d', materialTags: ['solid'] },
  { id: 37, brandCode: 'B37', displayName: '荧光黄', hex: '#e7ed58', materialTags: ['solid'] },
  { id: 38, brandCode: 'B38', displayName: '荧光绿', hex: '#a8db57', materialTags: ['solid'] },
  { id: 39, brandCode: 'B39', displayName: '亮青色', hex: '#38b9b0', materialTags: ['solid'] },
  { id: 40, brandCode: 'B40', displayName: '亮蓝色', hex: '#4e9cdb', materialTags: ['solid'] },
  { id: 41, brandCode: 'B41', displayName: '亮紫色', hex: '#a97abe', materialTags: ['solid'] },
  { id: 42, brandCode: 'B42', displayName: '亮粉色', hex: '#e8789a', materialTags: ['solid'] },
  { id: 43, brandCode: 'B43', displayName: '金色', hex: '#c9a142', materialTags: ['solid'] },
  { id: 44, brandCode: 'B44', displayName: '银灰色', hex: '#aeb6b3', materialTags: ['solid'] },
  { id: 45, brandCode: 'B45', displayName: '墨绿色', hex: '#29423b', materialTags: ['solid'] },
  { id: 46, brandCode: 'B46', displayName: '藏青色', hex: '#273f63', materialTags: ['solid'] },
  { id: 47, brandCode: 'B47', displayName: '炭灰色', hex: '#4c504e', materialTags: ['solid'] },
  { id: 48, brandCode: 'B48', displayName: '象牙白', hex: '#f3eee1', materialTags: ['solid'] },
]

export function getPaletteColor(colorId: number): PaletteColor | undefined {
  return basicPalette.find((color) => color.id === colorId)
}
