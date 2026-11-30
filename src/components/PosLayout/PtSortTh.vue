<template>
  <th
    class="pt-sort-th"
    :class="[alignClass, { active: activeKey === sortKey }]"
    role="button"
    tabindex="0"
    @click="$emit('sort', sortKey)"
    @keydown.enter.prevent="$emit('sort', sortKey)"
  >
    <span class="d-inline-flex align-items-center gap-1">
      <span>{{ label }}</span>
      <svg
        width="11"
        height="11"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="pt-sort-icon"
      >
        <path
          d="M5 6L8 3L11 6"
          :opacity="activeKey === sortKey && dir === 'asc' ? 1 : 0.35"
        />
        <path
          d="M5 10L8 13L11 10"
          :opacity="activeKey === sortKey && dir === 'desc' ? 1 : 0.35"
        />
      </svg>
    </span>
  </th>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  label: { type: String, required: true },
  sortKey: { type: String, required: true },
  activeKey: { type: String, default: '' },
  dir: { type: String, default: 'asc' },
  align: { type: String, default: 'left' }
})

defineEmits(['sort'])

const alignClass = computed(() => {
  if (props.align === 'right') return 'text-end'
  if (props.align === 'center') return 'text-center'
  return ''
})
</script>

<style scoped>
.pt-sort-th {
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}

.pt-sort-th:hover {
  color: #0284c7 !important;
}

.pt-sort-th.active {
  color: #0284c7 !important;
}
</style>
