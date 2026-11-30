<template>
  <div
    v-if="photoUrl"
    class="pt-photo-backdrop d-print-none"
    @click.self="$emit('close')"
  >
    <div class="card shadow-lg border-0 overflow-hidden" style="max-width: 420px; width: 100%; border-radius: 14px;">
      <div class="card-header bg-white d-flex justify-content-between align-items-center py-2 px-3">
        <div class="fw-semibold text-dark small">
          {{ title || 'Foto Selfie Pengunjung' }}
        </div>
        <button type="button" class="btn-close btn-sm" @click="$emit('close')" />
      </div>
      <div class="card-body p-3 text-center bg-light">
        <img
          :src="photoUrl"
          :alt="title || 'Foto Selfie'"
          class="img-fluid rounded border shadow-sm"
          style="max-height: 380px; object-fit: contain;"
        />
        <div v-if="subtitle" class="text-muted small mt-2">{{ subtitle }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  photoUrl: { type: String, default: '' },
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' }
})

defineEmits(['close'])
</script>

<style scoped>
.pt-photo-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2050;
  background: rgba(15, 23, 42, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
</style>
