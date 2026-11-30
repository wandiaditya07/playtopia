<template>
  <div class="pt-members-page">
    <!-- Top Page Bar -->
    <div class="pt-page-bar d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
      <div>
        <h5 class="mb-0 fw-semibold text-dark">{{ pageTitle }}</h5>
        <div class="text-muted" style="font-size: 12.5px;">{{ pageSubtitle }}</div>
      </div>

      <div class="d-flex flex-wrap align-items-center gap-2">
        <!-- Button: Registrasi Member (Tab Members) -->
        <button
          v-if="activeTab === 'members'"
          type="button"
          class="pt-btn-primary"
          :disabled="!auth.can('members', 'create')"
          @click="openCreateMemberModal"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Registrasi Member</span>
        </button>

        <!-- Button: Terbitkan Kartu RFID (Tab Cards) -->
        <button
          v-if="activeTab === 'cards'"
          type="button"
          class="pt-btn-primary"
          :disabled="!auth.can('member_cards', 'create')"
          @click="openIssueCardModal"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <line x1="2" y1="10" x2="22" y2="10" />
          </svg>
          <span>Hubungkan Kartu RFID</span>
        </button>

        <!-- Button: Tambah Paket Membership (Tab Plans) -->
        <button
          v-if="activeTab === 'plans'"
          type="button"
          class="pt-btn-primary"
          :disabled="!auth.can('membership_plans', 'create')"
          @click="openCreatePlanModal"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Tambah Paket Membership</span>
        </button>

        <!-- Button: Tambah Voucher (Tab Vouchers) -->
        <button
          v-if="activeTab === 'vouchers'"
          type="button"
          class="pt-btn-primary"
          :disabled="!auth.can('vouchers', 'create')"
          @click="openCreateVoucherModal"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Tambah Voucher</span>
        </button>

        <!-- Button: Refresh -->
        <button
          type="button"
          class="pt-btn-outline"
          :disabled="loading"
          @click="loadData"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          <span>{{ loading ? 'Memuat...' : 'Refresh' }}</span>
        </button>
      </div>
    </div>

    <!-- Alert Feedback -->
    <div
      v-if="feedback"
      class="pt-alert mb-3 d-flex align-items-center justify-content-between"
      :class="feedback.type === 'danger' ? 'pt-alert-danger' : 'pt-alert-success'"
    >
      <span>{{ feedback.text }}</span>
      <button type="button" class="btn-close btn-sm" @click="feedback = null" />
    </div>

    <!-- Tab: Members -->
    <div v-if="activeTab === 'members'">
      <!-- KPI Metric Summary -->
      <div class="row g-3 mb-3">
        <div class="col-md-4">
          <div class="pt-metric-card">
            <div class="text-muted small">Total Member Terdaftar</div>
            <div class="fs-4 fw-bold text-dark mt-1">{{ members.length }} Member</div>
            <div class="pt-metric-hint text-success">Aktif di sistem Playtopia</div>
          </div>
        </div>
        <div class="col-md-4">
          <div class="pt-metric-card">
            <div class="text-muted small">Kartu Member (Sistem Swipe)</div>
            <div class="fs-4 fw-bold text-dark mt-1">{{ linkedCardsCount }} Kartu</div>
            <div class="pt-metric-hint text-info">Sistem Swipe &middot; Diskon Tiket 20% &amp; Cafe 10% (3 Bulan)</div>
          </div>
        </div>
        <div class="col-md-4">
          <div class="pt-metric-card">
            <div class="text-muted small">Total Saldo Deposit Member</div>
            <div class="fs-4 fw-bold text-dark mt-1">{{ rupiah(totalWalletBalance) }}</div>
            <div class="pt-metric-hint text-muted">Saldo tersimpan di dompet member</div>
          </div>
        </div>
      </div>

      <!-- Member Filter & Table Panel -->
      <div class="pt-panel">
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="fw-semibold text-dark">Direktori Member Playtopia</span>
            <span class="pt-tag">{{ membersDt.totalItems.value }} Member</span>
          </div>
          <div class="form-check form-switch mb-0">
            <input id="mem-arch-switch" v-model="showArchived" class="form-check-input" type="checkbox" @change="loadData">
            <label class="form-check-label small text-secondary" for="mem-arch-switch">Tampilkan Arsip</label>
          </div>
        </div>

        <PtTableControls
          v-model:per-page="membersDt.perPage.value"
          v-model:search="membersDt.search.value"
          :per-page-options="membersDt.perPageOptions"
          search-placeholder="Cari nama, no. HP, kode, kartu..."
        >
          <template #filters>
            <select v-model="memberTierFilter" class="form-select form-select-sm" style="width: 135px;">
              <option value="ALL">Semua Tier</option>
              <option value="REGULAR">Reguler</option>
              <option value="SILVER">Silver</option>
              <option value="GOLD">Gold</option>
              <option value="PLATINUM">Platinum</option>
            </select>
          </template>
        </PtTableControls>

        <div class="table-responsive">
          <table class="table pt-table align-middle mb-0">
            <thead>
              <tr>
                <PtSortTh label="Kode Member" sort-key="member_code" :active-key="membersDt.sortKey.value" :dir="membersDt.sortDir.value" @sort="membersDt.toggleSort" />
                <PtSortTh label="Nama Lengkap (Wali)" sort-key="full_name" :active-key="membersDt.sortKey.value" :dir="membersDt.sortDir.value" @sort="membersDt.toggleSort" />
                <th>Kontak</th>
                <th>Daftar Anak &amp; Umur</th>
                <th>No. Kartu Swipe</th>
                <th>Benefit &amp; Masa Berlaku (3 Bln)</th>
                <PtSortTh label="Status" sort-key="status" :active-key="membersDt.sortKey.value" :dir="membersDt.sortDir.value" @sort="membersDt.toggleSort" />
                <PtSortTh label="Saldo Wallet" sort-key="wallet_balance" :active-key="membersDt.sortKey.value" :dir="membersDt.sortDir.value" @sort="membersDt.toggleSort" />
                <th class="text-end">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="membersDt.paginatedRows.value.length === 0">
                <td colspan="9" class="text-center text-muted py-4">Belum ada data member yang sesuai filter.</td>
              </tr>
              <tr v-for="m in membersDt.paginatedRows.value" :key="m.id" :class="{ 'opacity-75 bg-light': m.is_deleted }">
                <td class="font-monospace fw-semibold text-dark">{{ m.member_code }}</td>
                <td>
                  <div class="d-flex align-items-center gap-2">
                    <img
                      v-if="m.photo_url"
                      :src="m.photo_url"
                      alt="Foto Member"
                      title="Klik untuk perbesar foto"
                      class="rounded-circle border flex-shrink-0"
                      style="width: 36px; height: 36px; object-fit: cover; cursor: pointer;"
                      @click="previewPhoto = { url: m.photo_url, title: m.full_name, subtitle: `${m.member_code} · ${m.phone}` }"
                    />
                    <div
                      v-else
                      class="rounded-circle border bg-light text-muted d-flex align-items-center justify-content-center flex-shrink-0"
                      style="width: 36px; height: 36px; font-size: 11px;"
                      title="Belum ada foto"
                    >
                      -
                    </div>
                    <div>
                      <div class="fw-medium text-dark">{{ m.full_name }}</div>
                      <div v-if="m.deleted_at" class="text-danger" style="font-size: 10.5px;">
                        Arsip: {{ formatDate(m.deleted_at) }}
                      </div>
                      <div v-else class="text-muted" style="font-size: 11px;">ID #{{ m.id }}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <div>{{ m.phone }}</div>
                  <div v-if="m.email" class="text-muted" style="font-size: 11.5px;">{{ m.email }}</div>
                </td>
                <td>
                  <div v-if="m.children && m.children.length > 0" class="d-flex flex-wrap gap-1">
                    <span
                      v-for="(ch, idx) in m.children"
                      :key="idx"
                      class="pt-tag"
                      style="background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0;"
                    >
                      {{ ch.name }} ({{ ch.age }} Thn)
                    </span>
                  </div>
                  <span v-else class="text-muted small fst-italic">Belum ada data anak</span>
                </td>
                <td>
                  <span v-if="m.card_uid" class="pt-tag font-monospace text-primary bg-primary-subtle border-primary-subtle">
                    {{ m.card_uid }}
                  </span>
                  <span v-else class="text-muted small fst-italic">Belum Terhubung</span>
                </td>
                <td>
                  <span class="pt-dir-badge in">Tiket 20% &middot; Cafe 10%</span>
                  <div class="text-muted mt-1" style="font-size: 11px;">
                    Exp (3 Bln): <strong>{{ m.expires_on ? String(m.expires_on).slice(0, 10) : '90 Hari' }}</strong>
                  </div>
                </td>
                <td>
                  <span v-if="m.is_deleted" class="pt-status-badge blocked">Arsip</span>
                  <span v-else class="pt-status-badge" :class="m.status === 'active' ? 'allowed' : 'blocked'">
                    {{ m.status === 'active' ? 'Aktif' : 'Nonaktif' }}
                  </span>
                </td>
                <td class="fw-semibold text-dark">{{ rupiah(m.wallet_balance || 0) }}</td>
                <td class="text-end">
                  <div class="d-inline-flex gap-1">
                    <button
                      v-if="m.is_deleted"
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 5px 10px; font-size: 12px;"
                      :disabled="saving || !auth.can('members', 'update')"
                      @click="restoreMember(m)"
                    >
                      Pulihkan
                    </button>
                    <template v-else>
                      <button
                        type="button"
                        class="pt-btn-outline"
                        style="padding: 5px 10px; font-size: 12px;"
                        :disabled="!auth.can('members', 'update')"
                        @click="openEditMemberModal(m)"
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        class="pt-btn-outline"
                        style="padding: 5px 10px; font-size: 12px;"
                        :disabled="!auth.can('members', 'update')"
                        @click="openMemberChildrenModal(m)"
                      >
                        {{ m.children && m.children.length > 0 ? 'Kelola Anak' : '+ Tambah Anak' }}
                      </button>
                      <button
                        type="button"
                        class="pt-btn-outline"
                        style="padding: 5px 11px; font-size: 12px;"
                        :disabled="!auth.can('members', 'update')"
                        @click="openTopup(m)"
                      >
                        Top-Up
                      </button>
                      <button
                        type="button"
                        class="pt-btn-danger-outline"
                        style="padding: 5px 10px; font-size: 12px;"
                        :disabled="saving || !auth.can('members', 'delete')"
                        @click="softDeleteMember(m)"
                      >
                        Arsip
                      </button>
                    </template>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PtPagination
          v-model:page="membersDt.page.value"
          :total-pages="membersDt.totalPages.value"
          :total-items="membersDt.totalItems.value"
          :start-item="membersDt.startItem.value"
          :end-item="membersDt.endItem.value"
        />
      </div>
    </div>

    <!-- Tab: Cards -->
    <div v-else-if="activeTab === 'cards'">
      <!-- Hardware Terminal Simulator Section -->
      <div class="row g-3 mb-4">
        <!-- Left: RFID Reader Simulator -->
        <div class="col-lg-5">
          <div class="pt-terminal-box h-100 p-4 d-flex flex-column justify-content-between">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-3">
                <span class="pt-terminal-title d-flex align-items-center gap-2">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="2" y="5" width="20" height="14" rx="2" />
                    <line x1="2" y1="10" x2="22" y2="10" />
                  </svg>
                  <span>TERMINAL SWIPE KARTU MEMBER</span>
                </span>
                <span class="badge bg-success-subtle text-success border border-success-subtle" style="font-size: 11px;">
                  SWIPE READER READY
                </span>
              </div>

              <!-- Physical Card Mockup Display -->
              <div class="pt-card-mockup mb-3" :class="{ 'pt-card-mockup-blocked': terminalCard && terminalCard.status === 'blocked' }">
                <div class="d-flex justify-content-between align-items-center">
                  <span class="pt-card-brand">PLAYTOPIA SWIPE CARD</span>
                  <span class="badge bg-light text-dark font-monospace" style="font-size: 10px;">MAGNETIC SWIPE</span>
                </div>
                <div class="my-2" style="height: 16px; background: rgba(15, 23, 42, 0.78); border-radius: 3px;"></div>
                <div class="pt-card-uid font-monospace">
                  {{ terminalCard ? terminalCard.card_uid : 'GESEK / SWIPE KARTU MEMBER...' }}
                </div>
                <div class="d-flex justify-content-between align-items-end mt-2">
                  <div>
                    <div class="pt-card-holder-label">PEMILIK KARTU</div>
                    <div class="pt-card-holder-name">{{ terminalCard ? terminalCard.member_name : '-' }}</div>
                  </div>
                  <div class="text-end">
                    <div class="pt-card-holder-label">STATUS KARTU</div>
                    <div class="pt-card-status" :class="terminalCard && terminalCard.status === 'blocked' ? 'text-danger' : 'text-success'">
                      {{ terminalCard ? (terminalCard.status === 'active' ? 'AKTIF' : 'DIBLOKIR') : 'STANDBY' }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- Scan Input -->
              <label class="form-label small fw-semibold text-muted">Swipe Kartu Member / Ketik Nomor Kartu (Enter untuk membaca):</label>
              <div class="input-group mb-2">
                <span class="input-group-text bg-white">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                </span>
                <input
                  v-model.trim="terminalInputUid"
                  type="text"
                  class="form-control font-monospace"
                  placeholder="Swipe kartu di reader atau ketik UID..."
                  @keyup.enter="handleTerminalTap"
                />
                <button type="button" class="btn btn-outline-secondary" @click="handleTerminalTap">
                  Swipe Kartu
                </button>
              </div>

              <!-- Quick Demo Tap Pills -->
              <div class="d-flex flex-wrap align-items-center gap-1 mt-2">
                <span class="text-muted" style="font-size: 11px;">Simulasi Swipe Cepat:</span>
                <button
                  v-for="c in cards.slice(0, 3)"
                  :key="c.id"
                  type="button"
                  class="btn btn-sm btn-light border py-0 px-2 font-monospace"
                  style="font-size: 11px;"
                  @click="quickSelectCard(c)"
                >
                  💳 {{ c.card_uid }} ({{ c.member_name }})
                </button>
              </div>
            </div>

            <div class="pt-2 border-top mt-3 text-muted" style="font-size: 11.5px;">
              Sistem Kartu Member Magnetic Swipe (Gesek) &bull; Diskon 20% Tiket Masuk &amp; 10% Menu Cafe &bull; Masa Berlaku 3 Bulan.
            </div>
          </div>
        </div>

        <!-- Right: Quick Top-Up Wallet Terminal -->
        <div class="col-lg-7">
          <div class="pt-panel h-100 p-4 d-flex flex-column justify-content-between">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-3">
                <h6 class="mb-0 fw-semibold text-dark">Quick Top-Up Saldo Dompet RFID</h6>
                <span v-if="terminalCard" class="pt-dir-badge in">{{ terminalCard.member_code }}</span>
              </div>

              <!-- Active Card Summary Box -->
              <div v-if="terminalCard" class="p-3 bg-light rounded-3 border mb-3">
                <div class="row align-items-center">
                  <div class="col-sm-6">
                    <div class="fw-bold text-dark fs-5">{{ terminalCard.member_name }}</div>
                    <div class="text-muted small">
                      UID: <span class="font-monospace fw-semibold">{{ terminalCard.card_uid }}</span> &middot; No: {{ terminalCard.member_phone }}
                    </div>
                  </div>
                  <div class="col-sm-6 text-sm-end mt-2 mt-sm-0">
                    <div class="text-muted small">Saldo Saat Ini</div>
                    <div class="fs-4 fw-bold text-success">{{ rupiah(terminalCard.wallet_balance || 0) }}</div>
                  </div>
                </div>
              </div>

              <div v-else class="p-4 bg-light rounded-3 border text-center text-muted mb-3" style="font-size: 13px;">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="mb-2 text-secondary">
                  <rect x="2" y="5" width="20" height="14" rx="2" />
                  <line x1="2" y1="10" x2="22" y2="10" />
                </svg>
                <div>Belum ada kartu RFID yang dibaca di terminal.</div>
                <div class="small mt-1 text-secondary">Tap kartu di sebelah kiri atau pilih salah satu kartu dari tabel di bawah.</div>
              </div>

              <!-- Top-Up Nominal Presets -->
              <div v-if="terminalCard">
                <label class="form-label small fw-semibold text-dark">Pilih Nominal Top-Up:</label>
                <div class="d-flex flex-wrap gap-2 mb-3">
                  <button
                    v-for="amt in [25000, 50000, 100000, 200000, 500000]"
                    :key="amt"
                    type="button"
                    class="pt-btn-outline"
                    :class="{ 'border-primary text-primary fw-bold bg-primary-subtle': terminalAmount === amt }"
                    @click="terminalAmount = amt"
                  >
                    +{{ rupiah(amt) }}
                  </button>
                </div>

                <div class="row g-2 mb-3">
                  <div class="col-sm-6">
                    <label class="form-label small fw-semibold">Nominal Kustom (Rp)</label>
                    <input
                      v-model.number="terminalAmount"
                      type="number"
                      min="10000"
                      step="10000"
                      class="form-control fw-semibold"
                    />
                  </div>
                  <div class="col-sm-6">
                    <label class="form-label small fw-semibold">Metode Pembayaran Kasir</label>
                    <select v-model="terminalPaymentMethod" class="form-select">
                      <option value="CASH">Tunai (Cash)</option>
                      <option value="QRIS">QRIS Dinamis</option>
                      <option value="DEBIT">Debit / EDC Bank</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <!-- Action Submit Top-up -->
            <div v-if="terminalCard" class="d-flex justify-content-between align-items-center pt-3 border-top mt-3">
              <div class="small text-muted">
                Saldo setelah top-up: <strong class="text-dark">{{ rupiah((terminalCard.wallet_balance || 0) + (terminalAmount || 0)) }}</strong>
              </div>
              <button
                type="button"
                class="pt-btn-primary"
                :disabled="terminalAmount < 10000 || saving || terminalCard.status === 'blocked'"
                @click="submitTerminalTopup"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>{{ saving ? 'Memproses...' : 'Proses Top-Up Sekarang' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Physical Card Table Panel -->
      <div class="pt-panel">
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="fw-semibold text-dark">Daftar Fisik Kartu RFID &amp; Kontrol Keamanan</span>
            <span class="pt-tag">{{ cardsDt.totalItems.value }} Kartu Terbit</span>
          </div>
        </div>

        <PtTableControls
          v-model:per-page="cardsDt.perPage.value"
          v-model:search="cardsDt.search.value"
          :per-page-options="cardsDt.perPageOptions"
          search-placeholder="Cari UID kartu, nama pemilik..."
        >
          <template #filters>
            <select v-model="cardStatusFilter" class="form-select form-select-sm" style="width: 145px;">
              <option value="ALL">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="blocked">Diblokir / Hilang</option>
            </select>
          </template>
        </PtTableControls>

        <div class="table-responsive">
          <table class="table pt-table align-middle mb-0">
            <thead>
              <tr>
                <PtSortTh label="UID Kartu RFID" sort-key="card_uid" :active-key="cardsDt.sortKey.value" :dir="cardsDt.sortDir.value" @sort="cardsDt.toggleSort" />
                <PtSortTh label="Pemilik Kartu" sort-key="member_name" :active-key="cardsDt.sortKey.value" :dir="cardsDt.sortDir.value" @sort="cardsDt.toggleSort" />
                <th>Kontak</th>
                <PtSortTh label="Saldo Wallet" sort-key="wallet_balance" :active-key="cardsDt.sortKey.value" :dir="cardsDt.sortDir.value" @sort="cardsDt.toggleSort" />
                <PtSortTh label="Tanggal Terbit" sort-key="issued_at" :active-key="cardsDt.sortKey.value" :dir="cardsDt.sortDir.value" @sort="cardsDt.toggleSort" />
                <PtSortTh label="Status Kartu" sort-key="status" :active-key="cardsDt.sortKey.value" :dir="cardsDt.sortDir.value" @sort="cardsDt.toggleSort" />
                <th class="text-end">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="cardsDt.paginatedRows.value.length === 0">
                <td colspan="7" class="text-center text-muted py-4">Belum ada kartu RFID yang terdaftar.</td>
              </tr>
              <tr v-for="c in cardsDt.paginatedRows.value" :key="c.id">
                <td>
                  <span class="pt-tag font-monospace fw-semibold text-dark bg-light border">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="me-1">
                      <rect x="2" y="5" width="20" height="14" rx="2" />
                    </svg>
                    {{ c.card_uid }}
                  </span>
                </td>
                <td>
                  <div class="fw-medium text-dark">{{ c.member_name }}</div>
                  <div class="text-muted" style="font-size: 11px;">{{ c.member_code }}</div>
                </td>
                <td>{{ c.member_phone }}</td>
                <td class="fw-semibold text-dark">{{ rupiah(c.wallet_balance || 0) }}</td>
                <td class="text-muted" style="font-size: 12.5px;">{{ formatDate(c.issued_at || c.created_at) }}</td>
                <td>
                  <span class="pt-status-badge" :class="c.status === 'active' ? 'allowed' : 'blocked'">
                    {{ c.status === 'active' ? 'Aktif' : 'Diblokir / Hilang' }}
                  </span>
                </td>
                <td class="text-end">
                  <div class="d-inline-flex gap-1">
                    <button
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 4px 9px; font-size: 12px;"
                      title="Muat kartu ini ke Terminal Top-Up di atas"
                      @click="quickSelectCard(c)"
                    >
                      Pilih Kartu
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      :class="c.status === 'active' ? 'btn-outline-danger' : 'btn-outline-success'"
                      style="font-size: 12px; padding: 4px 9px;"
                      @click="toggleCardStatus(c)"
                    >
                      {{ c.status === 'active' ? 'Blokir Kartu' : 'Buka Blokir' }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PtPagination
          v-model:page="cardsDt.page.value"
          :total-pages="cardsDt.totalPages.value"
          :total-items="cardsDt.totalItems.value"
          :start-item="cardsDt.startItem.value"
          :end-item="cardsDt.endItem.value"
        />
      </div>
    </div>

    <!-- Tab: Plans -->
    <div v-else-if="activeTab === 'plans'">
      <div class="d-flex justify-content-end mb-2">
        <div class="form-check form-switch mb-0">
          <input id="plan-arch-switch" v-model="showArchived" class="form-check-input" type="checkbox" @change="loadData">
          <label class="form-check-label small text-secondary" for="plan-arch-switch">Tampilkan Arsip</label>
        </div>
      </div>
      <div class="row g-3">
        <div v-if="plans.length === 0" class="col-12">
          <div class="pt-panel p-5 text-center text-muted">
            Belum ada paket membership. Klik tombol "+ Tambah Paket Membership" di atas untuk menambahkan paket baru.
          </div>
        </div>

        <div v-for="pl in plans" :key="pl.id" class="col-md-6 col-lg-4">
          <div class="pt-panel p-4 h-100 d-flex flex-column justify-content-between position-relative" :class="{ 'opacity-75 bg-light': pl.is_deleted }">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="pt-dir-badge in">PAKET MEMBERSHIP</span>
                <div class="d-flex align-items-center gap-1">
                  <span class="pt-tag">{{ pl.duration_days }} Hari</span>
                  <span v-if="pl.is_deleted" class="pt-status-badge blocked">Arsip</span>
                  <span v-else class="pt-status-badge" :class="pl.is_active ? 'allowed' : 'blocked'">
                    {{ pl.is_active ? 'Aktif' : 'Nonaktif' }}
                  </span>
                </div>
              </div>

              <h5 class="fw-semibold text-dark mb-1">{{ pl.name }}</h5>
              <div class="fs-4 fw-bold text-dark my-2">{{ rupiah(pl.price) }}</div>
              <div v-if="pl.deleted_at" class="text-danger mb-2" style="font-size: 11px;">
                Diarsipkan: {{ formatDate(pl.deleted_at) }}
              </div>

              <ul class="list-unstyled text-muted mb-0 mt-3 pt-3 border-top" style="font-size: 13px;">
                <li class="mb-2 d-flex align-items-center gap-2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>Kuota Kunjungan: <strong class="text-dark">{{ pl.included_entries_label || (pl.duration_days >= 365 ? 'Sepuasnya (VIP)' : '5x Masuk') }}</strong></span>
                </li>
                <li class="mb-2 d-flex align-items-center gap-2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>Diskon Transaksi POS: <strong class="text-dark">{{ pl.discount_percent }}%</strong></span>
                </li>
                <li class="mb-2 d-flex align-items-center gap-2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>Masa Berlaku: <strong class="text-dark">{{ pl.duration_days }} Hari Kalender</strong></span>
                </li>
                <li class="d-flex align-items-center gap-2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>Berlaku di seluruh outlet playground</span>
                </li>
              </ul>
            </div>

            <!-- Plan Actions -->
            <div class="d-flex justify-content-end gap-2 pt-3 border-top mt-3">
              <button
                v-if="pl.is_deleted"
                type="button"
                class="pt-btn-outline"
                style="padding: 5px 12px; font-size: 12.5px;"
                :disabled="saving || !auth.can('membership_plans', 'update')"
                @click="restorePlan(pl)"
              >
                Pulihkan
              </button>
              <template v-else>
                <button
                  type="button"
                  class="pt-btn-outline"
                  style="padding: 5px 12px; font-size: 12.5px;"
                  :disabled="!auth.can('membership_plans', 'update')"
                  @click="openEditPlanModal(pl)"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                  <span>Edit Paket</span>
                </button>
                <button
                  type="button"
                  class="pt-btn-danger-outline"
                  style="padding: 5px 12px; font-size: 12.5px;"
                  :disabled="saving || !auth.can('membership_plans', 'delete')"
                  @click="deletePlan(pl)"
                >
                  Arsip
                </button>
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab: Vouchers -->
    <div v-else class="pt-panel">
      <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="fw-semibold text-dark">Daftar Voucher &amp; Promo Diskon</span>
          <span class="pt-tag">{{ vouchersDt.totalItems.value }} Voucher</span>
        </div>
        <div class="form-check form-switch mb-0">
          <input id="vch-arch-switch" v-model="showArchived" class="form-check-input" type="checkbox" @change="loadData">
          <label class="form-check-label small text-secondary" for="vch-arch-switch">Tampilkan Arsip</label>
        </div>
      </div>
      <PtTableControls
        v-model:per-page="vouchersDt.perPage.value"
        v-model:search="vouchersDt.search.value"
        :per-page-options="vouchersDt.perPageOptions"
        search-placeholder="Cari kode atau nama voucher..."
      />
      <div class="table-responsive">
        <table class="table pt-table align-middle mb-0">
          <thead>
            <tr>
              <PtSortTh label="Kode Voucher" sort-key="code" :active-key="vouchersDt.sortKey.value" :dir="vouchersDt.sortDir.value" @sort="vouchersDt.toggleSort" />
              <PtSortTh label="Nama Program Promo" sort-key="name" :active-key="vouchersDt.sortKey.value" :dir="vouchersDt.sortDir.value" @sort="vouchersDt.toggleSort" />
              <th>Tipe Potongan</th>
              <PtSortTh label="Nilai Diskon" sort-key="discount_value" :active-key="vouchersDt.sortKey.value" :dir="vouchersDt.sortDir.value" @sort="vouchersDt.toggleSort" />
              <th>Min. Transaksi</th>
              <th>Penggunaan</th>
              <PtSortTh label="Status" sort-key="is_active" :active-key="vouchersDt.sortKey.value" :dir="vouchersDt.sortDir.value" @sort="vouchersDt.toggleSort" />
              <th class="text-end">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="vouchersDt.paginatedRows.value.length === 0">
              <td colspan="8" class="text-center text-muted py-4">Belum ada voucher promo.</td>
            </tr>
            <tr v-for="v in vouchersDt.paginatedRows.value" :key="v.id" :class="{ 'opacity-75 bg-light': v.is_deleted }">
              <td><span class="pt-tag font-monospace">{{ v.code }}</span></td>
              <td>
                <div class="fw-medium text-dark">{{ v.name }}</div>
                <div v-if="v.deleted_at" class="text-danger" style="font-size: 10.5px;">
                  Diarsipkan: {{ formatDate(v.deleted_at) }}
                </div>
              </td>
              <td>{{ (v.discount_type === 'percent' || v.discount_type === 'percentage') ? 'Persentase (%)' : 'Nominal (Rp)' }}</td>
              <td class="fw-semibold text-dark">
                {{ (v.discount_type === 'percent' || v.discount_type === 'percentage') ? Number(v.discount_value) + '%' : rupiah(v.discount_value) }}
              </td>
              <td>{{ rupiah(v.min_order_amount ?? v.min_purchase ?? 0) }}</td>
              <td>{{ v.used_count }} / {{ v.quota || v.usage_limit || 'Tanpa Batas' }}</td>
              <td>
                <span v-if="v.is_deleted" class="pt-status-badge blocked">Arsip</span>
                <span v-else class="pt-status-badge" :class="v.is_active === 0 ? 'blocked' : 'allowed'">
                  {{ v.is_active === 0 ? 'Nonaktif' : 'Aktif' }}
                </span>
              </td>
              <td class="text-end">
                <div class="d-inline-flex gap-1">
                  <button
                    v-if="v.is_deleted"
                    type="button"
                    class="pt-btn-outline"
                    style="padding: 4px 10px; font-size: 12px;"
                    :disabled="saving || !auth.can('vouchers', 'update')"
                    @click="restoreVoucher(v)"
                  >
                    Pulihkan
                  </button>
                  <template v-else>
                    <button
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 4px 10px; font-size: 12px;"
                      :disabled="!auth.can('vouchers', 'update')"
                      @click="openEditVoucherModal(v)"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      class="pt-btn-danger-outline"
                      style="padding: 4px 10px; font-size: 12px;"
                      :disabled="saving || !auth.can('vouchers', 'delete')"
                      @click="softDeleteVoucher(v)"
                    >
                      Arsip
                    </button>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PtPagination
        v-model:page="vouchersDt.page.value"
        :total-pages="vouchersDt.totalPages.value"
        :total-items="vouchersDt.totalItems.value"
        :start-item="vouchersDt.startItem.value"
        :end-item="vouchersDt.endItem.value"
      />
    </div>

    <!-- Modal: Member -->
    <div v-if="showMemberModal" class="pt-modal-backdrop" @click.self="showMemberModal = false">
      <div class="pt-panel" style="max-width: 480px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">{{ editingMemberId ? 'Ubah Data Member' : 'Registrasi Member Baru' }}</span>
          <button type="button" class="btn-close btn-sm" @click="showMemberModal = false" />
        </div>
        <div class="p-3">
          <div class="mb-2">
            <label class="form-label small fw-semibold">Nama Lengkap</label>
            <input v-model.trim="memberForm.full_name" type="text" class="form-control" placeholder="Nama lengkap member">
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6">
              <label class="form-label small fw-semibold">No. Telepon (WhatsApp)</label>
              <input v-model.trim="memberForm.phone" type="text" class="form-control" placeholder="0812...">
            </div>
            <div class="col-6" v-if="!editingMemberId">
              <label class="form-label small fw-semibold">Tier Membership</label>
              <select v-model="memberForm.tier" class="form-select">
                <option value="REGULAR">REGULAR (Diskon 5%)</option>
                <option value="SILVER">SILVER (Diskon 10%)</option>
                <option value="GOLD">GOLD (Diskon 15%)</option>
                <option value="PLATINUM">PLATINUM (Diskon 20%)</option>
              </select>
            </div>
            <div class="col-6" v-else>
              <label class="form-label small fw-semibold">Status Member</label>
              <select v-model="memberForm.status" class="form-select">
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </select>
            </div>
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Email (Opsional)</label>
            <input v-model.trim="memberForm.email" type="email" class="form-control" placeholder="member@email.com">
          </div>
          <template v-if="!editingMemberId">
            <div class="mb-2">
              <label class="form-label small fw-semibold">Foto Selfie Member (Opsional)</label>
              <input
                ref="memberGalleryInputRef"
                type="file"
                accept="image/*"
                class="d-none"
                @change="onMemberPhotoSelected"
              >
              <div class="d-flex flex-wrap align-items-center gap-2">
                <img
                  v-if="memberForm.photo_url"
                  :src="memberForm.photo_url"
                  alt="Preview"
                  class="rounded-circle border flex-shrink-0"
                  style="width: 40px; height: 40px; object-fit: cover;"
                >
                <button
                  type="button"
                  class="btn btn-sm btn-outline-primary fw-semibold"
                  @click="showMemberCameraModal = true"
                >
                  {{ memberForm.photo_url ? 'Ganti Foto' : 'Ambil Foto Selfie' }}
                </button>
                <button
                  v-if="memberForm.photo_url"
                  type="button"
                  class="btn btn-sm btn-link text-danger p-0 ms-1"
                  @click="memberForm.photo_url = ''"
                >
                  Hapus
                </button>
              </div>
            </div>
            <div class="row g-2 mb-3">
              <div class="col-6">
                <label class="form-label small fw-semibold">UID Kartu RFID</label>
                <input v-model.trim="memberForm.card_uid" type="text" class="form-control font-monospace" placeholder="Scan UID kartu...">
              </div>
              <div class="col-6">
                <label class="form-label small fw-semibold">Saldo Awal Deposit (Rp)</label>
                <input v-model.number="memberForm.initial_balance" type="number" step="50000" class="form-control">
              </div>
            </div>

            <!-- Daftar Anak Member -->
            <div class="border-top pt-2 mb-3">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <label class="form-label small fw-semibold m-0">Daftar Nama Anak &amp; Umur (Tampil di Kasir &amp; Timer)</label>
                <button
                  type="button"
                  class="btn btn-xs btn-outline-primary py-0 px-2 fw-semibold"
                  style="font-size: 11.5px; border-radius: 99px;"
                  @click="memberForm.children.push({ name: '', age: 5 })"
                >
                  + Tambah Anak
                </button>
              </div>
              <div
                v-for="(ch, idx) in memberForm.children"
                :key="idx"
                class="d-flex gap-2 align-items-center mb-2"
              >
                <input
                  v-model.trim="ch.name"
                  type="text"
                  class="form-control form-control-sm"
                  :placeholder="`Nama Anak #${idx + 1}`"
                >
                <div class="input-group input-group-sm" style="max-width: 110px;">
                  <input
                    v-model.number="ch.age"
                    type="number"
                    min="1"
                    max="17"
                    class="form-control text-center"
                  >
                  <span class="input-group-text">Thn</span>
                </div>
                <button
                  v-if="memberForm.children.length > 1"
                  type="button"
                  class="btn btn-sm btn-outline-danger py-1 px-2"
                  @click="memberForm.children.splice(idx, 1)"
                >
                  ✕
                </button>
              </div>
            </div>
          </template>

          <div class="d-flex justify-content-end gap-2 pt-2">
            <button type="button" class="pt-btn-outline" @click="showMemberModal = false">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="!memberForm.full_name || !memberForm.phone || saving"
              @click="saveMember"
            >
              {{ saving ? 'Menyimpan...' : 'Simpan Member' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: Kelola Data Anak Member (untuk Member Existing seperti Budi Santoso) -->
    <div v-if="memberChildrenTarget" class="pt-modal-backdrop">
      <div class="pt-panel" style="max-width: 500px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <div>
            <span class="fw-semibold text-dark">Kelola Data Anak Member</span>
            <span class="badge bg-primary-subtle text-primary font-monospace ms-2">{{ memberChildrenTarget.member_code }}</span>
          </div>
          <button type="button" class="btn-close btn-sm" @click="memberChildrenTarget = null" />
        </div>
        <div class="p-3">
          <div class="p-2 px-3 bg-light rounded border mb-3" style="font-size: 12.5px;">
            <div>Pemegang Kartu (Orang Tua/Wali): <strong>{{ memberChildrenTarget.full_name }}</strong></div>
            <div class="text-muted">No. HP: <span class="font-monospace">{{ memberChildrenTarget.phone }}</span></div>
          </div>

          <div class="d-flex justify-content-between align-items-center mb-2">
            <label class="form-label small fw-semibold m-0">Daftar Nama Anak &amp; Umur (Tampil di Kasir POS &amp; Timer)</label>
            <button
              type="button"
              class="btn btn-xs btn-outline-primary py-0 px-2 fw-semibold"
              style="font-size: 11.5px; border-radius: 99px;"
              @click="memberChildrenList.push({ name: '', age: 5 })"
            >
              + Tambah Anak
            </button>
          </div>

          <div
            v-for="(ch, idx) in memberChildrenList"
            :key="idx"
            class="d-flex gap-2 align-items-center mb-2"
          >
            <input
              v-model.trim="ch.name"
              type="text"
              class="form-control form-control-sm"
              :placeholder="`Nama Anak #${idx + 1}`"
            >
            <div class="input-group input-group-sm" style="max-width: 115px;">
              <input
                v-model.number="ch.age"
                type="number"
                min="1"
                max="17"
                class="form-control text-center"
              >
              <span class="input-group-text">Thn</span>
            </div>
            <button
              v-if="memberChildrenList.length > 1"
              type="button"
              class="btn btn-sm btn-outline-danger py-1 px-2"
              title="Hapus anak"
              @click="memberChildrenList.splice(idx, 1)"
            >
              ✕
            </button>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-3 pt-2 border-top">
            <button type="button" class="pt-btn-outline" @click="memberChildrenTarget = null">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="saving"
              @click="submitMemberChildren"
            >
              {{ saving ? 'Menyimpan...' : 'Simpan Data Anak' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: Link RFID Card -->
    <div v-if="showCardModal" class="pt-modal-backdrop">
      <div class="pt-panel" style="max-width: 460px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">Hubungkan Kartu RFID ke Member</span>
          <button type="button" class="btn-close btn-sm" @click="showCardModal = false" />
        </div>
        <div class="p-3">
          <div class="mb-3">
            <label class="form-label small fw-semibold">Pilih Member</label>
            <select v-model="cardForm.member_id" class="form-select">
              <option :value="null" disabled>-- Pilih Member Terdaftar --</option>
              <option v-for="m in members" :key="m.id" :value="m.id">
                {{ m.member_code }} - {{ m.full_name }} ({{ m.phone }})
              </option>
            </select>
          </div>
          <div class="mb-3">
            <label class="form-label small fw-semibold">UID Kartu Fisik RFID</label>
            <input
              v-model.trim="cardForm.card_uid"
              type="text"
              class="form-control font-monospace"
              placeholder="Scan atau ketik UID kartu, misal: 3492817290"
            />
            <div class="form-text" style="font-size: 11.5px;">
              Pastikan kartu belum digunakan secara aktif oleh member lain.
            </div>
          </div>
          <div class="d-flex justify-content-end gap-2">
            <button type="button" class="pt-btn-outline" @click="showCardModal = false">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="!cardForm.member_id || !cardForm.card_uid || saving"
              @click="submitIssueCard"
            >
              {{ saving ? 'Menyimpan...' : 'Hubungkan Kartu' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: Membership Plan -->
    <div v-if="showPlanModal" class="pt-modal-backdrop">
      <div class="pt-panel" style="max-width: 480px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">
            {{ editingPlanId ? 'Edit Paket Membership' : 'Tambah Paket Membership Baru' }}
          </span>
          <button type="button" class="btn-close btn-sm" @click="showPlanModal = false" />
        </div>
        <div class="p-3">
          <div class="mb-2">
            <label class="form-label small fw-semibold">Nama Paket Membership</label>
            <input
              v-model.trim="planForm.name"
              type="text"
              class="form-control"
              placeholder="Contoh: Playmiles Platinum VIP (6 Bulan)"
            />
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6">
              <label class="form-label small fw-semibold">Harga Langganan (Rp)</label>
              <input
                v-model.number="planForm.price"
                type="number"
                min="0"
                step="25000"
                class="form-control fw-semibold"
                placeholder="250000"
              />
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Masa Berlaku (Hari)</label>
              <input
                v-model.number="planForm.valid_days"
                type="number"
                min="1"
                step="30"
                class="form-control"
                placeholder="180"
              />
            </div>
          </div>
          <div class="row g-2 mb-3">
            <div class="col-6">
              <label class="form-label small fw-semibold">Diskon Belanja POS (%)</label>
              <input
                v-model.number="planForm.discount_percent"
                type="number"
                min="0"
                max="100"
                step="5"
                class="form-control"
                placeholder="15"
              />
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Status Paket</label>
              <select v-model="planForm.is_active" class="form-select">
                <option :value="1">Aktif (Tersedia)</option>
                <option :value="0">Nonaktif</option>
              </select>
            </div>
          </div>
          <div class="d-flex justify-content-end gap-2">
            <button type="button" class="pt-btn-outline" @click="showPlanModal = false">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="!planForm.name || planForm.price === null || saving"
              @click="submitPlan"
            >
              {{ saving ? 'Menyimpan...' : (editingPlanId ? 'Perbarui Paket' : 'Simpan Paket') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: Top-Up -->
    <div v-if="topupTarget" class="pt-modal-backdrop">
      <div class="pt-panel" style="max-width: 440px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">Top-Up Saldo Kartu Member</span>
          <button type="button" class="btn-close btn-sm" @click="topupTarget = null" />
        </div>
        <div class="p-3">
          <div class="p-3 bg-light rounded-2 border mb-3" style="font-size: 13px;">
            <div class="fw-semibold text-dark">{{ topupTarget.full_name || topupTarget.member_name }}</div>
            <div class="text-muted mt-1">
              Kode: <span class="font-monospace">{{ topupTarget.member_code }}</span> &middot; Saldo: <strong>{{ rupiah(topupTarget.wallet_balance) }}</strong>
            </div>
          </div>
          <label class="form-label small fw-semibold">Nominal Top-Up (Rp)</label>
          <input v-model.number="topupAmount" type="number" min="10000" step="50000" class="form-control fw-semibold mb-2">
          <div class="d-flex flex-wrap gap-2 mb-3">
            <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="topupAmount = 50000">Rp 50.000</button>
            <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="topupAmount = 100000">Rp 100.000</button>
            <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="topupAmount = 250000">Rp 250.000</button>
            <button type="button" class="pt-btn-outline" style="padding: 4px 10px; font-size: 12px;" @click="topupAmount = 500000">Rp 500.000</button>
          </div>
          <div class="d-flex justify-content-end gap-2">
            <button type="button" class="pt-btn-outline" @click="topupTarget = null">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="topupAmount < 10000 || saving"
              @click="submitTopup"
            >
              {{ saving ? 'Memproses...' : 'Konfirmasi Top-Up' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: Voucher -->
    <div v-if="showVoucherModal" class="pt-modal-backdrop" @click.self="showVoucherModal = false">
      <div class="pt-panel" style="max-width: 460px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">{{ editingVoucherId ? 'Ubah Voucher Diskon' : 'Tambah Voucher Diskon' }}</span>
          <button type="button" class="btn-close btn-sm" @click="showVoucherModal = false" />
        </div>
        <div class="p-3">
          <div class="mb-2">
            <label class="form-label small fw-semibold">Kode Voucher</label>
            <input v-model.trim="voucherForm.code" type="text" class="form-control font-monospace text-uppercase" placeholder="PLAY15">
          </div>
          <div class="mb-2">
            <label class="form-label small fw-semibold">Nama Program Promo</label>
            <input v-model.trim="voucherForm.name" type="text" class="form-control" placeholder="Nama program promo">
          </div>
          <div class="row g-2 mb-2">
            <div class="col-6">
              <label class="form-label small fw-semibold">Tipe Potongan</label>
              <select v-model="voucherForm.discount_type" class="form-select">
                <option value="percentage">Persentase (%)</option>
                <option value="fixed">Nominal (Rp)</option>
              </select>
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Nilai Potongan</label>
              <input v-model.number="voucherForm.discount_value" type="number" class="form-control">
            </div>
          </div>
          <div class="row g-2 mb-3">
            <div class="col-6">
              <label class="form-label small fw-semibold">Min. Pembelian (Rp)</label>
              <input v-model.number="voucherForm.min_purchase" type="number" step="10000" min="0" class="form-control">
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Kuota Pemakaian</label>
              <input v-model.number="voucherForm.usage_limit" type="number" min="1" class="form-control">
            </div>
          </div>
          <div v-if="editingVoucherId" class="form-check form-switch mb-3">
            <input id="vch-active" v-model="voucherForm.is_active" type="checkbox" class="form-check-input">
            <label for="vch-active" class="form-check-label small fw-medium">Status Voucher Aktif</label>
          </div>
          <div class="d-flex justify-content-end gap-2">
            <button type="button" class="pt-btn-outline" @click="showVoucherModal = false">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="!voucherForm.code || !voucherForm.name || saving"
              @click="saveVoucher"
            >
              {{ saving ? 'Menyimpan...' : 'Simpan Voucher' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <PhotoPreviewModal
      :photo-url="previewPhoto?.url || ''"
      :title="previewPhoto?.title || ''"
      :subtitle="previewPhoto?.subtitle || ''"
      @close="previewPhoto = null"
    />

    <SelfieCameraModal
      v-model="showMemberCameraModal"
      @captured="url => (memberForm.photo_url = url)"
      @fallback-gallery="() => memberGalleryInputRef?.click()"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/utils/posApi'
import { rupiah } from '@/utils/format'
import { compressSelfieFile } from '@/utils/photoCompress'
import { usePosAuthStore } from '@/stores/posAuth'
import { useDataTable } from '@/composables/useDataTable'
import PtTableControls from '@/components/PosLayout/PtTableControls.vue'
import PtPagination from '@/components/PosLayout/PtPagination.vue'
import PtSortTh from '@/components/PosLayout/PtSortTh.vue'
import PhotoPreviewModal from '@/components/PosLayout/PhotoPreviewModal.vue'
import SelfieCameraModal from '@/components/PosLayout/SelfieCameraModal.vue'

const previewPhoto = ref(null)
const showMemberCameraModal = ref(false)
const memberGalleryInputRef = ref(null)

const route = useRoute()
const auth = usePosAuthStore()
const showArchived = ref(false)

function resolveTab(p) {
  if (p.includes('member-cards')) return 'cards'
  if (p.includes('membership-plans')) return 'plans'
  if (p.includes('vouchers')) return 'vouchers'
  return 'members'
}

const activeTab = ref(resolveTab(route.path))
const members = ref([])
const cards = ref([])
const plans = ref([])
const vouchers = ref([])
const feedback = ref(null)
const loading = ref(false)
const saving = ref(false)

const pageTitle = computed(() => {
  if (activeTab.value === 'cards') return 'Kartu RFID & Wallet Top-Up'
  if (activeTab.value === 'plans') return 'Paket Membership'
  if (activeTab.value === 'vouchers') return 'Voucher Diskon'
  return 'Data Member'
})

const pageSubtitle = computed(() => {
  if (activeTab.value === 'cards') return 'Terminal tap kartu RFID, kontrol keamanan kartu (Aktif/Blokir), dan pengisian saldo deposit'
  if (activeTab.value === 'plans') return 'Konfigurasi paket langganan playground, durasi masa aktif, kuota kunjungan, dan diskon POS'
  if (activeTab.value === 'vouchers') return 'Pengaturan kode kupon dan potongan harga transaksi kasir POS'
  return 'Direktori pelanggan terdaftar, tier membership, poin loyalitas, dan saldo dompet'
})

// Tab Members CRM state
const memberTierFilter = ref('ALL')

const filteredMembers = computed(() => {
  let list = members.value
  if (memberTierFilter.value !== 'ALL') {
    list = list.filter(m => (m.tier || m.tier_name || 'REGULAR').toUpperCase() === memberTierFilter.value)
  }
  return list
})

const membersDt = useDataTable(filteredMembers, {
  defaultSortKey: 'id',
  defaultSortDir: 'desc',
  searchFields: ['full_name', 'member_code', 'phone', 'card_uid', 'email']
})

const linkedCardsCount = computed(() => {
  return members.value.filter(m => !!m.card_uid).length
})

const totalWalletBalance = computed(() => {
  return members.value.reduce((acc, m) => acc + (Number(m.wallet_balance) || 0), 0)
})

// Tab Cards Terminal state
const cardStatusFilter = ref('ALL')
const terminalInputUid = ref('')
const terminalCard = ref(null)
const terminalAmount = ref(100000)
const terminalPaymentMethod = ref('CASH')

const filteredCards = computed(() => {
  let list = cards.value
  if (cardStatusFilter.value !== 'ALL') {
    list = list.filter(c => c.status === cardStatusFilter.value)
  }
  return list
})

const cardsDt = useDataTable(filteredCards, {
  defaultSortKey: 'card_uid',
  defaultSortDir: 'asc',
  searchFields: ['card_uid', 'member_name', 'member_code', 'member_phone']
})

const vouchersDt = useDataTable(vouchers, {
  defaultSortKey: 'code',
  defaultSortDir: 'asc',
  searchFields: ['code', 'name']
})

function quickSelectCard(c) {
  terminalCard.value = c
  terminalInputUid.value = c.card_uid
}

function handleTerminalTap() {
  const q = terminalInputUid.value.trim()
  if (!q) return
  const found = cards.value.find(c => c.card_uid === q)
  if (found) {
    terminalCard.value = found
    feedback.value = { type: 'success', text: `Kartu RFID ${q} berhasil dibaca. Pemilik: ${found.member_name}` }
  } else {
    // If not found in cards list, check in members
    const mFound = members.value.find(m => m.card_uid === q)
    if (mFound) {
      terminalCard.value = {
        id: mFound.id,
        member_id: mFound.id,
        card_uid: mFound.card_uid,
        status: mFound.card_status || 'active',
        member_name: mFound.full_name,
        member_code: mFound.member_code,
        member_phone: mFound.phone,
        wallet_balance: mFound.wallet_balance
      }
      feedback.value = { type: 'success', text: `Kartu RFID ${q} berhasil dibaca. Pemilik: ${mFound.full_name}` }
    } else {
      feedback.value = { type: 'danger', text: `Kartu dengan UID "${q}" tidak ditemukan di database Playtopia.` }
    }
  }
}

async function submitTerminalTopup() {
  if (!terminalCard.value) return
  saving.value = true
  try {
    const res = await api(`/admin/members/${terminalCard.value.member_id}/topup`, {
      method: 'POST',
      body: { amount: terminalAmount.value }
    })
    const newBal = res.data?.new_balance ?? ((terminalCard.value.wallet_balance || 0) + terminalAmount.value)
    terminalCard.value.wallet_balance = newBal
    feedback.value = {
      type: 'success',
      text: `Top-Up sebesar ${rupiah(terminalAmount.value)} untuk ${terminalCard.value.member_name} (${terminalPaymentMethod.value}) berhasil! Saldo baru: ${rupiah(newBal)}`
    }
    await loadData()
    // Re-sync selected card
    const refreshed = cards.value.find(c => c.card_uid === terminalCard.value.card_uid)
    if (refreshed) terminalCard.value = refreshed
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function toggleCardStatus(c) {
  const target = c.status === 'active' ? 'blocked' : 'active'
  const actionText = target === 'blocked' ? 'blokir' : 'aktifkan kembali'
  if (!window.confirm(`Yakin ingin me-${actionText} kartu RFID "${c.card_uid}" milik ${c.member_name}?`)) {
    return
  }
  saving.value = true
  try {
    const res = await api(`/admin/member-cards/${c.id}/status`, {
      method: 'PUT',
      body: { status: target }
    })
    feedback.value = { type: 'success', text: res.message || `Status kartu berhasil diubah menjadi ${target}.` }
    await loadData()
    if (terminalCard.value && terminalCard.value.id === c.id) {
      terminalCard.value.status = target
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

// Modals state
const showMemberModal = ref(false)
const showCardModal = ref(false)
const showPlanModal = ref(false)
const showVoucherModal = ref(false)
const topupTarget = ref(null)
const topupAmount = ref(100000)
const memberChildrenTarget = ref(null)
const memberChildrenList = ref([{ name: '', age: 5 }])

const editingMemberId = ref(null)
const memberForm = reactive({
  full_name: '',
  phone: '',
  email: '',
  photo_url: '',
  tier: 'SILVER',
  status: 'active',
  card_uid: '',
  initial_balance: 100000,
  children: [{ name: '', age: 5 }]
})

async function onMemberPhotoSelected(e) {
  const file = e.target.files?.[0]
  if (!file) return
  try {
    memberForm.photo_url = await compressSelfieFile(file)
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message || 'Gagal memproses foto.' }
  }
}

const cardForm = reactive({
  member_id: null,
  card_uid: ''
})

const editingPlanId = ref(null)
const planForm = reactive({
  name: '',
  price: 150000,
  valid_days: 90,
  discount_percent: 10,
  is_active: 1
})

const editingVoucherId = ref(null)
const voucherForm = reactive({
  code: '',
  name: '',
  discount_type: 'percentage',
  discount_value: 15,
  min_purchase: 100000,
  usage_limit: 100,
  is_active: true
})

function openIssueCardModal() {
  cardForm.member_id = members.value[0]?.id || null
  cardForm.card_uid = ''
  showCardModal.value = true
}

async function submitIssueCard() {
  if (!cardForm.member_id || !cardForm.card_uid) return
  saving.value = true
  try {
    const res = await api('/admin/member-cards', {
      method: 'POST',
      body: { member_id: cardForm.member_id, card_uid: cardForm.card_uid }
    })
    showCardModal.value = false
    feedback.value = { type: 'success', text: res.message || 'Kartu RFID berhasil dihubungkan ke member!' }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

function openCreatePlanModal() {
  editingPlanId.value = null
  planForm.name = ''
  planForm.price = 150000
  planForm.valid_days = 90
  planForm.discount_percent = 10
  planForm.is_active = 1
  showPlanModal.value = true
}

function openEditPlanModal(pl) {
  editingPlanId.value = pl.id
  planForm.name = pl.name
  planForm.price = Number(pl.price)
  planForm.valid_days = Number(pl.valid_days || pl.duration_days || 90)
  planForm.discount_percent = Number(pl.discount_percent || 10)
  planForm.is_active = pl.is_active ? 1 : 0
  showPlanModal.value = true
}

async function submitPlan() {
  saving.value = true
  try {
    if (editingPlanId.value) {
      const res = await api(`/admin/membership-plans/${editingPlanId.value}`, {
        method: 'PUT',
        body: { ...planForm }
      })
      feedback.value = { type: 'success', text: res.message || 'Paket membership berhasil diperbarui.' }
    } else {
      const res = await api('/admin/membership-plans', {
        method: 'POST',
        body: { ...planForm }
      })
      feedback.value = { type: 'success', text: res.message || 'Paket membership baru berhasil ditambahkan.' }
    }
    showPlanModal.value = false
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function deletePlan(pl) {
  if (!window.confirm(`Arsipkan paket "${pl.name}" (soft delete)?`)) return
  saving.value = true
  try {
    const res = await api(`/admin/membership-plans/${pl.id}`, { method: 'DELETE' })
    feedback.value = { type: 'success', text: res.message || 'Paket membership berhasil diarsipkan.' }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function restorePlan(pl) {
  saving.value = true
  try {
    const res = await api(`/admin/membership-plans/${pl.id}/restore`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || `Paket "${pl.name}" berhasil dipulihkan.` }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

watch(() => route.path, (p) => {
  activeTab.value = resolveTab(p)
})

function formatDate(dt) {
  if (!dt) return '-'
  try {
    const d = new Date(dt)
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return dt
  }
}

async function loadData() {
  loading.value = true
  try {
    const qs = showArchived.value ? '?include_deleted=1' : ''
    const res = await api(`/admin/members-promo${qs}`)
    if (res.success && res.data) {
      members.value = res.data.members || []
      cards.value = res.data.cards || []
      plans.value = res.data.plans || []
      vouchers.value = res.data.vouchers || []

      // If cards array is empty but members have card_uid, derive card rows
      if (cards.value.length === 0 && members.value.length > 0) {
        cards.value = members.value
          .filter(m => !!m.card_uid)
          .map(m => ({
            id: m.id,
            member_id: m.id,
            card_uid: m.card_uid,
            status: m.card_status || 'active',
            member_name: m.full_name,
            member_code: m.member_code,
            member_phone: m.phone,
            wallet_balance: m.wallet_balance,
            issued_at: m.created_at
          }))
      }

      // Default terminal card if none selected
      if (!terminalCard.value && cards.value.length > 0) {
        terminalCard.value = cards.value[0]
        terminalInputUid.value = cards.value[0].card_uid
      }
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    loading.value = false
  }
}

function openCreateMemberModal() {
  editingMemberId.value = null
  memberForm.full_name = ''
  memberForm.phone = ''
  memberForm.email = ''
  memberForm.photo_url = ''
  memberForm.tier = 'SILVER'
  memberForm.status = 'active'
  memberForm.card_uid = ''
  memberForm.initial_balance = 100000
  memberForm.children = [{ name: '', age: 5 }]
  showMemberModal.value = true
}

function openEditMemberModal(m) {
  editingMemberId.value = m.id
  memberForm.full_name = m.full_name || m.name || ''
  memberForm.phone = m.phone || ''
  memberForm.email = m.email || ''
  memberForm.status = m.status === 'inactive' ? 'inactive' : 'active'
  showMemberModal.value = true
}

async function saveMember() {
  saving.value = true
  try {
    if (editingMemberId.value) {
      const res = await api(`/admin/members/${editingMemberId.value}`, {
        method: 'PUT',
        body: {
          name: memberForm.full_name,
          phone: memberForm.phone,
          email: memberForm.email,
          status: memberForm.status
        }
      })
      showMemberModal.value = false
      feedback.value = { type: 'success', text: res.message || `Data member ${memberForm.full_name} berhasil diperbarui.` }
    } else {
      const validChildren = (memberForm.children || []).filter(c => String(c.name || '').trim().length > 0)
      await api('/admin/members', {
        method: 'POST',
        body: { ...memberForm, children: validChildren }
      })
      showMemberModal.value = false
      memberForm.full_name = ''
      memberForm.phone = ''
      memberForm.email = ''
      memberForm.photo_url = ''
      memberForm.card_uid = ''
      memberForm.children = [{ name: '', age: 5 }]
      feedback.value = { type: 'success', text: 'Member baru beserta data anak berhasil didaftarkan.' }
    }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function softDeleteMember(m) {
  if (!window.confirm(`Arsipkan data member "${m.full_name}" (${m.member_code})?`)) return
  saving.value = true
  try {
    const res = await api(`/admin/members/${m.id}`, { method: 'DELETE' })
    feedback.value = { type: 'success', text: res.message || `Member ${m.full_name} berhasil diarsipkan.` }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function restoreMember(m) {
  saving.value = true
  try {
    const res = await api(`/admin/members/${m.id}/restore`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || `Member ${m.full_name} berhasil dipulihkan.` }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

function openMemberChildrenModal(m) {
  memberChildrenTarget.value = m
  memberChildrenList.value = Array.isArray(m.children) && m.children.length > 0
    ? m.children.map(c => ({ name: c.name, age: Number(c.age) || 5 }))
    : [{ name: '', age: 5 }]
}

async function submitMemberChildren() {
  if (!memberChildrenTarget.value) return
  const validChildren = memberChildrenList.value.filter(c => String(c.name || '').trim().length > 0)
  if (validChildren.length === 0) {
    feedback.value = { type: 'danger', text: 'Minimal 1 nama anak wajib diisi.' }
    return
  }
  saving.value = true
  try {
    const res = await api(`/admin/members/${memberChildrenTarget.value.id}/children`, {
      method: 'PUT',
      body: { children: validChildren }
    })
    feedback.value = { type: 'success', text: res.message || 'Data anak member berhasil disimpan.' }
    memberChildrenTarget.value = null
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

function openTopup(m) {
  topupTarget.value = m
  topupAmount.value = 100000
}

async function submitTopup() {
  if (!topupTarget.value) return
  saving.value = true
  try {
    const res = await api(`/admin/members/${topupTarget.value.id}/topup`, {
      method: 'POST',
      body: { amount: topupAmount.value }
    })
    feedback.value = {
      type: 'success',
      text: `Top-up sebesar ${rupiah(topupAmount.value)} untuk ${topupTarget.value.full_name || topupTarget.value.member_name} berhasil. Saldo baru: ${rupiah(res.data?.new_balance)}`
    }
    topupTarget.value = null
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

function openCreateVoucherModal() {
  editingVoucherId.value = null
  voucherForm.code = ''
  voucherForm.name = ''
  voucherForm.discount_type = 'percentage'
  voucherForm.discount_value = 15
  voucherForm.min_purchase = 100000
  voucherForm.usage_limit = 100
  voucherForm.is_active = true
  showVoucherModal.value = true
}

function openEditVoucherModal(v) {
  editingVoucherId.value = v.id
  voucherForm.code = v.code || ''
  voucherForm.name = v.name || ''
  voucherForm.discount_type = (v.discount_type === 'fixed') ? 'fixed' : 'percentage'
  voucherForm.discount_value = Number(v.discount_value || 0)
  voucherForm.min_purchase = Number(v.min_order_amount ?? v.min_purchase ?? 0)
  voucherForm.usage_limit = Number(v.quota ?? v.usage_limit ?? 100)
  voucherForm.is_active = v.is_active !== 0 && v.is_active !== false
  showVoucherModal.value = true
}

async function saveVoucher() {
  saving.value = true
  try {
    const payload = {
      code: voucherForm.code,
      name: voucherForm.name,
      discount_type: voucherForm.discount_type === 'fixed' ? 'fixed' : 'percent',
      discount_value: voucherForm.discount_value,
      min_purchase: voucherForm.min_purchase,
      usage_limit: voucherForm.usage_limit,
      is_active: voucherForm.is_active
    }
    const isEdit = Boolean(editingVoucherId.value)
    const res = await api(isEdit ? `/admin/vouchers/${editingVoucherId.value}` : '/admin/vouchers', {
      method: isEdit ? 'PUT' : 'POST',
      body: payload
    })
    showVoucherModal.value = false
    feedback.value = { type: 'success', text: res.message || `Voucher ${voucherForm.code} berhasil disimpan.` }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function softDeleteVoucher(v) {
  if (!window.confirm(`Arsipkan voucher "${v.code}" (${v.name})?`)) return
  saving.value = true
  try {
    const res = await api(`/admin/vouchers/${v.id}`, { method: 'DELETE' })
    feedback.value = { type: 'success', text: res.message || `Voucher ${v.code} berhasil diarsipkan.` }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function restoreVoucher(v) {
  saving.value = true
  try {
    const res = await api(`/admin/vouchers/${v.id}/restore`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || `Voucher ${v.code} berhasil dipulihkan.` }
    await loadData()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.pt-members-page {
  max-width: 1400px;
}

.pt-page-bar {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px 18px;
}

.pt-metric-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 16px 18px;
}

.pt-metric-hint {
  font-size: 11.5px;
  margin-top: 4px;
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

.pt-status-badge.blocked {
  background: #fee2e2;
  color: #b91c1c;
}

/* RFID Hardware Terminal Box */
.pt-terminal-box {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}

.pt-terminal-title {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: #1e293b;
}

.pt-card-mockup {
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #00729c 100%);
  color: #ffffff;
  border-radius: 14px;
  padding: 18px 20px;
  box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.25);
  position: relative;
  overflow: hidden;
  transition: all 0.3s ease;
}

.pt-card-mockup-blocked {
  background: linear-gradient(135deg, #450a0a 0%, #7f1d1d 50%, #991b1b 100%) !important;
  box-shadow: 0 10px 25px -5px rgba(153, 27, 27, 0.35) !important;
}

.pt-card-brand {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #5cd2ff;
}

.pt-card-chip {
  width: 38px;
  height: 28px;
  background: linear-gradient(135deg, #fef08a 0%, #eab308 100%);
  border-radius: 5px;
  border: 1px solid #ca8a04;
}

.pt-card-uid {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
  color: #f8fafc;
}

.pt-card-holder-label {
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: #94a3b8;
}

.pt-card-holder-name {
  font-size: 13px;
  font-weight: 600;
  color: #f1f5f9;
}

.pt-card-status {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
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
  gap: 5px;
  padding: 6px 11px;
  font-size: 12.5px;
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
