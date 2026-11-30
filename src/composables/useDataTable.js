import { ref, computed, watch } from 'vue'

/**
 * Reusable client-side DataTable state: search, column sorting, and pagination.
 * Preserves the full filteredRows array so CSV exports include all matching rows.
 */
export function useDataTable(sourceRef, options = {}) {
  const {
    searchFields = [],
    defaultSortKey = '',
    defaultSortDir = 'asc',
    defaultPerPage = 10,
    perPageOptions = [10, 25, 50, 100]
  } = options

  const search = ref('')
  const sortKey = ref(defaultSortKey)
  const sortDir = ref(defaultSortDir)
  const perPage = ref(defaultPerPage)
  const page = ref(1)

  const filteredRows = computed(() => {
    const rows = Array.isArray(sourceRef.value) ? sourceRef.value : []
    const q = search.value.trim().toLowerCase()
    if (!q || searchFields.length === 0) return rows

    return rows.filter((row) =>
      searchFields.some((field) => {
        const val = typeof field === 'function' ? field(row) : row?.[field]
        return String(val ?? '').toLowerCase().includes(q)
      })
    )
  })

  const sortedRows = computed(() => {
    const rows = filteredRows.value
    const key = sortKey.value
    if (!key) return rows

    const dir = sortDir.value === 'desc' ? -1 : 1
    return [...rows].sort((a, b) => {
      const va = typeof key === 'function' ? key(a) : a?.[key]
      const vb = typeof key === 'function' ? key(b) : b?.[key]

      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1

      const na = Number(va)
      const nb = Number(vb)
      const bothNum =
        typeof va !== 'boolean' &&
        typeof vb !== 'boolean' &&
        va !== '' &&
        vb !== '' &&
        !Number.isNaN(na) &&
        !Number.isNaN(nb)

      if (bothNum) {
        return (na - nb) * dir
      }
      return String(va).localeCompare(String(vb), 'id', { numeric: true, sensitivity: 'base' }) * dir
    })
  })

  const totalItems = computed(() => sortedRows.value.length)
  const totalPages = computed(() => Math.max(1, Math.ceil(totalItems.value / Math.max(1, Number(perPage.value) || 10))))

  watch([totalItems, perPage], () => {
    if (page.value > totalPages.value) {
      page.value = totalPages.value
    }
    if (page.value < 1) {
      page.value = 1
    }
  })

  watch(search, () => {
    page.value = 1
  })

  const paginatedRows = computed(() => {
    const size = Math.max(1, Number(perPage.value) || 10)
    const start = (page.value - 1) * size
    return sortedRows.value.slice(start, start + size)
  })

  const startItem = computed(() => {
    if (totalItems.value === 0) return 0
    return (page.value - 1) * (Number(perPage.value) || 10) + 1
  })

  const endItem = computed(() => {
    if (totalItems.value === 0) return 0
    return Math.min(totalItems.value, page.value * (Number(perPage.value) || 10))
  })

  function toggleSort(key) {
    if (!key) return
    if (sortKey.value === key) {
      sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
    } else {
      sortKey.value = key
      sortDir.value = 'asc'
    }
    page.value = 1
  }

  return {
    search,
    sortKey,
    sortDir,
    perPage,
    perPageOptions,
    page,
    filteredRows,
    sortedRows,
    paginatedRows,
    totalItems,
    totalPages,
    startItem,
    endItem,
    toggleSort
  }
}
