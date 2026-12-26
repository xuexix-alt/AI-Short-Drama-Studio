export const ratios = ['16:9', '9:16', '1:1', '3:4', '4:3', '2:3', '3:2', '21:9', '9:21'] as const
export const tiers = [0.5, 1, 1.5, 2, 4] as const
export type OutputRatio = typeof ratios[number] | 'source' | 'custom'
export type MoodyPreset = 'krea2' | 'qwen21-edit'
export interface MoodyOutput {
  ratio: OutputRatio
  mp: number
  width: number
  height: number
  seed: number | null
}
export type OutputProfiles = Record<string, MoodyOutput>
export const newSeed = () => Math.floor(Math.random() * 2 ** 48)
export const alignPixel = (n: number) => Math.min(8192, Math.max(32, Math.round(n / 32) * 32))

export function chooseRatio(current: MoodyOutput, ratio: OutputRatio, mp = current.mp): MoodyOutput {
  if (ratio === 'source') return { ...current, ratio, mp }
  const [w, h] = ratio === 'custom' ? [current.width, current.height] : ratio.split(':').map(Number)
  const scale = Math.sqrt(mp * 1024 ** 2 / (w * h))
  return { ...current, ratio, mp, width: alignPixel(w * scale), height: alignPixel(h * scale) }
}

export function outputFor(preset: MoodyPreset, id: string, defaults?: OutputProfiles, local?: OutputProfiles): MoodyOutput {
  return local?.[id] ?? defaults?.[id] ?? {
    ratio: preset === 'qwen21-edit' ? 'source' : '9:16',
    width: 1088, height: 1920, mp: 2, seed: null
  }
}

export function swapOutput(value: MoodyOutput): MoodyOutput {
  if (value.ratio === 'source') return value
  const reversed = value.ratio.split(':').reverse().join(':')
  return { ...value, ratio: ratios.find(r => r === reversed) ?? 'custom', width: value.height, height: value.width }
}

// The edit encoder derives its output shape from reference 1. Only that branch
// gets a fixed crop. Extra references keep their original aspect ratios.
export function sizeEditInputs(nodes: Record<string, any>, output: MoodyOutput) {
  for (const [key, link] of Object.entries(nodes['25'].inputs)) {
    if (!key.startsWith('images.image_') || !Array.isArray(link)) continue
    const branch = nodes[link[0]]
    if (branch?.class_type !== 'ImageScaleToTotalPixels') throw new Error('找不到参考图缩放节点')
    if (key === 'images.image_1' && output.ratio !== 'source') {
      branch.class_type = 'ImageScale'
      branch.inputs = {
        image: branch.inputs.image, upscale_method: branch.inputs.upscale_method,
        width: output.width, height: output.height, crop: 'center'
      }
    } else {
      branch.inputs.megapixels = output.mp
    }
  }
}
