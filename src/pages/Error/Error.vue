<template>
  <div class="error-page d-flex align-items-center justify-content-center min-vh-100 p-4">
    <div class="pt-error-card text-center">
      <div class="pt-error-code">404</div>
      <h1 class="pt-error-title">Halaman Tidak Ditemukan</h1>
      <p class="pt-error-desc">
        Alamat halaman yang Anda buka tidak terdaftar atau telah dipindahkan. Silakan kembali ke Dashboard atau Kasir POS.
      </p>
      <div class="d-flex flex-wrap justify-content-center gap-2 mt-4">
        <router-link to="/app/dashboard" class="pt-error-btn-primary text-decoration-none">
          Kembali ke Dashboard
        </router-link>
        <router-link to="/app/pos" class="pt-error-btn-outline text-decoration-none">
          Buka Kasir POS
        </router-link>
      </div>
      <footer class="pt-error-footer mt-4">
        Playtopia POS &amp; Smart Gate System
      </footer>
    </div>
  </div>
</template>

<script setup>
</script>

<style scoped>
.error-page {
  background: #f8fafc;
}

.pt-error-card {
  width: 100%;
  max-width: 460px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  padding: 40px 32px 28px;
}

.pt-error-code {
  font-size: 72px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.04em;
  color: #0284c7;
  font-variant-numeric: tabular-nums;
}

.pt-error-title {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  margin: 14px 0 8px;
}

.pt-error-desc {
  font-size: 13.5px;
  line-height: 1.55;
  color: #475569;
  margin: 0;
}

.pt-error-btn-primary,
.pt-error-btn-outline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 13.5px;
  font-weight: 600;
  transition: all 0.15s ease;
}

.pt-error-btn-primary {
  background: #0284c7;
  border: 1px solid #0284c7;
  color: #ffffff;
}

.pt-error-btn-primary:hover {
  background: #0369a1;
  color: #ffffff;
}

.pt-error-btn-outline {
  background: #ffffff;
  border: 1px solid #cbd5e1;
  color: #334155;
}

.pt-error-btn-outline:hover {
  background: #f1f5f9;
  color: #0284c7;
  border-color: #94a3b8;
}

.pt-error-footer {
  font-size: 12px;
  color: #64748b;
  border-top: 1px solid #f1f5f9;
  padding-top: 16px;
}
</style>
