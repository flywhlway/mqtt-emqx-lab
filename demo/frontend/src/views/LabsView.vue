<script setup lang="ts">
// 分步实验：/labs 是目录，/labs/:id 是某个实验的运行页。运行状态放在模块级，切走再回来进度还在。
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import LabCatalog from '@/components/labs/LabCatalog.vue'
import LabRunner from '@/components/labs/LabRunner.vue'
import { labById } from '@/labs'

defineOptions({ name: 'LabsView' })
const route = useRoute()
// 被 KeepAlive 缓存后路由可能已经切到别的页面，这里只认 labs 路由的参数，切走时保持原样
const labId = ref<string | undefined>()
watch(() => [route.name, route.params.id] as const, ([name, id]) => {
  if (name === 'labs') labId.value = (id as string) || undefined
}, { immediate: true })
const def = computed(() => labById(labId.value))
</script>

<template>
  <div class="page">
    <LabRunner v-if="def" :key="def.id" :def="def" />
    <template v-else>
      <div v-if="labId" class="note warn">没有找到 ID 为「{{ labId }}」的实验，下面是全部实验。</div>
      <LabCatalog />
    </template>
  </div>
</template>
