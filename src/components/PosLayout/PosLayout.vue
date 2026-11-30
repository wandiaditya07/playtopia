<template>
  <div class="pt-app-shell" :class="{ 'pt-sidebar-collapsed': isCollapsed, 'pt-mobile-open': mobileOpen }">
    <!-- Mobile backdrop -->
    <div v-if="mobileOpen" class="pt-mobile-backdrop" @click="mobileOpen = false" />

    <!-- Sidebar -->
    <PosSidebar
      :collapsed="isCollapsed"
      :pinned="isPinned"
      @mouseenter-sidebar="onSidebarEnter"
      @mouseleave-sidebar="onSidebarLeave"
      @toggle-pin="togglePin"
      @close-mobile="mobileOpen = false"
    />

    <!-- Main Wrapper -->
    <div class="pt-main-pane">
      <PosHeader
        :collapsed="isCollapsed"
        @toggle-mobile="mobileOpen = !mobileOpen"
      />

      <div class="pt-content-scroll">
        <main class="pt-content-area">
          <router-view v-slot="{ Component }">
            <Transition name="pt-fade" mode="out-in">
              <component :is="Component" />
            </Transition>
          </router-view>
        </main>

        <footer class="pt-footer d-print-none">
          <span>&copy; 2026 <strong>Playtopia Indonesia</strong> — Playground &amp; Cafe Integrated POS</span>
          <span class="text-muted">Role aktif: <strong>{{ auth.user?.role || 'Staff' }}</strong></span>
        </footer>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { usePosAuthStore } from '@/stores/posAuth'
import PosSidebar from './PosSidebar.vue'
import PosHeader from './PosHeader.vue'

const auth = usePosAuthStore()
const isPinned = ref(localStorage.getItem('pt_sidebar_pinned') === '1')
const isHovered = ref(false)
const mobileOpen = ref(false)

const isCollapsed = computed(() => !isPinned.value && !isHovered.value)

function togglePin() {
  isPinned.value = !isPinned.value
  localStorage.setItem('pt_sidebar_pinned', isPinned.value ? '1' : '0')
}

function onSidebarEnter() {
  isHovered.value = true
}

function onSidebarLeave() {
  isHovered.value = false
}
</script>

<style scoped>
.pt-app-shell {
  display: flex;
  min-height: 100vh;
  width: 100%;
  background: #f8fafc;
  overflow-x: hidden;
}

.pt-main-pane {
  flex: 1 1 0%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.pt-content-scroll {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.pt-content-area {
  flex: 1 0 auto;
  padding: 20px 24px;
  min-width: 0;
  width: 100%;
}

@media (min-width: 992px) {
  .pt-app-shell {
    height: 100vh;
    height: 100dvh;
    overflow: hidden;
  }

  .pt-main-pane {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .pt-content-scroll {
    flex: 1 1 0%;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
}

@media print {
  .pt-app-shell,
  .pt-main-pane,
  .pt-content-scroll {
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
  }
}

.pt-footer {
  padding: 12px 24px;
  font-size: 12px;
  color: #64748b;
  background: #ffffff;
  border-top: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.pt-mobile-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(2px);
  z-index: 1035;
}

.pt-fade-enter-active,
.pt-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.pt-fade-enter-from,
.pt-fade-leave-to {
  opacity: 0;
  transform: translateY(4px);
}

@media (max-width: 991.98px) {
  .pt-content-area {
    padding: 14px;
  }
}
</style>
