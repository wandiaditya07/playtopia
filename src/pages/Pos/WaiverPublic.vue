<template>
  <div class="waiver-page min-vh-100 py-2 py-sm-4 px-2 px-sm-3 d-flex align-items-start align-items-sm-center justify-content-center">
    <div class="waiver-card card border-0 shadow-lg w-100" style="max-width: 520px; border-radius: 18px; overflow: hidden;">
      <!-- Top Brand Header -->
      <div class="waiver-header text-center p-3 p-sm-4 text-white">
        <div class="bg-white d-inline-block px-3 py-2 rounded-3 mb-2 shadow-sm">
          <img :src="PlaytopiaLogo" alt="Playtopia" style="height: 32px; object-fit: contain;" />
        </div>
        <h5 class="fw-bold mb-0">Form Registrasi &amp; Waiver</h5>
      </div>

      <div class="card-body p-3 p-sm-4">
        <!-- SUCCESS STATE -->
        <div v-if="savedWaiver" class="text-center">
          <h5 class="fw-bold text-success mb-3">Registrasi Berhasil</h5>

          <div v-if="savedWaiver.photo_url" class="mb-2">
            <img
              :src="savedWaiver.photo_url"
              alt="Foto Selfie"
              class="rounded-circle border border-3 border-primary-subtle shadow-sm"
              style="width: 88px; height: 88px; object-fit: cover;"
            />
          </div>

          <h5 class="fw-bold text-dark mb-1">{{ savedWaiver.parent_name }}</h5>
          <div class="text-muted small mb-3 font-monospace">{{ savedWaiver.phone }}</div>

          <div class="text-start bg-light p-3 rounded-3 border mb-3">
            <div class="small fw-bold text-secondary text-uppercase mb-2">Daftar Anak:</div>
            <div
              v-for="(ch, idx) in savedWaiver.children"
              :key="idx"
              class="d-flex justify-content-between align-items-center py-1 border-bottom last-border-0"
            >
              <span class="fw-semibold text-dark">{{ idx + 1 }}. {{ ch.name }}</span>
              <span class="badge bg-white text-secondary border">{{ ch.age }} Tahun</span>
            </div>
          </div>

          <div class="text-muted small mb-3">
            Sebutkan No. HP Anda saat melakukan transaksi di kasir.
          </div>

          <div class="d-flex gap-2">
            <button type="button" class="btn waiver-btn-outline w-50 fw-semibold" @click="editCurrentWaiver">
              Ubah / Tambah Anak
            </button>
            <button type="button" class="btn waiver-btn-primary w-50 fw-semibold" @click="resetForm">
              Isi Baru
            </button>
          </div>
        </div>

        <!-- FORM STATE -->
        <form v-else @submit.prevent="submitWaiver">
          <!-- Quick Lookup -->
          <div class="p-3 rounded-3 bg-light border mb-3">
            <label class="form-label small fw-bold text-dark mb-1">Sudah Pernah Mengisi?</label>
            <div class="input-group input-group-sm">
              <input
                v-model.trim="lookupQuery"
                type="tel"
                inputmode="tel"
                class="form-control"
                placeholder="Ketik No. HP..."
                @keyup.enter.prevent="lookupExisting"
              />
              <button
                type="button"
                class="btn waiver-btn-outline fw-semibold px-3"
                :disabled="lookingUp || !lookupQuery"
                @click="lookupExisting"
              >
                {{ lookingUp ? '...' : 'Cek' }}
              </button>
            </div>
            <small v-if="lookupMsg" class="d-block mt-1 text-primary fw-medium" style="font-size: 11.5px;">
              {{ lookupMsg }}
            </small>
          </div>

          <div v-if="errorMsg" class="alert alert-danger py-2 px-3 small mb-3">
            {{ errorMsg }}
          </div>

          <!-- Data Orang Tua -->
          <div class="mb-3">
            <label class="form-label small fw-bold text-dark mb-1">Nama Lengkap Orang Tua / Pendamping <span class="text-danger">*</span></label>
            <input
              v-model.trim="form.parent_name"
              type="text"
              class="form-control"
              placeholder="Contoh: Ibu Rina / Bapak Andi"
              required
            />
          </div>

          <div class="row g-2 mb-3">
            <div class="col-12 col-sm-7">
              <label class="form-label small fw-bold text-dark mb-1">Nomor WhatsApp / HP <span class="text-danger">*</span></label>
              <input
                v-model.trim="form.phone"
                type="tel"
                inputmode="tel"
                class="form-control font-monospace"
                placeholder="08123456789"
                required
              />
            </div>
            <div class="col-12 col-sm-5">
              <label class="form-label small fw-bold text-dark mb-1">Email (Opsional)</label>
              <input
                v-model.trim="form.email"
                type="email"
                class="form-control"
                placeholder="email@gmail.com"
              />
            </div>
          </div>

          <!-- Daftar Nama Anak -->
          <div class="mb-3">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <label class="form-label small fw-bold text-dark m-0">
                Data Nama Anak (Tampil di Timer) <span class="text-danger">*</span>
              </label>
              <button
                type="button"
                class="btn btn-sm btn-outline-primary py-1 px-2 fw-semibold"
                style="font-size: 12px;"
                @click="addChildRow"
              >
                + Tambah Anak
              </button>
            </div>

            <div
              v-for="(child, index) in form.children"
              :key="index"
              class="d-flex gap-2 align-items-center mb-2"
            >
              <div class="flex-grow-1" style="min-width: 0;">
                <input
                  v-model.trim="child.name"
                  type="text"
                  class="form-control"
                  :placeholder="`Nama Anak #${index + 1}`"
                  required
                />
              </div>
              <div style="width: 96px; flex-shrink: 0;">
                <div class="input-group">
                  <input
                    v-model.number="child.age"
                    type="number"
                    inputmode="numeric"
                    min="1"
                    max="17"
                    class="form-control text-center px-1"
                  />
                  <span class="input-group-text px-2 small">Thn</span>
                </div>
              </div>
              <button
                v-if="form.children.length > 1"
                type="button"
                class="btn btn-outline-danger btn-sm px-2 flex-shrink-0"
                style="min-height: 38px;"
                title="Hapus baris"
                @click="removeChildRow(index)"
              >
                ✕
              </button>
            </div>
          </div>

          <!-- Wajib Lampirkan Foto Selfie Muka -->
          <div class="mb-3">
            <label class="form-label small fw-bold text-dark mb-1">
              Foto Selfie Muka <span class="text-danger">*</span>
            </label>
            <input
              ref="galleryInputRef"
              type="file"
              accept="image/*"
              class="d-none"
              @change="onGallerySelected"
            />
            <div
              class="p-3 rounded-3 border"
              :class="form.photo_url ? 'bg-white border-success-subtle' : 'bg-light text-center'"
              style="border-style: dashed !important;"
            >
              <div v-if="form.photo_url" class="d-flex align-items-center justify-content-between gap-3">
                <div class="d-flex align-items-center gap-3">
                  <img
                    :src="form.photo_url"
                    alt="Preview Selfie"
                    class="rounded-3 border shadow-sm flex-shrink-0"
                    style="width: 68px; height: 68px; object-fit: cover;"
                  />
                  <div class="fw-semibold text-success small">Foto terlampir</div>
                </div>
                <button
                  type="button"
                  class="btn waiver-btn-outline btn-sm fw-semibold px-3"
                  :disabled="photoBusy"
                  @click="showCameraModal = true"
                >
                  {{ photoBusy ? 'Memproses...' : 'Ganti Foto' }}
                </button>
              </div>
              <div v-else>
                <button
                  type="button"
                  class="btn waiver-btn-primary fw-semibold px-4 py-2 w-100"
                  :disabled="photoBusy"
                  @click="showCameraModal = true"
                >
                  {{ photoBusy ? 'Memproses Foto...' : 'Ambil Foto Selfie' }}
                </button>
              </div>
            </div>
          </div>

          <!-- Peraturan & Checkbox Persetujuan -->
          <div class="p-3 rounded-3 border bg-light mb-3" style="font-size: 12px;">
            <div class="fw-bold text-dark mb-1">Syarat &amp; Ketentuan Bermain:</div>
            <ul class="mb-2 ps-3 text-secondary" style="line-height: 1.5;">
              <li>Anak wajib didampingi orang tua/wali dan memakai kaus kaki anti-slip di area bermain.</li>
              <li>Toleransi waktu keluar adalah 10 menit; kelebihan di atas 10 menit dikenakan biaya tambahan 1 jam.</li>
              <li>Maksimal izin keluar-masuk ke toilet adalah 2 kali per tiket.</li>
              <li>Orang tua bertanggung jawab penuh atas keselamatan anak selama bermain.</li>
            </ul>

            <div class="form-check mt-2 pt-2 border-top">
              <input
                id="agree-waiver-check"
                v-model="form.agreed"
                class="form-check-input"
                type="checkbox"
                required
              />
              <label class="form-check-label fw-bold text-dark" for="agree-waiver-check" style="cursor: pointer;">
                Saya menyetujui syarat &amp; ketentuan bermain di atas.
              </label>
            </div>
          </div>

          <button
            type="submit"
            class="btn waiver-btn-primary w-100 py-2 fw-bold shadow-sm"
            style="font-size: 15px; border-radius: 10px;"
            :disabled="submitting || photoBusy || !form.agreed || !form.photo_url"
          >
            {{ submitting ? 'Menyimpan...' : 'Simpan Data Waiver' }}
          </button>
        </form>
      </div>
    </div>

    <SelfieCameraModal
      v-model="showCameraModal"
      @captured="onCameraCaptured"
      @fallback-gallery="openGalleryPicker"
    />
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { api } from '@/utils/posApi'
import { compressSelfieFile } from '@/utils/photoCompress'
import SelfieCameraModal from '@/components/PosLayout/SelfieCameraModal.vue'
import PlaytopiaLogo from '@/assets/playtopia-logo.png'

const savedWaiver = ref(null)
const submitting = ref(false)
const photoBusy = ref(false)
const showCameraModal = ref(false)
const lookingUp = ref(false)
const lookupQuery = ref('')
const lookupMsg = ref('')
const errorMsg = ref('')
const galleryInputRef = ref(null)

const form = reactive({
  parent_name: '',
  phone: '',
  email: '',
  photo_url: '',
  children: [{ name: '', age: 5 }],
  agreed: false
})

function openGalleryPicker() {
  galleryInputRef.value?.click()
}

function onCameraCaptured(dataUrl) {
  errorMsg.value = ''
  form.photo_url = dataUrl
}

async function onGallerySelected(e) {
  const file = e.target.files?.[0]
  if (!file) return
  photoBusy.value = true
  errorMsg.value = ''
  try {
    form.photo_url = await compressSelfieFile(file)
  } catch (err) {
    errorMsg.value = err.message || 'Gagal memproses foto dari galeri.'
  } finally {
    photoBusy.value = false
    e.target.value = ''
  }
}

function addChildRow() {
  form.children.push({ name: '', age: 5 })
}

function removeChildRow(idx) {
  if (form.children.length > 1) {
    form.children.splice(idx, 1)
  }
}

async function lookupExisting() {
  if (!lookupQuery.value) return
  lookingUp.value = true
  lookupMsg.value = ''
  errorMsg.value = ''
  try {
    const res = await api(`/waivers/public/lookup?q=${encodeURIComponent(lookupQuery.value)}`, { auth: false })
    if (res.success && res.data) {
      savedWaiver.value = res.data
    } else {
      lookupMsg.value = 'Nomor HP belum terdaftar. Silakan isi form di bawah ini (cukup 1 kali).'
      if (/^\d+$/.test(lookupQuery.value)) {
        form.phone = lookupQuery.value
      }
    }
  } catch (err) {
    errorMsg.value = err.message || 'Gagal mengecek data waiver.'
  } finally {
    lookingUp.value = false
  }
}

function editCurrentWaiver() {
  if (!savedWaiver.value) return
  form.parent_name = savedWaiver.value.parent_name || ''
  form.phone = savedWaiver.value.phone || ''
  form.email = savedWaiver.value.email || ''
  form.photo_url = savedWaiver.value.photo_url || ''
  form.children = Array.isArray(savedWaiver.value.children) && savedWaiver.value.children.length > 0
    ? savedWaiver.value.children.map(c => ({ name: c.name, age: c.age || 5 }))
    : [{ name: '', age: 5 }]
  form.agreed = true
  savedWaiver.value = null
}

function resetForm() {
  form.parent_name = ''
  form.phone = ''
  form.email = ''
  form.photo_url = ''
  form.children = [{ name: '', age: 5 }]
  form.agreed = false
  lookupQuery.value = ''
  lookupMsg.value = ''
  errorMsg.value = ''
  savedWaiver.value = null
}

async function submitWaiver() {
  errorMsg.value = ''
  if (!form.photo_url) {
    errorMsg.value = 'Foto selfie muka wajib dilampirkan saat mengisi form waiver.'
    return
  }
  submitting.value = true
  try {
    const res = await api('/waivers/public', {
      method: 'POST',
      auth: false,
      body: {
        parent_name: form.parent_name,
        phone: form.phone,
        email: form.email,
        photo_url: form.photo_url,
        children: form.children,
        agreed: form.agreed
      }
    })
    if (res.success && res.data) {
      savedWaiver.value = res.data
    }
  } catch (err) {
    errorMsg.value = err.message || 'Gagal menyimpan registrasi waiver.'
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.waiver-page {
  background: linear-gradient(135deg, #e0f2fe 0%, #f0f9ff 50%, #fce7f3 100%);
  padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
}

.waiver-header {
  background: linear-gradient(135deg, #00364d 0%, #0284c7 100%);
}

.waiver-btn-primary {
  background-color: #0284c7 !important;
  border-color: #0284c7 !important;
  color: #ffffff !important;
  border-radius: 8px;
}

.waiver-btn-primary:hover:not(:disabled) {
  background-color: #0369a1 !important;
  border-color: #0369a1 !important;
  color: #ffffff !important;
}

.waiver-btn-primary:disabled {
  background-color: #94a3b8 !important;
  border-color: #94a3b8 !important;
  color: #ffffff !important;
  opacity: 0.75;
}

.waiver-btn-outline {
  background-color: #ffffff !important;
  border: 1px solid #0284c7 !important;
  color: #0284c7 !important;
  border-radius: 8px;
}

.waiver-btn-outline:hover:not(:disabled) {
  background-color: #f0f9ff !important;
  color: #0369a1 !important;
}

@media (max-width: 575.98px) {
  .waiver-card {
    border-radius: 14px !important;
  }

  .waiver-card :deep(.form-control),
  .waiver-card :deep(.btn) {
    font-size: 15px;
    min-height: 42px;
  }

  .waiver-card :deep(.btn-sm) {
    font-size: 13px;
    min-height: 36px;
  }
}
</style>

