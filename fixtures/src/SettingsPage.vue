<!--
  FIXTURE — do not modify. Cases (expected results: fixtures/README.md):
  a) Uses $t, leave as is ........... <h1>{{ $t('settings.title') }}</h1>, <button>{{ $t('common.save') }}</button>
  b) Plain text, EXISTS in JSON ..... <h2>Bildirimler</h2>, <label>Dil</label>
  c) Plain text, MISSING in JSON .... <label>Karanlık mod</label>, <label>E-posta bildirimleri</label>
  d) Plain text in an attribute ..... placeholder="Ayarlarda ara" (EXISTS), title="Varsayılanlara dön" (MISSING)
  e) Uppercase / Turkish characters . <button>GERİ</button> → in JSON: "Geri"
  f) Must not be caught ............. {{ unreadCount }}, <span>:</span>, <span>—</span>, <span>3</span>,
                                       <span>&nbsp;</span>
  g) Same MISSING text in 2 files ... <a>Hesap bilgileri</a> (also in ProfilePage.vue), asked only once
  h) Same MISSING text twice here ... <a>Yardım</a> and title="Yardım", asked only once
  i) Same multiple match in 2 files . <button>Kaydet</button> (also in ProfilePage.vue), chosen only once
-->
<script setup lang="ts">
defineProps<{
  unreadCount: number;
}>();
</script>

<template>
  <section class="settings-page">
    <header>
      <button>GERİ</button>
      <h1>{{ $t('settings.title') }}</h1>
      <a href="/help">Yardım</a>
    </header>

    <input type="search" placeholder="Ayarlarda ara" />

    <h2>Bildirimler</h2>
    <div class="row">
      <label>E-posta bildirimleri</label>
      <span>:</span>
      <span>{{ unreadCount }}</span>
    </div>
    <button>Kaydet</button>

    <div class="row">
      <label>Karanlık mod</label>
      <span>—</span>
      <span>3</span>
    </div>

    <div class="row">
      <label>Dil</label>
      <span>&nbsp;</span>
    </div>

    <a href="/profile">Hesap bilgileri</a>

    <footer class="actions">
      <button title="Varsayılanlara dön"><i class="icon-reset" /></button>
      <button title="Yardım"><i class="icon-help" /></button>
      <button>{{ $t('common.save') }}</button>
    </footer>
  </section>
</template>
