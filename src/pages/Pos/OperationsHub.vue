<template>
  <div class="pt-ops-page">
    <!-- Top Page Bar -->
    <div class="pt-page-bar d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
      <div>
        <h5 class="mb-0 fw-semibold text-dark">{{ currentTitle }}</h5>
        <div class="text-muted" style="font-size: 12.5px;">{{ currentSubtitle }}</div>
      </div>

      <div class="d-flex flex-wrap align-items-center gap-2">
        <button
          v-if="canExport"
          type="button"
          class="pt-btn-outline"
          title="Ekspor Data ke Format CSV / Excel"
          @click="handleExport"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>Ekspor CSV</span>
        </button>

        <router-link
          v-if="section === 'access_logs' || section === 'gates'"
          to="/app/simulator"
          class="pt-btn-outline text-decoration-none"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 7V5a2 2 0 0 1 2-2h2" /><path d="M17 3h2a2 2 0 0 1 2 2v2" />
            <path d="M21 17v2a2 2 0 0 1-2 2h-2" /><path d="M7 21H5a2 2 0 0 1-2-2v-2" />
            <line x1="7" y1="12" x2="17" y2="12" />
          </svg>
          <span>Simulator Gate</span>
        </router-link>

        <button
          v-if="section === 'gates' && auth.can('gates', 'create')"
          type="button"
          class="pt-btn-outline"
          @click="openGateModal()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Tambah Gate</span>
        </button>

        <button
          v-if="section === 'backups'"
          type="button"
          class="pt-btn-primary"
          :disabled="backupRunning || !auth.can('backups', 'create')"
          @click="triggerBackupNow"
        >
          <span>{{ backupRunning ? 'Membuat Backup...' : 'Backup Sekarang' }}</span>
        </button>

        <button
          v-if="section === 'bookings'"
          type="button"
          class="pt-btn-outline"
          :disabled="!auth.can('bookings', 'create')"
          @click="openBookingModal()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Tambah Booking</span>
        </button>

        <button
          v-if="section === 'outlets'"
          type="button"
          class="pt-btn-outline"
          :disabled="!auth.can('outlets', 'create')"
          @click="openOutletModal()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Tambah Outlet</span>
        </button>

        <a
          v-if="section === 'registrations'"
          href="/waiver"
          target="_blank"
          rel="noopener"
          class="pt-btn-outline text-decoration-none"
        >
          <span>Buka Form Waiver Publik (/waiver) ↗</span>
        </a>

        <button
          type="button"
          class="pt-btn-primary"
          :disabled="loading"
          @click="loadAll"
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

    <!-- Alert Banner -->
    <div
      v-if="feedback"
      class="pt-alert mb-3 d-flex align-items-center justify-content-between"
      :class="feedback.type === 'danger' ? 'pt-alert-danger' : 'pt-alert-success'"
    >
      <span>{{ feedback.text }}</span>
      <button type="button" class="btn-close btn-sm" @click="feedback = null" />
    </div>

    <!-- 1A. DAFTAR TRANSAKSI & INVOICE (/app/orders) -->
    <div v-if="section === 'orders'" class="pt-panel">
      <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="fw-semibold text-dark">Daftar Pesanan &amp; Invoice</span>
          <span class="pt-tag">{{ ordersDt.totalItems.value }} Invoice</span>
        </div>
      </div>
      <PtTableControls
        v-model:per-page="ordersDt.perPage.value"
        v-model:search="ordersDt.search.value"
        :per-page-options="ordersDt.perPageOptions"
        search-placeholder="Cari no. invoice, pelanggan, kasir, item..."
      />
      <div class="table-responsive">
        <table class="table pt-table align-middle mb-0">
          <thead>
            <tr>
              <PtSortTh label="No. Invoice" sort-key="order_number" :active-key="ordersDt.sortKey.value" :dir="ordersDt.sortDir.value" @sort="ordersDt.toggleSort" />
              <PtSortTh label="Waktu" sort-key="created_at" :active-key="ordersDt.sortKey.value" :dir="ordersDt.sortDir.value" @sort="ordersDt.toggleSort" />
              <PtSortTh label="Pelanggan" sort-key="customer_name" :active-key="ordersDt.sortKey.value" :dir="ordersDt.sortDir.value" @sort="ordersDt.toggleSort" />
              <th>Rincian Item Dibeli</th>
              <PtSortTh label="Kasir" sort-key="cashier_name" :active-key="ordersDt.sortKey.value" :dir="ordersDt.sortDir.value" @sort="ordersDt.toggleSort" />
              <PtSortTh label="Diskon / Voucher" sort-key="discount_amount" :active-key="ordersDt.sortKey.value" :dir="ordersDt.sortDir.value" @sort="ordersDt.toggleSort" />
              <PtSortTh label="Total Tagihan" sort-key="total" :active-key="ordersDt.sortKey.value" :dir="ordersDt.sortDir.value" @sort="ordersDt.toggleSort" />
              <th class="text-end">Detail</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="ordersDt.paginatedRows.value.length === 0">
              <td colspan="8" class="text-center text-muted py-4">Tidak ada data transaksi yang sesuai.</td>
            </tr>
            <tr v-for="o in ordersDt.paginatedRows.value" :key="o.id">
              <td class="font-monospace fw-semibold text-dark">{{ o.order_number }}</td>
              <td class="text-muted" style="font-size: 12.5px;">{{ fmtDateTime(o.created_at) }}</td>
              <td>
                <div class="fw-medium text-dark">{{ o.customer_name || o.member_name || 'Pengunjung Umum' }}</div>
                <div v-if="o.member_name" class="text-primary" style="font-size: 11px;">Member: {{ o.member_name }}</div>
              </td>
              <td style="max-width: 260px;">
                <div class="text-dark text-truncate" style="font-size: 12.5px;" :title="o.items_summary || '-'">
                  {{ o.items_summary || '-' }}
                </div>
                <span v-if="o.total_items" class="text-muted" style="font-size: 11px;">{{ o.total_items }} baris item</span>
              </td>
              <td class="text-muted">{{ o.cashier_name || 'Kasir' }}</td>
              <td>
                <div class="text-danger">-{{ rupiah(o.discount_amount) }}</div>
                <span v-if="o.voucher_code" class="badge bg-warning-subtle text-dark font-monospace" style="font-size: 10px;">
                  {{ o.voucher_code }}
                </span>
              </td>
              <td class="fw-semibold text-dark">{{ rupiah(o.total) }}</td>
              <td class="text-end">
                <button
                  type="button"
                  class="pt-btn-outline"
                  style="padding: 4px 10px; font-size: 12px;"
                  @click="openOrderDetail(o)"
                >
                  Lihat Struk
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PtPagination
        v-model:page="ordersDt.page.value"
        :total-pages="ordersDt.totalPages.value"
        :total-items="ordersDt.totalItems.value"
        :start-item="ordersDt.startItem.value"
        :end-item="ordersDt.endItem.value"
      />
    </div>

    <!-- 1B. REKAP & REKONSILIASI PEMBAYARAN (/app/payments) -->
    <template v-else-if="section === 'payments'">
      <div class="row g-3 mb-3">
        <div v-for="ch in paymentChannelCards" :key="ch.key" class="col-md-3 col-sm-6">
          <div class="pt-metric-card h-100">
            <div class="text-muted small">{{ ch.label }}</div>
            <div class="fs-5 fw-bold text-dark mt-1">{{ rupiah(ch.total) }}</div>
            <div class="pt-metric-hint text-muted">{{ ch.count }} transaksi masuk</div>
          </div>
        </div>
      </div>

      <div class="pt-panel">
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex flex-wrap align-items-center gap-1">
            <button
              v-for="tab in paymentFilterTabs"
              :key="tab.key"
              type="button"
              :class="paymentMethodFilter === tab.key ? 'pt-btn-primary' : 'pt-btn-outline'"
              style="padding: 5px 12px; font-size: 12px;"
              @click="paymentMethodFilter = tab.key"
            >
              {{ tab.label }}
            </button>
          </div>
          <span class="pt-tag">{{ paymentsDt.totalItems.value }} Transaksi</span>
        </div>
        <PtTableControls
          v-model:per-page="paymentsDt.perPage.value"
          v-model:search="paymentsDt.search.value"
          :per-page-options="paymentsDt.perPageOptions"
          search-placeholder="Cari invoice, approval, pembayar..."
        />
        <div class="table-responsive">
          <table class="table pt-table align-middle mb-0">
            <thead>
              <tr>
                <PtSortTh label="Channel Bayar" sort-key="payment_method" :active-key="paymentsDt.sortKey.value" :dir="paymentsDt.sortDir.value" @sort="paymentsDt.toggleSort" />
                <PtSortTh label="No. Invoice" sort-key="order_number" :active-key="paymentsDt.sortKey.value" :dir="paymentsDt.sortDir.value" @sort="paymentsDt.toggleSort" />
                <th>Referensi / Approval</th>
                <PtSortTh label="Waktu Masuk" sort-key="created_at" :active-key="paymentsDt.sortKey.value" :dir="paymentsDt.sortDir.value" @sort="paymentsDt.toggleSort" />
                <PtSortTh label="Pembayar" sort-key="customer_name" :active-key="paymentsDt.sortKey.value" :dir="paymentsDt.sortDir.value" @sort="paymentsDt.toggleSort" />
                <th>Kasir Penerima</th>
                <PtSortTh label="Nominal Diterima" sort-key="total" :active-key="paymentsDt.sortKey.value" :dir="paymentsDt.sortDir.value" @sort="paymentsDt.toggleSort" />
                <th class="text-end">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="paymentsDt.paginatedRows.value.length === 0">
                <td colspan="8" class="text-center text-muted py-4">Tidak ada mutasi pembayaran yang sesuai filter.</td>
              </tr>
              <tr v-for="p in paymentsDt.paginatedRows.value" :key="p.id">
                <td>
                  <span class="pt-dir-badge in">{{ paymentChannelLabel(p.payment_method) }}</span>
                </td>
                <td class="font-monospace fw-semibold text-dark">{{ p.order_number }}</td>
                <td class="font-monospace text-muted" style="font-size: 12px;">
                  {{ p.approval_code || p.midtrans_order_id || (p.card_last4 ? `EDC •••• ${p.card_last4}` : '-') }}
                </td>
                <td class="text-muted" style="font-size: 12.5px;">{{ fmtDateTime(p.paid_at || p.created_at) }}</td>
                <td>{{ p.customer_name || p.member_name || 'Pengunjung Umum' }}</td>
                <td class="text-muted">{{ p.cashier_name || 'Kasir' }}</td>
                <td class="fw-bold text-dark">{{ rupiah(p.total) }}</td>
                <td class="text-end">
                  <span class="pt-status-badge allowed">Settled</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PtPagination
          v-model:page="paymentsDt.page.value"
          :total-pages="paymentsDt.totalPages.value"
          :total-items="paymentsDt.totalItems.value"
          :start-item="paymentsDt.startItem.value"
          :end-item="paymentsDt.endItem.value"
        />
      </div>
    </template>

    <!-- 1C. LAPORAN PENJUALAN & OMSET HARIAN (/app/reports/sales) -->
    <template v-else-if="section === 'sales'">
      <div class="row g-3 mb-3">
        <div class="col-md-3 col-sm-6">
          <div class="pt-metric-card h-100">
            <div class="text-muted small">Penjualan Kotor (Gross)</div>
            <div class="fs-4 fw-bold text-dark mt-1">{{ rupiah(salesSummary.gross) }}</div>
            <div class="pt-metric-hint text-muted">Sebelum potongan diskon</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="pt-metric-card h-100">
            <div class="text-muted small">Total Diskon Member &amp; Voucher</div>
            <div class="fs-4 fw-bold text-danger mt-1">-{{ rupiah(salesSummary.discount) }}</div>
            <div class="pt-metric-hint text-muted">Potongan promo &amp; membership</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="pt-metric-card h-100">
            <div class="text-muted small">Omset Bersih (Net Sales)</div>
            <div class="fs-4 fw-bold text-success mt-1">{{ rupiah(salesSummary.net) }}</div>
            <div class="pt-metric-hint text-success">Total pendapatan terbayar</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="pt-metric-card h-100">
            <div class="text-muted small">Transaksi &amp; Rata-rata Order</div>
            <div class="fs-4 fw-bold text-primary mt-1">{{ salesSummary.count }} Order</div>
            <div class="pt-metric-hint text-muted">Rata-rata: {{ rupiah(salesSummary.avg) }}</div>
          </div>
        </div>
      </div>

      <div class="pt-panel">
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span class="fw-semibold text-dark">Rekap Omset Penjualan per Tanggal</span>
          <div class="d-flex align-items-center gap-2">
            <input
              v-model="salesDateFilter"
              type="date"
              class="form-control form-control-sm"
              style="width: 155px;"
            />
            <button
              v-if="salesDateFilter"
              type="button"
              class="pt-btn-outline"
              style="padding: 4px 10px; font-size: 12px;"
              @click="salesDateFilter = ''"
            >
              Semua Tanggal
            </button>
          </div>
        </div>
        <PtTableControls
          v-model:per-page="salesDt.perPage.value"
          v-model:search="salesDt.search.value"
          :per-page-options="salesDt.perPageOptions"
          search-placeholder="Cari tanggal..."
        />
        <div class="table-responsive">
          <table class="table pt-table align-middle mb-0">
            <thead>
              <tr>
                <PtSortTh label="Tanggal" sort-key="dateKey" :active-key="salesDt.sortKey.value" :dir="salesDt.sortDir.value" @sort="salesDt.toggleSort" />
                <PtSortTh label="Jumlah Order" sort-key="count" :active-key="salesDt.sortKey.value" :dir="salesDt.sortDir.value" @sort="salesDt.toggleSort" />
                <PtSortTh label="Penjualan Kotor (Gross)" sort-key="gross" :active-key="salesDt.sortKey.value" :dir="salesDt.sortDir.value" @sort="salesDt.toggleSort" />
                <PtSortTh label="Total Diskon" sort-key="discount" :active-key="salesDt.sortKey.value" :dir="salesDt.sortDir.value" @sort="salesDt.toggleSort" />
                <PtSortTh label="Omset Bersih (Net)" sort-key="net" :active-key="salesDt.sortKey.value" :dir="salesDt.sortDir.value" align="right" @sort="salesDt.toggleSort" />
              </tr>
            </thead>
            <tbody>
              <tr v-if="salesDt.paginatedRows.value.length === 0">
                <td colspan="5" class="text-center text-muted py-4">Belum ada data penjualan pada periode ini.</td>
              </tr>
              <tr v-for="row in salesDt.paginatedRows.value" :key="row.dateKey">
                <td class="fw-semibold text-dark">{{ row.dateLabel }}</td>
                <td><span class="pt-tag">{{ row.count }} Transaksi</span></td>
                <td>{{ rupiah(row.gross) }}</td>
                <td class="text-danger">-{{ rupiah(row.discount) }}</td>
                <td class="text-end fw-bold text-success">{{ rupiah(row.net) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PtPagination
          v-model:page="salesDt.page.value"
          :total-pages="salesDt.totalPages.value"
          :total-items="salesDt.totalItems.value"
          :start-item="salesDt.startItem.value"
          :end-item="salesDt.endItem.value"
        />
      </div>
    </template>

    <!-- 2. ITEM SALES REPORT (Poin 8: Laporan Penjualan Masing-Masing Item Menu Per Hari) -->
    <template v-else-if="section === 'items'">
      <!-- 4 Kartu Ringkasan Penjualan Item Harian -->
      <div class="row g-3 mb-3">
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted small fw-medium mb-1">
              Total Item Terjual ({{ itemSalesMode === 'all' ? 'Semua Waktu' : itemSalesDate }})
            </div>
            <div class="pt-stat-val text-dark">{{ itemSalesSummary.total_qty }} Item</div>
            <div class="text-muted mt-1" style="font-size: 11.5px;">
              {{ itemSalesSummary.sold_products_count }} dari {{ sysData.item_sales.length }} menu aktif terjual
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted small fw-medium mb-1">Omset Tiket &amp; Paket Playground</div>
            <div class="pt-stat-val text-primary">{{ rupiah(itemSalesSummary.playground_revenue) }}</div>
            <div class="text-muted mt-1" style="font-size: 11.5px;">
              {{ itemSalesSummary.playground_qty }} tiket/paket terjual
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted small fw-medium mb-1">Omset Menu Cafe F&amp;B</div>
            <div class="pt-stat-val" style="color: #d97706;">{{ rupiah(itemSalesSummary.cafe_revenue) }}</div>
            <div class="text-muted mt-1" style="font-size: 11.5px;">
              {{ itemSalesSummary.cafe_qty }} porsi/item cafe terjual
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted small fw-medium mb-1">Total Pendapatan Menu</div>
            <div class="pt-stat-val text-success">{{ rupiah(itemSalesSummary.total_revenue) }}</div>
            <div class="text-muted mt-1" style="font-size: 11.5px;">
              Periode: {{ itemSalesMode === 'all' ? 'Akumulasi Semua Waktu' : `Harian (${itemSalesDate})` }}
            </div>
          </div>
        </div>
      </div>

      <div class="pt-panel">
        <!-- Filter Bar Harian & Kategori -->
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2 flex-wrap">
            <span class="fw-semibold text-dark">Laporan Penjualan Masing-Masing Item Menu</span>
            <span class="pt-tag">{{ filteredItemSales.length }} Menu Ditampilkan</span>
          </div>

          <div class="d-flex flex-wrap align-items-center gap-2">
            <!-- Pemilih Tanggal Harian -->
            <div class="input-group input-group-sm" style="width: auto;">
              <span class="input-group-text bg-light text-secondary fw-semibold">Tanggal</span>
              <input
                v-model="itemSalesDate"
                type="date"
                class="form-control form-control-sm"
                style="width: 145px;"
                @change="selectDailyItemSalesDate"
              >
              <button
                type="button"
                class="btn btn-sm"
                :class="itemSalesMode === 'daily' && itemSalesDate === todayDateStr ? 'btn-primary' : 'btn-outline-secondary'"
                @click="setItemSalesToday"
              >
                Hari Ini
              </button>
              <button
                type="button"
                class="btn btn-sm"
                :class="itemSalesMode === 'all' ? 'btn-primary' : 'btn-outline-secondary'"
                @click="setItemSalesAllTime"
              >
                Semua Waktu
              </button>
            </div>

            <!-- Filter Kategori Unit -->
            <select
              v-model="itemSalesCategory"
              class="form-select form-select-sm"
              style="width: auto; min-width: 165px;"
            >
              <option value="ALL">Semua Kategori Menu</option>
              <option value="PLAYGROUND">Tiket &amp; Paket Playground</option>
              <option value="CAFE">Menu Cafe F&amp;B</option>
            </select>

            <!-- Checkbox Sembunyikan 0 Terjual -->
            <div class="form-check form-switch m-0 ms-1 d-flex align-items-center gap-1">
              <input
                id="hideZeroItemSwitch"
                v-model="hideZeroItemSales"
                class="form-check-input m-0"
                type="checkbox"
              >
              <label class="form-check-label small text-secondary ms-1" for="hideZeroItemSwitch" style="font-size: 12px; cursor: pointer;">
                Hanya Terjual (&gt;0)
              </label>
            </div>
          </div>
        </div>

        <PtTableControls
          v-model:per-page="itemsDt.perPage.value"
          v-model:search="itemsDt.search.value"
          :per-page-options="itemsDt.perPageOptions"
          search-placeholder="Cari nama menu atau SKU..."
        />

        <div class="table-responsive">
          <table class="table pt-table align-middle mb-0">
            <thead>
              <tr>
                <PtSortTh label="Kode SKU" sort-key="sku" :active-key="itemsDt.sortKey.value" :dir="itemsDt.sortDir.value" @sort="itemsDt.toggleSort" />
                <PtSortTh label="Nama Item Menu / Paket" sort-key="name" :active-key="itemsDt.sortKey.value" :dir="itemsDt.sortDir.value" @sort="itemsDt.toggleSort" />
                <PtSortTh label="Kategori Unit" sort-key="unit_name" :active-key="itemsDt.sortKey.value" :dir="itemsDt.sortDir.value" @sort="itemsDt.toggleSort" />
                <PtSortTh label="Harga Satuan" sort-key="base_price" :active-key="itemsDt.sortKey.value" :dir="itemsDt.sortDir.value" align="right" @sort="itemsDt.toggleSort" />
                <PtSortTh label="Jml Transaksi" sort-key="total_orders" :active-key="itemsDt.sortKey.value" :dir="itemsDt.sortDir.value" align="center" @sort="itemsDt.toggleSort" />
                <PtSortTh label="Qty Terjual" sort-key="total_qty" :active-key="itemsDt.sortKey.value" :dir="itemsDt.sortDir.value" align="center" @sort="itemsDt.toggleSort" />
                <PtSortTh label="Total Pendapatan" sort-key="total_revenue" :active-key="itemsDt.sortKey.value" :dir="itemsDt.sortDir.value" align="right" @sort="itemsDt.toggleSort" />
              </tr>
            </thead>
            <tbody>
              <tr v-if="itemsDt.paginatedRows.value.length === 0">
                <td colspan="7" class="text-center text-muted py-4">
                  Tidak ada data item menu yang sesuai dengan filter pada periode ini.
                </td>
              </tr>
              <tr v-for="it in itemsDt.paginatedRows.value" :key="it.id">
                <td class="font-monospace text-muted">{{ it.sku }}</td>
                <td class="fw-semibold text-dark">{{ it.name }}</td>
                <td>
                  <span
                    class="badge"
                    :style="it.category_group === 'CAFE'
                      ? 'background-color: #fef3c7; color: #b45309; font-weight: 600;'
                      : 'background-color: #e0f2fe; color: #0369a1; font-weight: 600;'"
                  >
                    {{ it.unit_name }}
                  </span>
                </td>
                <td class="text-end text-secondary">{{ rupiah(it.base_price) }}</td>
                <td class="text-center text-muted">{{ it.total_orders || 0 }} trx</td>
                <td class="text-center">
                  <span
                    class="badge rounded-pill px-2 py-1"
                    :class="Number(it.total_qty) > 0 ? 'bg-success-subtle text-success fw-bold' : 'bg-light text-muted'"
                  >
                    {{ it.total_qty || 0 }} item
                  </span>
                </td>
                <td class="text-end fw-semibold" :class="Number(it.total_revenue) > 0 ? 'text-dark' : 'text-muted'">
                  {{ rupiah(it.total_revenue) }}
                </td>
              </tr>
            </tbody>
            <tfoot v-if="filteredItemSales.length > 0" class="table-light">
              <tr>
                <td colspan="5" class="fw-bold text-end text-dark">TOTAL PERIODE INI:</td>
                <td class="text-center fw-bold text-dark">
                  {{ filteredItemSales.reduce((acc, it) => acc + (Number(it.total_qty) || 0), 0) }} item
                </td>
                <td class="text-end fw-bold text-success">
                  {{ rupiah(filteredItemSales.reduce((acc, it) => acc + (Number(it.total_revenue) || 0), 0)) }}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <PtPagination
          v-model:page="itemsDt.page.value"
          :total-pages="itemsDt.totalPages.value"
          :total-items="itemsDt.totalItems.value"
          :start-item="itemsDt.startItem.value"
          :end-item="itemsDt.endItem.value"
        />
      </div>
    </template>

    <!-- 3. ACCESS LOGS & VISITORS REPORT -->
    <template v-else-if="section === 'access_logs' || section === 'visitors_report'">
      <!-- Summary Metrics -->
      <div class="row g-3 mb-3">
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted fw-medium" style="font-size: 12px;">Total Aktivitas Scan</div>
            <div class="d-flex align-items-baseline justify-content-between mt-1">
              <span class="pt-stat-val text-dark">{{ accessLogs.length }}</span>
              <span class="pt-tag">Semua Jalur</span>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted fw-medium" style="font-size: 12px;">Akses Diizinkan</div>
            <div class="d-flex align-items-baseline justify-content-between mt-1">
              <span class="pt-stat-val text-success">{{ accessLogs.filter(l => l.is_allowed).length }}</span>
              <span class="pt-status-badge allowed">Valid</span>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted fw-medium" style="font-size: 12px;">Akses Ditolak</div>
            <div class="d-flex align-items-baseline justify-content-between mt-1">
              <span class="pt-stat-val text-danger">{{ accessLogs.filter(l => !l.is_allowed).length }}</span>
              <span class="pt-status-badge denied">Ditolak</span>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="pt-stat-card">
            <div class="text-muted fw-medium" style="font-size: 12px;">Rasio Masuk / Keluar</div>
            <div class="d-flex align-items-baseline justify-content-between mt-1">
              <span class="pt-stat-val text-dark">
                {{ accessLogs.filter(l => String(l.direction).toUpperCase() === 'IN').length }}
                <span class="text-muted fw-normal" style="font-size: 15px;">/ {{ accessLogs.filter(l => String(l.direction).toUpperCase() === 'OUT').length }}</span>
              </span>
              <span class="pt-tag">IN / OUT</span>
            </div>
          </div>
        </div>
      </div>

      <div class="pt-panel">
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0284c7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
            <span class="fw-semibold text-dark">Daftar Riwayat Scan Turnstile Gate</span>
            <span class="pt-tag">{{ logsDt.totalItems.value }} Data</span>
          </div>
        </div>

        <PtTableControls
          v-model:per-page="logsDt.perPage.value"
          v-model:search="logsDt.search.value"
          :per-page-options="logsDt.perPageOptions"
          search-placeholder="Cari kode tiket atau keterangan..."
        >
          <template #filters>
            <select v-model="logDirFilter" class="form-select form-select-sm" style="width: 130px; font-size: 12.5px;">
              <option value="ALL">Semua Jalur</option>
              <option value="IN">Masuk (IN)</option>
              <option value="OUT">Keluar (OUT)</option>
            </select>
            <select v-model="logStatusFilter" class="form-select form-select-sm" style="width: 135px; font-size: 12.5px;">
              <option value="ALL">Semua Status</option>
              <option value="ALLOWED">Diizinkan</option>
              <option value="DENIED">Ditolak</option>
            </select>
          </template>
        </PtTableControls>

        <div class="table-responsive">
          <table class="table pt-table align-middle mb-0">
            <thead>
              <tr>
                <PtSortTh label="Waktu Scan" sort-key="scanned_at" :active-key="logsDt.sortKey.value" :dir="logsDt.sortDir.value" style="width: 190px;" @sort="logsDt.toggleSort" />
                <PtSortTh label="Jalur Gate" sort-key="direction" :active-key="logsDt.sortKey.value" :dir="logsDt.sortDir.value" style="width: 130px;" @sort="logsDt.toggleSort" />
                <PtSortTh label="Kode Tiket / Kredensial" sort-key="ticket_code" :active-key="logsDt.sortKey.value" :dir="logsDt.sortDir.value" @sort="logsDt.toggleSort" />
                <PtSortTh label="Status Gate" sort-key="is_allowed" :active-key="logsDt.sortKey.value" :dir="logsDt.sortDir.value" style="width: 150px;" @sort="logsDt.toggleSort" />
                <th>Keterangan</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="logsDt.paginatedRows.value.length === 0">
                <td colspan="5" class="text-center text-muted py-4">Tidak ada aktivitas scan yang sesuai filter.</td>
              </tr>
              <tr v-for="l in logsDt.paginatedRows.value" :key="l.id">
                <td class="font-monospace text-muted" style="font-size: 12.5px;">{{ fmtDateTime(l.scanned_at) }}</td>
                <td>
                  <span class="pt-dir-badge" :class="String(l.direction).toUpperCase() === 'IN' ? 'in' : 'out'">
                    {{ String(l.direction).toUpperCase() === 'IN' ? 'MASUK (IN)' : 'KELUAR (OUT)' }}
                  </span>
                </td>
                <td class="font-monospace fw-semibold text-dark">{{ l.ticket_code || l.credential_value }}</td>
                <td>
                  <span class="pt-status-badge" :class="l.is_allowed ? 'allowed' : 'denied'">
                    {{ l.is_allowed ? 'Diizinkan' : 'Ditolak' }}
                  </span>
                </td>
                <td class="text-muted" style="font-size: 12.5px;">{{ formatDenyReason(l.deny_reason, l.is_allowed) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PtPagination
          v-model:page="logsDt.page.value"
          :total-pages="logsDt.totalPages.value"
          :total-items="logsDt.totalItems.value"
          :start-item="logsDt.startItem.value"
          :end-item="logsDt.endItem.value"
        />
      </div>
    </template>

    <!-- 4. GATES & HARDWARE DEVICES -->
    <div v-else-if="section === 'gates'" class="d-flex flex-column gap-3">
      <div class="pt-panel p-3 d-flex flex-wrap justify-content-between align-items-center gap-2 bg-light">
        <div style="font-size: 13px; color: #334155;">
          Hubungkan mesin turnstile fisik menggunakan <strong>API Key (header <code>x-gate-key</code>)</strong> ke endpoint
          <code>POST /api/v1/gate/verify-access</code> tanpa memerlukan login akun kasir.
        </div>
        <div class="d-flex align-items-center gap-3">
          <div class="form-check form-switch mb-0">
            <input id="gate-arch-switch" v-model="showArchived" class="form-check-input" type="checkbox" @change="loadAll">
            <label class="form-check-label small text-secondary" for="gate-arch-switch">Tampilkan Arsip</label>
          </div>
          <button type="button" class="pt-btn-outline" style="padding: 5px 12px; font-size: 12px;" @click="openGateDocsModal(sysData.gates[0] || null)">
            Panduan Integrasi Vendor API
          </button>
        </div>
      </div>

      <div class="row g-3">
        <div v-for="g in sysData.gates" :key="g.id" class="col-md-6">
          <div class="pt-panel p-3 h-100 d-flex flex-column justify-content-between" :class="{ 'opacity-75 bg-light': g.is_deleted }">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-2 gap-2">
                <div class="d-flex align-items-center gap-2">
                  <span class="pt-tag font-monospace">{{ g.code }}</span>
                  <span class="pt-tag" style="font-size: 11px;">
                    {{ g.has_api_key ? 'API Key Terpasang' : 'Belum Ada Key' }}
                  </span>
                </div>
                <span v-if="g.is_deleted" class="pt-status-badge denied">Arsip</span>
                <span
                  v-else
                  class="pt-status-badge"
                  :class="g.is_active === 0 || g.is_active === false ? 'denied' : g.is_online ? 'allowed' : 'pt-badge-warn'"
                >
                  {{ g.is_active === 0 || g.is_active === false ? 'Nonaktif' : g.is_online ? 'Online' : 'Standby' }}
                </span>
              </div>
              <h6 class="fw-semibold text-dark mb-1">{{ g.name }}</h6>
              <div class="text-muted" style="font-size: 12.5px;">
                Jalur: <strong class="text-dark">{{ String(g.direction || 'IN').toUpperCase() }}</strong>
                &middot; Heartbeat: {{ g.last_heartbeat_at ? fmtDateTime(g.last_heartbeat_at) : 'Belum pernah ping' }}
              </div>
              <div v-if="g.deleted_at" class="text-danger mt-1" style="font-size: 11px;">
                Diarsipkan: {{ fmtDateTime(g.deleted_at) }}
              </div>
            </div>

            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-3 mt-3 border-top">
              <div class="d-flex flex-wrap gap-1">
                <button
                  v-if="g.is_deleted"
                  type="button"
                  class="pt-btn-outline"
                  style="padding: 4px 10px; font-size: 12px;"
                  :disabled="saving || !auth.can('gates', 'update')"
                  @click="restoreGate(g)"
                >
                  Pulihkan
                </button>
                <template v-else>
                  <button
                    type="button"
                    class="pt-btn-outline"
                    style="padding: 4px 10px; font-size: 12px;"
                    :disabled="!auth.can('gates', 'update')"
                    @click="openGateModal(g)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="pt-btn-outline"
                    style="padding: 4px 10px; font-size: 12px;"
                    :disabled="saving || !auth.can('gates', 'update')"
                    @click="regenerateGateKey(g)"
                  >
                    Reset Key
                  </button>
                  <button
                    type="button"
                    class="pt-btn-danger-outline"
                    style="padding: 4px 10px; font-size: 12px;"
                    :disabled="saving || !auth.can('gates', 'delete')"
                    @click="softDeleteGate(g)"
                  >
                    Arsip
                  </button>
                </template>
                <button
                  type="button"
                  class="pt-btn-outline"
                  style="padding: 4px 10px; font-size: 12px;"
                  @click="openGateDocsModal(g)"
                >
                  Panduan API
                </button>
              </div>
              <router-link to="/app/simulator" class="pt-btn-primary text-decoration-none" style="padding: 4px 11px; font-size: 12px;">
                Uji Gate
              </router-link>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 5A. BOOKINGS ROMBONGAN & ULANG TAHUN -->
    <div v-else-if="section === 'bookings'" class="pt-panel">
      <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="fw-semibold text-dark">Daftar Reservasi &amp; Booking Rombongan</span>
          <span class="pt-tag">{{ bookingsDt.totalItems.value }} Jadwal</span>
        </div>
        <div class="form-check form-switch mb-0">
          <input id="bkg-arch-switch" v-model="showArchived" class="form-check-input" type="checkbox" @change="loadAll">
          <label class="form-check-label small text-secondary" for="bkg-arch-switch">Tampilkan Arsip</label>
        </div>
      </div>
      <PtTableControls
        v-model:per-page="bookingsDt.perPage.value"
        v-model:search="bookingsDt.search.value"
        :per-page-options="bookingsDt.perPageOptions"
        search-placeholder="Cari kode booking, pemesan, no. HP..."
      />
      <div class="table-responsive">
        <table class="table pt-table align-middle mb-0">
          <thead>
            <tr>
              <PtSortTh label="Kode Booking" sort-key="booking_code" :active-key="bookingsDt.sortKey.value" :dir="bookingsDt.sortDir.value" @sort="bookingsDt.toggleSort" />
              <PtSortTh label="Instansi / Pemesan" sort-key="customer_name" :active-key="bookingsDt.sortKey.value" :dir="bookingsDt.sortDir.value" @sort="bookingsDt.toggleSort" />
              <th>No. Telepon</th>
              <PtSortTh label="Jadwal Kunjungan" sort-key="booking_date" :active-key="bookingsDt.sortKey.value" :dir="bookingsDt.sortDir.value" @sort="bookingsDt.toggleSort" />
              <PtSortTh label="Kuota Peserta" sort-key="guest_count" :active-key="bookingsDt.sortKey.value" :dir="bookingsDt.sortDir.value" @sort="bookingsDt.toggleSort" />
              <PtSortTh label="Biaya &amp; DP" sort-key="total" :active-key="bookingsDt.sortKey.value" :dir="bookingsDt.sortDir.value" @sort="bookingsDt.toggleSort" />
              <PtSortTh label="Status" sort-key="status" :active-key="bookingsDt.sortKey.value" :dir="bookingsDt.sortDir.value" @sort="bookingsDt.toggleSort" />
              <th class="text-end">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="bookingsDt.paginatedRows.value.length === 0">
              <td colspan="8" class="text-center text-muted py-4">
                Belum ada jadwal reservasi rombongan.
              </td>
            </tr>
            <tr v-for="b in bookingsDt.paginatedRows.value" :key="b.id" :class="{ 'opacity-75 bg-light': b.is_deleted }">
              <td>
                <div class="font-monospace fw-semibold text-dark">{{ b.booking_code }}</div>
                <span class="badge bg-secondary-subtle text-dark" style="font-size: 10px;">
                  {{ bookingTypeLabel(b.booking_type) }}
                </span>
              </td>
              <td>
                <div class="fw-medium text-dark">{{ b.customer_name }}</div>
                <div v-if="b.celebrant_name" class="text-muted" style="font-size: 11px;">
                  PIC / Acara: {{ b.celebrant_name }}
                </div>
                <div v-if="b.deleted_at" class="text-danger" style="font-size: 11px;">
                  Diarsipkan: {{ fmtDateTime(b.deleted_at) }}
                </div>
              </td>
              <td>{{ b.customer_phone }}</td>
              <td>
                <div>{{ b.booking_date }}</div>
                <div class="text-muted font-monospace" style="font-size: 11px;">
                  {{ String(b.start_time || '10:00:00').slice(0, 5) }} - {{ String(b.end_time || '13:00:00').slice(0, 5) }}
                </div>
              </td>
              <td>
                <span class="pt-tag">{{ b.guest_count }} Pax</span>
                <div v-if="b.package_name" class="text-muted mt-1" style="font-size: 11px;">
                  {{ b.package_name }}
                </div>
              </td>
              <td>
                <div class="fw-semibold text-dark">{{ rupiah(b.total_amount ?? b.total) }}</div>
                <div class="text-muted" style="font-size: 11px;">
                  DP: {{ rupiah(b.deposit_amount || 0) }}
                  <span v-if="b.remaining_amount > 0" class="text-primary fw-semibold">
                    &bull; Sisa {{ rupiah(b.remaining_amount) }}
                  </span>
                </div>
              </td>
              <td>
                <span v-if="b.is_deleted" class="pt-status-badge denied">ARSIP</span>
                <span v-else class="pt-status-badge" :class="b.status === 'cancelled' ? 'denied' : 'allowed'">
                  {{ String(b.status || 'confirmed').toUpperCase() }}
                </span>
                <div v-if="b.order_no" class="text-success font-monospace mt-1" style="font-size: 10.5px;">
                  {{ b.order_no }}
                </div>
              </td>
              <td class="text-end">
                <div class="d-inline-flex gap-1 flex-wrap justify-content-end">
                  <button
                    v-if="!b.is_deleted && !b.order_id && b.status !== 'completed' && b.status !== 'cancelled'"
                    type="button"
                    class="pt-btn-primary"
                    style="padding: 4px 10px; font-size: 12px;"
                    title="Tarik booking ini ke Kasir POS untuk pelunasan & terbit QR rombongan"
                    @click="checkInBookingToPos(b)"
                  >
                    Check-in Kasir
                  </button>
                  <button
                    v-if="b.is_deleted"
                    type="button"
                    class="pt-btn-outline"
                    style="padding: 4px 10px; font-size: 12px;"
                    :disabled="saving || !auth.can('bookings', 'update')"
                    @click="restoreBooking(b)"
                  >
                    Pulihkan
                  </button>
                  <template v-else>
                    <button
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 4px 10px; font-size: 12px;"
                      :disabled="!auth.can('bookings', 'update')"
                      @click="openBookingModal(b)"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      class="pt-btn-danger-outline"
                      style="padding: 4px 10px; font-size: 12px;"
                      :disabled="saving || !auth.can('bookings', 'delete')"
                      @click="softDeleteBooking(b)"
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
        v-model:page="bookingsDt.page.value"
        :total-pages="bookingsDt.totalPages.value"
        :total-items="bookingsDt.totalItems.value"
        :start-item="bookingsDt.startItem.value"
        :end-item="bookingsDt.endItem.value"
      />
    </div>

    <!-- 5B. REGISTRASI & WAIVER ONLINE (Poin 15, 16, 17) -->
    <div v-else-if="section === 'registrations'" class="pt-panel">
      <div class="pt-panel-header d-flex justify-content-between align-items-center">
        <span class="fw-semibold text-dark">Daftar Registrasi &amp; Waiver Pengunjung</span>
        <span class="pt-tag">{{ waiversDt.totalItems.value }} Keluarga Terdaftar</span>
      </div>
      <PtTableControls
        v-model:per-page="waiversDt.perPage.value"
        v-model:search="waiversDt.search.value"
        :per-page-options="waiversDt.perPageOptions"
        search-placeholder="Cari kode registrasi, wali, no. WA..."
      />
      <div class="table-responsive">
        <table class="table pt-table align-middle mb-0">
          <thead>
            <tr>
              <PtSortTh label="Kode Registrasi" sort-key="registration_code" :active-key="waiversDt.sortKey.value" :dir="waiversDt.sortDir.value" @sort="waiversDt.toggleSort" />
              <PtSortTh label="Nama Orang Tua / Wali" sort-key="parent_name" :active-key="waiversDt.sortKey.value" :dir="waiversDt.sortDir.value" @sort="waiversDt.toggleSort" />
              <th>No. WhatsApp / HP</th>
              <th>Daftar Nama Anak &amp; Umur (Tampil di Timer)</th>
              <PtSortTh label="Terakhir Diperbarui" sort-key="updated_at" :active-key="waiversDt.sortKey.value" :dir="waiversDt.sortDir.value" @sort="waiversDt.toggleSort" />
              <th class="text-end">Aksi / Manajemen Anak</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="waiversDt.paginatedRows.value.length === 0">
              <td colspan="6" class="text-center text-muted py-4">
                Belum ada pengunjung yang mengisi Form Waiver Online (<code>/waiver</code>).
              </td>
            </tr>
            <tr v-for="w in waiversDt.paginatedRows.value" :key="w.id">
              <td class="font-monospace fw-bold text-primary">{{ w.registration_code }}</td>
              <td>
                <div class="d-flex align-items-center gap-2">
                  <img
                    v-if="w.photo_url"
                    :src="w.photo_url"
                    alt="Foto Selfie"
                    title="Klik untuk perbesar foto"
                    class="rounded-circle border flex-shrink-0"
                    style="width: 34px; height: 34px; object-fit: cover; cursor: pointer;"
                    @click="previewPhoto = { url: w.photo_url, title: w.parent_name, subtitle: `${w.registration_code} · ${w.phone}` }"
                  />
                  <div
                    v-else
                    class="rounded-circle border bg-light text-muted d-flex align-items-center justify-content-center flex-shrink-0"
                    style="width: 34px; height: 34px; font-size: 11px;"
                    title="Belum ada foto"
                  >
                    -
                  </div>
                  <span class="fw-semibold text-dark">{{ w.parent_name }}</span>
                </div>
              </td>
              <td class="font-monospace">{{ w.phone }}</td>
              <td>
                <div class="d-flex flex-wrap gap-1">
                  <span
                    v-for="(ch, idx) in w.children"
                    :key="idx"
                    class="pt-tag"
                  >
                    {{ ch.name }} ({{ ch.age }} Thn)
                  </span>
                </div>
              </td>
              <td class="text-muted">{{ fmtDateTime(w.updated_at || w.created_at) }}</td>
              <td class="text-end">
                <button
                  type="button"
                  class="pt-btn-outline"
                  style="padding: 4px 10px; font-size: 12px;"
                  @click="openWaiverChildrenModal(w)"
                >
                  Kelola / + Anak
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PtPagination
        v-model:page="waiversDt.page.value"
        :total-pages="waiversDt.totalPages.value"
        :total-items="waiversDt.totalItems.value"
        :start-item="waiversDt.startItem.value"
        :end-item="waiversDt.endItem.value"
      />
    </div>

    <!-- 5B. REKAP CLOSING SHIFT & OMSET (/app/reports/closing) -->
    <div v-else-if="section === 'closing_history'" class="d-flex flex-column gap-3">
      <div class="row g-3">
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Total Shift Tercatat</div>
            <div class="pt-metric-val text-dark">{{ closingHistorySummary.totalShifts }} Shift</div>
            <div class="pt-metric-sub">{{ closingHistorySummary.closedShifts }} Selesai &middot; {{ closingHistorySummary.openShifts }} Aktif</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Total Transaksi Shift</div>
            <div class="pt-metric-val text-primary">{{ closingHistorySummary.totalTransactions }} Trx</div>
            <div class="pt-metric-sub">Invoice Lunas dari Shift</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Akumulasi Omset Shift</div>
            <div class="pt-metric-val text-success">{{ rupiah(closingHistorySummary.totalRevenue) }}</div>
            <div class="pt-metric-sub">Total Penjualan Tercatat</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Akumulasi Selisih Kas</div>
            <div
              class="pt-metric-val"
              :class="closingHistorySummary.totalVariance === 0 ? 'text-success' : closingHistorySummary.totalVariance < 0 ? 'text-danger' : 'text-warning'"
            >
              {{ rupiah(closingHistorySummary.totalVariance) }}
            </div>
            <div class="pt-metric-sub">Kas Fisik vs Kas Sistem</div>
          </div>
        </div>
      </div>

      <div class="pt-panel">
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="fw-semibold text-dark">Histori Closing Shift Kasir</span>
            <span class="pt-tag">{{ closingDt.totalItems.value }} Shift</span>
          </div>
        </div>

        <PtTableControls
          v-model:per-page="closingDt.perPage.value"
          v-model:search="closingDt.search.value"
          :per-page-options="closingDt.perPageOptions"
          search-placeholder="Cari kasir, outlet, ID shift..."
        >
          <template #filters>
            <select v-model="closingStatusFilter" class="form-select form-select-sm" style="width: 150px;">
              <option value="ALL">Semua Status</option>
              <option value="closed">Sudah Closing</option>
              <option value="open">Masih Aktif</option>
            </select>
          </template>
        </PtTableControls>

        <div class="table-responsive">
          <table class="table pt-table table-hover mb-0 align-middle">
            <thead>
              <tr>
                <PtSortTh label="Shift &amp; Outlet" sort-key="id" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" @sort="closingDt.toggleSort" />
                <PtSortTh label="Kasir" sort-key="cashier_name" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" @sort="closingDt.toggleSort" />
                <PtSortTh label="Waktu Buka / Tutup" sort-key="opened_at" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" @sort="closingDt.toggleSort" />
                <PtSortTh label="Trx &amp; Omset" sort-key="total_revenue" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" align="right" @sort="closingDt.toggleSort" />
                <PtSortTh label="Kas Awal" sort-key="opening_cash" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" align="right" @sort="closingDt.toggleSort" />
                <PtSortTh label="Kas Sistem" sort-key="expected_cash" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" align="right" @sort="closingDt.toggleSort" />
                <PtSortTh label="Kas Fisik" sort-key="counted_cash" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" align="right" @sort="closingDt.toggleSort" />
                <PtSortTh label="Selisih" sort-key="cash_variance" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" align="right" @sort="closingDt.toggleSort" />
                <PtSortTh label="Status" sort-key="status" :active-key="closingDt.sortKey.value" :dir="closingDt.sortDir.value" align="center" @sort="closingDt.toggleSort" />
                <th>Catatan</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="sh in closingDt.paginatedRows.value" :key="sh.id">
                <td>
                  <div class="fw-bold font-monospace text-dark">#{{ sh.id }}</div>
                  <div class="text-muted" style="font-size: 11.5px;">{{ sh.outlet_name || 'Main Outlet' }}</div>
                </td>
                <td class="fw-medium text-dark">{{ sh.cashier_name || '-' }}</td>
                <td>
                  <div style="font-size: 12px;" class="text-dark">Buka: {{ fmtDateTime(sh.opened_at) }}</div>
                  <div style="font-size: 11.5px;" class="text-muted">
                    Tutup: {{ sh.closed_at ? fmtDateTime(sh.closed_at) : 'Belum Closing' }}
                  </div>
                </td>
                <td class="text-end pt-num">
                  <div class="fw-bold text-primary">{{ rupiah(sh.total_revenue || 0) }}</div>
                  <div class="text-muted" style="font-size: 11.5px;">{{ sh.total_transactions || 0 }} Transaksi</div>
                </td>
                <td class="text-end font-monospace pt-num">{{ rupiah(sh.opening_cash || 0) }}</td>
                <td class="text-end font-monospace fw-medium pt-num">{{ rupiah(sh.expected_cash || 0) }}</td>
                <td class="text-end font-monospace pt-num">
                  {{ sh.status === 'closed' ? rupiah(sh.counted_cash || 0) : '-' }}
                </td>
                <td class="text-end pt-num">
                  <template v-if="sh.status === 'closed'">
                    <span
                      class="pt-status-badge font-monospace"
                      :class="(sh.cash_variance || 0) === 0 ? 'allowed' : (sh.cash_variance || 0) < 0 ? 'denied' : 'pt-badge-warn'"
                    >
                      {{ (sh.cash_variance || 0) > 0 ? '+' : '' }}{{ rupiah(sh.cash_variance || 0) }}
                    </span>
                  </template>
                  <span v-else class="text-muted small">-</span>
                </td>
                <td class="text-center">
                  <span v-if="sh.status === 'closed'" class="pt-status-badge allowed">Selesai</span>
                  <span v-else class="pt-dir-badge in">Aktif</span>
                </td>
                <td class="text-muted" style="max-width: 190px; font-size: 12px;">
                  <div class="text-truncate" :title="sh.notes || ''">{{ sh.notes || '-' }}</div>
                </td>
              </tr>
              <tr v-if="closingDt.paginatedRows.value.length === 0">
                <td colspan="10" class="text-center text-muted py-4">Belum ada data histori closing shift yang sesuai.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PtPagination
          v-model:page="closingDt.page.value"
          :total-pages="closingDt.totalPages.value"
          :total-items="closingDt.totalItems.value"
          :start-item="closingDt.startItem.value"
          :end-item="closingDt.endItem.value"
        />
      </div>
    </div>

    <!-- 6A. OUTLETS MANAGEMENT (/app/system/outlets) -->
    <div v-else-if="section === 'outlets'" class="d-flex flex-column gap-3">
      <div class="row g-3">
        <div class="col-6 col-md-4">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Total Cabang Outlet</div>
            <div class="pt-metric-val text-dark">{{ sysData.outlets.length }} Cabang</div>
            <div class="pt-metric-sub">Lokasi Terdaftar di Sistem</div>
          </div>
        </div>
        <div class="col-6 col-md-4">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Outlet Aktif</div>
            <div class="pt-metric-val text-success">{{ activeOutletsCount }} Aktif</div>
            <div class="pt-metric-sub">Siap Beroperasi &amp; Transaksi</div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Zona Waktu Default</div>
            <div class="pt-metric-val text-primary">{{ sysData.outlets[0]?.timezone || 'Asia/Jakarta' }}</div>
            <div class="pt-metric-sub">Standar Waktu Operasional</div>
          </div>
        </div>
      </div>

      <div class="pt-panel">
        <div class="pt-panel-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="fw-semibold text-dark">Daftar Cabang Outlet Playtopia</span>
            <span class="pt-tag">{{ outletsDt.totalItems.value }} Cabang</span>
          </div>
          <div class="form-check form-switch mb-0">
            <input id="out-arch-switch" v-model="showArchived" class="form-check-input" type="checkbox" @change="loadAll">
            <label class="form-check-label small text-secondary" for="out-arch-switch">Tampilkan Arsip</label>
          </div>
        </div>
        <PtTableControls
          v-model:per-page="outletsDt.perPage.value"
          v-model:search="outletsDt.search.value"
          :per-page-options="outletsDt.perPageOptions"
          search-placeholder="Cari kode, nama cabang, kota..."
        />
        <div class="table-responsive">
          <table class="table pt-table table-hover mb-0 align-middle">
            <thead>
              <tr>
                <PtSortTh label="Kode" sort-key="code" :active-key="outletsDt.sortKey.value" :dir="outletsDt.sortDir.value" @sort="outletsDt.toggleSort" />
                <PtSortTh label="Nama Cabang Outlet" sort-key="name" :active-key="outletsDt.sortKey.value" :dir="outletsDt.sortDir.value" @sort="outletsDt.toggleSort" />
                <th>Alamat &amp; Kota</th>
                <th>No. Telepon</th>
                <th>Zona Waktu</th>
                <PtSortTh label="Status" sort-key="is_active" :active-key="outletsDt.sortKey.value" :dir="outletsDt.sortDir.value" align="center" @sort="outletsDt.toggleSort" />
                <th class="text-end">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="o in outletsDt.paginatedRows.value" :key="o.id" :class="{ 'opacity-75 bg-light': o.is_deleted }">
                <td><span class="pt-tag font-monospace">{{ o.code }}</span></td>
                <td>
                  <div class="fw-semibold text-dark">{{ o.name }}</div>
                  <div v-if="o.deleted_at" class="text-danger" style="font-size: 11px;">
                    Diarsipkan: {{ fmtDateTime(o.deleted_at) }}
                  </div>
                </td>
                <td>
                  <div class="text-dark">{{ o.address || '-' }}</div>
                  <div class="text-muted" style="font-size: 11.5px;">{{ o.city || '-' }}</div>
                </td>
                <td class="font-monospace">{{ o.phone || '-' }}</td>
                <td><span class="pt-tag">{{ o.timezone || 'Asia/Jakarta' }}</span></td>
                <td class="text-center">
                  <span v-if="o.is_deleted" class="pt-status-badge denied">Arsip</span>
                  <span
                    v-else
                    class="pt-status-badge"
                    :class="o.is_active === 0 || o.is_active === false ? 'denied' : 'allowed'"
                  >
                    {{ o.is_active === 0 || o.is_active === false ? 'Nonaktif' : 'Aktif' }}
                  </span>
                </td>
                <td class="text-end">
                  <div class="d-inline-flex gap-1">
                    <button
                      v-if="o.is_deleted"
                      type="button"
                      class="pt-btn-outline"
                      style="padding: 4px 10px; font-size: 12px;"
                      :disabled="saving || !auth.can('outlets', 'update')"
                      @click="restoreOutlet(o)"
                    >
                      Pulihkan
                    </button>
                    <template v-else>
                      <button
                        type="button"
                        class="pt-btn-outline"
                        style="padding: 4px 10px; font-size: 12px;"
                        :disabled="!auth.can('outlets', 'update')"
                        @click="openOutletModal(o)"
                      >
                        Edit Outlet
                      </button>
                      <button
                        type="button"
                        class="pt-btn-danger-outline"
                        style="padding: 4px 10px; font-size: 12px;"
                        :disabled="saving || Number(o.id) === 1 || !auth.can('outlets', 'delete')"
                        @click="softDeleteOutlet(o)"
                      >
                        Arsip
                      </button>
                    </template>
                  </div>
                </td>
              </tr>
              <tr v-if="outletsDt.paginatedRows.value.length === 0">
                <td colspan="7" class="text-center text-muted py-4">Belum ada data cabang outlet terdaftar.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <PtPagination
          v-model:page="outletsDt.page.value"
          :total-pages="outletsDt.totalPages.value"
          :total-items="outletsDt.totalItems.value"
          :start-item="outletsDt.startItem.value"
          :end-item="outletsDt.endItem.value"
        />
      </div>
    </div>

    <!-- 6B. OPERATIONAL SETTINGS (/app/system/settings) -->
    <div v-else-if="section === 'settings'" class="row g-3">
      <div class="col-lg-8">
        <div class="pt-panel h-100">
          <div class="pt-panel-header d-flex justify-content-between align-items-center">
            <div class="d-flex align-items-center gap-2">
              <span class="fw-semibold text-dark">Parameter Operasional Sistem</span>
              <span class="pt-tag">{{ operationalSettings.length }} Parameter</span>
            </div>
            <button type="button" class="pt-btn-primary" style="padding: 5px 12px; font-size: 12px;" :disabled="saving || !auth.can('settings', 'update')" @click="saveSettings">
              {{ saving ? 'Menyimpan...' : 'Simpan Perubahan' }}
            </button>
          </div>
          <div class="p-3">
            <div v-if="operationalSettings.length === 0" class="text-center text-muted py-4 small">
              Belum ada parameter operasional yang tersimpan.
            </div>
            <div v-for="s in operationalSettings" :key="s.key_name" class="p-3 rounded-2 border bg-light mb-3">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
                <label class="form-label fw-semibold text-dark mb-0" style="font-size: 13.5px;">
                  {{ formatSettingMeta(s.key_name).label }}
                </label>
                <span class="pt-tag font-monospace" style="font-size: 11px;">{{ s.key_name }}</span>
              </div>
              <div v-if="formatSettingMeta(s.key_name).desc" class="text-muted mb-2" style="font-size: 12px;">
                {{ formatSettingMeta(s.key_name).desc }}
              </div>
              <input v-model="s.value_jsonStr" type="text" class="form-control font-monospace bg-white" style="font-size: 13px;">
            </div>

            <div class="p-3 rounded-2 border bg-light mb-3">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
                <label class="form-label fw-semibold text-dark mb-0" style="font-size: 13.5px;" for="qris-mode-select">
                  Mode Tampilan Pembayaran QRIS Kasir
                </label>
                <span class="pt-tag font-monospace" style="font-size: 11px;">payment_qris_mode</span>
              </div>
              <div class="text-muted mb-2" style="font-size: 12px;">
                Pilih "QRIS Statis Outlet (Produksi)" saat live di outlet agar badge "Mode Uji Coba (Sandbox)" tidak tampil di layar kasir.
              </div>
              <select id="qris-mode-select" v-model="runtimeConfigForm.payment_qris_mode" class="form-select bg-white" style="font-size: 13px;">
                <option value="static">QRIS Statis Outlet / Konfirmasi Kasir (Produksi)</option>
                <option value="sandbox">Mode Uji Coba (Sandbox)</option>
              </select>
            </div>

            <div class="p-3 rounded-2 border bg-light">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
                <span class="fw-semibold text-dark" style="font-size: 13.5px;">
                  Simulasi Percepat Waktu Overtime (Testing UAT)
                </span>
                <span class="pt-tag font-monospace" style="font-size: 11px;">enable_time_simulator</span>
              </div>
              <div class="text-muted mb-2" style="font-size: 12px;">
                Matikan pengaturan ini saat outlet resmi beroperasi agar endpoint simulasi percepat waktu terkunci di mode produksi.
              </div>
              <div class="form-check form-switch mb-0">
                <input
                  id="time-sim-switch"
                  v-model="runtimeConfigForm.enable_time_simulator"
                  class="form-check-input"
                  type="checkbox"
                >
                <label class="form-check-label small fw-semibold text-dark" for="time-sim-switch">
                  {{ runtimeConfigForm.enable_time_simulator ? 'Aktif (Mode Uji Coba / UAT)' : 'Nonaktif (Terkunci untuk Produksi)' }}
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="col-lg-4">
        <div class="pt-panel h-100">
          <div class="pt-panel-header">
            <span class="fw-semibold text-dark">Panduan Parameter</span>
          </div>
          <div class="p-3 d-flex flex-column gap-2" style="font-size: 12.5px; color: #475569;">
            <p class="mb-1">
              Halaman ini mengatur aturan global untuk operasional kasir, validasi tiket pada turnstile gate, serta integrasi sistem.
            </p>
            <div class="p-2 px-3 rounded border bg-light">
              <div class="fw-semibold text-dark mb-1">Aturan Penyimpanan</div>
              <div>Perubahan nilai akan langsung berlaku untuk transaksi baru dan pengecekan gate setelah tombol <strong>Simpan Perubahan</strong> ditekan.</div>
            </div>
            <div class="p-2 px-3 rounded border bg-light">
              <div class="fw-semibold text-dark mb-1">Checklist Go-Live</div>
              <div>Set <strong>Mode QRIS</strong> ke Produksi dan matikan <strong>Simulasi Waktu</strong> sebelum outlet mulai menerima pengunjung nyata.</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 6C. BACKUP DATABASE (/app/reports/backups) -->
    <div v-else-if="section === 'backups'" class="d-flex flex-column gap-3">
      <div class="row g-3">
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Total Riwayat Backup</div>
            <div class="pt-metric-val text-dark">{{ backupState.logs.length }} File</div>
            <div class="pt-metric-sub">{{ backupSuccessCount }} Berhasil</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Backup Terakhir</div>
            <div class="pt-metric-val text-primary" style="font-size: 16px;">
              {{ latestBackupSuccess ? fmtDateTime(latestBackupSuccess.finished_at || latestBackupSuccess.started_at) : 'Belum Ada' }}
            </div>
            <div class="pt-metric-sub">{{ latestBackupSuccess ? latestBackupSuccess.filename : '-' }}</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Ukuran Terakhir</div>
            <div class="pt-metric-val text-dark">
              {{ latestBackupSuccess ? fmtBytes(latestBackupSuccess.size_bytes) : '0 KB' }}
            </div>
            <div class="pt-metric-sub">Format Kompresi .sql.gz</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="pt-metric-card">
            <div class="pt-metric-label">Jadwal Harian Otomatis</div>
            <div class="pt-metric-val" :class="backupForm.auto_enabled ? 'text-success' : 'text-secondary'">
              {{ backupForm.auto_enabled ? `Aktif (${backupForm.schedule_time})` : 'Manual' }}
            </div>
            <div class="pt-metric-sub">Retensi {{ backupForm.keep_files }} file terbaru</div>
          </div>
        </div>
      </div>

      <div class="row g-3">
        <div class="col-lg-5">
          <div class="pt-panel h-100">
            <div class="pt-panel-header d-flex justify-content-between align-items-center">
              <span class="fw-semibold text-dark">Tujuan Penyimpanan &amp; Jadwal</span>
              <span class="pt-tag">Lokal / NAS / Google Drive</span>
            </div>
            <div class="p-3 d-flex flex-column gap-3">
              <div>
                <label class="form-label small fw-semibold mb-1" for="backup-target-dir">
                  Folder Tujuan Backup (Server / NAS / Google Drive Desktop)
                </label>
                <div class="input-group input-group-sm">
                  <input
                    id="backup-target-dir"
                    v-model.trim="backupForm.target_dir"
                    type="text"
                    class="form-control font-monospace"
                    placeholder="Contoh: G:\My Drive\Playtopia-Backups atau \\NAS\Backup"
                  >
                  <button type="button" class="btn btn-outline-secondary" :disabled="saving" @click="testBackupDir">
                    Uji Folder
                  </button>
                </div>
                <div class="text-muted mt-1" style="font-size: 11.5px;">
                  Arahkan ke folder sinkronisasi <strong>Google Drive for Desktop</strong>, folder network <strong>NAS (SMB)</strong>, atau folder lokal server.
                </div>
              </div>

              <div class="row g-2">
                <div class="col-6">
                  <label class="form-label small fw-semibold mb-1" for="backup-schedule-time">Jam Backup Harian</label>
                  <input
                    id="backup-schedule-time"
                    v-model="backupForm.schedule_time"
                    type="time"
                    class="form-control form-control-sm font-monospace"
                  >
                </div>
                <div class="col-6">
                  <label class="form-label small fw-semibold mb-1" for="backup-keep-files">Simpan Maks. File</label>
                  <input
                    id="backup-keep-files"
                    v-model.number="backupForm.keep_files"
                    type="number"
                    min="1"
                    max="365"
                    class="form-control form-control-sm"
                  >
                </div>
              </div>

              <div class="p-2 px-3 rounded border bg-light d-flex flex-column gap-2">
                <div class="form-check form-switch mb-0">
                  <input id="backup-auto-switch" v-model="backupForm.auto_enabled" class="form-check-input" type="checkbox">
                  <label class="form-check-label small fw-semibold text-dark" for="backup-auto-switch">
                    Jalankan backup otomatis tiap hari
                  </label>
                </div>
                <div class="form-check form-switch mb-0">
                  <input id="backup-email-switch" v-model="backupForm.send_email" class="form-check-input" type="checkbox">
                  <label class="form-check-label small fw-semibold text-dark" for="backup-email-switch">
                    Kirim salinan file backup ke Email Admin ({{ backupState.smtp_configured ? 'SMTP Siap' : 'SMTP Belum Aktif' }})
                  </label>
                </div>
              </div>

              <div class="d-flex flex-wrap justify-content-end gap-2 pt-2 border-top">
                <button type="button" class="pt-btn-outline" :disabled="saving || !auth.can('backups', 'update')" @click="saveBackupCfg">
                  Simpan Konfigurasi
                </button>
                <button type="button" class="pt-btn-primary" :disabled="backupRunning || !auth.can('backups', 'create')" @click="triggerBackupNow">
                  {{ backupRunning ? 'Memproses...' : 'Backup Sekarang' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="col-lg-7">
          <div class="pt-panel h-100">
            <div class="pt-panel-header d-flex justify-content-between align-items-center">
              <span class="fw-semibold text-dark">Riwayat Snapshot Database</span>
              <span class="pt-tag">{{ backupsDt.totalItems.value }} Catatan</span>
            </div>
            <PtTableControls
              v-model:per-page="backupsDt.perPage.value"
              v-model:search="backupsDt.search.value"
              :per-page-options="backupsDt.perPageOptions"
              search-placeholder="Cari nama file atau lokasi..."
            />
            <div class="table-responsive">
              <table class="table pt-table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <PtSortTh label="Waktu" sort-key="started_at" :active-key="backupsDt.sortKey.value" :dir="backupsDt.sortDir.value" @sort="backupsDt.toggleSort" />
                    <PtSortTh label="Nama File &amp; Lokasi" sort-key="filename" :active-key="backupsDt.sortKey.value" :dir="backupsDt.sortDir.value" @sort="backupsDt.toggleSort" />
                    <PtSortTh label="Ukuran" sort-key="size_bytes" :active-key="backupsDt.sortKey.value" :dir="backupsDt.sortDir.value" align="right" @sort="backupsDt.toggleSort" />
                    <PtSortTh label="Status" sort-key="status" :active-key="backupsDt.sortKey.value" :dir="backupsDt.sortDir.value" align="center" @sort="backupsDt.toggleSort" />
                    <th class="text-end">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="b in backupsDt.paginatedRows.value" :key="b.id">
                    <td style="font-size: 12px;" class="text-muted text-nowrap">
                      {{ fmtDateTime(b.started_at) }}
                    </td>
                    <td style="max-width: 260px;">
                      <div class="fw-semibold font-monospace text-dark text-truncate" :title="b.filename">{{ b.filename }}</div>
                      <div class="text-muted text-truncate" style="font-size: 11px;" :title="b.location">{{ b.location }}</div>
                      <div v-if="b.error" class="text-danger" style="font-size: 11px;">{{ b.error }}</div>
                    </td>
                    <td class="text-end font-monospace pt-num">
                      {{ b.size_bytes ? fmtBytes(b.size_bytes) : '-' }}
                    </td>
                    <td class="text-center">
                      <span
                        class="pt-status-badge"
                        :class="b.status === 'success' ? 'allowed' : b.status === 'failed' ? 'denied' : 'pt-badge-warn'"
                      >
                        {{ b.status === 'success' ? 'Berhasil' : b.status === 'failed' ? 'Gagal' : 'Proses' }}
                      </span>
                    </td>
                    <td class="text-end">
                      <button
                        v-if="b.status === 'success' && b.file_exists"
                        type="button"
                        class="pt-btn-outline"
                        style="padding: 4px 10px; font-size: 12px;"
                        @click="downloadBackupFile(b)"
                      >
                        Unduh
                      </button>
                      <span v-else class="text-muted small">-</span>
                    </td>
                  </tr>
                  <tr v-if="backupsDt.paginatedRows.value.length === 0">
                    <td colspan="5" class="text-center text-muted py-4">
                      Belum ada riwayat backup database. Klik <strong>Backup Sekarang</strong> untuk membuat snapshot pertama.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <PtPagination
              v-model:page="backupsDt.page.value"
              :total-pages="backupsDt.totalPages.value"
              :total-items="backupsDt.totalItems.value"
              :start-item="backupsDt.startItem.value"
              :end-item="backupsDt.endItem.value"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- 7. AUDIT LOGS -->
    <div v-else-if="section === 'audit'" class="pt-panel">
      <div class="pt-panel-header d-flex justify-content-between align-items-center">
        <span class="fw-semibold text-dark">Log Audit Aktivitas</span>
        <span class="pt-tag">{{ auditDt.totalItems.value }} Catatan</span>
      </div>
      <PtTableControls
        v-model:per-page="auditDt.perPage.value"
        v-model:search="auditDt.search.value"
        :per-page-options="auditDt.perPageOptions"
        search-placeholder="Cari pengguna, aksi, entitas, IP..."
      />
      <div class="table-responsive">
        <table class="table pt-table align-middle mb-0">
          <thead>
            <tr>
              <PtSortTh label="Waktu" sort-key="created_at" :active-key="auditDt.sortKey.value" :dir="auditDt.sortDir.value" @sort="auditDt.toggleSort" />
              <PtSortTh label="Pengguna" sort-key="user_name" :active-key="auditDt.sortKey.value" :dir="auditDt.sortDir.value" @sort="auditDt.toggleSort" />
              <PtSortTh label="Aksi" sort-key="action" :active-key="auditDt.sortKey.value" :dir="auditDt.sortDir.value" @sort="auditDt.toggleSort" />
              <PtSortTh label="Entitas" sort-key="entity_type" :active-key="auditDt.sortKey.value" :dir="auditDt.sortDir.value" @sort="auditDt.toggleSort" />
              <th class="text-end">Alamat IP</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="auditDt.paginatedRows.value.length === 0">
              <td colspan="5" class="text-center text-muted py-4">Belum ada catatan aktivitas.</td>
            </tr>
            <tr v-for="a in auditDt.paginatedRows.value" :key="a.id">
              <td class="text-muted" style="font-size: 12.5px;">{{ fmtDateTime(a.created_at) }}</td>
              <td class="fw-medium text-dark">{{ a.user_name || 'Sistem' }}</td>
              <td><span class="pt-tag">{{ a.action }}</span></td>
              <td class="font-monospace text-muted" style="font-size: 12.5px;">{{ a.entity_type }} #{{ a.entity_id }}</td>
              <td class="font-monospace text-muted text-end" style="font-size: 12.5px;">{{ a.ip_address || '127.0.0.1' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PtPagination
        v-model:page="auditDt.page.value"
        :total-pages="auditDt.totalPages.value"
        :total-items="auditDt.totalItems.value"
        :start-item="auditDt.startItem.value"
        :end-item="auditDt.endItem.value"
      />
    </div>

    <!-- 8. JADWAL & LAPORAN OTOMATIS VIA EMAIL (Feature 14) -->
    <div v-else-if="section === 'schedules'" class="row g-3">
      <div class="col-lg-6">
        <div class="pt-panel h-100">
          <div class="pt-panel-header d-flex justify-content-between align-items-center">
            <div class="d-flex align-items-center gap-2">
              <span class="fw-semibold text-dark">Konfigurasi Laporan Otomatis via Email</span>
              <span class="badge" style="background-color: #e0f2fe; color: #0284c7; font-size: 11px;">Fitur #14</span>
            </div>
            <span class="pt-tag" :class="emailConfig.smtp_configured ? 'text-success' : 'text-warning'">
              {{ emailConfig.smtp_configured ? '✓ SMTP Gmail Terhubung' : 'Perlu App Password (Admin)' }}
            </span>
          </div>
          <div class="p-3">
            <div class="alert alert-info py-2 px-3 small mb-3">
              <strong>Otomatisasi Laporan Aktif:</strong> Laporan operasional dikirim otomatis setiap malam pukul <strong>22:00 WIB</strong> dan setiap kali kasir melakukan <strong>Tutup Shift (Closing)</strong>.
            </div>

            <!-- Tampilan jika BUKAN Admin: Email & Kode disembunyikan -->
            <div v-if="!isAdmin" class="p-3 rounded border bg-light mb-3">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="fw-semibold text-secondary small">Email Tujuan &amp; Kode SMTP:</span>
                <span class="badge bg-secondary-subtle text-secondary">Khusus Admin (Disembunyikan)</span>
              </div>
              <small class="text-muted d-block" style="font-size: 11.5px;">
                Hanya pengguna dengan role <strong>Admin</strong> yang dapat melihat dan mengganti alamat email penerima maupun 16-digit kode App Password Google.
              </small>
            </div>

            <!-- Tampilan KHUSUS ADMIN: Bisa lihat/sembunyikan & ganti Email + Kode 16-Digit App Password -->
            <div v-else>
              <!-- Target Email Input with Show/Hide toggle -->
              <div class="mb-3">
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <label class="form-label fw-semibold text-secondary m-0" style="font-size: 12px;">
                    Alamat Email Penerima Laporan (Khusus Admin)
                  </label>
                  <button
                    type="button"
                    class="btn btn-sm btn-link p-0 text-decoration-none fw-semibold"
                    style="font-size: 11.5px;"
                    @click="showAdminEmailText = !showAdminEmailText"
                  >
                    {{ showAdminEmailText ? 'Sembunyikan Email' : 'Tampilkan Email' }}
                  </button>
                </div>
                <div class="input-group">
                  <span class="input-group-text bg-white text-muted">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                  </span>
                  <input
                    v-if="showAdminEmailText"
                    v-model.trim="emailTarget"
                    type="email"
                    class="form-control font-monospace"
                    placeholder="Masukkan alamat Gmail..."
                    @input="smtpForm.smtp_user = emailTarget"
                  />
                  <input
                    v-else
                    :value="maskEmail(emailTarget)"
                    type="text"
                    class="form-control font-monospace bg-light text-muted"
                    readonly
                  />
                </div>
                <small class="text-muted d-block mt-1" style="font-size: 11px;">
                  Klik "Tampilkan Email" di kanan atas untuk melihat atau mengganti alamat email penerima laporan.
                </small>
              </div>

              <!-- Pengaturan Koneksi SMTP Gmail & 16-Digit Kode App Password (Khusus Admin) -->
              <div class="p-3 rounded border mb-3" :style="emailConfig.smtp_configured ? 'background-color: #f0fdf4; border-color: #bbf7d0 !important;' : 'background-color: #fffbeb; border-color: #fde68a !important;'">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <span class="fw-bold small" :class="emailConfig.smtp_configured ? 'text-success' : 'text-dark'">
                    {{ emailConfig.smtp_configured ? '✓ Koneksi SMTP & Kode App Password Aktif' : 'Pengaturan Kode 16-Digit App Password Gmail' }}
                  </span>
                  <a
                    href="https://myaccount.google.com/apppasswords"
                    target="_blank"
                    rel="noopener"
                    class="small fw-bold text-decoration-none"
                    style="font-size: 11.5px;"
                  >
                    Buat 16-Digit App Password Baru ↗
                  </a>
                </div>
                <p class="text-muted small mb-2" style="font-size: 11.5px;">
                  Saat Admin mengganti alamat email, pastikan juga mengganti <strong>16-digit Kode Sandi Aplikasi (App Password)</strong> yang sesuai dengan akun Gmail tersebut:
                </p>

                <div class="mb-2">
                  <label class="form-label small fw-semibold text-secondary mb-1" style="font-size: 11.5px;">Email Pengirim (SMTP Gmail):</label>
                  <input
                    v-if="showAdminEmailText"
                    v-model.trim="smtpForm.smtp_user"
                    type="email"
                    class="form-control form-control-sm font-monospace"
                    placeholder="Masukkan email Gmail pengirim..."
                  />
                  <input
                    v-else
                    :value="maskEmail(smtpForm.smtp_user || emailTarget)"
                    type="text"
                    class="form-control form-control-sm font-monospace bg-light text-muted"
                    readonly
                  />
                </div>

                <div class="mb-2">
                  <label class="form-label small fw-semibold text-secondary mb-1" style="font-size: 11.5px;">Kode 16-Digit Google App Password:</label>
                  <div class="input-group input-group-sm">
                    <input
                      v-model="smtpForm.smtp_pass"
                      :type="showAdminCodeText ? 'text' : 'password'"
                      class="form-control font-monospace"
                      placeholder="Masukkan 16-digit kode App Password..."
                    />
                    <button
                      type="button"
                      class="btn btn-outline-secondary fw-semibold"
                      @click="showAdminCodeText = !showAdminCodeText"
                    >
                      {{ showAdminCodeText ? 'Sembunyikan Kode' : 'Lihat Kode' }}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  class="btn btn-sm btn-primary w-100 fw-semibold mt-1"
                  :disabled="savingSmtp || !smtpForm.smtp_user || !smtpForm.smtp_pass"
                  @click="saveSmtpSettings"
                >
                  {{ savingSmtp ? 'Memverifikasi & Menyimpan...' : 'Simpan Perubahan Email & Kode App Password' }}
                </button>
              </div>
            </div>

            <!-- Jadwal Info -->
            <div class="p-3 rounded border bg-light mb-3" style="font-size: 12.5px;">
              <div class="d-flex justify-content-between py-1 border-bottom">
                <span class="text-muted">Jadwal Rekap Harian:</span>
                <strong class="text-dark">Setiap Hari pk 22:00 WIB</strong>
              </div>
              <div class="d-flex justify-content-between py-1 border-bottom">
                <span class="text-muted">Laporan Closing Shift:</span>
                <strong class="text-success">Otomatis saat Kasir Tutup Shift</strong>
              </div>
              <div class="d-flex justify-content-between py-1">
                <span class="text-muted">Pengiriman Terakhir:</span>
                <span class="text-dark">{{ emailConfig.last_sent_at ? fmtDateTime(emailConfig.last_sent_at) : 'Belum pernah dipicu' }}</span>
              </div>
            </div>

            <!-- Feedback Alert -->
            <div v-if="emailFeedback" class="alert py-2 px-3 small mb-3" :class="emailFeedback.type === 'success' ? 'alert-success' : emailFeedback.type === 'warning' ? 'alert-warning' : 'alert-danger'">
              {{ emailFeedback.text }}
            </div>

            <!-- Action Buttons -->
            <div class="d-flex flex-wrap gap-2">
              <button
                type="button"
                class="pt-btn-primary d-flex align-items-center gap-1"
                :disabled="sendingEmail"
                @click="sendDailyReportNow"
              >
                <span v-if="sendingEmail" class="spinner-border spinner-border-sm me-1" />
                <span>Kirim Laporan Harian Sekarang</span>
              </button>
              <button
                type="button"
                class="pt-btn-outline d-flex align-items-center gap-1"
                :disabled="sendingEmail"
                @click="sendTestEmailNow"
              >
                <span>Kirim Tes Verifikasi Email</span>
              </button>
              <a
                v-if="isAdmin"
                :href="dailyGmailComposeUrl"
                target="_blank"
                rel="noopener"
                class="pt-btn-outline text-decoration-none d-flex align-items-center gap-1"
              >
                <span>Kirim via Gmail Web ↗</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      <div class="col-lg-6">
        <div class="pt-panel h-100">
          <div class="pt-panel-header d-flex justify-content-between align-items-center">
            <span class="fw-semibold text-dark">Pratinjau Data Rekap Harian Hari Ini</span>
            <span class="pt-tag">Live Today</span>
          </div>
          <div class="p-3">
            <div class="row g-2 mb-3">
              <div class="col-4">
                <div class="p-2 rounded bg-light border text-center">
                  <div class="text-muted small" style="font-size: 11px;">Total Omset</div>
                  <strong class="text-primary d-block mt-1" style="font-size: 14px;">{{ rupiah(dailyPreview?.stats?.total_revenue || 0) }}</strong>
                </div>
              </div>
              <div class="col-4">
                <div class="p-2 rounded bg-light border text-center">
                  <div class="text-muted small" style="font-size: 11px;">Playground</div>
                  <strong class="text-dark d-block mt-1" style="font-size: 14px;">{{ rupiah(dailyPreview?.stats?.playground_sales || 0) }}</strong>
                </div>
              </div>
              <div class="col-4">
                <div class="p-2 rounded bg-light border text-center">
                  <div class="text-muted small" style="font-size: 11px;">Cafe &amp; Snack</div>
                  <strong class="text-dark d-block mt-1" style="font-size: 14px;">{{ rupiah(dailyPreview?.stats?.cafe_sales || 0) }}</strong>
                </div>
              </div>
            </div>

            <div class="border rounded p-3 bg-light font-monospace small" style="font-size: 12px; line-height: 1.6;">
              <div class="fw-bold text-dark border-bottom pb-1 mb-2">FORMAT EMAIL YANG AKAN DITERIMA:</div>
              <div>Subjek: [Playtopia POS] Rekap Harian Otomatis - {{ new Date().toLocaleDateString('id-ID') }}</div>
              <div>Penerima: {{ isAdmin && showAdminEmailText ? emailTarget : maskEmail(emailTarget) }}</div>
              <div>----------------------------------------</div>
              <div>- Total Transaksi: {{ dailyPreview?.stats?.total_transactions || 0 }} Trx</div>
              <div>- Total Pengunjung: {{ dailyPreview?.visitorsCount || 0 }} Orang</div>
              <div>- Omset Playground: {{ rupiah(dailyPreview?.stats?.playground_sales || 0) }}</div>
              <div>- Omset Cafe &amp; F&amp;B: {{ rupiah(dailyPreview?.stats?.cafe_sales || 0) }}</div>
              <div>- Tunai: {{ rupiah(dailyPreview?.stats?.cash_total || 0) }}</div>
              <div>- Non-Tunai (QRIS/EDC/Member): {{ rupiah((dailyPreview?.stats?.qris_total || 0) + (dailyPreview?.stats?.debit_total || 0) + (dailyPreview?.stats?.member_balance_total || 0)) }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Booking -->
    <div v-if="showBookingModal" class="pt-modal-backdrop" @click.self="showBookingModal = false">
      <div class="pt-panel" style="max-width: 560px; width: 100%; max-height: 92vh; overflow-y: auto;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">{{ bookingForm.id ? 'Ubah Booking Rombongan' : 'Tambah Booking Rombongan' }}</span>
          <button type="button" class="btn-close btn-sm" @click="showBookingModal = false" />
        </div>
        <div class="p-3">
          <div class="row g-2 mb-2">
            <div class="col-5">
              <label class="form-label small fw-semibold">Jenis Acara</label>
              <select v-model="bookingForm.booking_type" class="form-select form-select-sm">
                <option value="field_trip">Rombongan Sekolah / Field Trip</option>
                <option value="playdate">Rombongan Umum / Playdate</option>
                <option value="birthday">Ulang Tahun</option>
                <option value="corporate">Corporate / Instansi</option>
                <option value="other">Lainnya</option>
              </select>
            </div>
            <div class="col-7">
              <label class="form-label small fw-semibold">Nama Instansi / Parent</label>
              <input v-model.trim="bookingForm.customer_name" type="text" class="form-control form-control-sm" placeholder="Contoh: SDN 1 Depok / Ibu Sari">
            </div>
          </div>

          <div class="row g-2 mb-2">
            <div class="col-6">
              <label class="form-label small fw-semibold">No. Telepon / WA</label>
              <input v-model.trim="bookingForm.customer_phone" type="text" class="form-control form-control-sm" placeholder="0812...">
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">Nama PIC / Yang Ultah (Opsional)</label>
              <input v-model.trim="bookingForm.celebrant_name" type="text" class="form-control form-control-sm" placeholder="Guru pendamping / Nama anak">
            </div>
          </div>

          <div class="row g-2 mb-2">
            <div class="col-4">
              <label class="form-label small fw-semibold">Tanggal Kunjungan</label>
              <input v-model="bookingForm.booking_date" type="date" class="form-control form-control-sm">
            </div>
            <div class="col-4">
              <label class="form-label small fw-semibold">Jam Mulai</label>
              <input v-model="bookingForm.start_time" type="time" class="form-control form-control-sm">
            </div>
            <div class="col-4">
              <label class="form-label small fw-semibold">Jam Selesai</label>
              <input v-model="bookingForm.end_time" type="time" class="form-control form-control-sm">
            </div>
          </div>

          <div class="row g-2 mb-2">
            <div class="col-8">
              <label class="form-label small fw-semibold">Paket Tiket Playground</label>
              <select v-model="bookingForm.package_product_id" class="form-select form-select-sm" @change="onBookingPackageChange">
                <option :value="null">-- Pilih Paket Tiket (Opsional) --</option>
                <option v-for="pkg in playgroundPackages" :key="pkg.id" :value="pkg.id">
                  {{ pkg.name }} ({{ rupiah(pkg.price) }})
                </option>
              </select>
            </div>
            <div class="col-4">
              <label class="form-label small fw-semibold">Kuota Peserta (1–500)</label>
              <input v-model.number="bookingForm.guest_count" type="number" min="1" max="500" class="form-control form-control-sm" @change="onBookingPackageChange">
            </div>
          </div>

          <div class="row g-2 mb-2">
            <div class="col-6">
              <label class="form-label small fw-semibold">Total Biaya Kesepakatan (Rp)</label>
              <input v-model.number="bookingForm.total_amount" type="number" min="0" step="10000" class="form-control form-control-sm">
            </div>
            <div class="col-6">
              <label class="form-label small fw-semibold">DP / Deposit Dibayar (Rp)</label>
              <input v-model.number="bookingForm.deposit_amount" type="number" min="0" step="10000" class="form-control form-control-sm">
            </div>
          </div>

          <div class="p-2 rounded bg-light border d-flex justify-content-between align-items-center mb-2 small">
            <span class="text-muted">Sisa Pelunasan saat Check-in Kasir:</span>
            <strong class="text-primary">{{ rupiah(Math.max(0, (Number(bookingForm.total_amount) || 0) - (Number(bookingForm.deposit_amount) || 0))) }}</strong>
          </div>

          <div class="row g-2 mb-3">
            <div :class="bookingForm.id ? 'col-7' : 'col-12'">
              <label class="form-label small fw-semibold">Catatan Tambahan</label>
              <input v-model.trim="bookingForm.note_text" type="text" class="form-control form-control-sm" placeholder="Contoh: Rombongan TK B, butuh 30 gelang">
            </div>
            <div v-if="bookingForm.id" class="col-5">
              <label class="form-label small fw-semibold">Status Booking</label>
              <select v-model="bookingForm.status" class="form-select form-select-sm">
                <option value="confirmed">Confirmed</option>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2">
            <button type="button" class="pt-btn-outline" @click="showBookingModal = false">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="!bookingForm.customer_name || !bookingForm.customer_phone || saving"
              @click="saveBooking"
            >
              {{ saving ? 'Menyimpan...' : 'Simpan Booking' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Kelola Anak & Data Waiver Online -->
    <div v-if="showWaiverModal" class="pt-modal-backdrop">
      <div class="pt-panel" style="max-width: 520px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <div>
            <span class="fw-semibold text-dark">Kelola Data Anak &amp; Waiver</span>
            <span class="badge bg-primary-subtle text-primary font-monospace ms-2">{{ waiverEditForm.registration_code }}</span>
          </div>
          <button type="button" class="btn-close btn-sm" @click="showWaiverModal = false" />
        </div>
        <div class="p-3">
          <div class="row g-2 mb-3">
            <div class="col-7">
              <label class="form-label small fw-semibold">Nama Orang Tua / Wali</label>
              <input v-model.trim="waiverEditForm.parent_name" type="text" class="form-control form-control-sm">
            </div>
            <div class="col-5">
              <label class="form-label small fw-semibold">No. WhatsApp / HP</label>
              <input v-model.trim="waiverEditForm.phone" type="text" class="form-control form-control-sm">
            </div>
          </div>

          <div class="d-flex justify-content-between align-items-center mb-2">
            <label class="form-label small fw-semibold m-0">Daftar Anak &amp; Umur (Tampil di Kasir &amp; Timer)</label>
            <button
              type="button"
              class="btn btn-xs btn-outline-primary py-0 px-2 fw-semibold"
              style="font-size: 11.5px; border-radius: 99px;"
              @click="addWaiverEditChild"
            >
              + Tambah Anak
            </button>
          </div>

          <div
            v-for="(ch, idx) in waiverEditForm.children"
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
              v-if="waiverEditForm.children.length > 1"
              type="button"
              class="btn btn-sm btn-outline-danger py-1 px-2"
              title="Hapus anak"
              @click="waiverEditForm.children.splice(idx, 1)"
            >
              ✕
            </button>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-3 pt-2 border-top">
            <button type="button" class="pt-btn-outline" @click="showWaiverModal = false">Batal</button>
            <button
              type="button"
              class="pt-btn-primary"
              :disabled="saving"
              @click="saveWaiverChildren"
            >
              {{ saving ? 'Menyimpan...' : 'Simpan Data Anak' }}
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

    <!-- Modal: Detail Invoice (/app/orders) -->
    <div v-if="selectedOrderModal" class="pt-modal-backdrop" @click.self="selectedOrderModal = null">
      <div class="pt-panel" style="max-width: 560px; width: 100%; max-height: 88vh; overflow-y: auto;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <div>
            <span class="fw-semibold text-dark">Detail Invoice</span>
            <span class="ms-2 font-monospace text-primary small fw-bold">{{ selectedOrderModal.invoice_number || selectedOrderModal.order_number }}</span>
          </div>
          <button type="button" class="btn-close btn-sm" @click="selectedOrderModal = null" />
        </div>
        <div class="p-3">
          <div v-if="detailLoading" class="text-center text-muted py-4 small">
            Memuat rincian invoice...
          </div>
          <template v-else>
            <div class="p-2 px-3 rounded bg-light border mb-3 small">
              <div class="d-flex justify-content-between mb-1">
                <span class="text-muted">Waktu:</span>
                <span class="fw-medium">{{ fmtDateTime(selectedOrderModal.created_at) }}</span>
              </div>
              <div class="d-flex justify-content-between mb-1">
                <span class="text-muted">Pelanggan:</span>
                <span class="fw-semibold">{{ selectedOrderModal.customer_name || selectedOrderModal.member_name || 'Pengunjung Umum' }}</span>
              </div>
              <div class="d-flex justify-content-between">
                <span class="text-muted">Metode Pembayaran:</span>
                <span class="fw-semibold">{{ paymentChannelLabel(selectedOrderModal.payment_method) }}</span>
              </div>
            </div>

            <div class="small fw-bold text-secondary text-uppercase mb-2">Rincian Item</div>
            <div class="table-responsive border rounded mb-3">
              <table class="table table-sm mb-0 align-middle" style="font-size: 12.5px;">
                <thead class="table-light">
                  <tr>
                    <th>Item / Paket</th>
                    <th class="text-center">Qty</th>
                    <th class="text-end">Harga</th>
                    <th class="text-end">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="it in (selectedOrderModal.items || [])" :key="it.id">
                    <td class="fw-medium text-dark">{{ it.product_name }}</td>
                    <td class="text-center">{{ it.quantity }}</td>
                    <td class="text-end">{{ rupiah(it.unit_price) }}</td>
                    <td class="text-end fw-semibold">{{ rupiah((Number(it.unit_price) * Number(it.quantity)) - Number(it.line_discount || 0)) }}</td>
                  </tr>
                  <tr v-if="!selectedOrderModal.items || selectedOrderModal.items.length === 0">
                    <td colspan="4" class="text-center text-muted py-2">{{ selectedOrderModal.items_summary || 'Detail item tidak tersedia' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div v-if="selectedOrderModal.tickets && selectedOrderModal.tickets.length > 0" class="mb-3">
              <div class="small fw-bold text-secondary text-uppercase mb-2">Tiket Terbit ({{ selectedOrderModal.tickets.length }})</div>
              <div class="d-flex flex-wrap gap-1">
                <span
                  v-for="t in selectedOrderModal.tickets"
                  :key="t.id"
                  class="pt-tag font-monospace"
                >
                  {{ t.ticket_code }} ({{ t.status }})
                </span>
              </div>
            </div>

            <div class="border-top pt-2 small">
              <div class="d-flex justify-content-between text-muted mb-1">
                <span>Subtotal</span>
                <span>{{ rupiah(selectedOrderModal.subtotal) }}</span>
              </div>
              <div v-if="Number(selectedOrderModal.member_discount || selectedOrderModal.discount_amount || 0) > 0" class="d-flex justify-content-between text-danger mb-1">
                <span>Diskon</span>
                <span>-{{ rupiah(selectedOrderModal.discount_amount || (Number(selectedOrderModal.member_discount || 0) + Number(selectedOrderModal.voucher_discount || 0))) }}</span>
              </div>
              <div class="d-flex justify-content-between fw-bold text-dark fs-6">
                <span>Total Dibayar</span>
                <span class="text-primary">{{ rupiah(selectedOrderModal.total) }}</span>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- Modal: Tambah / Edit Cabang Outlet (/app/system/outlets) -->
    <div v-if="showOutletModal" class="pt-modal-backdrop" @click.self="showOutletModal = false">
      <div class="pt-panel" style="max-width: 520px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">{{ outletForm.id ? 'Edit Cabang Outlet' : 'Tambah Cabang Outlet' }}</span>
          <button type="button" class="btn-close btn-sm" @click="showOutletModal = false" />
        </div>
        <div class="p-3">
          <div class="row g-2 mb-2">
            <div class="col-md-4">
              <label class="form-label small fw-semibold mb-1">Kode Cabang</label>
              <input v-model.trim="outletForm.code" type="text" class="form-control form-control-sm font-monospace" placeholder="PT-JKT02">
            </div>
            <div class="col-md-8">
              <label class="form-label small fw-semibold mb-1">Nama Cabang Outlet</label>
              <input v-model.trim="outletForm.name" type="text" class="form-control form-control-sm" placeholder="Playtopia Mall Kelapa Gading">
            </div>
          </div>

          <div class="row g-2 mb-2">
            <div class="col-md-6">
              <label class="form-label small fw-semibold mb-1">Kota</label>
              <input v-model.trim="outletForm.city" type="text" class="form-control form-control-sm" placeholder="Jakarta Utara">
            </div>
            <div class="col-md-6">
              <label class="form-label small fw-semibold mb-1">No. Telepon</label>
              <input v-model.trim="outletForm.phone" type="text" class="form-control form-control-sm" placeholder="021-555-0199">
            </div>
          </div>

          <div class="mb-2">
            <label class="form-label small fw-semibold mb-1">Alamat Lengkap</label>
            <textarea v-model.trim="outletForm.address" rows="2" class="form-control form-control-sm" placeholder="Jl. Boulevard Raya No. 12..." />
          </div>

          <div class="row g-2 align-items-end mb-3">
            <div class="col-md-7">
              <label class="form-label small fw-semibold mb-1">Zona Waktu</label>
              <select v-model="outletForm.timezone" class="form-select form-select-sm">
                <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
              </select>
            </div>
            <div class="col-md-5">
              <div class="form-check form-switch mb-1">
                <input id="outletActiveSwitch" v-model="outletForm.is_active" class="form-check-input" type="checkbox">
                <label class="form-check-label small fw-semibold" for="outletActiveSwitch">Outlet Aktif</label>
              </div>
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 pt-2 border-top">
            <button type="button" class="pt-btn-outline" @click="showOutletModal = false">Batal</button>
            <button type="button" class="pt-btn-primary" :disabled="saving" @click="saveOutlet">
              {{ saving ? 'Menyimpan...' : 'Simpan Outlet' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: Tambah / Edit Perangkat Gate (/app/gates) -->
    <div v-if="showGateModal" class="pt-modal-backdrop" @click.self="showGateModal = false">
      <div class="pt-panel" style="max-width: 480px; width: 100%;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">{{ gateForm.id ? 'Edit Perangkat Gate' : 'Tambah Perangkat Gate Baru' }}</span>
          <button type="button" class="btn-close btn-sm" aria-label="Tutup" @click="showGateModal = false" />
        </div>
        <div class="p-3">
          <div class="row g-2 mb-2">
            <div class="col-md-5">
              <label class="form-label small fw-semibold mb-1" for="gate-code-input">Kode Gate</label>
              <input id="gate-code-input" v-model.trim="gateForm.code" type="text" class="form-control form-control-sm font-monospace" placeholder="GATE-IN-02">
            </div>
            <div class="col-md-7">
              <label class="form-label small fw-semibold mb-1" for="gate-name-input">Nama Perangkat</label>
              <input id="gate-name-input" v-model.trim="gateForm.name" type="text" class="form-control form-control-sm" placeholder="Turnstile Pintu Masuk 2">
            </div>
          </div>

          <div class="row g-2 align-items-end mb-3">
            <div class="col-md-6">
              <label class="form-label small fw-semibold mb-1" for="gate-dir-select">Arah Jalur Gate</label>
              <select id="gate-dir-select" v-model="gateForm.direction" class="form-select form-select-sm">
                <option value="IN">IN (Pintu Masuk)</option>
                <option value="OUT">OUT (Pintu Keluar)</option>
              </select>
            </div>
            <div class="col-md-6">
              <div class="form-check form-switch mb-1">
                <input id="gate-active-switch" v-model="gateForm.is_active" class="form-check-input" type="checkbox">
                <label class="form-check-label small fw-semibold" for="gate-active-switch">Gate Aktif</label>
              </div>
            </div>
          </div>

          <div v-if="!gateForm.id" class="p-2 px-3 rounded bg-light border text-muted mb-3" style="font-size: 12px;">
            API Key (<code>x-gate-key</code>) untuk autentikasi perangkat akan dibuat otomatis setelah perangkat disimpan.
          </div>

          <div class="d-flex justify-content-end gap-2 pt-2 border-top">
            <button type="button" class="pt-btn-outline" @click="showGateModal = false">Batal</button>
            <button type="button" class="pt-btn-primary" :disabled="saving" @click="saveGate">
              {{ saving ? 'Menyimpan...' : 'Simpan Gate' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: API Key & Panduan Integrasi Hardware Gate (/app/gates) -->
    <div v-if="showGateDocsModal" class="pt-modal-backdrop" @click.self="showGateDocsModal = false">
      <div class="pt-panel" style="max-width: 640px; width: 100%; max-height: 90vh; overflow-y: auto;">
        <div class="pt-panel-header d-flex justify-content-between align-items-center">
          <span class="fw-semibold text-dark">
            Panduan Integrasi Gate {{ gateDocsContext?.code ? `(${gateDocsContext.code})` : '' }}
          </span>
          <button type="button" class="btn-close btn-sm" aria-label="Tutup" @click="showGateDocsModal = false" />
        </div>
        <div class="p-3 d-flex flex-column gap-3" style="font-size: 13px;">
          <div v-if="generatedGateKey" class="p-3 rounded border" style="background: #f0fdf4; border-color: #bbf7d0 !important;">
            <div class="fw-semibold text-success mb-1">API Key Baru Siap Dipasang (Simpan Sekarang)</div>
            <div class="text-muted mb-2" style="font-size: 12px;">
              Demi keamanan, kunci asli hanya ditampilkan satu kali ini. Berikan ke vendor turnstile atau isi di file konfigurasi <code>gate-bridge</code>.
            </div>
            <div class="input-group input-group-sm">
              <input :value="generatedGateKey" readonly type="text" class="form-control font-monospace fw-bold bg-white">
              <button type="button" class="btn btn-success" @click="copyText(generatedGateKey)">Salin Key</button>
            </div>
          </div>

          <div class="p-3 rounded border bg-light">
            <div class="fw-semibold text-dark mb-2">1. Endpoint Verifikasi Akses (Scanner QR / RFID)</div>
            <div class="font-monospace small bg-white p-2 rounded border mb-2">
              POST {{ apiOrigin }}/api/v1/gate/verify-access
            </div>
            <div class="text-muted mb-1" style="font-size: 12px;">Header wajib dari perangkat gate:</div>
            <pre class="bg-white p-2 rounded border small mb-2">x-gate-key: {{ generatedGateKey || '<API_KEY_DARI_RESET_KEY>' }}
Content-Type: application/json</pre>
            <div class="text-muted mb-1" style="font-size: 12px;">Body JSON yang dikirim saat tiket di-scan:</div>
            <pre class="bg-white p-2 rounded border small mb-0">{{ gateSamplePayload }}</pre>
          </div>

          <div class="p-3 rounded border bg-light">
            <div class="fw-semibold text-dark mb-2">2. Respons Kontrol Relay Turnstile</div>
            <pre class="bg-white p-2 rounded border small mb-2">{
  "status": "SUCCESS",
  "action": "OPEN_GATE",
  "relay_duration_ms": 10000,
  "buzzer": "BEEP_SUCCESS"
}</pre>
            <div class="text-muted" style="font-size: 12px;">
              Jika <code>action === "OPEN_GATE"</code>, picu relay pintu terbuka selama <code>relay_duration_ms</code>. Jika <code>"KEEP_LOCKED"</code>, kunci gate &amp; bunyikan alarm.
            </div>
          </div>

          <div class="p-3 rounded border bg-light">
            <div class="fw-semibold text-dark mb-1">3. Heartbeat &amp; Script Bridge Siap Pakai</div>
            <div class="text-muted mb-2" style="font-size: 12px;">
              Ping <code>POST {{ apiOrigin }}/api/v1/gate/heartbeat</code> tiap 60 detik agar status perangkat di dashboard selalu <strong>Online</strong>. Template bridge Node.js tersedia di <code>scripts/gate-bridge-example.mjs</code>.
            </div>
          </div>

          <div class="d-flex justify-content-end pt-2 border-top">
            <button type="button" class="pt-btn-primary" @click="showGateDocsModal = false">Tutup</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/utils/posApi'
import { getToken } from '@/utils/posSession'
import { rupiah, fmtDateTime } from '@/utils/format'
import { usePosAuthStore } from '@/stores/posAuth'
import { useDataTable } from '@/composables/useDataTable'
import PtTableControls from '@/components/PosLayout/PtTableControls.vue'
import PtPagination from '@/components/PosLayout/PtPagination.vue'
import PtSortTh from '@/components/PosLayout/PtSortTh.vue'
import PhotoPreviewModal from '@/components/PosLayout/PhotoPreviewModal.vue'

const previewPhoto = ref(null)

const route = useRoute()
const router = useRouter()
const auth = usePosAuthStore()
const isAdmin = computed(() => auth.user?.role === 'Admin' || Number(auth.user?.role_id) === 2)

const section = computed(() => {
  const p = route.path
  if (p.includes('/payments')) return 'payments'
  if (p.includes('/access/logs')) return 'access_logs'
  if (p.includes('/gates')) return 'gates'
  if (p.includes('/bookings')) return 'bookings'
  if (p.includes('/registrations')) return 'registrations'
  if (p.includes('/reports/schedules')) return 'schedules'
  if (p.includes('/reports/items')) return 'items'
  if (p.includes('/reports/visitors')) return 'visitors_report'
  if (p.includes('/reports/sales')) return 'sales'
  if (p.includes('/reports/closing')) return 'closing_history'
  if (p.includes('/reports/backups')) return 'backups'
  if (p.includes('/system/outlets')) return 'outlets'
  if (p.includes('/system/settings')) return 'settings'
  if (p.includes('/system/audit-logs')) return 'audit'
  return 'orders'
})

const currentTitle = computed(() => {
  const map = {
    orders: 'Daftar Transaksi POS',
    payments: 'Rekonsiliasi Pembayaran',
    access_logs: 'Riwayat Scan Turnstile Gate',
    gates: 'Perangkat Turnstile Gate',
    bookings: 'Booking Rombongan',
    registrations: 'Registrasi Tiket Online',
    sales: 'Laporan Penjualan',
    closing_history: 'Histori Rekap Closing Shift & Omset',
    backups: 'Backup Database & Cloud / NAS',
    schedules: 'Laporan Otomatis via Email (Fitur #14)',
    items: 'Penjualan per Produk & Paket',
    visitors_report: 'Laporan Kunjungan',
    outlets: 'Cabang Outlet',
    settings: 'Pengaturan Operasional',
    audit: 'Log Audit Aktivitas'
  }
  return map[section.value] || 'Operasional Playtopia'
})

const currentSubtitle = computed(() => {
  const map = {
    orders: 'Riwayat invoice penjualan tiket playground dan transaksi cafe',
    payments: 'Rekapitulasi penerimaan pembayaran tunai, QRIS, kartu EDC, dan saldo member',
    access_logs: 'Catatan aktivitas pemindaian tiket masuk dan keluar pada perangkat gate',
    gates: 'Status koneksi dan konfigurasi jalur perangkat turnstile gate',
    bookings: 'Manajemen jadwal reservasi grup, sekolah, dan acara ulang tahun',
    registrations: 'Daftar pemesanan dan registrasi tiket kunjungan secara daring',
    sales: 'Ringkasan transaksi penjualan harian dan rekapitulasi shift',
    closing_history: 'Riwayat tutup shift kasir, selisih kas fisik vs sistem, dan total omset per shift',
    backups: 'Cadangkan snapshot database ke folder lokal, NAS, Google Drive Desktop, atau Email Admin',
    schedules: 'Konfigurasi otomatisasi pengiriman rekap penjualan harian dan closing shift ke email owner/manajemen',
    items: 'Performa penjualan berdasarkan masing-masing paket tiket dan produk',
    visitors_report: 'Rekapitulasi trafik kunjungan dan durasi bermain pengunjung',
    outlets: 'Manajemen daftar lokasi, kode cabang, dan kontak cabang Playtopia',
    settings: 'Konfigurasi parameter waktu bermain, toleransi, tarif overtime, dan aturan operasional',
    audit: 'Riwayat perubahan data dan aktivitas pengguna di dalam sistem'
  }
  return map[section.value] || 'Manajemen operasional Playtopia'
})

const loading = ref(false)
const saving = ref(false)
const showArchived = ref(false)
const feedback = ref(null)
const orders = ref([])
const orderSearch = ref('')
const paymentMethodFilter = ref('ALL')
const paymentSearch = ref('')
const salesDateFilter = ref('')
const selectedOrderModal = ref(null)
const detailLoading = ref(false)
const accessLogs = ref([])
const bookings = ref([])
const playgroundPackages = ref([])
const waiversList = ref([])
const closingShifts = ref([])
const closingSearch = ref('')
const closingStatusFilter = ref('ALL')
const logSearch = ref('')
const logDirFilter = ref('ALL')
const logStatusFilter = ref('ALL')

function normalizePayChannel(method) {
  const m = String(method || 'CASH').toUpperCase()
  if (m === 'CARD_EDC' || m === 'DEBIT') return 'DEBIT'
  if (m === 'MEMBER_BALANCE' || m === 'WALLET') return 'MEMBER_BALANCE'
  if (m === 'QRIS') return 'QRIS'
  return 'CASH'
}

function paymentChannelLabel(method) {
  const key = normalizePayChannel(method)
  const map = {
    CASH: 'Tunai (Cash)',
    QRIS: 'QRIS',
    DEBIT: 'Kartu Debit / EDC',
    MEMBER_BALANCE: 'Saldo Member'
  }
  return map[key] || key
}

const filteredOrders = computed(() => {
  const q = orderSearch.value.toLowerCase()
  if (!q) return orders.value
  return orders.value.filter(o =>
    String(o.order_number || '').toLowerCase().includes(q)
    || String(o.customer_name || o.member_name || '').toLowerCase().includes(q)
    || String(o.cashier_name || '').toLowerCase().includes(q)
    || String(o.items_summary || '').toLowerCase().includes(q)
  )
})

const paymentFilterTabs = [
  { key: 'ALL', label: 'Semua Channel' },
  { key: 'CASH', label: 'Tunai (Cash)' },
  { key: 'QRIS', label: 'QRIS' },
  { key: 'DEBIT', label: 'Kartu Debit / EDC' },
  { key: 'MEMBER_BALANCE', label: 'Saldo Member' }
]

const paymentChannelCards = computed(() => {
  const definitions = [
    { key: 'CASH', label: 'Total Pembayaran Tunai' },
    { key: 'QRIS', label: 'Total Pembayaran QRIS' },
    { key: 'DEBIT', label: 'Total Kartu Debit / EDC' },
    { key: 'MEMBER_BALANCE', label: 'Total Saldo Member' }
  ]
  return definitions.map(def => {
    const matched = orders.value.filter(o => normalizePayChannel(o.payment_method) === def.key)
    return {
      ...def,
      count: matched.length,
      total: matched.reduce((sum, o) => sum + Number(o.total || 0), 0)
    }
  })
})

const filteredPayments = computed(() => {
  const q = paymentSearch.value.toLowerCase()
  return orders.value.filter(o => {
    if (paymentMethodFilter.value !== 'ALL' && normalizePayChannel(o.payment_method) !== paymentMethodFilter.value) {
      return false
    }
    if (!q) return true
    return String(o.order_number || '').toLowerCase().includes(q)
      || String(o.approval_code || o.midtrans_order_id || '').toLowerCase().includes(q)
      || String(o.customer_name || o.member_name || '').toLowerCase().includes(q)
  })
})

function orderLocalDateKey(dt) {
  if (!dt) return ''
  const d = new Date(dt)
  if (Number.isNaN(d.getTime())) return String(dt).slice(0, 10)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const filteredSalesOrders = computed(() => {
  if (!salesDateFilter.value) return orders.value
  return orders.value.filter(o => orderLocalDateKey(o.created_at) === salesDateFilter.value)
})

const salesSummary = computed(() => {
  const list = filteredSalesOrders.value
  const gross = list.reduce((s, o) => s + Number(o.subtotal || 0), 0)
  const discount = list.reduce((s, o) => s + Number(o.discount_amount || 0), 0)
  const net = list.reduce((s, o) => s + Number(o.total || 0), 0)
  const count = list.length
  return {
    gross,
    discount,
    net,
    count,
    avg: count > 0 ? Math.round(net / count) : 0
  }
})

const salesDailyRows = computed(() => {
  const grouped = new Map()
  for (const o of filteredSalesOrders.value) {
    const key = orderLocalDateKey(o.created_at) || 'Tidak Diketahui'
    const entry = grouped.get(key) || {
      dateKey: key,
      dateLabel: key,
      count: 0,
      gross: 0,
      discount: 0,
      net: 0
    }
    entry.count += 1
    entry.gross += Number(o.subtotal || 0)
    entry.discount += Number(o.discount_amount || 0)
    entry.net += Number(o.total || 0)
    grouped.set(key, entry)
  }
  return [...grouped.values()].sort((a, b) => b.dateKey.localeCompare(a.dateKey))
})

async function openOrderDetail(o) {
  selectedOrderModal.value = { ...o }
  detailLoading.value = true
  try {
    const res = await api(`/transactions/${encodeURIComponent(o.order_number || o.invoice_number)}`)
    if (res.success && res.data) {
      selectedOrderModal.value = {
        ...o,
        ...res.data,
        order_number: res.data.order_no || o.order_number
      }
    }
  } catch {
    // Keep summary modal visible even if itemized endpoint fails
  } finally {
    detailLoading.value = false
  }
}

const filteredAccessLogs = computed(() => {
  return accessLogs.value.filter(l => {
    const code = String(l.ticket_code || l.credential_value || '').toLowerCase()
    if (logSearch.value && !code.includes(logSearch.value.toLowerCase())) return false
    const dir = String(l.direction || '').toUpperCase()
    if (logDirFilter.value !== 'ALL' && dir !== logDirFilter.value) return false
    if (logStatusFilter.value === 'ALLOWED' && !l.is_allowed) return false
    if (logStatusFilter.value === 'DENIED' && l.is_allowed) return false
    return true
  })
})

function formatDenyReason(reason, isAllowed) {
  if (isAllowed) return 'Akses valid'
  const map = {
    TICKET_NOT_FOUND: 'Tiket tidak ditemukan',
    OVERTIME: 'Melewati batas durasi bermain (Overtime)',
    REENTRY_LIMIT_EXCEEDED: 'Melebihi batas kuota re-entry',
    ALREADY_INSIDE: 'Pengunjung tercatat masih di dalam area',
    NOT_INSIDE: 'Tiket belum tercatat masuk area',
    EXPIRED: 'Masa berlaku tiket telah habis'
  }
  return map[reason] || reason || 'Akses ditolak'
}
const sysData = reactive({
  outlets: [],
  gates: [],
  settings: [],
  audit_logs: [],
  item_sales: []
})

const filteredClosingHistory = computed(() => {
  const q = closingSearch.value.toLowerCase()
  return (closingShifts.value || []).filter(sh => {
    if (closingStatusFilter.value !== 'ALL' && String(sh.status || '').toLowerCase() !== closingStatusFilter.value) {
      return false
    }
    if (!q) return true
    return [sh.id, sh.cashier_name, sh.outlet_name, sh.notes]
      .some(v => String(v || '').toLowerCase().includes(q))
  })
})

const closingHistorySummary = computed(() => {
  const list = filteredClosingHistory.value
  let closedShifts = 0
  let openShifts = 0
  let totalTransactions = 0
  let totalRevenue = 0
  let totalVariance = 0
  for (const sh of list) {
    if (sh.status === 'closed') {
      closedShifts += 1
      totalVariance += Number(sh.cash_variance || 0)
    } else {
      openShifts += 1
    }
    totalTransactions += Number(sh.total_transactions || 0)
    totalRevenue += Number(sh.total_revenue || 0)
  }
  return {
    totalShifts: list.length,
    closedShifts,
    openShifts,
    totalTransactions,
    totalRevenue,
    totalVariance
  }
})

const activeOutletsCount = computed(() => {
  return (sysData.outlets || []).filter(o => o.is_active !== 0 && o.is_active !== false).length
})

const operationalSettings = computed(() => {
  const hiddenKeys = new Set(['backup_config', 'payment_qris_mode', 'enable_time_simulator'])
  return (sysData.settings || []).filter(s => {
    const k = String(s.key_name || '')
    return !k.startsWith('photo:') && !hiddenKeys.has(k)
  })
})

const runtimeConfigForm = reactive({
  payment_qris_mode: 'static',
  enable_time_simulator: true
})

const showGateModal = ref(false)
const showGateDocsModal = ref(false)
const generatedGateKey = ref('')
const gateDocsContext = ref(null)
const gateForm = reactive({
  id: null,
  code: '',
  name: '',
  direction: 'IN',
  is_active: true
})

const apiOrigin = computed(() => {
  const raw = import.meta.env.VITE_POS_API_URL || 'http://localhost:8080/api/v1'
  return String(raw).replace(/\/api\/v1\/?$/, '')
})

const gateSamplePayload = computed(() => {
  const code = gateDocsContext.value?.code || 'GATE-IN-01'
  const dir = String(gateDocsContext.value?.direction || 'IN').toUpperCase()
  return JSON.stringify({
    gate_id: code,
    direction: dir,
    credential_type: 'QR',
    credential_value: 'TCK-XXXX-XXXXXXXX'
  }, null, 2)
})

function openGateModal(gate = null) {
  if (gate) {
    gateForm.id = gate.id
    gateForm.code = gate.code || ''
    gateForm.name = gate.name || ''
    gateForm.direction = String(gate.direction || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN'
    gateForm.is_active = gate.is_active !== 0 && gate.is_active !== false
  } else {
    gateForm.id = null
    gateForm.code = ''
    gateForm.name = ''
    gateForm.direction = 'IN'
    gateForm.is_active = true
  }
  showGateModal.value = true
}

function openGateDocsModal(gate = null, plainKey = '') {
  gateDocsContext.value = gate
  generatedGateKey.value = plainKey || ''
  showGateDocsModal.value = true
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(String(text || ''))
    feedback.value = { type: 'success', text: 'Teks berhasil disalin ke clipboard.' }
  } catch {
    feedback.value = { type: 'danger', text: 'Gagal menyalin otomatis. Silakan salin manual dari kotak teks.' }
  }
}

async function saveGate() {
  if (!gateForm.code || !gateForm.name) {
    feedback.value = { type: 'danger', text: 'Kode dan nama perangkat gate wajib diisi.' }
    return
  }
  saving.value = true
  try {
    const payload = {
      code: gateForm.code,
      name: gateForm.name,
      direction: gateForm.direction,
      is_active: gateForm.is_active
    }
    const isEdit = Boolean(gateForm.id)
    const res = await api(isEdit ? `/admin/gates/${gateForm.id}` : '/admin/gates', {
      method: isEdit ? 'PUT' : 'POST',
      body: payload
    })
    showGateModal.value = false
    feedback.value = { type: 'success', text: res.message || 'Perangkat gate berhasil disimpan.' }
    await loadAll()
    if (!isEdit && res.data?.api_key) {
      openGateDocsModal(res.data, res.data.api_key)
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function regenerateGateKey(gate) {
  saving.value = true
  try {
    const res = await api(`/admin/gates/${gate.id}/regenerate-key`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || 'API Key berhasil dibuat ulang.' }
    await loadAll()
    if (res.data?.api_key) {
      openGateDocsModal(gate, res.data.api_key)
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function softDeleteGate(gate) {
  if (!window.confirm(`Arsipkan perangkat gate "${gate.name}" (${gate.code})?`)) return
  saving.value = true
  try {
    const res = await api(`/admin/gates/${gate.id}`, { method: 'DELETE' })
    feedback.value = { type: 'success', text: res.message || `Gate ${gate.name} berhasil diarsipkan.` }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function restoreGate(gate) {
  saving.value = true
  try {
    const res = await api(`/admin/gates/${gate.id}/restore`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || `Gate ${gate.name} berhasil dipulihkan.` }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

const backupRunning = ref(false)
const backupState = reactive({
  logs: [],
  smtp_configured: false
})
const backupForm = reactive({
  target_dir: '',
  auto_enabled: false,
  schedule_time: '23:00',
  keep_files: 30,
  send_email: false
})

const backupSuccessCount = computed(() => (backupState.logs || []).filter(l => l.status === 'success').length)
const latestBackupSuccess = computed(() => (backupState.logs || []).find(l => l.status === 'success') || null)

function fmtBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

async function testBackupDir() {
  saving.value = true
  try {
    const res = await api('/admin/backups/test-path', {
      method: 'POST',
      body: { target_dir: backupForm.target_dir }
    })
    feedback.value = { type: 'success', text: res.message }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function saveBackupCfg() {
  saving.value = true
  try {
    const res = await api('/admin/backups/config', {
      method: 'PUT',
      body: { ...backupForm }
    })
    if (res.data) {
      Object.assign(backupForm, res.data)
    }
    feedback.value = { type: 'success', text: res.message || 'Konfigurasi backup berhasil disimpan.' }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function triggerBackupNow() {
  backupRunning.value = true
  try {
    await api('/admin/backups/config', { method: 'PUT', body: { ...backupForm } }).catch(() => {})
    const res = await api('/admin/backups/run', {
      method: 'POST',
      body: { send_email: backupForm.send_email }
    })
    feedback.value = { type: 'success', text: res.message || 'Backup database selesai!' }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
    await loadAll()
  } finally {
    backupRunning.value = false
  }
}

async function downloadBackupFile(log) {
  try {
    const baseUrl = import.meta.env.VITE_POS_API_URL || 'http://localhost:8080/api/v1'
    const token = getToken()
    const res = await fetch(`${baseUrl}/admin/backups/${log.id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
    if (!res.ok) {
      throw new Error('Gagal mengunduh file backup dari server.')
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.setAttribute('download', log.filename || `playtopia-backup-${log.id}.sql.gz`)
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  }
}

const SETTING_META = {
  overtime_tolerance_minutes: {
    label: 'Toleransi Keterlambatan Bermain (Menit)',
    desc: 'Batas waktu kelonggaran setelah durasi tiket habis sebelum sistem gate menagihkan denda overtime.'
  },
  grace_period_minutes: {
    label: 'Toleransi Keterlambatan / Grace Period (Menit)',
    desc: 'Batas toleransi waktu keterlambatan keluar area sebelum dikenakan denda overtime.'
  },
  overtime_grace_minutes: {
    label: 'Grace Period Overtime Gate (Menit)',
    desc: 'Durasi toleransi tambahan pada pembacaan gate keluar sebelum penalti dihitung.'
  },
  max_reentry: {
    label: 'Batas Maksimal Keluar-Masuk (Re-Entry)',
    desc: 'Jumlah maksimal pengunjung diperbolehkan keluar sementara lalu masuk kembali menggunakan tiket yang sama.'
  },
  max_reentry_count: {
    label: 'Batas Maksimal Keluar-Masuk (Re-Entry)',
    desc: 'Jumlah maksimal pengunjung boleh keluar sementara lalu masuk kembali dengan tiket yang sama.'
  },
  overtime_rate_per_30_mins: {
    label: 'Tarif Denda Overtime per 30 Menit (Rp)',
    desc: 'Nominal biaya overtime yang ditagihkan per blok 30 menit keterlambatan.'
  },
  auto_close_shift_hour: {
    label: 'Jam Pengingat Tutup Shift Otomatis',
    desc: 'Jam operasional berakhir yang memicu pengingat closing shift dan laporan harian.'
  },
  member_discount_percent: {
    label: 'Persentase Diskon Member Default (%)',
    desc: 'Potongan harga standar yang diterapkan saat member terdaftar melakukan transaksi.'
  },
  receipt_footer_text: {
    label: 'Catatan Footer Struk Kasir',
    desc: 'Teks ucapan atau informasi kontak cabang yang dicetak di bagian bawah struk.'
  }
}

function formatSettingMeta(key) {
  const k = String(key || '')
  if (SETTING_META[k]) return SETTING_META[k]
  const label = k
    .replace(/[_.-]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
  return {
    label,
    desc: 'Parameter konfigurasi operasional tersimpan pada sistem.'
  }
}

// Poin 8: State Laporan Penjualan Masing-Masing Item Menu Per Hari
const todayDateStr = new Date().toISOString().slice(0, 10)
const itemSalesDate = ref(todayDateStr)
const itemSalesMode = ref('daily') // 'daily' | 'all'
const itemSalesCategory = ref('ALL') // 'ALL' | 'PLAYGROUND' | 'CAFE'
const itemSalesSearch = ref('')
const hideZeroItemSales = ref(false)

const filteredItemSales = computed(() => {
  return (sysData.item_sales || []).filter(it => {
    const grp = it.category_group || (String(it.unit_name || '').toLowerCase().includes('cafe') ? 'CAFE' : 'PLAYGROUND')
    if (itemSalesCategory.value !== 'ALL' && grp !== itemSalesCategory.value) return false
    if (hideZeroItemSales.value && (Number(it.total_qty) || 0) <= 0) return false
    if (itemSalesSearch.value) {
      const q = itemSalesSearch.value.toLowerCase()
      const matchName = String(it.name || '').toLowerCase().includes(q)
      const matchSku = String(it.sku || '').toLowerCase().includes(q)
      if (!matchName && !matchSku) return false
    }
    return true
  })
})

const ordersDt = useDataTable(filteredOrders, {
  defaultSortKey: 'created_at',
  defaultSortDir: 'desc',
  searchFields: ['order_number', 'customer_name', 'member_name', 'cashier_name', 'items_summary', 'voucher_code']
})

const paymentsDt = useDataTable(filteredPayments, {
  defaultSortKey: 'created_at',
  defaultSortDir: 'desc',
  searchFields: ['order_number', 'approval_code', 'midtrans_order_id', 'customer_name', 'member_name', 'cashier_name', 'payment_method']
})

const salesDt = useDataTable(salesDailyRows, {
  defaultSortKey: 'dateKey',
  defaultSortDir: 'desc',
  searchFields: ['dateKey', 'dateLabel']
})

const itemsDt = useDataTable(filteredItemSales, {
  defaultSortKey: 'total_revenue',
  defaultSortDir: 'desc',
  searchFields: ['sku', 'name', 'unit_name']
})

const logsDt = useDataTable(filteredAccessLogs, {
  defaultSortKey: 'scanned_at',
  defaultSortDir: 'desc',
  searchFields: ['ticket_code', 'credential_value', 'direction', 'deny_reason']
})

const bookingsDt = useDataTable(bookings, {
  defaultSortKey: 'booking_date',
  defaultSortDir: 'desc',
  searchFields: ['booking_code', 'customer_name', 'customer_phone', 'status']
})

const waiversDt = useDataTable(waiversList, {
  defaultSortKey: 'updated_at',
  defaultSortDir: 'desc',
  searchFields: ['registration_code', 'parent_name', 'phone']
})

const closingDt = useDataTable(filteredClosingHistory, {
  defaultSortKey: 'opened_at',
  defaultSortDir: 'desc',
  searchFields: ['id', 'cashier_name', 'outlet_name', 'notes', 'status']
})

const outletsDt = useDataTable(computed(() => sysData.outlets || []), {
  defaultSortKey: 'code',
  defaultSortDir: 'asc',
  searchFields: ['code', 'name', 'address', 'city', 'phone']
})

const backupsDt = useDataTable(computed(() => backupState.logs || []), {
  defaultSortKey: 'started_at',
  defaultSortDir: 'desc',
  searchFields: ['filename', 'location', 'status']
})

const auditDt = useDataTable(computed(() => sysData.audit_logs || []), {
  defaultSortKey: 'created_at',
  defaultSortDir: 'desc',
  searchFields: ['user_name', 'action', 'entity_type', 'ip_address']
})

const itemSalesSummary = computed(() => {
  const list = sysData.item_sales || []
  let total_qty = 0
  let total_revenue = 0
  let playground_qty = 0
  let playground_revenue = 0
  let cafe_qty = 0
  let cafe_revenue = 0
  let sold_products_count = 0

  for (const it of list) {
    const qty = Number(it.total_qty) || 0
    const rev = Number(it.total_revenue) || 0
    const grp = it.category_group || (String(it.unit_name || '').toLowerCase().includes('cafe') ? 'CAFE' : 'PLAYGROUND')
    total_qty += qty
    total_revenue += rev
    if (qty > 0) sold_products_count += 1
    if (grp === 'CAFE') {
      cafe_qty += qty
      cafe_revenue += rev
    } else {
      playground_qty += qty
      playground_revenue += rev
    }
  }

  return {
    total_qty,
    total_revenue,
    playground_qty,
    playground_revenue,
    cafe_qty,
    cafe_revenue,
    sold_products_count
  }
})

async function loadItemSales() {
  try {
    const dateParam = itemSalesMode.value === 'all' ? 'all' : (itemSalesDate.value || todayDateStr)
    const res = await api(`/admin/item-sales?date=${encodeURIComponent(dateParam)}`)
    if (res.success && res.data?.items) {
      sysData.item_sales = res.data.items
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  }
}

function selectDailyItemSalesDate() {
  itemSalesMode.value = 'daily'
  loadItemSales()
}

function setItemSalesToday() {
  itemSalesDate.value = todayDateStr
  itemSalesMode.value = 'daily'
  loadItemSales()
}

function setItemSalesAllTime() {
  itemSalesMode.value = 'all'
  loadItemSales()
}

const showBookingModal = ref(false)
const bookingForm = reactive({
  id: null,
  booking_type: 'field_trip',
  customer_name: '',
  customer_phone: '',
  celebrant_name: '',
  booking_date: new Date().toISOString().slice(0, 10),
  start_time: '10:00',
  end_time: '13:00',
  package_product_id: null,
  guest_count: 30,
  total_amount: 1500000,
  deposit_amount: 500000,
  note_text: '',
  status: 'confirmed'
})

function bookingTypeLabel(type) {
  const map = {
    field_trip: 'Sekolah',
    school_trip: 'Sekolah',
    playdate: 'Rombongan',
    group: 'Rombongan',
    birthday: 'Ultah',
    corporate: 'Corporate',
    other: 'Lainnya'
  }
  return map[String(type || '').toLowerCase()] || 'Rombongan'
}

function onBookingPackageChange() {
  const pkg = playgroundPackages.value.find(p => Number(p.id) === Number(bookingForm.package_product_id))
  if (!pkg) return
  const pax = Math.max(1, Number(bookingForm.guest_count) || 1)
  const isMultiPack = Number(pkg.covers_children || 1) > 1
  const packsNeeded = isMultiPack ? Math.ceil(pax / Number(pkg.covers_children || 1)) : pax
  bookingForm.total_amount = Math.round((Number(pkg.price) || 0) * packsNeeded)
}

function checkInBookingToPos(b) {
  router.push({ path: '/app/pos', query: { booking: b.booking_code } })
}

const showWaiverModal = ref(false)
const waiverEditForm = reactive({
  id: null,
  registration_code: '',
  parent_name: '',
  phone: '',
  children: []
})

function openWaiverChildrenModal(w) {
  waiverEditForm.id = w.id
  waiverEditForm.registration_code = w.registration_code
  waiverEditForm.parent_name = w.parent_name || ''
  waiverEditForm.phone = w.phone || ''
  waiverEditForm.children = Array.isArray(w.children) && w.children.length > 0
    ? w.children.map(c => ({ name: c.name, age: Number(c.age) || 5 }))
    : [{ name: '', age: 5 }]
  showWaiverModal.value = true
}

function addWaiverEditChild() {
  waiverEditForm.children.push({ name: '', age: 5 })
}

async function saveWaiverChildren() {
  const validChildren = waiverEditForm.children.filter(c => String(c.name || '').trim().length > 0)
  if (validChildren.length === 0) {
    feedback.value = { type: 'danger', text: 'Minimal 1 nama anak wajib diisi.' }
    return
  }
  saving.value = true
  try {
    const res = await api(`/waivers/${waiverEditForm.id}`, {
      method: 'PUT',
      body: {
        parent_name: waiverEditForm.parent_name,
        phone: waiverEditForm.phone,
        children: validChildren
      }
    })
    showWaiverModal.value = false
    feedback.value = { type: 'success', text: res.message || 'Data anak pada Waiver berhasil diperbarui.' }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function loadAll() {
  loading.value = true
  try {
    const dateParam = itemSalesMode.value === 'all' ? 'all' : (itemSalesDate.value || todayDateStr)
    const archParam = showArchived.value ? 'include_deleted=1' : ''
    const [txRes, logRes, bookRes, sysRes, wavRes, shiftHistRes, runtimeRes, backupRes, prodRes] = await Promise.all([
      api('/transactions'),
      api('/simulator/logs'),
      api(`/admin/bookings${archParam ? `?${archParam}` : ''}`),
      api(`/admin/system-data?date=${encodeURIComponent(dateParam)}${archParam ? `&${archParam}` : ''}`),
      api('/waivers').catch(() => ({ success: false })),
      api('/shifts/history').catch(() => ({ success: false })),
      api('/admin/runtime-config').catch(() => ({ success: false })),
      api('/admin/backups').catch(() => ({ success: false })),
      api('/products').catch(() => ({ success: false }))
    ])
    if (prodRes.success && Array.isArray(prodRes.data)) {
      playgroundPackages.value = prodRes.data.filter(p => p.category === 'PLAYGROUND' || p.product_type === 'ticket' || p.product_type === 'package')
    }
    if (txRes.success) orders.value = txRes.data || []
    if (logRes.success) accessLogs.value = logRes.data || []
    if (bookRes.success) bookings.value = bookRes.data || []
    if (wavRes.success) waiversList.value = wavRes.data || []
    if (shiftHistRes.success) closingShifts.value = shiftHistRes.data || []
    if (runtimeRes.success && runtimeRes.data) {
      runtimeConfigForm.payment_qris_mode = runtimeRes.data.payment_qris_mode === 'sandbox' ? 'sandbox' : 'static'
      runtimeConfigForm.enable_time_simulator = Boolean(runtimeRes.data.enable_time_simulator)
    }
    if (backupRes.success && backupRes.data) {
      backupState.logs = backupRes.data.logs || []
      backupState.smtp_configured = Boolean(backupRes.data.smtp_configured)
      if (backupRes.data.config) {
        Object.assign(backupForm, backupRes.data.config)
      }
    }
    if (sysRes.success && sysRes.data) {
      sysData.outlets = sysRes.data.outlets || []
      sysData.gates = sysRes.data.gates || []
      sysData.settings = (sysRes.data.settings || []).map(s => ({
        ...s,
        value_jsonStr: typeof s.value_json === 'string' ? s.value_json : JSON.stringify(s.value_json)
      }))
      sysData.audit_logs = sysRes.data.audit_logs || []
      sysData.item_sales = sysRes.data.item_sales || []
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    loading.value = false
  }
}

function openBookingModal(b = null) {
  if (b) {
    bookingForm.id = b.id
    bookingForm.booking_type = b.booking_type || 'group'
    bookingForm.customer_name = b.customer_name || ''
    bookingForm.customer_phone = b.customer_phone || ''
    bookingForm.celebrant_name = b.celebrant_name || ''
    bookingForm.booking_date = b.booking_date ? String(b.booking_date).slice(0, 10) : new Date().toISOString().slice(0, 10)
    bookingForm.start_time = String(b.start_time || '10:00:00').slice(0, 5)
    bookingForm.end_time = String(b.end_time || '13:00:00').slice(0, 5)
    bookingForm.package_product_id = b.package_product_id ? Number(b.package_product_id) : null
    bookingForm.guest_count = Number(b.guest_count || 15)
    bookingForm.total_amount = Number(b.total_amount ?? b.total ?? 0)
    bookingForm.deposit_amount = Number(b.deposit_amount || 0)
    bookingForm.note_text = b.note_text || ''
    bookingForm.status = String(b.status || 'confirmed').toLowerCase()
  } else {
    const firstPkg = playgroundPackages.value[0] || null
    bookingForm.id = null
    bookingForm.booking_type = 'field_trip'
    bookingForm.customer_name = ''
    bookingForm.customer_phone = ''
    bookingForm.celebrant_name = ''
    bookingForm.booking_date = new Date().toISOString().slice(0, 10)
    bookingForm.start_time = '10:00'
    bookingForm.end_time = '13:00'
    bookingForm.package_product_id = firstPkg ? Number(firstPkg.id) : null
    bookingForm.guest_count = 30
    bookingForm.deposit_amount = 500000
    bookingForm.note_text = ''
    bookingForm.status = 'confirmed'
    if (firstPkg) {
      onBookingPackageChange()
    } else {
      bookingForm.total_amount = 1500000
    }
  }
  showBookingModal.value = true
}

async function saveBooking() {
  saving.value = true
  try {
    const isEdit = Boolean(bookingForm.id)
    const res = await api(isEdit ? `/admin/bookings/${bookingForm.id}` : '/admin/bookings', {
      method: isEdit ? 'PUT' : 'POST',
      body: { ...bookingForm }
    })
    showBookingModal.value = false
    feedback.value = {
      type: 'success',
      text: res.message || `Jadwal booking untuk ${bookingForm.customer_name} berhasil disimpan.`
    }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function softDeleteBooking(b) {
  if (!window.confirm(`Arsipkan booking "${b.booking_code}" (${b.customer_name})?`)) return
  saving.value = true
  try {
    const res = await api(`/admin/bookings/${b.id}`, { method: 'DELETE' })
    feedback.value = { type: 'success', text: res.message || 'Jadwal booking berhasil diarsipkan.' }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function restoreBooking(b) {
  saving.value = true
  try {
    const res = await api(`/admin/bookings/${b.id}/restore`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || 'Jadwal booking berhasil dipulihkan.' }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

const showOutletModal = ref(false)
const outletForm = reactive({
  id: null,
  code: '',
  name: '',
  address: '',
  city: '',
  phone: '',
  timezone: 'Asia/Jakarta',
  is_active: true
})

function openOutletModal(outlet = null) {
  if (outlet) {
    outletForm.id = outlet.id
    outletForm.code = outlet.code || ''
    outletForm.name = outlet.name || ''
    outletForm.address = outlet.address || ''
    outletForm.city = outlet.city || ''
    outletForm.phone = outlet.phone || ''
    outletForm.timezone = outlet.timezone || 'Asia/Jakarta'
    outletForm.is_active = outlet.is_active !== 0 && outlet.is_active !== false
  } else {
    outletForm.id = null
    outletForm.code = ''
    outletForm.name = ''
    outletForm.address = ''
    outletForm.city = ''
    outletForm.phone = ''
    outletForm.timezone = 'Asia/Jakarta'
    outletForm.is_active = true
  }
  showOutletModal.value = true
}

async function saveOutlet() {
  if (!outletForm.code || !outletForm.name) {
    feedback.value = { type: 'danger', text: 'Kode dan nama cabang outlet wajib diisi.' }
    return
  }
  saving.value = true
  try {
    const payload = {
      code: outletForm.code,
      name: outletForm.name,
      address: outletForm.address,
      city: outletForm.city,
      phone: outletForm.phone,
      timezone: outletForm.timezone,
      is_active: outletForm.is_active
    }
    const url = outletForm.id ? `/admin/outlets/${outletForm.id}` : '/admin/outlets'
    const method = outletForm.id ? 'PUT' : 'POST'
    const res = await api(url, { method, body: payload })
    showOutletModal.value = false
    feedback.value = { type: 'success', text: res.message || 'Data cabang outlet berhasil disimpan.' }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function softDeleteOutlet(o) {
  if (!window.confirm(`Arsipkan cabang outlet "${o.name}" (${o.code})?`)) return
  saving.value = true
  try {
    const res = await api(`/admin/outlets/${o.id}`, { method: 'DELETE' })
    feedback.value = { type: 'success', text: res.message || `Outlet ${o.name} berhasil diarsipkan.` }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function restoreOutlet(o) {
  saving.value = true
  try {
    const res = await api(`/admin/outlets/${o.id}/restore`, { method: 'POST' })
    feedback.value = { type: 'success', text: res.message || `Outlet ${o.name} berhasil dipulihkan.` }
    await loadAll()
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

async function saveSettings() {
  saving.value = true
  try {
    for (const s of operationalSettings.value) {
      await api('/admin/settings', {
        method: 'PUT',
        body: { key_name: s.key_name, value_json: s.value_jsonStr }
      })
    }
    await api('/admin/settings', {
      method: 'PUT',
      body: { key_name: 'payment_qris_mode', value_json: runtimeConfigForm.payment_qris_mode }
    })
    await api('/admin/settings', {
      method: 'PUT',
      body: { key_name: 'enable_time_simulator', value_json: String(Boolean(runtimeConfigForm.enable_time_simulator)) }
    })
    feedback.value = { type: 'success', text: 'Parameter operasional & mode produksi berhasil diperbarui.' }
  } catch (err) {
    feedback.value = { type: 'danger', text: err.message }
  } finally {
    saving.value = false
  }
}

const canExport = computed(() => {
  return ['orders', 'payments', 'sales', 'closing_history', 'items', 'access_logs', 'visitors_report', 'bookings', 'registrations', 'audit'].includes(section.value)
})

function downloadCsv(filename, headers, rows) {
  const escapeCell = (val) => {
    if (val === null || val === undefined) return '""'
    const str = String(val).replace(/"/g, '""')
    return `"${str}"`
  }
  const csvContent = '\uFEFF' + [
    headers.map(escapeCell).join(','),
    ...rows.map(r => r.map(escapeCell).join(','))
  ].join('\r\n')

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.setAttribute('download', `${filename}-${new Date().toISOString().slice(0, 10)}.csv`)
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function handleExport() {
  try {
    if (section.value === 'orders') {
      if (filteredOrders.value.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada data transaksi untuk diekspor.' }
        return
      }
      const headers = ['No. Invoice', 'Waktu Transaksi', 'Kasir', 'Pelanggan', 'Rincian Item', 'Subtotal (Rp)', 'Diskon (Rp)', 'Total Tagihan (Rp)', 'Status']
      const rows = filteredOrders.value.map(o => [
        o.order_number,
        fmtDateTime(o.created_at),
        o.cashier_name || 'Kasir',
        o.customer_name || o.member_name || 'Pengunjung Umum',
        o.items_summary || '-',
        o.subtotal || 0,
        o.discount_amount || 0,
        o.total || 0,
        'Lunas'
      ])
      downloadCsv('Playtopia-Daftar-Transaksi', headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} invoice ke file CSV!` }
    } else if (section.value === 'payments') {
      if (filteredPayments.value.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada data pembayaran untuk diekspor.' }
        return
      }
      const headers = ['Channel Bayar', 'No. Invoice', 'Referensi / Approval', 'Waktu Masuk', 'Pembayar', 'Kasir', 'Nominal Masuk (Rp)', 'Status']
      const rows = filteredPayments.value.map(p => [
        paymentChannelLabel(p.payment_method),
        p.order_number,
        p.approval_code || p.midtrans_order_id || '-',
        fmtDateTime(p.paid_at || p.created_at),
        p.customer_name || p.member_name || 'Pengunjung Umum',
        p.cashier_name || 'Kasir',
        p.total || 0,
        'Settled'
      ])
      downloadCsv('Playtopia-Rekap-Pembayaran', headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} mutasi pembayaran ke file CSV!` }
    } else if (section.value === 'sales') {
      if (salesDailyRows.value.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada rekap penjualan untuk diekspor.' }
        return
      }
      const headers = ['Tanggal', 'Jumlah Order', 'Penjualan Kotor (Rp)', 'Total Diskon (Rp)', 'Omset Bersih (Rp)']
      const rows = salesDailyRows.value.map(r => [
        r.dateLabel,
        r.count,
        r.gross,
        r.discount,
        r.net
      ])
      downloadCsv('Playtopia-Laporan-Penjualan', headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} hari rekap omset ke file CSV!` }
    } else if (section.value === 'items') {
      if (filteredItemSales.value.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada data penjualan item untuk diekspor.' }
        return
      }
      const periodLabel = itemSalesMode.value === 'all' ? 'Semua-Waktu' : itemSalesDate.value
      const headers = ['Periode / Tanggal', 'SKU Produk', 'Nama Item Menu / Paket', 'Kategori Unit', 'Harga Satuan (Rp)', 'Jumlah Transaksi', 'Qty Terjual', 'Total Pendapatan (Rp)']
      const rows = filteredItemSales.value.map(it => [
        periodLabel,
        it.sku,
        it.name,
        it.unit_name,
        it.base_price || 0,
        it.total_orders || 0,
        it.total_qty || 0,
        it.total_revenue || 0
      ])
      downloadCsv(`Playtopia-Penjualan-Item-${periodLabel}`, headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} data item menu (${periodLabel}) ke file CSV!` }
    } else if (['access_logs', 'visitors_report'].includes(section.value)) {
      if (filteredAccessLogs.value.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada log aktivitas scan gate untuk diekspor.' }
        return
      }
      const headers = ['Waktu Scan', 'Jalur Gate', 'Kode Tiket / Kredensial', 'Status Akses', 'Keterangan Validasi']
      const rows = filteredAccessLogs.value.map(l => [
        fmtDateTime(l.scanned_at),
        String(l.direction).toUpperCase() === 'IN' ? 'MASUK (IN)' : 'KELUAR (OUT)',
        l.ticket_code || l.credential_value,
        l.is_allowed ? 'Diizinkan' : 'Ditolak',
        formatDenyReason(l.deny_reason, l.is_allowed)
      ])
      downloadCsv('Playtopia-Riwayat-Scan-Gate', headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} data riwayat scan ke file CSV!` }
    } else if (['bookings', 'registrations'].includes(section.value)) {
      if (bookings.value.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada data jadwal booking untuk diekspor.' }
        return
      }
      const headers = ['Kode Booking', 'Nama Pemesan', 'No. Telepon', 'Tanggal Kunjungan', 'Jam Mulai', 'Jam Selesai', 'Jumlah Peserta', 'Total Biaya (Rp)', 'Status']
      const rows = bookings.value.map(b => [
        b.booking_code,
        b.customer_name,
        b.customer_phone,
        b.booking_date,
        b.start_time || '10:00',
        b.end_time || '13:00',
        b.guest_count || 0,
        b.total || 0,
        (b.status || 'CONFIRMED').toUpperCase()
      ])
      downloadCsv('Playtopia-Jadwal-Booking', headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} data booking ke file CSV!` }
    } else if (section.value === 'audit') {
      if (sysData.audit_logs.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada data log audit untuk diekspor.' }
        return
      }
      const headers = ['Waktu Aktivitas', 'Pengguna', 'Aksi', 'Tipe Entitas', 'ID Entitas', 'Alamat IP']
      const rows = sysData.audit_logs.map(a => [
        fmtDateTime(a.created_at),
        a.user_name || 'Sistem',
        a.action,
        a.entity_type,
        a.entity_id,
        a.ip_address || '127.0.0.1'
      ])
      downloadCsv('Playtopia-Log-Audit-Sistem', headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} catatan audit ke file CSV!` }
    } else if (section.value === 'closing_history') {
      if (filteredClosingHistory.value.length === 0) {
        feedback.value = { type: 'danger', text: 'Tidak ada data histori closing shift untuk diekspor.' }
        return
      }
      const headers = ['ID Shift', 'Outlet', 'Kasir', 'Waktu Buka', 'Waktu Tutup', 'Jumlah Transaksi', 'Total Omset (Rp)', 'Kas Awal (Rp)', 'Kas Sistem (Rp)', 'Kas Fisik (Rp)', 'Selisih Kas (Rp)', 'Status', 'Catatan']
      const rows = filteredClosingHistory.value.map(sh => [
        sh.id,
        sh.outlet_name || 'Main Outlet',
        sh.cashier_name || '-',
        fmtDateTime(sh.opened_at),
        sh.closed_at ? fmtDateTime(sh.closed_at) : 'Belum Closing',
        sh.total_transactions || 0,
        sh.total_revenue || 0,
        sh.opening_cash || 0,
        sh.expected_cash || 0,
        sh.status === 'closed' ? (sh.counted_cash || 0) : 0,
        sh.status === 'closed' ? (sh.cash_variance || 0) : 0,
        sh.status === 'closed' ? 'Closed' : 'Aktif',
        sh.notes || '-'
      ])
      downloadCsv('Playtopia-Rekap-Closing-Shift', headers, rows)
      feedback.value = { type: 'success', text: `Berhasil mengekspor ${rows.length} histori closing shift ke file CSV!` }
    }
  } catch (err) {
    feedback.value = { type: 'danger', text: 'Gagal mengekspor data: ' + err.message }
  }
}

const emailTarget = ref('rnurfadil5@gmail.com')
const sendingEmail = ref(false)
const savingSmtp = ref(false)
const emailFeedback = ref(null)
const showAdminEmailText = ref(false)
const showAdminCodeText = ref(false)

function maskEmail(email) {
  if (!isAdmin.value) return 'Email Admin Terdaftar (Disembunyikan)'
  const e = String(email || '').trim()
  if (!e || !e.includes('@')) return '••••••••@gmail.com'
  const [name, domain] = e.split('@')
  const visible = name.slice(0, 2)
  return `${visible}${'•'.repeat(Math.max(4, name.length - 2))}@${domain}`
}

const emailConfig = reactive({
  target_email: 'rnurfadil5@gmail.com',
  schedule_time: '22:00 WIB (Harian Otomatis)',
  on_shift_close: true,
  smtp_configured: false,
  smtp_user: 'rnurfadil5@gmail.com',
  last_sent_at: null
})
const smtpForm = reactive({
  smtp_user: 'rnurfadil5@gmail.com',
  smtp_pass: ''
})
const dailyPreview = ref(null)

const dailyGmailComposeUrl = computed(() => {
  const to = encodeURIComponent((emailTarget.value || 'rnurfadil5@gmail.com').trim())
  const dateStr = new Date().toLocaleDateString('id-ID')
  const subject = encodeURIComponent(`[Playtopia POS] Rekap Harian Otomatis - ${dateStr}`)
  const s = dailyPreview.value?.stats || {}
  const body = encodeURIComponent(
`=== LAPORAN REKAP HARIAN PLAYTOPIA POS ===
Tanggal: ${dateStr}
Total Transaksi: ${s.total_transactions || 0} Trx
Total Pengunjung: ${dailyPreview.value?.visitorsCount || 0} Orang
----------------------------------------
Omset Playground: ${rupiah(s.playground_sales || 0)}
Omset Cafe & F&B: ${rupiah(s.cafe_sales || 0)}
TOTAL OMSET: ${rupiah(s.total_revenue || 0)}
----------------------------------------
Tunai: ${rupiah(s.cash_total || 0)}
Non-Tunai: ${rupiah((s.qris_total || 0) + (s.debit_total || 0) + (s.member_balance_total || 0))}`
  )
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${subject}&body=${body}`
})

async function loadEmailConfig() {
  try {
    const [cfgRes, previewRes] = await Promise.all([
      api('/reports/email-config').catch(() => ({})),
      api('/reports/daily-stats').catch(() => ({}))
    ])
    if (cfgRes?.success && cfgRes.data) {
      Object.assign(emailConfig, cfgRes.data)
      if (isAdmin.value && cfgRes.data.target_email) emailTarget.value = cfgRes.data.target_email
      if (isAdmin.value && cfgRes.data.smtp_user) smtpForm.smtp_user = cfgRes.data.smtp_user
      if (isAdmin.value && cfgRes.data.smtp_pass) smtpForm.smtp_pass = cfgRes.data.smtp_pass
    }
    if (previewRes?.success && previewRes.data) {
      dailyPreview.value = previewRes.data
    }
  } catch (err) {
    console.warn('Error loading email config:', err)
  }
}

async function saveSmtpSettings() {
  savingSmtp.value = true
  emailFeedback.value = null
  try {
    const res = await api('/reports/smtp-config', {
      method: 'POST',
      body: {
        smtp_user: smtpForm.smtp_user.trim(),
        smtp_pass: smtpForm.smtp_pass.trim(),
        target_email: emailTarget.value.trim()
      }
    })
    if (res.success) {
      emailConfig.smtp_configured = true
      emailConfig.smtp_user = smtpForm.smtp_user.trim()
      if (res.data?.smtp_pass) {
        smtpForm.smtp_pass = res.data.smtp_pass
      }
      emailFeedback.value = {
        type: 'success',
        text: `✓ ${res.message || 'SMTP Gmail & Kode App Password berhasil disimpan!'}`
      }
    } else {
      emailFeedback.value = {
        type: 'danger',
        text: res.message || 'Gagal menghubungkan SMTP Gmail.'
      }
    }
  } catch (err) {
    emailFeedback.value = {
      type: 'danger',
      text: err.message || 'Gagal menghubungkan SMTP Gmail.'
    }
  } finally {
    savingSmtp.value = false
  }
}

async function sendDailyReportNow() {
  sendingEmail.value = true
  emailFeedback.value = null
  try {
    const res = await api('/reports/send-daily', {
      method: 'POST',
      body: { email: isAdmin.value ? emailTarget.value.trim() : '' }
    })
    if (res.success) {
      const isLive = res.data?.mode === 'live_smtp'
      emailFeedback.value = {
        type: isLive ? 'success' : 'warning',
        text: res.message || 'Laporan rekap harian berhasil diproses.'
      }
      emailConfig.last_sent_at = new Date().toISOString()
    } else {
      emailFeedback.value = {
        type: 'danger',
        text: res.message || 'Gagal mengirim laporan harian.'
      }
    }
  } catch (err) {
    emailFeedback.value = {
      type: 'danger',
      text: err.message || 'Terjadi kesalahan saat memicu pengiriman laporan.'
    }
  } finally {
    sendingEmail.value = false
  }
}

async function sendTestEmailNow() {
  sendingEmail.value = true
  emailFeedback.value = null
  try {
    const res = await api('/reports/test-email', {
      method: 'POST',
      body: { email: isAdmin.value ? emailTarget.value.trim() : '' }
    })
    if (res.success) {
      const isLive = res.data?.mode === 'live_smtp'
      emailFeedback.value = {
        type: isLive ? 'success' : 'warning',
        text: res.message || 'Email uji coba berhasil diproses.'
      }
    } else {
      emailFeedback.value = {
        type: 'danger',
        text: res.message || 'Gagal mengirim email uji coba.'
      }
    }
  } catch (err) {
    emailFeedback.value = {
      type: 'danger',
      text: err.message || 'Gagal mengirim email uji coba.'
    }
  } finally {
    sendingEmail.value = false
  }
}

onMounted(() => {
  loadAll()
  loadEmailConfig()
})
</script>

<style scoped>
.pt-ops-page {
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
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
}

.pt-metric-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px 18px;
  height: 100%;
}

.pt-metric-label {
  font-size: 12px;
  font-weight: 500;
  color: #64748b;
  margin-bottom: 4px;
}

.pt-metric-val {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.pt-metric-sub {
  font-size: 12px;
  color: #64748b;
  margin-top: 4px;
}

.pt-num {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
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

.pt-status-badge.pt-badge-warn {
  background: #fef3c7;
  color: #b45309;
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
