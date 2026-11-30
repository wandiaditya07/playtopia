<template>
  <div class="pt-dt-toolbar d-flex flex-wrap justify-content-between align-items-center gap-2 px-3 py-2 border-bottom bg-light-subtle">
    <div class="d-flex flex-wrap align-items-center gap-2">
      <label class="d-inline-flex align-items-center gap-1 small text-secondary mb-0">
        <span>Tampilkan</span>
        <select
          :value="perPage"
          class="form-select form-select-sm pt-dt-perpage"
          @change="$emit('update:perPage', Number($event.target.value))"
        >
          <option v-for="n in perPageOptions" :key="n" :value="n">{{ n }}</option>
        </select>
        <span>data</span>
      </label>
      <slot name="filters" />
    </div>

    <div class="d-flex flex-wrap align-items-center gap-2">
      <slot name="actions" />
      <div v-if="showSearch" class="input-group input-group-sm pt-dt-search-wrap">
        <span class="input-group-text bg-white border-end-0 text-muted">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </span>
        <input
          :value="search"
          type="text"
          class="form-control border-start-0 ps-0"
          :placeholder="searchPlaceholder"
          @input="$emit('update:search', $event.target.value)"
        >
        <button
          v-if="search"
          type="button"
          class="btn btn-outline-secondary border-start-0"
          title="Bersihkan pencarian"
          @click="$emit('update:search', '')"
        >
          &times;
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  perPage: { type: Number, default: 10 },
  perPageOptions: { type: Array, default: () => [10, 25, 50, 100] },
  search: { type: String, default: '' },
  showSearch: { type: Boolean, default: true },
  searchPlaceholder: { type: String, default: 'Cari data...' }
})

defineEmits(['update:perPage', 'update:search'])
</script>

<style scoped>
.pt-dt-perpage {
  width: auto;
  min-width: 68px;
  font-size: 12.5px;
}

.pt-dt-search-wrap {
  width: 230px;
}

@media (max-width: 575.98px) {
  .pt-dt-search-wrap {
    width: 100%;
  }
}
</style>
