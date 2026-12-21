<!--
  FIXTURE — do not modify. Cases (expected results: fixtures/README.md):
  a) Uses $t, leave as is ........... <h1>{{ $t('profile.title') }}</h1>, :title="$t('common.delete')"
  b) Plain text, EXISTS in JSON ..... <label>E-posta</label>, <button>Kaydet</button> (matches 2 keys)
  c) Plain text, MISSING in JSON .... <label>Ad Soyad</label>, <p>Hesabınızı herkese açık yapın</p>
  d) Plain text in an attribute ..... aria-label="Fotoğrafı değiştir" (EXISTS), placeholder="Telefon numarası" (MISSING)
  e) Uppercase / Turkish characters . <button>İPTAL</button> → in JSON: "İptal"
  f) Must not be caught ............. {{ user.name }}, {{ user.email }}, <span>:</span>, <span>—</span>,
                                       <span>12</span>, <span> </span>
  g) Same MISSING text in 2 files ... <h2>Hesap bilgileri</h2> (also in SettingsPage.vue), asked only once
  i) Same multiple match in 2 files . <button>Kaydet</button> (also in SettingsPage.vue), chosen only once
-->
<script setup lang="ts">
defineProps<{
  user: { name: string; email: string; postCount: number };
}>();
</script>

<template>
  <section class="profile-page">
    <h1>{{ $t('profile.title') }}</h1>
    <h2>Hesap bilgileri</h2>

    <button aria-label="Fotoğrafı değiştir" class="avatar-button">
      <img src="/avatar.png" alt="" />
    </button>

    <div class="field">
      <label>Ad Soyad</label>
      <span>:</span>
      <span>{{ user.name }}</span>
    </div>

    <div class="field">
      <label>E-posta</label>
      <span>—</span>
      <span>{{ user.email }}</span>
    </div>

    <div class="field">
      <input type="tel" placeholder="Telefon numarası" />
    </div>

    <p>Hesabınızı herkese açık yapın</p>

    <div class="stats">
      <span>12</span>
      <span> </span>
      <span>{{ user.postCount }}</span>
    </div>

    <footer class="actions">
      <button :title="$t('common.delete')"><i class="icon-trash" /></button>
      <button>İPTAL</button>
      <button>Kaydet</button>
    </footer>
  </section>
</template>
