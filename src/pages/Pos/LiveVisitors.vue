<template>
  <div class="pt-visitors-page">
    <!-- Top Page Bar -->
    <div class="pt-page-bar d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
      <div>
        <h5 class="mb-0 fw-semibold text-dark">Monitoring Pengunjung</h5>
        <div class="text-muted" style="font-size: 12.5px;">
          Pemantauan durasi bermain, status overtime, dan kuota re-entry pengunjung aktif
        </div>
      </div>

      <div class="d-flex align-items-center gap-2 flex-wrap">
        <a
          href="/timer-monitor"
          target="_blank"
          rel="noopener"
          class="pt-btn-outline text-decoration-none"
          style="border-color: #0284c7; color: #0284c7; font-weight: 600;"
          title="Buka Layar TV Monitor Timer Area Bermain di Tab/Layar Baru"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
            <line x1="8" y1="21" x2="16" y2="21" />
            <line x1="12" y1="17" x2="12" y2="21" />
          </svg>
          <span>Layar TV Monitor Timer</span>
        </a>

        <router-link to="/app/pos" class="pt-btn-outline text-decoration-none">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
          <span>Kasir POS</span>
        </router-link>

        <button
          type="button"
          class="pt-btn-primary"
          :disabled="loading"
          @click="fetchVisitors"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" :class="{ 'pt-spin': loading }">
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          <span>{{ loading ? 'Memuat...' : 'Refresh' }}</span>
        </button>
      </div>
    </div>

    <!-- Clean Summary Cards -->
    <div class="row g-3 mb-3">
      <div class="col-md-4">
        <div class="pt-stat-card">
          <div class="text-muted fw-medium" style="font-size: 12px;">Total Pengunjung Aktif</div>
          <div class="d-flex align-items-baseline justify-content-between mt-1">
            <span class="pt-stat-val text-dark">{{ totalActiveHeadcount }}</span>
            <span class="pt-tag">Di Dalam Area ({{ visitors.length }} Tiket/Grup)</span>
          </div>
        </div>
      </div>

      <div class="col-md-4">
        <div class="pt-stat-card">
          <div class="text-muted fw-medium" style="font-size: 12px;">Durasi Normal</div>
          <div class="d-flex align-items-baseline justify-content-between mt-1">
            <span class="pt-stat-val text-success">{{ safeVisitors.length }}</span>
            <span class="pt-status-badge allowed">Waktu Aman</span>
          </div>
        </div>
      </div>

      <div class="col-md-4">
        <div class="pt-stat-card">
          <div class="text-muted fw-medium" style="font-size: 12px;">Melewati Batas Waktu (Overtime)</div>
          <div class="d-flex align-items-baseline justify-content-between mt-1">
            <span class="pt-stat-val text-danger">{{ overtimeVisitors.length }}</span>
            <span class="pt-status-badge denied">Perlu Penyelesaian</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Alert Banner Pengingat -15 Menit Sebelum Waktu Habis -->
    <div
      v-if="warningVisitors.length > 0"
      class="pt-alert mb-3 d-flex align-items-center justify-content-between"
      style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a;"
    >
      <div>
        <strong>📢 Pengumuman -15 Menit (Persiapan Keluar):</strong>
        <span class="ms-1">
          {{ warningVisitors.map(v => `${v.visitor_name} (Sisa ${v.remaining_minutes} mnt)`).join(' • ') }}
        </span>
      </div>
      <span class="badge bg-warning text-dark">Sisa &le; 15 Menit</span>
    </div>

    <!-- Alert Banner -->
    <div
      v-if="feedbackMsg"
      class="pt-alert mb-3 d-flex align-items-center justify-content-between"
      :class="feedbackType === 'danger' ? 'pt-alert-danger' : 'pt-alert-success'"
    >
      <span>{{ feedbackMsg }}</span>
      <button type="button" class="btn-close btn-sm" @click="feedbackMsg = ''" />
    </div>

    <!-- Active Visitors Table (Temporary List: Hanya Pengunjung yang Sedang di Dalam Area) -->
    <div class="pt-panel">
      <div class="pt-panel-header d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div class="d-flex align-items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          <span class="fw-semibold text-dark">Daftar Aktif Sementara (Otomatis Hilang Saat Out Gate)</span>
        </div>
        <div class="d-flex align-items-center gap-2">
          <router-link to="/app/access/logs" class="small text-decoration-none fw-semibold" style="font-size: 12px;">
            Lihat Riwayat Keluar / Logs ↗
          </router-link>
          <span class="pt-tag">Pembaruan otomatis 5 detik</span>
        </div>
      </div>

      <PtTableControls
        v-model:per-page="visitorsDt.perPage.value"
        v-model:search="visitorsDt.search.value"
        :per-page-options="visitorsDt.perPageOptions"
        search-placeholder="Cari kode tiket, nama pengunjung, paket..."
      />

      <div class="table-responsive">
        <table class="table pt-table align-middle mb-0">
          <thead>
            <tr>
              <th style="width: 50px;">No</th>
              <PtSortTh label="Kode Tiket" sort-key="ticket_code" :active-key="visitorsDt.sortKey.value" :dir="visitorsDt.sortDir.value" @sort="visitorsDt.toggleSort" />
              <PtSortTh label="Nama Pengunjung" sort-key="visitor_name" :active-key="visitorsDt.sortKey.value" :dir="visitorsDt.sortDir.value" @sort="visitorsDt.toggleSort" />
              <PtSortTh label="Paket Bermain" sort-key="package_name" :active-key="visitorsDt.sortKey.value" :dir="visitorsDt.sortDir.value" @sort="visitorsDt.toggleSort" />
              <PtSortTh label="Jam Masuk" sort-key="start_time" :active-key="visitorsDt.sortKey.value" :dir="visitorsDt.sortDir.value" @sort="visitorsDt.toggleSort" />
              <PtSortTh label="Batas Waktu" sort-key="expiry_time" :active-key="visitorsDt.sortKey.value" :dir="visitorsDt.sortDir.value" @sort="visitorsDt.toggleSort" />
              <PtSortTh label="Status Durasi" sort-key="remaining_minutes" :active-key="visitorsDt.sortKey.value" :dir="visitorsDt.sortDir.value" @sort="visitorsDt.toggleSort" />
              <th>Re-entry</th>
              <th class="text-end" style="min-width: 170px;">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading && visitors.length === 0">
              <td colspan="9" class="text-center py-5 text-muted">
                Memuat data pengunjung...
              </td>
            </tr>
            <tr v-else-if="visitorsDt.paginatedRows.value.length === 0">
              <td colspan="9" class="text-center py-5 text-muted">
                Belum ada pengunjung aktif yang sesuai filter.
              </td>
            </tr>
            <tr v-for="(v, idx) in visitorsDt.paginatedRows.value" :key="v.id">
              <td class="text-muted">{{ visitorsDt.startItem.value + idx }}</td>
              <td>
                <div class="font-monospace fw-semibold text-dark">{{ v.ticket_code }}</div>
                <div v-if="v.rfid_uid" class="text-muted font-monospace" style="font-size: 11px;">RFID: {{ v.rfid_uid }}</div>
              </td>
              <td>
                <div class="d-flex align-items-center flex-wrap gap-1">
                  <span class="fw-medium text-dark">{{ v.visitor_name }}</span>
                  <span v-if="v.is_group_row" class="badge bg-info-subtle text-info border border-info-subtle" style="font-size: 10px;">
                    ROMBONGAN &bull; {{ v.group_summary?.total_quota }} PAX
                  </span>
                </div>
                <div v-if="v.is_group_row && v.group_summary" class="text-muted mt-1 font-monospace" style="font-size: 11px;">
                  Di Dalam: <strong class="text-dark">{{ v.group_summary.inside_count }}</strong>
                  &middot; Masuk: {{ v.group_summary.entered_count }}/{{ v.group_summary.total_quota }}
                  <template v-if="v.group_summary.pass_mode === 'MASTER_QR'">
                    &middot; Keluar: {{ v.group_summary.exited_count }}
                    <template v-if="v.group_summary.toilet_out_count > 0">
                      &middot; Toilet: {{ v.group_summary.toilet_out_count }}
                    </template>
                  </template>
                  &middot; Sisa Kuota: <strong>{{ v.group_summary.remaining_quota }}</strong>
                </div>
              </td>
              <td>
                <span class="pt-tag">{{ v.package_name }}</span>
              </td>
              <td class="font-monospace text-muted">{{ v.start_time ? fmtTime(v.start_time) : 'Belum Scan' }}</td>
              <td class="font-monospace text-muted">{{ v.expiry_time ? fmtTime(v.expiry_time) : '-' }}</td>
              <td>
                <span
                  v-if="v.overtime_paid === 1"
                  class="pt-status-badge allowed"
                >
                  Overtime Lunas (Siap Out Gate)
                </span>
                <span
                  v-else
                  class="pt-status-badge"
                  :class="v.is_overtime ? 'denied' : v.remaining_minutes <= 15 ? 'warning' : 'allowed'"
                >
                  {{
                    v.is_overtime
                      ? (v.is_group_row && v.group_summary?.pass_mode === 'MASTER_QR'
                        ? `Overtime ${v.calculated_overtime_minutes} mnt (${v.group_summary.unpaid_inside_count} org)`
                        : `Overtime ${v.calculated_overtime_minutes} mnt`)
                      : (v.remaining_minutes <= 15 && !v.is_open_play
                        ? `⚠️ Sisa ${v.remaining_minutes} mnt (-15m)`
                        : `Sisa ${v.remaining_minutes} mnt`)
                  }}
                </span>
              </td>
              <td>
                <span v-if="v.is_group_row" class="pt-tag font-monospace">
                  {{ v.group_summary?.inside_count || 0 }}/{{ v.group_summary?.total_quota || 1 }}
                </span>
                <span v-else class="pt-tag font-monospace">{{ v.reentry_count }}/{{ v.max_reentry }}</span>
              </td>
              <td class="text-end">
                <div class="d-inline-flex align-items-center flex-wrap justify-content-end gap-1">
                  <button
                    v-if="v.is_group_row"
                    type="button"
                    class="pt-btn-outline"
                    style="padding: 4px 10px; font-size: 12px;"
                    @click="openGroupDetailModal(v)"
                  >
                    Detail Slot (1–{{ v.group_summary?.total_quota }})
                  </button>
                  <button
                    v-if="v.is_overtime && v.overtime_paid !== 1"
                    type="button"
                    class="pt-btn-danger"
                    @click="openOvertimeModal(v)"
                  >
                    Bayar Overtime ({{ rupiah(v.overtime_fee || v.ticket_price || 50000) }})
                  </button>
                  <button
                    v-else-if="!v.is_group_row || (v.group_summary?.pass_mode === 'MASTER_QR' && v.group_summary?.inside_count > 0)"
                    type="button"
                    class="pt-btn-outline"
                    style="padding: 4px 10px; font-size: 12px;"
                    title="Scan Keluar Gate (Selesai & Pindah ke Logs)"
                    @click="triggerGateExitNow(v)"
                  >
                    {{
                      v.is_group_row && v.group_summary?.pass_mode === 'MASTER_QR'
                        ? '-1 Out Gate'
                        : (v.overtime_paid === 1 ? '✓ Scan Out Gate' : 'Out Gate')
                    }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PtPagination
        v-model:page="visitorsDt.page.value"
        :total-pages="visitorsDt.totalPages.value"
        :total-items="visitorsDt.totalItems.value"
        :start-item="visitorsDt.startItem.value"
        :end-item="visitorsDt.endItem.value"
      />
    </div>

    <!-- Modal Pembayaran Overtime -->
    <div v-if="selectedTicket" class="pt-modal-backdrop">
      <div class="pt-panel" style="max-width: 460px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">Penyelesaian Biaya Overtime</span>
          <button type="button" class="btn-close btn-sm" :disabled="submittingPayment" @click="closeOvertimeModal" />
        </div>

        <div class="p-3">
          <div class="p-3 rounded-2 bg-light border mb-3" style="font-size: 13px;">
            <div class="d-flex justify-content-between mb-1">
              <span class="text-muted">Nama Pengunjung</span>
              <strong class="text-dark">{{ selectedTicket.visitor_name }}</strong>
            </div>
            <div class="d-flex justify-content-between mb-1">
              <span class="text-muted">Kode Tiket</span>
              <span class="font-monospace fw-semibold">{{ selectedTicket.ticket_code }}</span>
            </div>
            <div class="d-flex justify-content-between mb-1">
              <span class="text-muted">Paket &amp; Harga 1 Tiket</span>
              <span class="fw-semibold text-dark">{{ selectedTicket.package_name }} ({{ rupiah(selectedTicket.ticket_price || 50000) }})</span>
            </div>
            <div class="d-flex justify-content-between mb-2">
              <span class="text-muted">Durasi Overtime (Lewat Toleransi 10 Mnt)</span>
              <span class="pt-status-badge denied">{{ selectedTicket.calculated_overtime_minutes }} Menit</span>
            </div>
            <div v-if="selectedTicket.is_group_row && selectedTicket.group_summary?.pass_mode === 'MASTER_QR'" class="mb-2 pt-2 border-top">
              <label class="form-label small fw-semibold text-secondary mb-1">
                Jumlah Peserta Rombongan yang Dilunasi ({{ selectedTicket.group_summary.unpaid_inside_count }} org belum lunas di dalam)
              </label>
              <div class="d-flex gap-2 align-items-center">
                <input
                  v-model.number="overtimePayPax"
                  type="number"
                  min="1"
                  :max="Math.max(1, selectedTicket.group_summary.unpaid_inside_count)"
                  class="form-control form-control-sm text-center fw-bold"
                  style="width: 85px;"
                  @change="syncCashToOvertimeAmount"
                >
                <button
                  type="button"
                  class="pt-btn-outline"
                  style="padding: 4px 10px; font-size: 12px;"
                  @click="overtimePayPax = Math.max(1, selectedTicket.group_summary.unpaid_inside_count); syncCashToOvertimeAmount()"
                >
                  Semua Di Dalam ({{ selectedTicket.group_summary.unpaid_inside_count }} Org)
                </button>
              </div>
            </div>
            <div class="d-flex justify-content-between border-top pt-2 align-items-center">
              <span class="fw-semibold text-dark">
                Total Charge ({{ selectedTicket.is_group_row ? `${overtimePayPax} Org x ${rupiah(unitOvertimeAmount)}` : 'Harga 1 Tiket / Jam' }})
              </span>
              <span class="fw-bold text-danger" style="font-size: 16px;">{{ rupiah(overtimeAmount) }}</span>
            </div>
          </div>

          <div class="mb-3">
            <label class="form-label small fw-semibold text-secondary mb-1">Metode Pembayaran</label>
            <div class="d-grid gap-2" style="grid-template-columns: repeat(3, 1fr);">
              <button
                type="button"
                class="pt-seg-btn"
                :class="{ active: payMethod === 'cash' }"
                @click="payMethod = 'cash'"
              >
                Tunai
              </button>
              <button
                type="button"
                class="pt-seg-btn"
                :class="{ active: payMethod === 'qris' }"
                @click="payMethod = 'qris'"
              >
                QRIS
              </button>
              <button
                type="button"
                class="pt-seg-btn"
                :class="{ active: payMethod === 'card_edc' }"
                @click="payMethod = 'card_edc'"
              >
                Kartu EDC
              </button>
            </div>
          </div>

          <div v-if="payMethod === 'cash'" class="mb-3">
            <label class="form-label small fw-semibold text-secondary mb-1">Nominal Tunai Diterima (Rp)</label>
            <input
              v-model.number="cashReceived"
              type="number"
              min="0"
              step="5000"
              class="form-control fw-semibold text-end mb-2"
              placeholder="0"
            >
            <div class="d-flex gap-1 flex-wrap mb-2">
              <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="cashReceived = overtimeAmount">Uang Pas</button>
              <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="cashReceived = (cashReceived || 0) + 10000">+10.000</button>
              <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="cashReceived = (cashReceived || 0) + 20000">+20.000</button>
              <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="cashReceived = (cashReceived || 0) + 50000">+50.000</button>
            </div>

            <div
              v-if="cashReceived > 0"
              class="p-2 rounded-2 d-flex justify-content-between"
              style="font-size: 12.5px;"
              :class="cashReceived >= overtimeAmount ? 'pt-alert-success' : 'pt-alert-danger'"
            >
              <span>{{ cashReceived >= overtimeAmount ? 'Kembalian' : 'Kekurangan' }}</span>
              <strong>{{ rupiah(Math.abs(cashReceived - overtimeAmount)) }}</strong>
            </div>
          </div>

          <div class="d-flex gap-2 justify-content-end">
            <button
              type="button"
              class="pt-btn-outline"
              :disabled="submittingPayment"
              @click="closeOvertimeModal"
            >
              Batal
            </button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="isPayDisabled"
              @click="submitOvertimePayment"
            >
              {{ submittingPayment ? 'Memproses...' : 'Konfirmasi Pembayaran' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Detail Slot Rombongan (1..N) -->
    <div v-if="groupDetailModal" class="pt-modal-backdrop" @click.self="groupDetailModal = null">
      <div class="pt-panel" style="max-width: 780px; width: 100%; max-height: 90vh; display: flex; flex-direction: column;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <div>
            <span class="fw-semibold text-dark">Detail Kuota Rombongan: {{ groupDetailModal.visitor_name }}</span>
            <span class="badge bg-info-subtle text-info ms-2 font-monospace">
              {{ groupDetailModal.group_summary?.pass_mode === 'MASTER_QR' ? '1 QR Induk' : 'QR Bernomor' }} &bull; {{ groupDetailModal.group_summary?.total_quota }} Pax
            </span>
          </div>
          <button type="button" class="btn-close btn-sm" @click="groupDetailModal = null" />
        </div>

        <div class="p-3 overflow-y-auto">
          <div class="row g-2 mb-3 text-center" style="font-size: 12px;">
            <div class="col-6 col-sm-3">
              <div class="p-2 rounded border bg-light">
                <div class="text-muted">Total Kuota</div>
                <strong class="fs-6 text-dark">{{ groupDetailModal.group_summary?.total_quota || 0 }}</strong>
              </div>
            </div>
            <div class="col-6 col-sm-3">
              <div class="p-2 rounded border bg-light">
                <div class="text-muted">Masuk / Terpakai</div>
                <strong class="fs-6 text-primary">{{ groupDetailModal.group_summary?.entered_count || 0 }}</strong>
              </div>
            </div>
            <div class="col-6 col-sm-3">
              <div class="p-2 rounded border bg-light">
                <div class="text-muted">Sedang Di Dalam</div>
                <strong class="fs-6 text-success">{{ groupDetailModal.group_summary?.inside_count || 0 }}</strong>
              </div>
            </div>
            <div class="col-6 col-sm-3">
              <div class="p-2 rounded border bg-light">
                <div class="text-muted">Sisa Kuota Masuk</div>
                <strong class="fs-6 text-dark">{{ groupDetailModal.group_summary?.remaining_quota || 0 }}</strong>
              </div>
            </div>
          </div>

          <div v-if="groupDetailModal.group_summary?.pass_mode === 'MASTER_QR'" class="table-responsive border rounded">
            <table class="table table-sm pt-table align-middle mb-0">
              <thead>
                <tr>
                  <th style="width: 70px;">No.</th>
                  <th>Label Peserta</th>
                  <th>Status</th>
                  <th>Jam Masuk</th>
                  <th>Jam Keluar</th>
                  <th>Toilet</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in groupDetailModal.group_summary?.slots || []" :key="s.slot">
                  <td class="font-monospace fw-semibold">#{{ s.slot }}</td>
                  <td class="fw-medium text-dark">{{ s.label }}</td>
                  <td>
                    <span
                      class="pt-status-badge"
                      :class="s.status === 'inside' ? 'allowed' : s.status === 'toilet' ? 'warning' : ''"
                    >
                      {{
                        s.status === 'inside'
                          ? 'Di Dalam'
                          : s.status === 'toilet'
                            ? 'Ke Toilet'
                            : s.status === 'completed'
                              ? 'Sudah Keluar'
                              : 'Belum Masuk'
                      }}
                    </span>
                  </td>
                  <td class="font-monospace text-muted">{{ s.first_in_at ? fmtTime(s.first_in_at) : '-' }}</td>
                  <td class="font-monospace text-muted">{{ s.last_out_at ? fmtTime(s.last_out_at) : '-' }}</td>
                  <td class="font-monospace">{{ s.reentries_used || 0 }}x</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-else class="table-responsive border rounded">
            <table class="table table-sm pt-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Kode QR</th>
                  <th>Nama Slot</th>
                  <th>Jam Masuk</th>
                  <th>Status</th>
                  <th class="text-end">Tindakan</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in groupDetailModal.child_tickets || []" :key="c.id">
                  <td class="font-monospace fw-semibold">{{ c.ticket_code }}</td>
                  <td>{{ c.visitor_name }}</td>
                  <td class="font-monospace text-muted">{{ c.start_time ? fmtTime(c.start_time) : 'Belum Scan' }}</td>
                  <td>
                    <span class="pt-status-badge" :class="c.is_overtime && c.overtime_paid !== 1 ? 'denied' : 'allowed'">
                      {{ c.is_overtime && c.overtime_paid !== 1 ? `Overtime ${c.calculated_overtime_minutes} mnt` : `Sisa ${c.remaining_minutes} mnt` }}
                    </span>
                  </td>
                  <td class="text-end">
                    <button
                      v-if="c.is_overtime && c.overtime_paid !== 1"
                      type="button"
                      class="pt-btn-danger"
                      style="padding: 3px 8px; font-size: 11px;"
                      @click="groupDetailModal = null; openOvertimeModal(c)"
                    >
                      Bayar OT
                    </button>
                    <button
                      v-else
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 3px 8px; font-size: 11px;"
                      @click="triggerGateExitNow(c)"
                    >
                      Out Gate
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { api } from '@/utils/posApi'
import { rupiah, fmtTime } from '@/utils/format'
import { useDataTable } from '@/composables/useDataTable'
import { aggregateGroupRows } from '@/utils/groupVisitors'
import PtTableControls from '@/components/PosLayout/PtTableControls.vue'
import PtPagination from '@/components/PosLayout/PtPagination.vue'
import PtSortTh from '@/components/PosLayout/PtSortTh.vue'

const visitors = ref([])
const groupDetailModal = ref(null)
const visitorsDt = useDataTable(visitors, {
  defaultSortKey: 'remaining_minutes',
  defaultSortDir: 'asc',
  searchFields: ['ticket_code', 'rfid_uid', 'visitor_name', 'package_name']
})
const loading = ref(false)
const submittingPayment = ref(false)
const feedbackMsg = ref('')
const feedbackType = ref('success')

const selectedTicket = ref(null)
const payMethod = ref('cash')
const cashReceived = ref(0)
const overtimePayPax = ref(1)

let pollTimer = null

async function fetchVisitors() {
  loading.value = true
  try {
    const res = await api('/gate/active-tickets')
    if (res.success && Array.isArray(res.data)) {
      visitors.value = aggregateGroupRows(res.data)
      if (groupDetailModal.value) {
        const refreshed = visitors.value.find(v => v.id === groupDetailModal.value.id || v.order_id === groupDetailModal.value.order_id)
        if (refreshed) groupDetailModal.value = refreshed
      }
    }
  } catch (err) {
    console.error('Fetch active visitors error:', err)
  } finally {
    loading.value = false
  }
}

const totalActiveHeadcount = computed(() =>
  visitors.value.reduce((sum, v) => sum + (Number(v.active_headcount) || 1), 0)
)
const overtimeVisitors = computed(() => visitors.value.filter(v => v.is_overtime && v.overtime_paid !== 1))
const warningVisitors = computed(() => visitors.value.filter(v => !v.is_overtime && !v.is_open_play && v.remaining_minutes <= 15))
const safeVisitors = computed(() => visitors.value.filter(v => !v.is_overtime || v.overtime_paid === 1))

const unitOvertimeAmount = computed(() => {
  return Number(selectedTicket.value?.overtime_fee) || Number(selectedTicket.value?.ticket_price) || 50000
})

const overtimeAmount = computed(() => {
  const pax = selectedTicket.value?.is_group_row && selectedTicket.value?.group_summary?.pass_mode === 'MASTER_QR'
    ? Math.max(1, Number(overtimePayPax.value) || 1)
    : 1
  return unitOvertimeAmount.value * pax
})

const isPayDisabled = computed(() => {
  if (submittingPayment.value) return true
  if (!selectedTicket.value) return true
  if (payMethod.value === 'cash' && Number(cashReceived.value) < overtimeAmount.value) {
    return true
  }
  return false
})

function openGroupDetailModal(v) {
  groupDetailModal.value = v
}

function syncCashToOvertimeAmount() {
  if (payMethod.value === 'cash') {
    cashReceived.value = overtimeAmount.value
  }
}

function openOvertimeModal(ticket) {
  selectedTicket.value = ticket
  payMethod.value = 'cash'
  overtimePayPax.value = 1
  cashReceived.value = Number(ticket.overtime_fee) || Number(ticket.ticket_price) || 50000
}

async function triggerGateExitNow(ticket) {
  try {
    const res = await api('/gate/verify-access', {
      method: 'POST',
      body: {
        direction: 'OUT',
        exit_type: 'FINISH',
        credential_type: 'QR',
        credential_value: ticket.ticket_code
      }
    })
    if (res.action === 'OPEN_GATE') {
      feedbackType.value = 'success'
      feedbackMsg.value = res.message || `${ticket.visitor_name} (${ticket.ticket_code}) telah keluar gate (OUT) dan dipindahkan ke Riwayat/Logs.`
      await fetchVisitors()
    } else {
      feedbackType.value = 'danger'
      feedbackMsg.value = res.message || 'Gagal melakukan scan keluar gate.'
    }
  } catch (err) {
    feedbackType.value = 'danger'
    feedbackMsg.value = err.message
  }
}

function closeOvertimeModal() {
  if (submittingPayment.value) return
  selectedTicket.value = null
  cashReceived.value = 0
}

async function submitOvertimePayment() {
  if (isPayDisabled.value) return
  submittingPayment.value = true
  try {
    const isMasterGroup = selectedTicket.value.is_group_row && selectedTicket.value.group_summary?.pass_mode === 'MASTER_QR'
    const res = await api('/gate/pay-overtime', {
      method: 'POST',
      body: {
        ticket_id: selectedTicket.value.id,
        payment_method: payMethod.value,
        cash_received: payMethod.value === 'cash' ? Number(cashReceived.value) : overtimeAmount.value,
        ...(isMasterGroup ? { pay_pax: Math.max(1, Number(overtimePayPax.value) || 1) } : {})
      }
    })

    if (res.success) {
      feedbackType.value = 'success'
      feedbackMsg.value = res.message || `Pembayaran overtime sebesar ${rupiah(overtimeAmount.value)} untuk ${selectedTicket.value.visitor_name} berhasil dicatat.`
      closeOvertimeModal()
      await fetchVisitors()
    } else {
      feedbackType.value = 'danger'
      feedbackMsg.value = res.message || 'Gagal memproses pembayaran overtime.'
    }
  } catch (err) {
    feedbackType.value = 'danger'
    feedbackMsg.value = err.message || 'Terjadi kesalahan saat memproses pembayaran.'
  } finally {
    submittingPayment.value = false
  }
}

onMounted(() => {
  fetchVisitors()
  pollTimer = setInterval(fetchVisitors, 5000)
})

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<style scoped>
.pt-visitors-page {
  max-width: 1400px;
}

.pt-page-bar {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px 18px;
}

.pt-stat-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px 18px;
}

.pt-stat-val {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.1;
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

.pt-btn-danger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  font-size: 12px;
  font-weight: 600;
  color: #b91c1c;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 6px;
  transition: all 0.15s ease;
}

.pt-btn-danger:hover {
  background: #fee2e2;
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

.pt-status-badge.warning {
  background: #fef3c7;
  color: #b45309;
}

.pt-status-badge.denied {
  background: #fee2e2;
  color: #b91c1c;
}

.pt-seg-btn {
  padding: 7px 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: #475569;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
}

.pt-seg-btn.active {
  background: #0284c7;
  border-color: #0284c7;
  color: #ffffff;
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

@keyframes pt-spin {
  to { transform: rotate(360deg); }
}

.pt-spin {
  animation: pt-spin 0.8s linear infinite;
}
</style>
