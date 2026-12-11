<!-- app/components/ManualLocationForm.vue -->
<script setup>
import { parseCoordinates } from '#shared/coordinates.js'

const emit = defineEmits(['search'])
const lat = defineModel('lat', { type: String, default: '30.657' })
const lng = defineModel('lng', { type: String, default: '104.066' })

function submit() {
  const coordinates = parseCoordinates(lat.value, lng.value)
  if (!coordinates) {
    alert('请输入合法的经纬度（纬度 -90 至 90，经度 -180 至 180）')
    return
  }
  emit('search', coordinates)
}
</script>

<template>
  <form class="manual-form" @submit.prevent="submit">
    <label>纬度 lat <input v-model="lat" type="text" inputmode="decimal" /></label>
    <label>经度 lng <input v-model="lng" type="text" inputmode="decimal" /></label>
    <button type="submit">查询周边赛事</button>
  </form>
</template>

<style scoped>
.manual-form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.manual-form label { display: flex; gap: 4px; align-items: center; }
.manual-form input { width: 110px; }
</style>
