/** API equivalents of Minimal V4 and Qwen Edit V1. Only SaveImage is an output:
 * otherwise the client can return an input preview instead of the edited image. */
const binding = (role, id, field) => ({ role, nodeId: String(id), field })
const node = (class_type, inputs) => ({ class_type, inputs })
const link = (id, slot = 0) => [String(id), slot]

function profile(id, name, preset, prompt, bindings, summary) {
  return {
    id, name, model: id, models: [id], provider: 'custom',
    baseUrl: 'http://127.0.0.1:8188', apiKey: '',
    adapter: {
      type: 'comfyui-prompt', path: '/prompt', pollPath: '/history/{id}', authPrefix: '',
      moodyPreset: preset,
      workflowTemplate: JSON.stringify({ prompt }, null, 2),
      inputMap: {
        version: 1, kind: preset === 'krea2' ? 'text-to-image' : 'image-to-image',
        source: 'heuristic', summary, bindings
      }
    }
  }
}

function krea(id, name, unet_name) {
  return profile(id, name, 'krea2', {
    761: node('UNETLoader', { unet_name, weight_dtype: 'default' }),
    755: node('CLIPLoader', { clip_name: 'qwen3vl_4b_fp8_scaled.safetensors', type: 'krea2', device: 'default' }),
    757: node('VAELoader', { vae_name: 'qwen_image_vae.safetensors' }),
    627: node('CLIPTextEncode', { text: '', clip: link(755) }),
    763: node('ConditioningZeroOut', { conditioning: link(627) }),
    698: node('EmptyLatentImage', { width: 1088, height: 1920, batch_size: 1 }),
    599: node('KSamplerAdvanced', {
      model: link(761), positive: link(627), negative: link(763), latent_image: link(698),
      add_noise: 'enable', noise_seed: 1937, steps: 8, cfg: 1, sampler_name: 'euler_ancestral',
      scheduler: 'beta', start_at_step: 0, end_at_step: 8, return_with_leftover_noise: 'enable'
    }),
    829: node('VAEDecode', { samples: link(599), vae: link(757) }),
    732: node('SaveImage', { images: link(829), filename_prefix: 'Studio/' + id })
  }, [
    binding('prompt', 627, 'text'), binding('width', 698, 'width'),
    binding('height', 698, 'height'), binding('seed', 599, 'noise_seed')
  ], '纯文生图 · 画布宽高按 32 对齐 · 8 步随机种子。需要参考图时请选择 Qwen 编辑。')
}

export const moodyProfiles = [
  krea('moody-krea2-v7', 'Moody Krea2 Mix V7 · 文生图', 'Moody-Krea-Mix-v7_00002__clean_fp8.safetensors'),
  krea('moody-cutie-v4', 'Moody Cutie Mix V4 · 文生图', 'Moody-Cutie-Mix-V4_00001__clean_fp8.safetensors'),
  profile('moody-qwen21-edit', 'Moody Qwen 2.1 Edit · 1–8 图', 'qwen21-edit', {
    12: node('UNETLoader', { unet_name: 'qwen_image_2.1_turbo_int8_convrot.safetensors', weight_dtype: 'default' }),
    13: node('CLIPLoader', { clip_name: 'qwen3vl_8b_int8_convrot.safetensors', type: 'qwen_image', device: 'default' }),
    14: node('VAELoader', { vae_name: 'qwen_image_2.1_vae_bf16.safetensors' }),
    10: node('ModelAttentionBackend', { model: link(12), attention: 'comfy kitchen attention' }),
    24: node('QwenImage21Cache', { model: link(10), device: 'auto', dtype: 'default' }),
    20: node('LoadImage', { image: '' }),
    18: node('ImageScaleToTotalPixels', { image: link(20), upscale_method: 'lanczos', megapixels: 2, resolution_steps: 32 }),
    25: node('TextEncodeQwenImage21', {
      clip: link(13), vae: link(14), prompt: '', negative_prompt: '', resolution: 0, 'images.image_1': link(18)
    }),
    27: node('KSampler', {
      model: link(24), positive: link(25), negative: link(25, 1), latent_image: link(25, 2),
      seed: 1, steps: 8, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1
    }),
    15: node('VAEDecode', { samples: link(27), vae: link(14) }),
    59: node('SaveImage', { images: link(15), filename_prefix: 'Studio/moody-qwen21-edit' })
  }, [
    binding('prompt', 25, 'prompt'), binding('seed', 27, 'seed'),
    { ...binding('image', 20, 'image'), mediaMode: 'upload' }
  ], '上传 1–8 张图片，按输入顺序引用图1、图2等。图1决定画幅，默认每图 2 MP。')
]
