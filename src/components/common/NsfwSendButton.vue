<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useSettingsStore } from '@/stores'
import {
  getNsfwCallStatus,
  subscribeNsfwCallStatus,
  type NsfwCallStatus
} from '@/services/ai/nsfwPrompt'

/**
 * 发送按钮旁的 NSFW 调用按钮。
 * - 点击：强制每次模型请求都追加 NSFW 场景描写规范 / 恢复自动检测
 * - 显示：最近一次真实模型请求是否追加了 NSFW 规范
 */
const settings = useSettingsStore()
const forced = computed(() => settings.config.nsfwForce === true)
const lastApplied = ref(getNsfwCallStatus().applied)
let unsubscribe: (() => void) | undefined

onMounted(() => {
  unsubscribe = subscribeNsfwCallStatus((status: NsfwCallStatus) => {
    lastApplied.value = status.applied
  })
})

onBeforeUnmount(() => {
  unsubscribe?.()
})

const state = computed<'forced' | 'auto' | 'idle'>(() => {
  if (forced.value) return 'forced'
  return lastApplied.value ? 'auto' : 'idle'
})

const label = computed(() => {
  if (state.value === 'forced') return 'NSFW 已调用'
  if (state.value === 'auto') return 'NSFW 自动'
  return 'NSFW'
})

const tip = computed(() => {
  if (state.value === 'forced') return '每次发送都会追加 NSFW 场景描写规范；点击恢复自动检测'
  if (state.value === 'auto') return '最近一次发送检测到成人情节，已追加 NSFW 规范；点击强制每次调用'
  return '未检测到成人情节。点击开启后，每次发送都会追加 NSFW 场景描写规范'
})

function toggle() {
  settings.update({ nsfwForce: !forced.value })
}
</script>

<template>
  <button
    type="button"
    class="nsfw-toggle"
    :class="state"
    :aria-pressed="forced"
    :aria-label="label"
    :title="tip"
    @click.stop="toggle"
    @mousedown.stop
  >
    <span class="nsfw-dot" aria-hidden="true" />
    <span>{{ label }}</span>
  </button>
</template>

<style scoped>
.nsfw-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border: 1px solid var(--nb-line-2);
  border-radius: 6px;
  background: transparent;
  color: var(--nb-t3);
  font-size: 11px;
  font-weight: 650;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition: color 0.16s ease, border-color 0.16s ease, background 0.16s ease;
}
.nsfw-toggle:hover {
  color: var(--nb-t1);
  border-color: var(--nb-line-3);
  background: var(--nb-bg-3);
}
.nsfw-toggle:focus-visible {
  outline: 2px solid var(--nb-line-accent);
  outline-offset: 1px;
}
.nsfw-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.45;
  flex: 0 0 auto;
}
.nsfw-toggle.auto {
  color: var(--nb-warning);
  border-color: rgba(255, 180, 84, 0.42);
  background: rgba(255, 180, 84, 0.1);
}
.nsfw-toggle.auto .nsfw-dot {
  opacity: 0.9;
}
.nsfw-toggle.forced {
  color: var(--nb-danger);
  border-color: rgba(255, 92, 108, 0.5);
  background: var(--nb-danger-soft);
}
.nsfw-toggle.forced .nsfw-dot {
  opacity: 1;
  box-shadow: 0 0 6px currentColor;
}
</style>
