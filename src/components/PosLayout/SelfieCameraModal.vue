<template>
  <div
    v-if="modelValue"
    class="pt-cam-overlay"
    @click.self="closeModal"
  >
    <div class="pt-cam-sheet shadow-lg">
      <!-- Header -->
      <div class="pt-cam-header">
        <div>
          <div class="fw-bold text-white" style="font-size: 15px;">Ambil Foto Selfie</div>
          <div class="text-white-50" style="font-size: 11.5px;">Posisikan wajah di tengah bingkai kamera</div>
        </div>
        <button
          type="button"
          class="btn btn-sm btn-outline-light px-3"
          @click="closeModal"
        >
          Tutup
        </button>
      </div>

      <!-- Camera / Preview Viewport -->
      <div class="pt-cam-stage">
        <div v-if="cameraError" class="pt-cam-fallback text-center p-4">
          <div class="fw-semibold text-white mb-2">Kamera Tidak Dapat Diakses</div>
          <div class="text-white-50 small mb-3">{{ cameraError }}</div>
          <div class="d-flex flex-column gap-2 w-100" style="max-width: 260px; margin: 0 auto;">
            <button
              type="button"
              class="btn btn-primary btn-sm fw-semibold py-2"
              @click="startCamera"
            >
              Coba Buka Kamera Lagi
            </button>
            <button
              type="button"
              class="btn btn-outline-light btn-sm fw-semibold py-2"
              @click="useGalleryFallback"
            >
              Upload Foto dari Galeri
            </button>
          </div>
        </div>

        <template v-else-if="snapshotUrl">
          <img
            :src="snapshotUrl"
            alt="Hasil Foto Selfie"
            class="pt-cam-media"
          />
        </template>

        <template v-else>
          <video
            ref="videoRef"
            autoplay
            muted
            playsinline
            class="pt-cam-media"
            :class="{ 'pt-cam-mirrored': facingMode === 'user' }"
          />
          <div v-if="initializing" class="pt-cam-loading">
            <div class="spinner-border spinner-border-sm text-light me-2" role="status" />
            <span class="small text-white">Membuka kamera...</span>
          </div>
          <div v-else class="pt-cam-guide" aria-hidden="true" />
        </template>
      </div>

      <!-- Controls -->
      <div class="pt-cam-footer">
        <div v-if="snapshotUrl" class="d-flex gap-2 w-100">
          <button
            type="button"
            class="btn btn-outline-light flex-fill py-2 fw-semibold"
            @click="retakePhoto"
          >
            Foto Ulang
          </button>
          <button
            type="button"
            class="btn btn-success flex-fill py-2 fw-bold"
            @click="confirmPhoto"
          >
            Pakai Foto Ini
          </button>
        </div>

        <div v-else class="d-flex align-items-center justify-content-between gap-2 w-100">
          <button
            type="button"
            class="btn btn-outline-light btn-sm px-3 py-2"
            @click="useGalleryFallback"
          >
            Galeri
          </button>

          <button
            type="button"
            class="pt-cam-shutter"
            :disabled="initializing || !!cameraError"
            title="Ambil Foto"
            @click="snapPhoto"
          >
            <span class="pt-cam-shutter-inner" />
          </button>

          <button
            type="button"
            class="btn btn-outline-light btn-sm px-3 py-2"
            :disabled="initializing"
            @click="flipCamera"
          >
            {{ facingMode === 'user' ? 'Kamera Blkg' : 'Kamera Dpn' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onUnmounted, nextTick } from 'vue'
import { captureVideoFrameAsJpeg } from '@/utils/photoCompress'

const props = defineProps({
  modelValue: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'captured', 'fallback-gallery'])

const videoRef = ref(null)
const initializing = ref(false)
const cameraError = ref('')
const snapshotUrl = ref('')
const facingMode = ref('user')
let activeStream = null

function stopCamera() {
  if (activeStream) {
    for (const track of activeStream.getTracks()) {
      track.stop()
    }
    activeStream = null
  }
  if (videoRef.value) {
    videoRef.value.srcObject = null
  }
}

async function startCamera() {
  stopCamera()
  cameraError.value = ''
  snapshotUrl.value = ''
  initializing.value = true

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    initializing.value = false
    cameraError.value = 'Browser atau koneksi saat ini belum mendukung akses kamera langsung (pastikan izin kamera aktif atau gunakan HTTPS).'
    return
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode.value },
        width: { ideal: 720 },
        height: { ideal: 960 }
      },
      audio: false
    })

    if (!props.modelValue) {
      for (const track of stream.getTracks()) track.stop()
      return
    }

    activeStream = stream
    await nextTick()
    if (videoRef.value) {
      videoRef.value.srcObject = stream
      await videoRef.value.play().catch(() => {})
    }
  } catch (err) {
    if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
      cameraError.value = 'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser atau pilih foto dari galeri.'
    } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
      cameraError.value = 'Perangkat kamera tidak ditemukan. Silakan upload foto dari galeri.'
    } else {
      cameraError.value = 'Gagal menyalakan kamera. Silakan coba lagi atau upload foto dari galeri.'
    }
  } finally {
    initializing.value = false
  }
}

function flipCamera() {
  facingMode.value = facingMode.value === 'user' ? 'environment' : 'user'
  startCamera()
}

function snapPhoto() {
  try {
    snapshotUrl.value = captureVideoFrameAsJpeg(videoRef.value, {
      maxDimension: 640,
      quality: 0.75,
      mirrorHorizontal: facingMode.value === 'user'
    })
    stopCamera()
  } catch (err) {
    cameraError.value = err.message || 'Gagal mengambil gambar.'
  }
}

function retakePhoto() {
  snapshotUrl.value = ''
  startCamera()
}

function confirmPhoto() {
  if (!snapshotUrl.value) return
  emit('captured', snapshotUrl.value)
  closeModal()
}

function useGalleryFallback() {
  closeModal()
  emit('fallback-gallery')
}

function closeModal() {
  stopCamera()
  snapshotUrl.value = ''
  cameraError.value = ''
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen) {
      startCamera()
    } else {
      stopCamera()
    }
  }
)

onUnmounted(() => {
  stopCamera()
})
</script>

<style scoped>
.pt-cam-overlay {
  position: fixed;
  inset: 0;
  z-index: 2100;
  background: rgba(15, 23, 42, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
}

.pt-cam-sheet {
  width: 100%;
  max-width: 440px;
  background: #0f172a;
  border-radius: 18px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.pt-cam-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  background: #0f172a;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.pt-cam-stage {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  max-height: 62dvh;
  background: #020617;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.pt-cam-media {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.pt-cam-mirrored {
  transform: scaleX(-1);
}

.pt-cam-guide {
  position: absolute;
  width: 62%;
  max-width: 240px;
  aspect-ratio: 1 / 1.18;
  border: 2px dashed rgba(255, 255, 255, 0.65);
  border-radius: 50%;
  box-shadow: 0 0 0 9999px rgba(2, 6, 23, 0.35);
  pointer-events: none;
}

.pt-cam-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(2, 6, 23, 0.55);
}

.pt-cam-fallback {
  width: 100%;
}

.pt-cam-footer {
  padding: 14px 16px calc(14px + env(safe-area-inset-bottom, 0px));
  background: #0f172a;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.pt-cam-shutter {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  border: 4px solid #ffffff;
  background: transparent;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 0.12s ease;
}

.pt-cam-shutter:active:not(:disabled) {
  transform: scale(0.92);
}

.pt-cam-shutter:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pt-cam-shutter-inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: #ffffff;
  display: block;
}

@media (max-width: 575.98px) {
  .pt-cam-overlay {
    padding: 0;
  }

  .pt-cam-sheet {
    max-width: 100%;
    height: 100dvh;
    border-radius: 0;
    border: none;
  }

  .pt-cam-stage {
    flex: 1;
    aspect-ratio: auto;
    max-height: none;
  }
}
</style>
