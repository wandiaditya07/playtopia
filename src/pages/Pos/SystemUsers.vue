<template>
  <div class="pt-users-page">
    <!-- Top Page Bar -->
    <div class="pt-page-bar d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
      <div>
        <h5 class="mb-0 fw-semibold text-dark">Manajemen Pengguna</h5>
        <div class="text-muted" style="font-size: 12.5px;">
          Pengaturan akun pengguna, penugasan role akses, dan cabang outlet
        </div>
      </div>

      <div class="d-flex align-items-center gap-2">
        <button
          type="button"
          class="pt-btn-primary"
          :disabled="!auth.can('system.users', 'create')"
          @click="openCreateModal"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Tambah Pengguna</span>
        </button>

        <button
          type="button"
          class="pt-btn-outline"
          @click="loadUsers"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          <span>Refresh</span>
        </button>
      </div>
    </div>

    <div
      v-if="feedback"
      class="pt-alert mb-3 d-flex align-items-center justify-content-between"
      :class="feedback.type === 'danger' ? 'pt-alert-danger' : 'pt-alert-success'"
    >
      <span>{{ feedback.text }}</span>
      <button type="button" class="btn-close btn-sm" @click="feedback = null" />
    </div>

    <div class="pt-panel">
      <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="fw-semibold text-dark">Daftar Akun Pengguna</span>
          <span class="pt-tag">{{ usersDt.totalItems.value }} / {{ users.length }} Akun</span>
        </div>
        <div class="form-check form-switch mb-0">
          <input id="usr-arch-switch" v-model="showArchived" class="form-check-input" type="checkbox" @change="loadUsers">
          <label class="form-check-label small text-secondary" for="usr-arch-switch">Tampilkan Arsip</label>
        </div>
      </div>

      <PtTableControls
        v-model:per-page="usersDt.perPage.value"
        v-model:search="usersDt.search.value"
        :per-page-options="usersDt.perPageOptions"
        search-placeholder="Cari nama, email, outlet..."
      >
        <template #filters>
          <select v-model="roleFilter" class="form-select form-select-sm" style="width: 175px;">
            <option value="ALL">Semua Role / Group</option>
            <option v-for="r in roles" :key="r.id" :value="String(r.id)">{{ r.name }}</option>
          </select>
          <select v-model="statusFilter" class="form-select form-select-sm" style="width: 135px;">
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Nonaktif</option>
          </select>
        </template>
      </PtTableControls>

      <div class="table-responsive">
        <table class="table pt-table align-middle mb-0">
          <thead>
            <tr>
              <PtSortTh label="ID" sort-key="id" :active-key="usersDt.sortKey.value" :dir="usersDt.sortDir.value" style="width: 70px;" @sort="usersDt.toggleSort" />
              <PtSortTh label="Nama Lengkap" sort-key="name" :active-key="usersDt.sortKey.value" :dir="usersDt.sortDir.value" @sort="usersDt.toggleSort" />
              <PtSortTh label="Email Login" sort-key="email" :active-key="usersDt.sortKey.value" :dir="usersDt.sortDir.value" @sort="usersDt.toggleSort" />
              <PtSortTh label="Cabang Outlet" sort-key="outlet_name" :active-key="usersDt.sortKey.value" :dir="usersDt.sortDir.value" @sort="usersDt.toggleSort" />
              <PtSortTh label="Role Akses" sort-key="role_name" :active-key="usersDt.sortKey.value" :dir="usersDt.sortDir.value" @sort="usersDt.toggleSort" />
              <PtSortTh label="Status" sort-key="is_active" :active-key="usersDt.sortKey.value" :dir="usersDt.sortDir.value" @sort="usersDt.toggleSort" />
              <PtSortTh label="Login Terakhir" sort-key="last_login_at" :active-key="usersDt.sortKey.value" :dir="usersDt.sortDir.value" @sort="usersDt.toggleSort" />
              <th class="text-end">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="usersDt.paginatedRows.value.length === 0">
              <td colspan="8" class="text-center text-muted py-4">Tidak ada pengguna yang sesuai dengan filter.</td>
            </tr>
            <tr v-for="u in usersDt.paginatedRows.value" :key="u.id" :class="{ 'opacity-75 bg-light': u.is_deleted }">
              <td class="text-muted">#{{ u.id }}</td>
              <td>
                <div class="fw-medium text-dark">{{ u.name }}</div>
                <div v-if="u.deleted_at" class="text-danger" style="font-size: 11px;">
                  Diarsipkan: {{ fmtDateTime(u.deleted_at) }}
                </div>
              </td>
              <td class="font-monospace text-dark">{{ u.email }}</td>
              <td>{{ u.outlet_name || 'Main Outlet' }}</td>
              <td>
                <span class="pt-dir-badge" :class="u.role_name === 'Admin' ? 'in' : 'out'">
                  {{ u.role_name === 'Admin' ? 'Administrator' : u.role_name === 'Client' ? 'Owner / Client' : u.role_name === 'Staff' ? 'Staff / Kasir' : u.role_name }}
                </span>
              </td>
              <td>
                <span v-if="u.is_deleted" class="pt-status-badge denied">Arsip</span>
                <span v-else class="pt-status-badge" :class="u.is_active ? 'allowed' : 'denied'">
                  {{ u.is_active ? 'Aktif' : 'Nonaktif' }}
                </span>
              </td>
              <td class="text-muted" style="font-size: 12.5px;">
                {{ u.last_login_at ? fmtDateTime(u.last_login_at) : 'Belum pernah' }}
              </td>
              <td class="text-end">
                <div class="d-inline-flex gap-1">
                  <button
                    type="button"
                    class="pt-btn-outline"
                    style="padding: 4px 9px; font-size: 12px;"
                    title="Lihat Detail Akun"
                    @click="openDetailModal(u)"
                  >
                    Detail
                  </button>
                  <template v-if="u.is_deleted">
                    <button
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 4px 9px; font-size: 12px;"
                      :disabled="!auth.can('system.users', 'update') || saving"
                      @click="restoreUser(u)"
                    >
                      Pulihkan
                    </button>
                  </template>
                  <template v-else>
                    <button
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 4px 9px; font-size: 12px;"
                      :disabled="!auth.can('system.users', 'update')"
                      @click="openEditModal(u)"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 4px 9px; font-size: 12px;"
                      :disabled="!auth.can('system.users', 'update')"
                      @click="openResetPwModal(u)"
                    >
                      Reset Sandi
                    </button>
                    <button
                      type="button"
                      class="pt-btn-danger-outline"
                      style="padding: 4px 9px; font-size: 12px;"
                      :disabled="Number(u.id) === Number(auth.user?.id) || !auth.can('system.users', 'delete') || saving"
                      @click="softDeleteUser(u)"
                    >
                      Hapus
                    </button>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PtPagination
        v-model:page="usersDt.page.value"
        :total-pages="usersDt.totalPages.value"
        :total-items="usersDt.totalItems.value"
        :start-item="usersDt.startItem.value"
        :end-item="usersDt.endItem.value"
      />
    </div>

    <!-- Modal Form User -->
    <div v-if="showModal" class="pt-modal-backdrop" @click.self="showModal = false">
      <div class="pt-panel" style="max-width: 480px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">{{ editingUser ? 'Ubah Data Pengguna' : 'Tambah Pengguna Baru' }}</span>
          <button type="button" class="btn-close btn-sm" @click="showModal = false" />
        </div>
        <div class="p-3">
          <div class="mb-2">
            <label class="form-label small fw-semibold">Nama Lengkap</label>
            <input v-model.trim="form.name" type="text" class="form-control" placeholder="Nama lengkap">
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Email Login</label>
            <input
              v-model.trim="form.email"
              type="email"
              class="form-control"
              :disabled="!!editingUser"
              placeholder="nama@playtopia.id"
            >
          </div>
          <div class="row g-2 mb-2">
            <div class="col-sm-6">
              <label class="form-label small fw-semibold">Role / Group Akses</label>
              <select v-model.number="form.role_id" class="form-select">
                <option v-for="r in roles" :key="r.id" :value="r.id">
                  {{ r.name }}
                </option>
              </select>
            </div>
            <div class="col-sm-6">
              <label class="form-label small fw-semibold">Cabang Outlet</label>
              <select v-model.number="form.outlet_id" class="form-select">
                <option v-for="o in outlets" :key="o.id" :value="o.id">
                  {{ o.name }} ({{ o.code }})
                </option>
              </select>
            </div>
          </div>
          <div class="mb-3">
            <label class="form-label small fw-semibold">
              Kata Sandi {{ editingUser ? '(Kosongkan jika tidak diubah)' : '(Minimal 4 karakter)' }}
            </label>
            <input v-model="form.password" type="password" class="form-control" placeholder="••••••••">
          </div>
          <div v-if="editingUser" class="form-check form-switch mb-3">
            <input id="usr-active" v-model="form.is_active" type="checkbox" class="form-check-input">
            <label for="usr-active" class="form-check-label small fw-medium">Status Akun Aktif</label>
          </div>
          <div class="d-flex justify-content-end gap-2 pt-2 border-top">
            <button type="button" class="pt-btn-outline" @click="showModal = false">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="!canSubmitUser || saving"
              @click="submitUser"
            >
              {{ saving ? 'Menyimpan...' : 'Simpan Pengguna' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Detail User -->
    <div v-if="detailUser" class="pt-modal-backdrop" @click.self="detailUser = null">
      <div class="pt-panel" style="max-width: 440px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">Detail Akun #{{ detailUser.id }}</span>
          <button type="button" class="btn-close btn-sm" @click="detailUser = null" />
        </div>
        <div class="p-3 small d-flex flex-column gap-2">
          <div class="d-flex justify-content-between"><span class="text-muted">Nama:</span><strong>{{ detailUser.name }}</strong></div>
          <div class="d-flex justify-content-between"><span class="text-muted">Email:</span><span class="font-monospace">{{ detailUser.email }}</span></div>
          <div class="d-flex justify-content-between"><span class="text-muted">Role / Group:</span><strong>{{ detailUser.role_name }}</strong></div>
          <div class="d-flex justify-content-between"><span class="text-muted">Cabang Outlet:</span><span>{{ detailUser.outlet_name || 'Main Outlet' }}</span></div>
          <div class="d-flex justify-content-between"><span class="text-muted">Status:</span><strong>{{ detailUser.is_deleted ? 'Arsip (Soft Delete)' : detailUser.is_active ? 'Aktif' : 'Nonaktif' }}</strong></div>
          <div class="d-flex justify-content-between"><span class="text-muted">Login Terakhir:</span><span>{{ detailUser.last_login_at ? fmtDateTime(detailUser.last_login_at) : 'Belum pernah' }}</span></div>
          <div class="d-flex justify-content-between"><span class="text-muted">Dibuat:</span><span>{{ detailUser.created_at ? fmtDateTime(detailUser.created_at) : '-' }}</span></div>
          <div v-if="detailUser.deleted_at" class="d-flex justify-content-between text-danger">
            <span>Diarsipkan:</span><span>{{ fmtDateTime(detailUser.deleted_at) }} ({{ detailUser.deleted_by_name || '-' }})</span>
          </div>
          <div class="d-flex justify-content-end pt-2 border-top">
            <button type="button" class="pt-btn-primary" @click="detailUser = null">Tutup</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Reset Password -->
    <div v-if="resetPwUser" class="pt-modal-backdrop" @click.self="resetPwUser = null">
      <div class="pt-panel" style="max-width: 420px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">Reset Kata Sandi: {{ resetPwUser.name }}</span>
          <button type="button" class="btn-close btn-sm" @click="resetPwUser = null" />
        </div>
        <div class="p-3">
          <div class="mb-3">
            <label class="form-label small fw-semibold">Kata Sandi Baru (Minimal 6 karakter)</label>
            <input v-model="resetPwValue" type="password" class="form-control" placeholder="Masukkan kata sandi baru...">
          </div>
          <div class="d-flex justify-content-end gap-2 pt-2 border-top">
            <button type="button" class="pt-btn-outline" @click="resetPwUser = null">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="resetPwValue.length < 6 || saving"
              @click="submitResetPassword"
            >
              {{ saving ? 'Menyimpan...' : 'Simpan Kata Sandi' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { api } from '@/utils/posApi'
import { fmtDateTime } from '@/utils/format'
import { usePosAuthStore } from '@/stores/posAuth'
import { useDataTable } from '@/composables/useDataTable'
import PtTableControls from '@/components/PosLayout/PtTableControls.vue'
import PtPagination from '@/components/PosLayout/PtPagination.vue'
import PtSortTh from '@/components/PosLayout/PtSortTh.vue'

const auth = usePosAuthStore()

const users = ref([])
const roles = ref([])
const outlets = ref([])
const showModal = ref(false)
const editingUser = ref(null)
const detailUser = ref(null)
const resetPwUser = ref(null)
const resetPwValue = ref('')
const saving = ref(false)
const feedback = ref(null)

const roleFilter = ref('ALL')
const statusFilter = ref('ALL')
const showArchived = ref(false)

const form = reactive({
  name: '',
  email: '',
  role_id: 3,
  outlet_id: 1,
  password: '',
  is_active: true
})

const filteredUsers = computed(() => {
  return users.value.filter((u) => {
    if (roleFilter.value !== 'ALL' && String(u.role_id) !== roleFilter.value) return false
    if (statusFilter.value === 'ACTIVE' && (!u.is_active || u.is_deleted)) return false
    if (statusFilter.value === 'INACTIVE' && u.is_active && !u.is_deleted) return false
    return true
  })
})

const usersDt = useDataTable(filteredUsers, {
  defaultSortKey: 'id',
  defaultSortDir: 'asc',
  searchFields: ['name', 'email', 'role_name', 'outlet_name']
})

const canSubmitUser = computed(() => {
  if (!form.name.trim() || !form.role_id) return false
  if (!editingUser.value && (!form.email.trim() || form.password.length < 4)) return false
  return true
})

async function loadUsers() {
  try {
    const qs = showArchived.value ? '?include_deleted=1' : ''
    const res = await api(`/admin/users${qs}`)
    if (res.success && res.data) {
      users.value = res.data.users || []
      roles.value = res.data.roles || []
      outlets.value = res.data.outlets?.length ? res.data.outlets : [{ id: 1, name: 'Main Outlet', code: 'OUT-01' }]
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  }
}

function openCreateModal() {
  editingUser.value = null
  form.name = ''
  form.email = ''
  form.role_id = roles.value.find(r => Number(r.id) === 3)?.id || roles.value[0]?.id || 3
  form.outlet_id = outlets.value[0]?.id || 1
  form.password = ''
  form.is_active = true
  showModal.value = true
}

function openEditModal(u) {
  editingUser.value = u
  form.name = u.name
  form.email = u.email
  form.role_id = Number(u.role_id)
  form.outlet_id = Number(u.outlet_id || outlets.value[0]?.id || 1)
  form.password = ''
  form.is_active = Boolean(u.is_active)
  showModal.value = true
}

function openDetailModal(u) {
  detailUser.value = u
}

function openResetPwModal(u) {
  resetPwUser.value = u
  resetPwValue.value = ''
}

async function submitResetPassword() {
  if (!resetPwUser.value || resetPwValue.value.length < 6 || saving.value) return
  saving.value = true
  try {
    await api(`/admin/users/${resetPwUser.value.id}`, {
      method: 'PUT',
      body: { password: resetPwValue.value }
    })
    feedback.value = { type: 'success', text: `Kata sandi untuk ${resetPwUser.value.name} berhasil direset.` }
    resetPwUser.value = null
    resetPwValue.value = ''
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function softDeleteUser(u) {
  if (saving.value) return
  if (!window.confirm(`Arsipkan akun "${u.name}" (${u.email})? Akun akan dinonaktifkan dengan soft delete.`)) return
  saving.value = true
  try {
    const res = await api(`/admin/users/${u.id}`, { method: 'DELETE' })
    feedback.value = { type: 'success', text: res.message || `Akun ${u.name} berhasil diarsipkan.` }
    await loadUsers()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function restoreUser(u) {
  if (saving.value) return
  saving.value = true
  try {
    const res = await api(`/admin/users/${u.id}/restore`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || `Akun ${u.name} berhasil dipulihkan.` }
    await loadUsers()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function submitUser() {
  if (!canSubmitUser.value || saving.value) return
  saving.value = true
  try {
    if (editingUser.value) {
      await api(`/admin/users/${editingUser.value.id}`, {
        method: 'PUT',
        body: {
          name: form.name,
          role_id: form.role_id,
          outlet_id: form.outlet_id,
          is_active: form.is_active,
          password: form.password || undefined
        }
      })
      feedback.value = { type: 'success', text: `Data pengguna ${form.name} berhasil diperbarui.` }
    } else {
      await api('/admin/users', {
        method: 'POST',
        body: {
          name: form.name,
          email: form.email,
          role_id: form.role_id,
          outlet_id: form.outlet_id,
          password: form.password
        }
      })
      feedback.value = { type: 'success', text: `Akun baru ${form.email} berhasil ditambahkan.` }
    }
    showModal.value = false
    await loadUsers()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

onMounted(loadUsers)
</script>

<style scoped>
.pt-users-page {
  max-width: 1400px;
}

.pt-page-bar {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px 18px;
}

.pt-btn-outline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  font-size: 13px;
  font-weight: 500;
  color: #334155;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  transition: all 0.15s ease;
}

.pt-btn-outline:hover {
  background: #f8fafc;
  color: #0284c7;
  border-color: #94a3b8;
}

.pt-btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 500;
  color: #ffffff;
  background: #0284c7;
  border: 1px solid #0284c7;
  border-radius: 8px;
  transition: all 0.15s ease;
}

.pt-btn-primary:hover:not(:disabled) {
  background: #0369a1;
}

.pt-btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.pt-alert {
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
}

.pt-alert-success {
  background: #f0fdf4;
  color: #166534;
  border: 1px solid #bbf7d0;
}

.pt-alert-danger {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}

.pt-panel {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow: hidden;
}

.pt-panel-header {
  padding: 13px 18px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 14px;
}

.pt-tag {
  font-size: 11.5px;
  font-weight: 600;
  color: #475569;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 3px 9px;
  border-radius: 6px;
}

.pt-table th {
  background: #f8fafc;
  font-size: 11.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: #64748b;
  border-bottom: 1px solid #e2e8f0;
  padding: 11px 16px;
}

.pt-table td {
  padding: 11px 16px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 13px;
}

.pt-dir-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 5px;
}

.pt-dir-badge.in {
  background: #e0f2fe;
  color: #0369a1;
}

.pt-dir-badge.out {
  background: #f1f5f9;
  color: #334155;
}

.pt-status-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 5px;
}

.pt-status-badge.allowed {
  background: #dcfce7;
  color: #15803d;
}

.pt-status-badge.denied {
  background: #fee2e2;
  color: #b91c1c;
}

.pt-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1055;
  padding: 16px;
}

.pt-btn-danger-outline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 500;
  color: #dc2626;
  background: #ffffff;
  border: 1px solid #fecaca;
  border-radius: 8px;
  transition: all 0.15s ease;
}

.pt-btn-danger-outline:hover:not(:disabled) {
  background: #fef2f2;
  border-color: #fca5a5;
}

.pt-btn-danger-outline:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
