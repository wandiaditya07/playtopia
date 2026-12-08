<template>
  <div class="pos-cashier">
    <!-- Layar Kasir Interaktif (disembunyikan saat mencetak struk) -->
    <div class="pos-cashier-screen d-print-none">
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div class="d-flex align-items-center gap-2">
        <h1 class="pos-page-heading mb-0">
          Kasir POS
        </h1>
        <span
          v-if="!shiftLoading"
          class="pos-shift-pill"
          :class="shift ? 'is-open' : 'is-closed'"
        >
          <span class="pos-shift-dot" />
          {{ shift ? `Shift #${shift.shift.id} Aktif` : 'Shift Belum Dibuka' }}
        </span>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <button
          type="button"
          class="pos-header-btn"
          :class="{ 'is-active': waiverShownOnDisplay }"
          @click="toggleWaiverOnCustomerDisplay"
        >
          {{ waiverShownOnDisplay ? 'Tutup QR Waiver' : 'Tampilkan QR Waiver' }}
        </button>
        <button
          type="button"
          class="pos-header-btn"
          @click="openCustomerDisplay"
        >
          Layar Pelanggan
        </button>
        <router-link
          to="/app/visitors"
          class="pos-header-btn text-decoration-none d-inline-flex align-items-center gap-2"
        >
          <span>Pengunjung Aktif</span>
          <span class="pos-count-pill">{{ activeVisitors }}</span>
        </router-link>
      </div>
    </div>

    <div
      v-if="!shiftLoading && !shift"
      class="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2"
      role="alert"
    >
      <span>Belum ada shift yang dibuka. Transaksi tidak bisa diproses.</span>
      <router-link
        to="/app/closing"
        class="btn btn-warning btn-sm"
      >
        Buka Shift
      </router-link>
    </div>

    <div
      v-if="loadError"
      class="alert alert-danger d-flex flex-wrap justify-content-between align-items-center gap-2"
      role="alert"
    >
      <span>{{ loadError }}</span>
      <button
        type="button"
        class="btn btn-danger btn-sm"
        :disabled="productsLoading"
        @click="loadAll"
      >
        {{ productsLoading ? 'Memuat...' : 'Coba Lagi' }}
      </button>
    </div>

    <div class="row">
      <!-- Katalog produk -->
      <div class="col-xl-8 mb-3">
        <div class="card h-100">
          <div class="card-body">
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <ul class="nav nav-pills mb-0">
                <li
                  v-for="tab in tabs"
                  :key="tab.value"
                  class="nav-item"
                >
                  <button
                    type="button"
                    class="nav-link"
                    :class="{ active: selectedCategory === tab.value }"
                    @click="selectedCategory = tab.value"
                  >
                    {{ tab.label }} ({{ tab.count }})
                  </button>
                </li>
              </ul>
              <div style="min-width: 220px;">
                <input
                  v-model.trim="searchQuery"
                  type="search"
                  class="form-control form-control-sm"
                  placeholder="Cari paket atau menu..."
                >
              </div>
            </div>

            <div
              v-if="productsLoading"
              class="text-center text-muted py-5"
            >
              <span class="spinner-border spinner-border-sm me-2" />Memuat produk...
            </div>
            <div
              v-else-if="filteredProducts.length === 0"
              class="text-center text-muted py-5"
            >
              Tidak ada produk yang cocok.
            </div>

            <div
              v-else
              class="row g-3"
            >
              <div
                v-for="p in filteredProducts"
                :key="p.id"
                class="col-md-6 col-xxl-4"
              >
                <button
                  type="button"
                  class="product-card card h-100 w-100 text-start position-relative"
                  :disabled="!canEditCart"
                  @click="addToCart(p)"
                >
                  <span class="card-body d-flex flex-column justify-content-between p-3 w-100">
                    <span>
                      <span class="d-flex justify-content-between align-items-center mb-2 gap-1">
                        <span
                          class="badge pos-cat-badge"
                          :class="p.category === 'PLAYGROUND' ? 'badge-play-sky' : 'badge-play-pink'"
                        >{{ p.category === 'PLAYGROUND' ? 'Playground' : 'Cafe F&B' }}</span>
                        <span
                          v-if="p.category === 'PLAYGROUND'"
                          class="badge pos-cat-badge"
                          :class="p.is_open_play ? 'badge-play-violet' : 'badge-play-amber'"
                        >{{ p.is_open_play ? 'Sepuasnya' : p.duration_minutes + ' mnt' }}</span>
                      </span>
                      <span class="pos-product-title d-block">{{ p.name }}</span>
                      <span class="pos-product-desc d-block mt-1">{{ p.description }}</span>
                    </span>
                    <span class="mt-3 pt-2 border-top d-block w-100">
                      <span class="pos-product-price d-block mb-2">{{ rupiah(p.price) }}</span>
                      <span
                        v-if="getCartQty(p.id) > 0"
                        class="pos-card-cta is-added w-100"
                      >✓ {{ getCartQty(p.id) }}x di Keranjang</span>
                      <span
                        v-else
                        class="pos-card-cta w-100"
                      >+ Tambah</span>
                    </span>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Keranjang -->
      <div id="pos-cart-panel" class="col-xl-4 mb-3">
        <div class="card">
          <div class="card-header d-flex justify-content-between align-items-center py-3">
            <strong class="d-flex align-items-center gap-2" style="font-size: 15px; font-weight: 700;">
              <span>Keranjang Transaksi</span>
              <span v-if="cart.length" class="badge badge-play-sky rounded-pill">{{ cart.length }} item</span>
            </strong>
            <button
              type="button"
              class="pos-clear-btn"
              :disabled="cart.length === 0 || submitting"
              @click="clearCart"
            >
              Kosongkan
            </button>
          </div>
          <div class="card-body">
            <!-- Mode Rombongan & Check-in Booking (Parent + Kuota 1..N) -->
            <div class="pos-lookup-box mb-2">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <div class="form-check form-switch mb-0">
                  <input
                    id="group-mode-switch"
                    v-model="isGroupMode"
                    class="form-check-input"
                    type="checkbox"
                    :disabled="!!selectedBooking || submitting"
                    @change="onToggleGroupMode"
                  >
                  <label class="pos-lookup-label form-check-label m-0" for="group-mode-switch">
                    Mode Rombongan (1 Parent + Kuota)
                  </label>
                </div>
                <router-link to="/app/bookings" class="pos-lookup-link">
                  Jadwal Booking ↗
                </router-link>
              </div>

              <!-- Tarik Kode Booking (opsional) -->
              <div class="input-group input-group-sm mb-1">
                <input
                  v-model.trim="bookingQuery"
                  type="text"
                  class="form-control"
                  placeholder="Kode Booking BKG-... / Sekolah / HP"
                  :disabled="bookingBusy || !!selectedBooking || submitting"
                  @keyup.enter="lookupBooking()"
                >
                <button
                  v-if="!selectedBooking"
                  type="button"
                  class="btn pos-btn-muted px-3"
                  :disabled="bookingBusy || submitting"
                  @click="lookupBooking()"
                >
                  {{ bookingBusy ? '...' : 'Cek' }}
                </button>
                <button
                  v-else
                  type="button"
                  class="btn btn-outline-danger"
                  :disabled="submitting"
                  @click="clearBooking"
                >
                  Lepas
                </button>
              </div>
              <div v-if="bookingError" class="small text-danger mt-1" style="font-size: 11.5px;">
                {{ bookingError }}
              </div>

              <!-- Dropdown hasil pencarian booking jika > 1 -->
              <div v-if="bookingResults.length > 0 && !selectedBooking" class="mt-2 bg-white rounded border p-1" style="max-height: 140px; overflow-y: auto;">
                <button
                  v-for="b in bookingResults"
                  :key="b.id"
                  type="button"
                  class="btn btn-sm btn-light w-100 text-start mb-1 d-flex justify-content-between align-items-center"
                  style="font-size: 11.5px;"
                  @click="selectBookingRecord(b)"
                >
                  <span>
                    <strong class="font-monospace">{{ b.booking_code }}</strong> — {{ b.customer_name }}
                    <span class="text-muted">({{ b.booking_date }})</span>
                  </span>
                  <span class="badge bg-info-subtle text-info">{{ b.pax_count || b.guest_count }} Pax</span>
                </button>
              </div>

              <!-- Detail Form Rombongan Aktif -->
              <div v-if="isGroupMode" class="mt-2 bg-white rounded border p-2 small">
                <div v-if="selectedBooking" class="alert alert-info py-1 px-2 mb-2 d-flex justify-content-between align-items-center" style="font-size: 11.5px;">
                  <span>Booking <strong>{{ selectedBooking.booking_code }}</strong> · DP {{ rupiah(selectedBooking.deposit_amount || 0) }}</span>
                  <span class="badge bg-primary">{{ selectedBooking.pax_count || selectedBooking.guest_count }} Pax</span>
                </div>

                <div class="row g-2 mb-2">
                  <div class="col-8">
                    <label class="form-label mb-1 fw-semibold" style="font-size: 11px;">Nama Parent / Instansi (Wajib)</label>
                    <input
                      v-model.trim="groupParentName"
                      type="text"
                      maxlength="100"
                      class="form-control form-control-sm"
                      :class="{ 'is-invalid': !groupParentName.trim() }"
                      placeholder="Misal: SDN 1 Depok"
                      :disabled="submitting"
                    >
                  </div>
                  <div class="col-4">
                    <label class="form-label mb-1 fw-semibold" style="font-size: 11px;">Kuota (1–500)</label>
                    <input
                      v-model.number="groupQuota"
                      type="number"
                      min="1"
                      max="500"
                      class="form-control form-control-sm text-center fw-bold"
                      :disabled="submitting"
                      @change="syncPlaygroundQtyWithGroupQuota"
                    >
                  </div>
                </div>

                <div>
                  <label class="form-label mb-1 fw-semibold" style="font-size: 11px;">Format QR / Gelang Gate</label>
                  <div class="btn-group btn-group-sm w-100" role="group">
                    <button
                      type="button"
                      class="btn"
                      :class="groupPassMode === 'MASTER_QR' ? 'btn-primary fw-semibold' : 'btn-outline-secondary'"
                      :disabled="submitting"
                      @click="groupPassMode = 'MASTER_QR'"
                    >
                      1 QR Induk (Kuota 1–{{ groupQuota }})
                    </button>
                    <button
                      type="button"
                      class="btn"
                      :class="groupPassMode === 'INDIVIDUAL_TICKETS' ? 'btn-primary fw-semibold' : 'btn-outline-secondary'"
                      :disabled="submitting"
                      @click="groupPassMode = 'INDIVIDUAL_TICKETS'"
                    >
                      {{ groupQuota }} QR Bernomor (#1..#{{ groupQuota }})
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tarik Data Waiver Online (Poin 15, 16, 17) -->
            <div class="pos-lookup-box mb-2">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <label class="pos-lookup-label m-0" for="waiver-input">
                  Data Waiver Pelanggan
                </label>
                <a href="/waiver" target="_blank" rel="noopener" class="pos-lookup-link">
                  Buka Form ↗
                </a>
              </div>
              <div class="input-group input-group-sm">
                <input
                  id="waiver-input"
                  v-model.trim="waiverQuery"
                  type="text"
                  class="form-control"
                  placeholder="No. HP / Nama Wali"
                  :disabled="waiverBusy || submitting"
                  @keyup.enter="lookupWaiver"
                >
                <button
                  v-if="!selectedWaiver"
                  type="button"
                  class="btn pos-btn-brand px-3"
                  :disabled="!waiverQuery || waiverBusy || submitting"
                  @click="lookupWaiver"
                >
                  {{ waiverBusy ? '...' : 'Tarik' }}
                </button>
                <button
                  v-else
                  type="button"
                  class="btn btn-outline-danger"
                  :disabled="submitting"
                  @click="clearWaiver"
                >
                  Reset
                </button>
              </div>
              <div v-if="waiverError" class="small text-danger mt-1" style="font-size: 11.5px;">
                {{ waiverError }}
              </div>

              <!-- Daftar Hasil Pencarian jika lebih dari 1 -->
              <div v-if="waiverResults.length > 1 && !selectedWaiver" class="mt-2 bg-white rounded border p-1" style="max-height: 130px; overflow-y: auto;">
                <button
                  v-for="w in waiverResults"
                  :key="w.id"
                  type="button"
                  class="btn btn-sm btn-light w-100 text-start mb-1 d-flex justify-content-between align-items-center"
                  style="font-size: 11.5px;"
                  @click="selectWaiverRecord(w)"
                >
                  <span class="d-flex align-items-center gap-2">
                    <img
                      v-if="w.photo_url"
                      :src="w.photo_url"
                      alt="Selfie"
                      class="rounded-circle border flex-shrink-0"
                      style="width: 24px; height: 24px; object-fit: cover;"
                    >
                    <span><strong>{{ w.parent_name }}</strong> ({{ w.phone }})</span>
                  </span>
                  <span class="badge bg-info-subtle text-info">{{ w.children.length }} Anak</span>
                </button>
              </div>

              <!-- Detail Waiver Terpilih + Klik Nama Anak -->
              <div v-if="selectedWaiver" class="mt-2 bg-white rounded border p-2 small">
                <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                  <div class="d-flex align-items-center gap-2">
                    <img
                      v-if="selectedWaiver.photo_url"
                      :src="selectedWaiver.photo_url"
                      alt="Foto Selfie"
                      title="Klik untuk perbesar foto"
                      class="rounded-circle border shadow-sm flex-shrink-0"
                      style="width: 38px; height: 38px; object-fit: cover; cursor: pointer;"
                      @click="previewPhoto = { url: selectedWaiver.photo_url, title: selectedWaiver.parent_name, subtitle: selectedWaiver.phone }"
                    >
                    <div>
                      <strong class="text-dark">{{ selectedWaiver.parent_name }}</strong>
                      <span class="text-muted ms-1">({{ selectedWaiver.phone }})</span>
                    </div>
                  </div>
                  <span class="badge bg-primary-subtle text-primary font-monospace" style="font-size: 10px;">
                    {{ selectedWaiver.registration_code }}
                  </span>
                </div>
                <div class="d-flex justify-content-between align-items-center mb-1">
                  <span class="text-muted" style="font-size: 11px;">Klik nama anak untuk pilih / batal pilih:</span>
                  <router-link
                    :to="selectedWaiver.member_data ? '/app/members' : '/app/registrations'"
                    class="text-decoration-none fw-semibold"
                    style="font-size: 10.5px;"
                  >
                    Kelola Anak ↗
                  </router-link>
                </div>
                <div v-if="selectedWaiver.children && selectedWaiver.children.length > 0" class="d-flex flex-wrap gap-1">
                  <button
                    v-for="(ch, cIdx) in selectedWaiver.children"
                    :key="cIdx"
                    type="button"
                    class="btn btn-xs py-0 px-2 fw-semibold"
                    :class="isChildAssignedInCart(ch.name) ? 'btn-success text-white' : 'btn-outline-primary'"
                    style="font-size: 11.5px; border-radius: 99px;"
                    @click="toggleWaiverChildInCart(ch.name)"
                  >
                    {{ isChildAssignedInCart(ch.name) ? '✓ ' : '+ ' }}{{ ch.name }} ({{ ch.age }} thn)
                  </button>
                </div>
                <div v-else class="text-muted fst-italic" style="font-size: 11.5px;">
                  Belum ada data anak terdaftar. Silakan tambahkan melalui menu
                  <router-link to="/app/members" class="fw-semibold text-decoration-none">Direktori Member ↗</router-link>
                </div>
              </div>
            </div>

            <!-- Member (Poin 4: Kartu Member Sistem Swipe, Diskon 20% Tiket & 10% Cafe, Expired 3 Bulan) -->
            <div class="pos-lookup-box mb-2">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <label class="pos-lookup-label m-0" for="member-input">
                  Member (Swipe / No. HP)
                </label>
                <router-link to="/app/members" class="pos-lookup-link">
                  Data Member ↗
                </router-link>
              </div>
              <div class="input-group input-group-sm">
                <input
                  id="member-input"
                  v-model.trim="memberQuery"
                  type="text"
                  class="form-control"
                  placeholder="Swipe kartu / No. HP / Nama"
                  :disabled="lookupBusy || !!member || submitting"
                  @keyup.enter="lookupMember"
                >
                <button
                  v-if="!member"
                  type="button"
                  class="btn pos-btn-muted px-3"
                  :disabled="!memberQuery || lookupBusy || submitting"
                  @click="lookupMember"
                >
                  {{ lookupBusy ? '...' : 'Cari' }}
                </button>
                <button
                  v-else
                  type="button"
                  class="btn btn-outline-danger"
                  :disabled="submitting"
                  @click="clearMember"
                >
                  Lepas
                </button>
              </div>
            </div>
            <div
              v-if="lookupError"
              class="small text-danger mb-2"
            >
              {{ lookupError }}
            </div>
            <div
              v-if="member"
              class="alert alert-success py-2 small mb-3"
            >
              <div class="d-flex justify-content-between align-items-center gap-2">
                <div class="d-flex align-items-center gap-2">
                  <img
                    v-if="member.photo_url"
                    :src="member.photo_url"
                    alt="Foto Member"
                    title="Klik untuk perbesar foto"
                    class="rounded-circle border shadow-sm flex-shrink-0"
                    style="width: 34px; height: 34px; object-fit: cover; cursor: pointer;"
                    @click="previewPhoto = { url: member.photo_url, title: member.name, subtitle: member.member_code || member.phone }"
                  >
                  <strong>{{ member.name }}</strong>
                </div>
                <span class="badge bg-white text-success font-monospace" style="font-size: 10.5px;">
                  {{ member.member_code || 'MEMBER SWIPE' }}
                </span>
              </div>
              <div>
                Saldo <strong>{{ rupiah(member.balance) }}</strong> &middot; Diskon <strong>Tiket 20%</strong> &amp; <strong>Cafe 10%</strong>
              </div>
              <div v-if="member.expires_on" class="text-dark mt-1" style="font-size: 11px;">
                💳 Sistem Swipe &middot; Berlaku (3 Bln) s/d: <strong>{{ fmtShortDate(member.expires_on) }}</strong>
              </div>
            </div>

            <!-- Voucher Potongan Diskon (Poin 3 - Terpisah dari Member) -->
            <div class="pos-lookup-box mb-3">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <label class="pos-lookup-label m-0" for="voucher-input">
                  Voucher Potongan Diskon
                </label>
                <router-link to="/app/vouchers" class="pos-lookup-link">
                  Kelola Voucher ↗
                </router-link>
              </div>
              <div class="input-group input-group-sm">
                <input
                  id="voucher-input"
                  v-model.trim="voucherQuery"
                  type="text"
                  class="form-control font-monospace text-uppercase"
                  placeholder="Kode voucher..."
                  :disabled="voucherBusy || !!appliedVoucher || submitting"
                  @keyup.enter="lookupVoucher"
                >
                <button
                  v-if="!appliedVoucher"
                  type="button"
                  class="btn pos-btn-muted px-3"
                  :disabled="!voucherQuery || voucherBusy || submitting"
                  @click="lookupVoucher"
                >
                  {{ voucherBusy ? '...' : 'Pakai' }}
                </button>
                <button
                  v-else
                  type="button"
                  class="btn btn-outline-danger"
                  :disabled="submitting"
                  @click="clearVoucher"
                >
                  Lepas
                </button>
              </div>

              <div v-if="voucherError" class="small text-danger mt-1" style="font-size: 11.5px;">
                {{ voucherError }}
              </div>

              <!-- Pilihan Cepat Voucher Aktif -->
              <div v-if="!appliedVoucher && availableVouchers.length > 0" class="mt-2">
                <div class="text-muted mb-1" style="font-size: 10.5px;">Pilih cepat voucher aktif:</div>
                <div class="d-flex flex-wrap gap-1">
                  <button
                    v-for="v in availableVouchers.slice(0, 4)"
                    :key="v.id"
                    type="button"
                    class="btn btn-xs btn-outline-dark font-monospace pos-quick-voucher-btn"
                    :disabled="submitting"
                    @click="selectVoucherObj(v)"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
                      <line x1="7" y1="7" x2="7.01" y2="7" />
                    </svg>
                    <span>{{ v.code }} ({{ (v.discount_type === 'percent' || v.discount_type === 'percentage') ? `${v.discount_value}%` : rupiah(v.discount_value) }})</span>
                  </button>
                </div>
              </div>

              <!-- Info Voucher Terpasang -->
              <div v-if="appliedVoucher" class="mt-2 bg-white rounded border p-2 small">
                <div class="d-flex justify-content-between align-items-center">
                  <div>
                    <strong class="font-monospace text-dark">{{ appliedVoucher.code }}</strong>
                    <span class="text-muted ms-1">&middot; {{ appliedVoucher.name }}</span>
                  </div>
                  <span class="badge bg-warning text-dark">
                    {{ (appliedVoucher.discount_type === 'percent' || appliedVoucher.discount_type === 'percentage') ? `Diskon ${appliedVoucher.discount_value}%` : `Potongan ${rupiah(appliedVoucher.discount_value)}` }}
                  </span>
                </div>
                <div
                  v-if="Number(appliedVoucher.min_purchase) > 0 && cartSubtotal < Number(appliedVoucher.min_purchase)"
                  class="text-danger fw-semibold mt-1"
                  style="font-size: 11px;"
                >
                  ⚠️ Min. belanja {{ rupiah(appliedVoucher.min_purchase) }} agar potongan voucher aktif.
                </div>
                <div
                  v-else-if="voucherDiscountAmount > 0"
                  class="text-success fw-semibold mt-1"
                  style="font-size: 11px;"
                >
                  ✓ Potongan voucher {{ rupiah(voucherDiscountAmount) }} aktif{{ member ? ' (Digabung dengan Diskon Member!)' : '!' }}
                </div>
              </div>
            </div>

            <!-- Item -->
            <div
              v-if="cart.length === 0"
              class="text-center text-muted py-4"
            >
              Keranjang masih kosong.<br><small>Pilih produk di sebelah kiri.</small>
            </div>

            <div
              v-for="item in cart"
              :key="item.product_id"
              class="border-bottom pb-2 mb-2"
            >
              <div class="d-flex justify-content-between">
                <div>
                  <strong>{{ item.name }}</strong>
                  <div class="small text-muted">
                    {{ rupiah(item.price) }}
                  </div>
                </div>
                <strong class="text-primary">{{ rupiah(item.price * item.qty) }}</strong>
              </div>

              <div class="d-flex justify-content-between align-items-center mt-2">
                <div
                  class="btn-group btn-group-sm"
                  role="group"
                  :aria-label="'Jumlah ' + item.name"
                >
                  <button
                    type="button"
                    class="btn btn-outline-secondary"
                    :disabled="item.qty <= 1 || submitting"
                    @click="changeQty(item, -1)"
                  >
                    -
                  </button>
                  <span class="btn btn-light disabled fw-bold px-3">{{ item.qty }}</span>
                  <button
                    type="button"
                    class="btn btn-outline-secondary"
                    :disabled="item.qty >= 500 || submitting"
                    @click="changeQty(item, 1)"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  class="btn btn-link btn-sm text-danger p-0"
                  :disabled="submitting"
                  @click="removeFromCart(item)"
                >
                  Hapus
                </button>
              </div>

              <div
                v-if="item.category === 'PLAYGROUND' && isGroupMode"
                class="mt-2 px-2 py-1 rounded bg-light border d-flex justify-content-between align-items-center"
                style="font-size: 11.5px;"
              >
                <span class="text-muted">Parent Rombongan: <strong class="text-dark">{{ groupParentName || 'Belum diisi' }}</strong></span>
                <span class="badge bg-info-subtle text-info">{{ groupPassMode === 'MASTER_QR' ? `1 QR · ${groupQuota} Pax` : `${groupQuota} QR` }}</span>
              </div>
              <div
                v-else-if="item.category === 'PLAYGROUND'"
                class="mt-2"
              >
                <input
                  v-model="item.visitor_name"
                  type="text"
                  maxlength="60"
                  class="form-control form-control-sm"
                  :class="{ 'is-invalid': !item.visitor_name.trim() }"
                  placeholder="Nama anak / pengunjung (wajib)"
                  :disabled="submitting"
                >
              </div>
            </div>

            <!-- Total -->
            <div class="pt-2">
              <div class="d-flex justify-content-between text-muted">
                <span>Subtotal</span><span>{{ rupiah(cartSubtotal) }}</span>
              </div>
              <div
                v-if="memberPlaygroundDiscount > 0"
                class="d-flex justify-content-between text-success"
              >
                <span>Diskon Member Tiket (20%)</span>
                <span>- {{ rupiah(memberPlaygroundDiscount) }}</span>
              </div>
              <div
                v-if="memberCafeDiscount > 0"
                class="d-flex justify-content-between text-success"
              >
                <span>Diskon Member Cafe (10%)</span>
                <span>- {{ rupiah(memberCafeDiscount) }}</span>
              </div>
              <div
                v-if="voucherDiscountAmount > 0"
                class="d-flex justify-content-between text-success"
              >
                <span>Diskon Voucher ({{ appliedVoucher?.code }})</span>
                <span>- {{ rupiah(voucherDiscountAmount) }}</span>
              </div>
              <div
                v-if="memberDiscountAmount > 0 && voucherDiscountAmount > 0"
                class="d-flex justify-content-between small fw-bold text-primary pt-1"
                style="font-size: 11.5px;"
              >
                <span>Total Gabungan Diskon (Member + Voucher)</span>
                <span>- {{ rupiah(discountAmount) }}</span>
              </div>
              <div
                v-if="depositAppliedAmount > 0"
                class="d-flex justify-content-between text-info fw-semibold"
              >
                <span>DP Booking ({{ selectedBooking?.booking_code }})</span>
                <span>- {{ rupiah(depositAppliedAmount) }}</span>
              </div>
              <div class="pos-total-box d-flex justify-content-between align-items-center mt-2">
                <span class="pos-total-label">{{ depositAppliedAmount > 0 ? 'SISA BAYAR' : 'TOTAL' }}</span>
                <span class="pos-total-amount">{{ rupiah(cartTotal) }}</span>
              </div>

              <button
                type="button"
                class="btn pos-pay-btn w-100 mt-3"
                :disabled="!canCheckout"
                @click="openPayment"
              >
                Bayar Sekarang &middot; {{ rupiah(cartTotal) }}
              </button>
              <div
                v-if="checkoutBlockReason"
                class="small text-muted text-center mt-2"
              >
                {{ checkoutBlockReason }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Bar Ringkasan Keranjang Khusus Mobile/Tablet -->
    <div
      v-if="cart.length > 0"
      class="d-xl-none pos-mobile-cart-bar"
    >
      <div>
        <div class="pos-mobile-cart-count">
          {{ cart.reduce((s, c) => s + (Number(c.quantity) || 1), 0) }} item di keranjang
        </div>
        <div class="pos-mobile-cart-total">
          {{ rupiah(cartTotal) }}
        </div>
      </div>
      <button
        type="button"
        class="btn pos-pay-btn pos-mobile-cart-cta"
        @click="scrollToCart"
      >
        Lihat Keranjang &darr;
      </button>
    </div>

    <!-- Modal pembayaran -->
    <div
      v-if="showPayment"
      class="pos-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-title"
    >
      <div class="card pos-dialog">
        <div class="card-header d-flex justify-content-between align-items-center">
          <strong id="payment-title">Pembayaran</strong>
          <button
            type="button"
            class="btn-close"
            aria-label="Tutup"
            :disabled="submitting"
            @click="closePayment"
          />
        </div>
        <div class="card-body">
          <div class="text-center p-3 mb-3 rounded bg-light border">
            <small class="text-muted text-uppercase">Total tagihan</small>
            <div class="fs-2 fw-bold text-success">
              {{ rupiah(cartTotal) }}
            </div>
          </div>

          <div class="row g-2 mb-3">
            <div
              v-for="m in paymentMethods"
              :key="m.value"
              class="col-6 col-md-3"
            >
              <button
                type="button"
                class="btn w-100"
                :class="paymentMethod === m.value ? 'btn-primary' : 'btn-outline-primary'"
                :disabled="submitting"
                @click="selectMethod(m.value)"
              >
                {{ m.label }}
              </button>
            </div>
          </div>

          <!-- Tunai -->
          <div v-if="paymentMethod === 'CASH'">
            <label
              class="form-label"
              for="cash-input"
            >Uang diterima</label>
            <input
              id="cash-input"
              v-model.number="cashGiven"
              type="number"
              min="0"
              step="500"
              class="form-control form-control-lg text-end mb-2"
              :class="{ 'is-invalid': cashGiven !== '' && cashGiven < cartTotal }"
              :disabled="submitting"
            >
            <div class="d-flex flex-wrap gap-2 mb-3">
              <button
                v-for="amount in quickCash"
                :key="amount"
                type="button"
                class="btn btn-outline-secondary btn-sm"
                :disabled="submitting"
                @click="cashGiven = amount"
              >
                {{ amount === cartTotal ? 'Uang Pas' : rupiah(amount) }}
              </button>
            </div>
            <div class="p-3 bg-light rounded border d-flex justify-content-between">
              <span>Kembalian</span>
              <strong :class="cashChange >= 0 ? 'text-primary' : 'text-danger'">
                {{ cashChange >= 0 ? rupiah(cashChange) : 'Uang kurang ' + rupiah(-cashChange) }}
              </strong>
            </div>
          </div>

          <!-- QRIS -->
          <div
            v-else-if="paymentMethod === 'QRIS'"
            class="p-3 bg-light rounded border"
          >
            <p class="small text-muted mb-2 text-center">
              QRIS tampil di layar pelanggan. Konfirmasi setelah dana masuk di mutasi merchant.
              <span v-if="qrisMode === 'sandbox'" class="badge bg-warning text-dark ms-1">Mode uji coba (sandbox)</span>
            </p>
            <div class="mb-2">
              <label class="form-label small fw-semibold mb-1" for="qris-ref-input">No. Referensi QRIS (Opsional)</label>
              <input
                id="qris-ref-input"
                v-model.trim="paymentReference"
                type="text"
                class="form-control form-control-sm font-monospace"
                placeholder="Contoh: RRN / ID transaksi QRIS"
                :disabled="submitting"
              >
            </div>
            <div class="form-check">
              <input
                id="qris-confirm"
                v-model="paymentConfirmed"
                type="checkbox"
                class="form-check-input"
                :disabled="submitting"
              >
              <label
                class="form-check-label"
                for="qris-confirm"
              >Pembayaran QRIS sudah diterima</label>
            </div>
          </div>

          <!-- Debit -->
          <div
            v-else-if="paymentMethod === 'DEBIT'"
            class="p-3 bg-light rounded border"
          >
            <div class="row g-2 mb-2">
              <div class="col-8">
                <label class="form-label small fw-semibold mb-1" for="edc-ref-input">No. Approval / Trace EDC (Opsional)</label>
                <input
                  id="edc-ref-input"
                  v-model.trim="paymentReference"
                  type="text"
                  class="form-control form-control-sm font-monospace"
                  placeholder="Sesuai struk EDC"
                  :disabled="submitting"
                >
              </div>
              <div class="col-4">
                <label class="form-label small fw-semibold mb-1" for="edc-last4-input">4 Digit Kartu</label>
                <input
                  id="edc-last4-input"
                  v-model.trim="cardLast4"
                  type="text"
                  maxlength="4"
                  class="form-control form-control-sm font-monospace"
                  placeholder="Opsional"
                  :disabled="submitting"
                >
              </div>
            </div>
            <div class="form-check">
              <input
                id="edc-confirm"
                v-model="paymentConfirmed"
                type="checkbox"
                class="form-check-input"
                :disabled="submitting"
              >
              <label
                class="form-check-label"
                for="edc-confirm"
              >Mesin EDC menampilkan status APPROVED</label>
            </div>
          </div>

          <!-- Saldo member -->
          <div
            v-else
            class="p-3 bg-light rounded border"
          >
            <template v-if="member">
              <div>Member: <strong>{{ member.name }}</strong></div>
              <div>Saldo: <strong>{{ rupiah(member.balance) }}</strong></div>
              <div :class="member.balance >= cartTotal ? 'text-success' : 'text-danger fw-bold'">
                {{ member.balance >= cartTotal ? 'Saldo cukup.' : 'Saldo tidak mencukupi.' }}
              </div>
            </template>
            <div
              v-else
              class="text-danger"
            >
              Cari member terlebih dahulu di panel keranjang untuk memakai saldo.
            </div>
          </div>

          <div
            v-if="submitError"
            class="alert alert-danger mt-3 mb-0"
            role="alert"
          >
            {{ submitError }}
          </div>

          <div class="d-flex justify-content-end gap-2 mt-4">
            <button
              type="button"
              class="btn btn-secondary"
              :disabled="submitting"
              @click="closePayment"
            >
              Batal
            </button>
            <button
              type="button"
              class="btn btn-play-sky px-4 fw-bold shadow-sm"
              :disabled="!canPay"
              @click="submitTransaction"
            >
              <span
                v-if="submitting"
                class="spinner-border spinner-border-sm me-1"
                aria-hidden="true"
              />
              {{ submitting ? 'Memproses...' : '✓ Selesaikan Transaksi' }}
            </button>
          </div>
        </div>
      </div>
    </div>
    </div> <!-- /pos-cashier-screen d-print-none -->

    <!-- Struk -->
    <div
      v-if="receipt"
      class="pos-backdrop pos-receipt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
    >
      <div class="card pos-dialog pos-dialog-sm receipt-dialog" id="receipt-print-area">
        <div class="card-body font-monospace receipt-body">
          <!-- Header Brand Struk -->
          <div class="receipt-header text-center pb-1">
            <h5 id="receipt-title" class="fw-bold mb-0 receipt-brand">
              PLAYTOPIA
            </h5>
            <div class="fw-semibold text-uppercase receipt-sub-brand" style="font-size: 11px; letter-spacing: 1px;">
              Playground &amp; Cafe
            </div>
            <div class="text-muted receipt-sub" style="font-size: 11px;">
              Senayan Park · Lantai 2 · Jakarta Pusat
            </div>
            <div class="text-muted receipt-sub" style="font-size: 10px;">
              Telp: (021) 5790-1234 &middot; IG: @playtopia.id
            </div>
            <div class="receipt-doc-title mt-1 fw-bold text-uppercase" style="font-size: 11px; letter-spacing: 0.5px;">
              STRUK PEMBELIAN &amp; TIKET AKSES
            </div>
          </div>

          <div class="receipt-dashed-divider" />

          <!-- Metadata Struk -->
          <div class="receipt-meta" style="font-size: 11.5px;">
            <div class="d-flex justify-content-between">
              <span class="text-muted">No. Transaksi</span>
              <strong class="text-dark">{{ receipt.invoice_number }}</strong>
            </div>
            <div class="d-flex justify-content-between">
              <span class="text-muted">Waktu</span>
              <span>{{ receiptTime }}</span>
            </div>
            <div class="d-flex justify-content-between">
              <span class="text-muted">Kasir</span>
              <span>{{ auth.user?.name || 'Kasir Utama' }}</span>
            </div>
            <div class="d-flex justify-content-between">
              <span class="text-muted">Metode Bayar</span>
              <strong class="text-dark">{{ methodLabel(receipt.payment_method) }}</strong>
            </div>
          </div>

          <div class="receipt-dashed-divider" />

          <!-- Daftar Item Pembelian -->
          <div class="receipt-items-list mb-1" style="font-size: 11.5px;">
            <div
              v-for="(it, i) in receipt.items"
              :key="i"
              class="receipt-item-row py-1"
            >
              <div class="d-flex justify-content-between align-items-baseline">
                <span class="fw-semibold text-dark">{{ it.name }}</span>
                <span class="fw-bold">{{ rupiah(it.price * it.qty) }}</span>
              </div>
              <div class="text-muted" style="font-size: 11px;">
                {{ it.qty }}x @ {{ rupiah(it.price) }}
              </div>
            </div>
          </div>

          <div class="receipt-dashed-divider" />

          <!-- Kalkulasi Pembayaran -->
          <div class="receipt-calc" style="font-size: 12px;">
            <div class="d-flex justify-content-between py-1">
              <span>Subtotal</span>
              <span>{{ rupiah(receipt.subtotal) }}</span>
            </div>
            <div
              v-if="receipt.member_playground_discount > 0"
              class="d-flex justify-content-between py-1 text-success"
            >
              <span>Diskon Member Tiket (20%)</span>
              <span>- {{ rupiah(receipt.member_playground_discount) }}</span>
            </div>
            <div
              v-if="receipt.member_cafe_discount > 0"
              class="d-flex justify-content-between py-1 text-success"
            >
              <span>Diskon Member Cafe (10%)</span>
              <span>- {{ rupiah(receipt.member_cafe_discount) }}</span>
            </div>
            <div
              v-if="!receipt.member_playground_discount && !receipt.member_cafe_discount && (receipt.member_discount > 0 || (!receipt.voucher_discount && receipt.discount > 0))"
              class="d-flex justify-content-between py-1 text-success"
            >
              <span>Diskon Member</span>
              <span>- {{ rupiah(receipt.member_discount || receipt.discount) }}</span>
            </div>
            <div
              v-if="receipt.voucher_discount > 0"
              class="d-flex justify-content-between py-1 text-success"
            >
              <span>Diskon Voucher {{ receipt.voucher_code ? `(${receipt.voucher_code})` : '' }}</span>
              <span>- {{ rupiah(receipt.voucher_discount) }}</span>
            </div>
            <div
              v-if="receipt.deposit_applied > 0"
              class="d-flex justify-content-between py-1 text-info"
            >
              <span>DP Booking {{ receipt.booking_code ? `(${receipt.booking_code})` : '' }}</span>
              <span>- {{ rupiah(receipt.deposit_applied) }}</span>
            </div>
            <div class="receipt-dashed-divider my-1" />
            <div class="d-flex justify-content-between py-1 fw-bold fs-6 text-dark">
              <span>{{ receipt.deposit_applied > 0 ? 'SISA PELUNASAN' : 'TOTAL' }}</span>
              <span>{{ rupiah(receipt.total_amount) }}</span>
            </div>
            <div
              v-if="receipt.group_info"
              class="p-2 my-1 rounded border bg-light text-center"
              style="font-size: 11px;"
            >
              <div class="fw-bold text-dark">ROMBONGAN: {{ receipt.group_info.parent_name }}</div>
              <div class="text-muted">
                Kuota: <strong>1–{{ receipt.group_info.total_quota }} Orang</strong> &middot;
                {{ receipt.group_info.pass_mode === 'MASTER_QR' ? '1 QR Induk Gate' : `${receipt.group_info.total_quota} QR Terpisah` }}
              </div>
            </div>
            <template v-if="receipt.cash_received !== null">
              <div class="d-flex justify-content-between py-1">
                <span class="text-muted">Tunai Diterima</span>
                <span>{{ rupiah(receipt.cash_received) }}</span>
              </div>
              <div class="d-flex justify-content-between py-1 fw-bold">
                <span class="text-muted">Kembalian</span>
                <span>{{ rupiah(receipt.change_amount) }}</span>
              </div>
            </template>
          </div>

          <!-- Bagian Tiket Masuk (QR Code) - BERSIH TANPA EMOJI -->
          <div
            v-if="receipt.tickets && receipt.tickets.length"
            class="receipt-tickets-section mt-2 text-center"
          >
            <div class="receipt-dashed-divider" />
            <div class="receipt-ticket-title-badge my-1">
              TIKET MASUK PLAYGROUND
            </div>
            <div
              v-for="t in receipt.tickets"
              :key="t.ticket_code"
              class="receipt-ticket-card p-2 my-2 text-center"
            >
              <div class="receipt-ticket-visitor fw-bold text-dark fs-6">{{ t.visitor_name }}</div>
              <div class="receipt-ticket-pkg text-muted small">{{ t.package_name }}</div>
              <div class="my-2 d-flex justify-content-center">
                <QrImage
                  :value="t.qr_token"
                  :size="125"
                />
              </div>
              <div class="fw-bold font-monospace receipt-ticket-code">
                {{ t.ticket_code }}
              </div>
              <div class="text-muted small mt-1" style="font-size: 11px;">
                Toleransi {{ t.grace_period_minutes }} mnt &middot; Re-entry maks {{ t.max_reentry }}x
              </div>
              <div class="text-muted mt-1 fst-italic" style="font-size: 10px;">
                Pindai QR ini pada mesin turnstile / gate masuk
              </div>
            </div>
          </div>

          <div class="receipt-dashed-divider" />

          <!-- Footer Struk -->
          <div class="text-center text-muted receipt-footer mt-2" style="font-size: 11px;">
            <div class="fw-semibold text-dark">Terima kasih atas kunjungan Anda!</div>
            <div>Simpan struk ini sebagai tiket &amp; bukti pembayaran yang sah.</div>
            <div class="receipt-footer-hash mt-1 text-uppercase" style="font-size: 9.5px; letter-spacing: 0.5px;">
              *** PLAYTOPIA POS SYSTEM · LISENSI RESMI ***
            </div>
          </div>
        </div>
        <div class="card-footer text-end d-flex justify-content-end gap-2 d-print-none bg-white border-top">
          <button
            type="button"
            class="btn btn-outline-secondary d-flex align-items-center gap-1"
            title="Cetak struk ke printer thermal (58mm/80mm) atau simpan PDF"
            @click="printReceipt"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            <span>Cetak Struk</span>
          </button>
          <button
            type="button"
            class="btn btn-primary"
            @click="receipt = null"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>

    <PhotoPreviewModal
      :photo-url="previewPhoto?.url || ''"
      :title="previewPhoto?.title || ''"
      :subtitle="previewPhoto?.subtitle || ''"
      @close="previewPhoto = null"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '@/utils/posApi'
import { rupiah, fmtDateTime } from '@/utils/format'
import { usePosAuthStore } from '@/stores/posAuth'
import QrImage from '@/components/PosLayout/QrImage.vue'
import PhotoPreviewModal from '@/components/PosLayout/PhotoPreviewModal.vue'

const route = useRoute()
const auth = usePosAuthStore()

const paymentMethods = [
  { value: 'CASH', label: 'Tunai' },
  { value: 'QRIS', label: 'QRIS' },
  { value: 'DEBIT', label: 'Kartu Debit' },
  { value: 'MEMBER_BALANCE', label: 'Saldo Member' }
]

// State
const products = ref([])
const productsLoading = ref(true)
const shift = ref(null)
const shiftLoading = ref(true)
const loadError = ref('')
const activeVisitors = ref(0)

const selectedCategory = ref('ALL')
const searchQuery = ref('')
const cart = ref([])

const memberQuery = ref('')
const member = ref(null)
const lookupBusy = ref(false)
const lookupError = ref('')

// Voucher Potongan Diskon state (Poin 3)
const voucherQuery = ref('')
const appliedVoucher = ref(null)
const availableVouchers = ref([])
const voucherBusy = ref(false)
const voucherError = ref('')

// Waiver Online state
const waiverQuery = ref('')
const selectedWaiver = ref(null)
const waiverResults = ref([])
const waiverBusy = ref(false)
const waiverError = ref('')
const waiverShownOnDisplay = ref(false)
const previewPhoto = ref(null)
const waiverPublicUrl = computed(() => `${window.location.origin}/waiver`)

// Mode Rombongan & Check-in Booking state
const isGroupMode = ref(false)
const groupParentName = ref('')
const groupQuota = ref(30)
const groupPassMode = ref('MASTER_QR')
const bookingQuery = ref('')
const selectedBooking = ref(null)
const bookingResults = ref([])
const bookingBusy = ref(false)
const bookingError = ref('')

const showPayment = ref(false)
const paymentMethod = ref('CASH')
const qrisMode = ref('static')
const paymentReference = ref('')
const cardLast4 = ref('')
const cashGiven = ref('')
const paymentConfirmed = ref(false)
const submitting = ref(false)
const submitError = ref('')
const receipt = ref(null)

let channel = null
let visitorsTimer = null

// Computed
const businessUnits = ref([])

const tabs = computed(() => {
  const base = [{ value: 'ALL', label: 'Semua', count: products.value.length }]
  const units = businessUnits.value.length > 0
    ? businessUnits.value
    : [
        { code: 'PLAYGROUND', name: 'Tiket Playground' },
        { code: 'CAFE', name: 'Cafe & Snack' }
      ]
  for (const u of units) {
    const count = products.value.filter(p => p.category === u.code).length
    if (count > 0 || u.code === 'PLAYGROUND' || u.code === 'CAFE') {
      const label = u.code === 'PLAYGROUND' ? 'Tiket Playground' : u.code === 'CAFE' ? 'Cafe & Snack' : u.name
      base.push({ value: u.code, label, count })
    }
  }
  return base
})

const filteredProducts = computed(() => {
  const byCat = selectedCategory.value === 'ALL'
    ? products.value
    : products.value.filter(p => p.category === selectedCategory.value)
  if (!searchQuery.value) return byCat
  const q = searchQuery.value.toLowerCase()
  return byCat.filter(p =>
    String(p.name || '').toLowerCase().includes(q) ||
    String(p.description || '').toLowerCase().includes(q)
  )
})

function getCartQty(productId) {
  const item = cart.value.find(i => i.product_id === productId)
  return item ? item.qty : 0
}

const cartSubtotal = computed(() => cart.value.reduce((s, i) => s + i.price * i.qty, 0))
const playgroundSubtotal = computed(() =>
  cart.value.filter(i => i.category === 'PLAYGROUND').reduce((s, i) => s + i.price * i.qty, 0)
)
const cafeSubtotal = computed(() =>
  cart.value.filter(i => i.category === 'CAFE').reduce((s, i) => s + i.price * i.qty, 0)
)
// Poin 4: Diskon Member 20% untuk Tiket Masuk Playground & 10% untuk Menu Cafe
const memberPlaygroundDiscount = computed(() =>
  member.value ? Math.round((playgroundSubtotal.value * 20) / 100) : 0
)
const memberCafeDiscount = computed(() =>
  member.value ? Math.round((cafeSubtotal.value * 10) / 100) : 0
)
const memberDiscountAmount = computed(() => memberPlaygroundDiscount.value + memberCafeDiscount.value)

function fmtShortDate(val) {
  if (!val) return '-'
  const d = new Date(val)
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10)
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}
const voucherDiscountAmount = computed(() => {
  if (!appliedVoucher.value || cartSubtotal.value <= 0) return 0
  const minPurchase = Number(appliedVoucher.value.min_purchase) || 0
  if (cartSubtotal.value < minPurchase) return 0
  const dType = String(appliedVoucher.value.discount_type || '').toLowerCase()
  const dVal = Number(appliedVoucher.value.discount_value) || 0
  let raw = 0
  if (dType === 'percent' || dType === 'percentage') {
    raw = Math.round((cartSubtotal.value * dVal) / 100)
    const maxD = Number(appliedVoucher.value.max_discount) || 0
    if (maxD > 0) raw = Math.min(raw, Math.round(maxD))
  } else {
    raw = Math.round(dVal)
  }
  const remainingAfterMember = Math.max(0, cartSubtotal.value - memberDiscountAmount.value)
  return Math.min(raw, remainingAfterMember)
})
const discountAmount = computed(() => memberDiscountAmount.value + voucherDiscountAmount.value)
const totalAfterDiscount = computed(() => Math.max(0, cartSubtotal.value - discountAmount.value))
const depositAppliedAmount = computed(() =>
  selectedBooking.value ? Math.min(totalAfterDiscount.value, Number(selectedBooking.value.deposit_amount) || 0) : 0
)
const cartTotal = computed(() => Math.max(0, totalAfterDiscount.value - depositAppliedAmount.value))
const cashChange = computed(() => (Number(cashGiven.value) || 0) - cartTotal.value)

const quickCash = computed(() => {
  const total = cartTotal.value
  const rounded = [50000, 100000, 200000].filter(v => v >= total)
  return [total, ...rounded]
})

const canEditCart = computed(() => !!shift.value && !submitting.value && !showPayment.value)
const missingVisitor = computed(() => {
  if (isGroupMode.value) {
    return !groupParentName.value.trim() || Number(groupQuota.value) < 1
  }
  return cart.value.some(i => i.category === 'PLAYGROUND' && !i.visitor_name.trim())
})

const hasGroupTicketItem = computed(() =>
  !isGroupMode.value || cart.value.some(i => i.category === 'PLAYGROUND')
)

const checkoutBlockReason = computed(() => {
  if (!shift.value) return 'Buka shift terlebih dahulu.'
  if (cart.value.length === 0) return ''
  if (isGroupMode.value && !cart.value.some(i => i.category === 'PLAYGROUND')) return 'Tambahkan minimal 1 tiket playground untuk rombongan.'
  if (isGroupMode.value && !groupParentName.value.trim()) return 'Isi Nama Parent / Instansi rombongan terlebih dahulu.'
  if (!isGroupMode.value && missingVisitor.value) return 'Isi nama pengunjung untuk semua tiket playground.'
  return ''
})
const canCheckout = computed(() =>
  !!shift.value &&
  cart.value.length > 0 &&
  hasGroupTicketItem.value &&
  !missingVisitor.value &&
  (cartTotal.value > 0 || (!!selectedBooking.value && depositAppliedAmount.value > 0)) &&
  !submitting.value
)

const canPay = computed(() => {
  if (submitting.value || !canCheckout.value) return false
  switch (paymentMethod.value) {
    case 'CASH': return Number(cashGiven.value) >= cartTotal.value
    case 'QRIS':
    case 'DEBIT': return paymentConfirmed.value
    case 'MEMBER_BALANCE': return !!member.value && member.value.balance >= cartTotal.value
    default: return false
  }
})

const receiptTime = computed(() => fmtDateTime(new Date()))
const methodLabel = (v) => paymentMethods.find(m => m.value === v)?.label || v

// Data loaders
async function loadAll() {
  loadError.value = ''
  productsLoading.value = true
  shiftLoading.value = true
  try {
    const [p, s, vRes] = await Promise.all([
      api('/products'),
      api('/shifts/current'),
      api('/members/vouchers/active').catch(() => ({ success: false, data: [] }))
    ])
    products.value = p.data
    businessUnits.value = Array.isArray(p.units) ? p.units : []
    shift.value = s.data
    if (vRes?.success && Array.isArray(vRes.data)) {
      availableVouchers.value = vRes.data
    }
  } catch (err) {
    loadError.value = err.message
  } finally {
    productsLoading.value = false
    shiftLoading.value = false
  }
}

async function loadVisitors() {
  try {
    const res = await api('/gate/active-tickets')
    activeVisitors.value = res.data.length
  } catch {
    
  }
}

// Cart
function addToCart(product) {
  if (!canEditCart.value) return
  const existing = cart.value.find(i => i.product_id === product.id)
  if (existing) {
    if (existing.qty < 500) existing.qty += 1
    autoAssignWaiverChildrenToCart()
    return
  }
  cart.value.push({
    product_id: product.id,
    name: product.name,
    category: product.category,
    price: product.price,
    covers_children: Number(product.covers_children || 1),
    duration_minutes: product.duration_minutes,
    qty: 1,
    visitor_name: ''
  })
  autoAssignWaiverChildrenToCart()
}

function autoAssignWaiverChildrenToCart() {
  if (!selectedWaiver.value || !Array.isArray(selectedWaiver.value.children)) return
  const childNames = selectedWaiver.value.children.map(c => c.name).filter(Boolean)
  if (childNames.length === 0) return

  const pgItems = cart.value.filter(i => i.category === 'PLAYGROUND')
  let nameIdx = 0
  for (const item of pgItems) {
    if (!item.visitor_name.trim()) {
      const slice = childNames.slice(nameIdx, nameIdx + item.qty)
      if (slice.length > 0) {
        item.visitor_name = slice.join(', ')
        nameIdx += slice.length
      }
    }
  }
}

function isChildAssignedInCart(childName) {
  const target = String(childName || '').trim().toLowerCase()
  return cart.value.some(i =>
    i.category === 'PLAYGROUND' &&
    i.visitor_name.split(',').map(s => s.trim().toLowerCase()).includes(target)
  )
}

function toggleWaiverChildInCart(childName) {
  const name = String(childName || '').trim()
  if (!name || !canEditCart.value) return
  const targetLower = name.toLowerCase()

  // Cek apakah anak ini sudah masuk ke salah satu item tiket Playground di keranjang
  const assignedItem = cart.value.find(i =>
    i.category === 'PLAYGROUND' &&
    i.visitor_name.split(',').map(s => s.trim().toLowerCase()).includes(targetLower)
  )

  // Jika sudah terpilih -> klik lagi akan melepas (uncheck) & mengurangi qty tiket
  if (assignedItem) {
    const remainingNames = assignedItem.visitor_name
      .split(',')
      .map(s => s.trim())
      .filter(s => s && s.toLowerCase() !== targetLower)

    if (remainingNames.length === 0) {
      // Opsi B: Jika anak terakhir dilepas, hapus item tiket dari keranjang (qty -> 0)
      cart.value = cart.value.filter(i => i !== assignedItem)
    } else {
      assignedItem.visitor_name = remainingNames.join(', ')
      assignedItem.qty = Math.max(remainingNames.length, assignedItem.qty - 1)
    }
    return
  }

  // Jika belum terpilih -> masukkan ke tiket Playground di keranjang
  let pgItem = cart.value.find(i => i.category === 'PLAYGROUND' && !i.visitor_name.trim())
  if (!pgItem) {
    pgItem = cart.value.find(i => i.category === 'PLAYGROUND')
  }

  // Jika belum ada tiket playground di keranjang, tambahkan paket bermain pertama secara otomatis
  if (!pgItem) {
    const firstPgProduct = products.value.find(p => p.category === 'PLAYGROUND')
    if (firstPgProduct) {
      cart.value.push({
        product_id: firstPgProduct.id,
        name: firstPgProduct.name,
        category: firstPgProduct.category,
        price: firstPgProduct.price,
        duration_minutes: firstPgProduct.duration_minutes,
        qty: 1,
        visitor_name: name
      })
    }
    return
  }

  const currentNames = pgItem.visitor_name
    ? pgItem.visitor_name.split(',').map(s => s.trim()).filter(Boolean)
    : []

  if (currentNames.length === 0) {
    pgItem.visitor_name = name
  } else {
    currentNames.push(name)
    pgItem.visitor_name = currentNames.join(', ')
    if (pgItem.qty < currentNames.length) {
      pgItem.qty = currentNames.length
    }
  }
}

async function lookupWaiver() {
  if (!waiverQuery.value || waiverBusy.value) return
  waiverBusy.value = true
  waiverError.value = ''
  waiverResults.value = []
  try {
    const res = await api(`/waivers/search?q=${encodeURIComponent(waiverQuery.value)}`)
    const list = Array.isArray(res.data) ? res.data : []
    if (list.length === 0) {
      waiverError.value = 'Data Waiver tidak ditemukan. Pastikan pengunjung sudah isi form /waiver.'
    } else if (list.length === 1) {
      selectWaiverRecord(list[0])
    } else {
      waiverResults.value = list
    }
  } catch (err) {
    waiverError.value = err.message || 'Gagal mencari data waiver.'
  } finally {
    waiverBusy.value = false
  }
}

function selectWaiverRecord(w) {
  selectedWaiver.value = w
  waiverResults.value = []
  waiverError.value = ''
  if (w?.member_data && !member.value) {
    member.value = w.member_data
  }
  autoAssignWaiverChildrenToCart()
}

function clearWaiver() {
  selectedWaiver.value = null
  waiverResults.value = []
  waiverQuery.value = ''
  waiverError.value = ''
}

function changeQty(item, delta) {
  const nextQty = Math.min(500, Math.max(1, item.qty + delta))
  item.qty = nextQty
  if (isGroupMode.value && !selectedBooking.value && item.category === 'PLAYGROUND') {
    groupQuota.value = nextQty * Math.max(1, Number(item.covers_children || 1))
  }
  if (delta < 0 && item.category === 'PLAYGROUND' && item.visitor_name) {
    const names = item.visitor_name.split(',').map(s => s.trim()).filter(Boolean)
    if (names.length > nextQty) {
      item.visitor_name = names.slice(0, nextQty).join(', ')
    }
  }
}

function removeFromCart(item) {
  cart.value = cart.value.filter(i => i !== item)
}

function clearBooking() {
  selectedBooking.value = null
  bookingResults.value = []
  bookingQuery.value = ''
  bookingError.value = ''
}

function resetGroupMode() {
  isGroupMode.value = false
  groupParentName.value = ''
  groupQuota.value = 30
  groupPassMode.value = 'MASTER_QR'
  clearBooking()
}

function onToggleGroupMode() {
  if (isGroupMode.value) {
    const totalPg = cart.value
      .filter(i => i.category === 'PLAYGROUND')
      .reduce((s, i) => s + (i.qty * Math.max(1, Number(i.covers_children || 1))), 0)
    if (totalPg > 1) groupQuota.value = totalPg
    if (!groupParentName.value && selectedWaiver.value?.parent_name) {
      groupParentName.value = selectedWaiver.value.parent_name
    }
  }
}

function syncPlaygroundQtyWithGroupQuota() {
  const cleanQuota = Math.max(1, Math.min(500, Number(groupQuota.value) || 1))
  groupQuota.value = cleanQuota
  if (selectedBooking.value) return
  const pgItem = cart.value.find(i => i.category === 'PLAYGROUND' && Number(i.covers_children || 1) === 1)
  if (pgItem) {
    pgItem.qty = cleanQuota
  }
}

async function lookupBooking(explicitQuery = null) {
  const q = String(explicitQuery ?? bookingQuery.value ?? '').trim()
  if (bookingBusy.value) return
  bookingBusy.value = true
  bookingError.value = ''
  bookingResults.value = []
  try {
    const res = await api(`/transactions/bookings?q=${encodeURIComponent(q)}`)
    const list = Array.isArray(res.data) ? res.data : []
    if (list.length === 0) {
      bookingError.value = 'Booking aktif tidak ditemukan.'
    } else if (list.length === 1) {
      selectBookingRecord(list[0])
    } else {
      const exact = list.find(b => String(b.booking_code || '').toUpperCase() === q.toUpperCase())
      if (exact) selectBookingRecord(exact)
      else bookingResults.value = list
    }
  } catch (err) {
    bookingError.value = err.message || 'Gagal mencari jadwal booking.'
  } finally {
    bookingBusy.value = false
  }
}

function selectBookingRecord(b) {
  selectedBooking.value = b
  bookingQuery.value = b.booking_code
  bookingResults.value = []
  bookingError.value = ''
  isGroupMode.value = true
  groupParentName.value = b.customer_name || ''
  groupQuota.value = Math.max(1, Number(b.pax_count || b.guest_count) || 15)

  // Masukkan paket tiket booking ke keranjang (gantikan item tiket sebelumnya)
  cart.value = cart.value.filter(i => i.category !== 'PLAYGROUND')
  const matchedPkg =
    products.value.find(p => Number(p.id) === Number(b.package_product_id)) ||
    products.value.find(p => p.category === 'PLAYGROUND')
  if (matchedPkg) {
    const agreedTotal = Number(b.total_amount ?? matchedPkg.price) || 0
    cart.value.unshift({
      product_id: matchedPkg.id,
      name: `${matchedPkg.name} (Booking ${b.booking_code})`,
      category: matchedPkg.category,
      price: agreedTotal,
      covers_children: Number(matchedPkg.covers_children || 1),
      duration_minutes: matchedPkg.duration_minutes,
      qty: 1,
      visitor_name: b.customer_name || ''
    })
  }
}

function clearCart() {
  cart.value = []
  clearMember()
  clearVoucher()
  clearWaiver()
  resetGroupMode()
}

// Voucher Potongan Diskon (Poin 3)
async function lookupVoucher() {
  if (!voucherQuery.value || voucherBusy.value) return
  voucherBusy.value = true
  voucherError.value = ''
  try {
    const res = await api(`/members/vouchers/lookup/${encodeURIComponent(voucherQuery.value.trim())}`)
    if (res.success && res.data) {
      selectVoucherObj(res.data)
    }
  } catch (err) {
    voucherError.value = err.message || 'Kode voucher tidak valid.'
  } finally {
    voucherBusy.value = false
  }
}

function selectVoucherObj(v) {
  appliedVoucher.value = v
  voucherQuery.value = v.code
  voucherError.value = ''
}

function clearVoucher() {
  appliedVoucher.value = null
  voucherQuery.value = ''
  voucherError.value = ''
}

// Member
async function lookupMember() {
  if (!memberQuery.value || lookupBusy.value) return
  lookupBusy.value = true
  lookupError.value = ''
  try {
    const res = await api(`/members/lookup/${encodeURIComponent(memberQuery.value)}`)
    member.value = res.data
    if (member.value && !selectedWaiver.value) {
      selectedWaiver.value = {
        id: `mbr-${member.value.id}`,
        member_id: member.value.id,
        registration_code: member.value.waiver_code || member.value.member_code,
        parent_name: member.value.name,
        phone: member.value.phone,
        children: Array.isArray(member.value.children) ? member.value.children : [],
        member_data: member.value
      }
      autoAssignWaiverChildrenToCart()
    }
  } catch (err) {
    lookupError.value = err.status === 404 ? 'Member tidak ditemukan.' : err.message
  } finally {
    lookupBusy.value = false
  }
}

function clearMember() {
  member.value = null
  memberQuery.value = ''
  lookupError.value = ''
}

// Payment
function openPayment() {
  if (!canCheckout.value) return
  paymentMethod.value = 'CASH'
  paymentReference.value = ''
  cardLast4.value = ''
  cashGiven.value = cartTotal.value
  paymentConfirmed.value = false
  submitError.value = ''
  showPayment.value = true
}

function closePayment() {
  if (submitting.value) return
  showPayment.value = false
}

function selectMethod(value) {
  paymentMethod.value = value
  paymentReference.value = ''
  cardLast4.value = ''
  paymentConfirmed.value = false
  submitError.value = ''
}

async function submitTransaction() {
  if (!canPay.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const res = await api('/transactions', {
      method: 'POST',
      body: {
        customer_name: (isGroupMode.value ? groupParentName.value.trim() : '') || selectedWaiver.value?.parent_name || cart.value.find(i => i.category === 'PLAYGROUND')?.visitor_name.trim() || 'Pengunjung Umum',
        payment_method: paymentMethod.value,
        payment_reference: paymentReference.value || undefined,
        card_last4: cardLast4.value || undefined,
        member_id: member.value?.id ?? null,
        voucher_id: (appliedVoucher.value && voucherDiscountAmount.value > 0) ? appliedVoucher.value.id : null,
        voucher_code: (appliedVoucher.value && voucherDiscountAmount.value > 0) ? appliedVoucher.value.code : null,
        cash_given: paymentMethod.value === 'CASH' ? Number(cashGiven.value) : undefined,
        booking_id: selectedBooking.value?.id ?? null,
        group: isGroupMode.value
          ? {
              parent_name: groupParentName.value.trim(),
              total_quota: Math.max(1, Number(groupQuota.value) || 1),
              pass_mode: groupPassMode.value
            }
          : null,
        items: cart.value.map(i => ({
          product_id: i.product_id,
          qty: i.qty,
          visitor_names: i.category === 'PLAYGROUND'
            ? i.visitor_name.split(',').map(s => s.trim()).filter(Boolean)
            : []
        }))
      }
    })

    receipt.value = res.data
    showPayment.value = false
    waiverShownOnDisplay.value = false
    sendDisplayMessage({
      type: 'PAYMENT_SUCCESS',
      invoice_number: res.data.invoice_number,
      total_amount: res.data.total_amount,
      cash_given: paymentMethod.value === 'CASH' ? (Number(cashGiven.value) || 0) : null,
      cash_change: paymentMethod.value === 'CASH' ? Math.max(0, cashChange.value) : null,
      payment_method: paymentMethod.value,
      cashier_name: auth.user?.name || 'Kasir'
    })

    cart.value = []
    clearMember()
    clearVoucher()
    clearWaiver()
    resetGroupMode()
    loadVisitors()
    api('/members/vouchers/active').then(vRes => {
      if (vRes?.success && Array.isArray(vRes.data)) availableVouchers.value = vRes.data
    }).catch(() => {})
    // Sync shift
    api('/shifts/current').then(s => { shift.value = s.data }).catch(() => {})
  } catch (err) {
    submitError.value = err.message
  } finally {
    submitting.value = false
  }
}

// Customer display
function sendDisplayMessage(payload) {
  const msg = { ...payload, _ts: Date.now() }
  channel?.postMessage(msg)
  try {
    localStorage.setItem('playtopia_pos_display_sync', JSON.stringify(msg))
  } catch {
    // ignore storage quota errors
  }
}

function broadcastCart() {
  if (cart.value.length > 0) {
    waiverShownOnDisplay.value = false
  }
  sendDisplayMessage({
    type: 'UPDATE_CART',
    items: cart.value.map(i => ({ name: i.name, category: i.category, price: i.price, qty: i.qty, duration_minutes: i.duration_minutes })),
    customer_name: member.value?.name || '',
    member_balance: member.value?.balance ?? null,
    member_discount_pct: member.value?.discount_pct ?? null,
    subtotal: cartSubtotal.value,
    total_amount: cartTotal.value,
    discount_amount: discountAmount.value,
    payment_method: showPayment.value ? paymentMethod.value : null,
    cash_given: showPayment.value && paymentMethod.value === 'CASH' ? (Number(cashGiven.value) || 0) : null,
    cash_change: showPayment.value && paymentMethod.value === 'CASH' ? Math.max(0, cashChange.value) : null,
    qris_data: showPayment.value && paymentMethod.value === 'QRIS' ? `PLAYTOPIA-QRIS-SANDBOX|${cartTotal.value}` : null,
    cashier_name: auth.user?.name || 'Kasir'
  })
}

function toggleWaiverOnCustomerDisplay() {
  waiverShownOnDisplay.value = !waiverShownOnDisplay.value
  if (waiverShownOnDisplay.value) {
    sendDisplayMessage({
      type: 'SHOW_WAIVER_QR',
      active: true,
      waiver_url: waiverPublicUrl.value,
      cashier_name: auth.user?.name || 'Kasir'
    })
  } else {
    broadcastCart()
  }
}

function openCustomerDisplay() {
  window.open('/customer-display', 'CustomerFacingDisplay', 'width=1024,height=768')
  setTimeout(() => {
    if (waiverShownOnDisplay.value) {
      sendDisplayMessage({
        type: 'SHOW_WAIVER_QR',
        active: true,
        waiver_url: waiverPublicUrl.value,
        cashier_name: auth.user?.name || 'Kasir'
      })
    } else {
      broadcastCart()
    }
  }, 800)
}

function printReceipt() {
  window.print()
}

function scrollToCart() {
  document.getElementById('pos-cart-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

watch([cart, member, appliedVoucher, paymentMethod, showPayment], broadcastCart, { deep: true })

onMounted(async () => {
  if ('BroadcastChannel' in window) channel = new BroadcastChannel('pos_customer_display')
  await loadAll()
  if (route.query.booking) {
    await lookupBooking(String(route.query.booking))
  }
  api('/admin/runtime-config')
    .then(res => {
      if (res.success && res.data?.payment_qris_mode) {
        qrisMode.value = res.data.payment_qris_mode
      }
    })
    .catch(() => {})
  loadVisitors()
  visitorsTimer = setInterval(loadVisitors, 15000)
})

onUnmounted(() => {
  clearInterval(visitorsTimer)
  channel?.postMessage({ type: 'RESET_IDLE' })
  channel?.close()
})
</script>

<style scoped>
.pos-page-heading {
  font-size: 22px;
  font-weight: 700;
  color: #0f172a;
  letter-spacing: -0.02em;
}

.pos-shift-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 99px;
  font-size: 12px;
  font-weight: 600;
}

.pos-shift-pill.is-open {
  background: #dcfce7;
  color: #166534;
}

.pos-shift-pill.is-closed {
  background: #fee2e2;
  color: #991b1b;
}

.pos-shift-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.pos-header-btn {
  padding: 6px 12px;
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.pos-header-btn:hover {
  background: #f8fafc;
  border-color: #94a3b8;
  color: #0f172a;
}

.pos-header-btn.is-active {
  background: #0284c7;
  border-color: #0284c7;
  color: #ffffff;
}

.pos-count-pill {
  background: #e0f2fe;
  color: #0284c7;
  padding: 1px 7px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 700;
}

.product-card {
  cursor: pointer;
  min-height: 156px;
  border: 1px solid #e2e8f0 !important;
  border-radius: 12px !important;
  background: #ffffff;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04) !important;
}

.product-card:hover:not(:disabled) {
  transform: translateY(-2px);
  border-color: #7dd3fc !important;
  box-shadow: 0 8px 20px rgba(2, 132, 199, 0.1) !important;
}

.product-card:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.pos-cat-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 4px 9px;
}

.pos-product-title {
  font-size: 14.5px;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.35;
}

.pos-product-desc {
  font-size: 12px;
  font-weight: 400;
  color: #64748b;
  line-height: 1.45;
}

.pos-product-price {
  font-size: 15.5px;
  font-weight: 700;
  color: #0284c7;
  font-variant-numeric: tabular-nums;
}

.pos-card-cta {
  display: block;
  text-align: center;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 600;
  background: #0284c7;
  color: #ffffff;
  transition: background 0.15s ease;
}

.product-card:hover:not(:disabled) .pos-card-cta {
  background: #0369a1;
}

.pos-card-cta.is-added {
  background: #10b981;
  color: #ffffff;
}

.nav-pills .nav-link {
  border-radius: 99px;
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  background-color: #f1f5f9;
  margin-right: 6px;
  transition: all 0.15s ease;
}

.nav-pills .nav-link:hover:not(.active) {
  background-color: #e2e8f0;
  color: #0f172a;
}

.nav-pills .nav-link.active {
  background: #0284c7;
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(2, 132, 199, 0.22);
}

.pos-clear-btn {
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #dc2626;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.pos-clear-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pos-lookup-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 12px;
}

.pos-lookup-label {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.pos-lookup-link {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 2px 6px;
  font-size: 12px;
  font-weight: 600;
  color: #0284c7;
  text-decoration: none;
  border-radius: 6px;
}

.pos-lookup-link:hover {
  background: #e0f2fe;
}

.pos-quick-voucher-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 4px 10px;
  font-size: 11.5px;
  border-radius: 99px;
}

.pos-mobile-cart-bar {
  position: fixed;
  left: 12px;
  right: 12px;
  bottom: 12px;
  z-index: 1030;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
}

.pos-mobile-cart-count {
  font-size: 11.5px;
  font-weight: 600;
  color: #475569;
}

.pos-mobile-cart-total {
  font-size: 16px;
  font-weight: 800;
  color: #0284c7;
  font-variant-numeric: tabular-nums;
}

.pos-mobile-cart-cta {
  padding: 8px 14px !important;
  font-size: 13px !important;
  white-space: nowrap;
}

@media (max-width: 1199px) {
  .pos-cashier-screen {
    padding-bottom: 78px;
  }
}

.pos-btn-brand {
  background: #0284c7 !important;
  border-color: #0284c7 !important;
  color: #ffffff !important;
  font-weight: 600 !important;
}

.pos-btn-muted {
  background: #e2e8f0 !important;
  border-color: #cbd5e1 !important;
  color: #0f172a !important;
  font-weight: 600 !important;
}

.pos-total-box {
  background: #f0f9ff;
  border: 1px solid #bae6fd;
  border-radius: 10px;
  padding: 10px 14px;
}

.pos-total-label {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}

.pos-total-amount {
  font-size: 20px;
  font-weight: 800;
  color: #0284c7;
  font-variant-numeric: tabular-nums;
}

.pos-pay-btn {
  background: linear-gradient(135deg, #10b981 0%, #059669 100%) !important;
  border: none !important;
  color: #ffffff !important;
  font-size: 15px !important;
  font-weight: 700 !important;
  padding: 11px 16px !important;
  border-radius: 10px !important;
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
}

.pos-pay-btn:disabled {
  background: #cbd5e1 !important;
  color: #64748b !important;
  box-shadow: none;
}

.pos-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 44, 62, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  z-index: 1050;
  overflow-y: auto;
}
.pos-dialog {
  width: 100%;
  max-width: 640px;
  max-height: 95vh;
  overflow-y: auto;
  border-radius: 16px;
}
.pos-dialog-sm {
  max-width: 420px;
  border-radius: 16px;
}

/* Struk Modal & Card Styling */
.receipt-dialog {
  max-width: 400px;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 10px 40px rgba(0, 44, 62, 0.25);
  border: 1px solid #d0e8f2;
}

.receipt-body {
  padding: 1.25rem 1.25rem 1rem 1.25rem;
  color: #1a202c;
  line-height: 1.35;
}

.receipt-brand {
  color: #00729c;
  letter-spacing: 1.5px;
}

.receipt-sub-brand {
  color: #004a66;
}

.receipt-dashed-divider {
  border-top: 1px dashed #cbd5e1;
  margin: 8px 0;
}

.receipt-ticket-title-badge {
  display: inline-block;
  background-color: #00729c;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.8px;
  padding: 4px 12px;
  border-radius: 4px;
  text-transform: uppercase;
}

.receipt-ticket-card {
  border: 1.5px dashed #00729c;
  border-radius: 8px;
  background-color: #f7fcfe;
  transition: background-color 0.15s ease;
}

.receipt-ticket-code {
  font-size: 13px;
  letter-spacing: 1.2px;
  color: #002c3e;
}

.receipt-footer-hash {
  color: #94a3b8;
}
</style>
