<template>
  <div
    v-if="totalItems > 0"
    class="pt-dt-footer d-flex flex-wrap justify-content-between align-items-center gap-2 px-3 py-2 border-top bg-white"
  >
    <div class="small text-muted">
      Menampilkan <strong class="text-dark">{{ startItem }}</strong>–<strong class="text-dark">{{ endItem }}</strong> dari <strong class="text-dark">{{ totalItems }}</strong> data
    </div>

    <nav v-if="totalPages > 1" aria-label="Navigasi Halaman Tabel">
      <ul class="pagination pagination-sm mb-0 pt-dt-pagination">
        <li class="page-item" :class="{ disabled: page <= 1 }">
          <button type="button" class="page-link" title="Halaman Pertama" :disabled="page <= 1" @click="$emit('update:page', 1)">
            &laquo;
          </button>
        </li>
        <li class="page-item" :class="{ disabled: page <= 1 }">
          <button type="button" class="page-link" title="Sebelumnya" :disabled="page <= 1" @click="$emit('update:page', page - 1)">
            &lsaquo;
          </button>
        </li>
        <li
          v-for="item in pageItems"
          :key="item.key"
          class="page-item"
          :class="{ active: item.num === page, disabled: item.ellipsis }"
        >
          <span v-if="item.ellipsis" class="page-link">...</span>
          <button
            v-else
            type="button"
            class="page-link"
            @click="$emit('update:page', item.num)"
          >
            {{ item.num }}
          </button>
        </li>
        <li class="page-item" :class="{ disabled: page >= totalPages }">
          <button type="button" class="page-link" title="Berikutnya" :disabled="page >= totalPages" @click="$emit('update:page', page + 1)">
            &rsaquo;
          </button>
        </li>
        <li class="page-item" :class="{ disabled: page >= totalPages }">
          <button type="button" class="page-link" title="Halaman Terakhir" :disabled="page >= totalPages" @click="$emit('update:page', totalPages)">
            &raquo;
          </button>
        </li>
      </ul>
    </nav>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  page: { type: Number, default: 1 },
  totalPages: { type: Number, default: 1 },
  totalItems: { type: Number, default: 0 },
  startItem: { type: Number, default: 0 },
  endItem: { type: Number, default: 0 }
})

defineEmits(['update:page'])

const pageItems = computed(() => {
  const total = props.totalPages
  const current = props.page
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => ({ key: `p-${idx + 1}`, num: idx + 1, ellipsis: false }))
  }

  const out = []
  const pushPage = (num) => out.push({ key: `p-${num}`, num, ellipsis: false })
  const pushDots = (id) => out.push({ key: `d-${id}`, ellipsis: true })

  pushPage(1)
  if (current > 3) pushDots('l')

  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  for (let i = start; i <= end; i += 1) {
    pushPage(i)
  }

  if (current < total - 2) pushDots('r')
  pushPage(total)
  return out
})
</script>

<style scoped>
.pt-dt-footer {
  border-bottom-left-radius: inherit;
  border-bottom-right-radius: inherit;
}

.pt-dt-pagination .page-link {
  color: #334155;
  border-color: #e2e8f0;
  font-size: 12px;
  min-width: 30px;
  text-align: center;
  padding: 4px 8px;
}

.pt-dt-pagination .page-item.active .page-link {
  background-color: #0284c7;
  border-color: #0284c7;
  color: #ffffff;
  font-weight: 600;
}

.pt-dt-pagination .page-link:focus {
  box-shadow: none;
}
</style>
