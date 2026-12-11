<!-- app/components/FilterBar.vue -->
<script setup>
const props = defineProps({ state: { type: Object, required: true } })
const emit = defineEmits(['update:state'])

function patch(part) {
  emit('update:state', { ...props.state, ...part })
}

function patchTime(part) {
  emit('update:state', { ...props.state, time: { ...props.state.time, ...part } })
}

function patchRating(part) {
  emit('update:state', { ...props.state, rating: { ...props.state.rating, ...part } })
}

function onSortChange(event) {
  const [sortKey, sortDir] = event.target.value.split(':')
  patch({ sortKey, sortDir })
}

const sortValue = computed(() => `${props.state.sortKey}:${props.state.sortDir}`)
</script>

<template>
  <div class="filter-bar" aria-label="赛事筛选">
    <div class="filter-heading"><strong>寻找比赛</strong><span>按时间、距离和积分筛选</span></div>
    <div class="filter-row primary-filters">
    <input
      class="kw"
      :value="props.state.keyword"
      placeholder="搜索赛事或球馆"
      aria-label="搜索赛事或球馆"
      @input="(event) => patch({ keyword: event.target.value })"
    />
    <select aria-label="报名状态" :value="props.state.status" @change="(event) => patch({ status: event.target.value })">
      <option value="报名中">报名中</option>
      <option value="报名已结束">已截止</option>
      <option value="all">全部状态</option>
    </select>
    <select aria-label="比赛时间" :value="props.state.time.preset" @change="(event) => patchTime({ preset: event.target.value })">
      <option value="next7">未来7天</option>
      <option value="next30">未来30天</option>
      <option value="custom">自定义</option>
      <option value="none">不限时间</option>
    </select>
    <template v-if="props.state.time.preset === 'custom'">
      <input type="date" :value="props.state.time.from || ''" @change="(event) => patchTime({ from: event.target.value })" />
      <input type="date" :value="props.state.time.to || ''" @change="(event) => patchTime({ to: event.target.value })" />
    </template>
    <select
      aria-label="距离范围"
      :value="String(props.state.radiusKm)"
      @change="(event) => patch({ radiusKm: event.target.value === 'null' ? null : Number(event.target.value) })"
    >
      <option value="5">半径5km</option>
      <option value="10">半径10km</option>
      <option value="30">半径30km</option>
      <option value="50">半径50km</option>
      <option value="null">不限距离</option>
    </select>
    </div>
    <div class="filter-row secondary-filters">
    <select aria-label="积分筛选" :value="props.state.rating.type" @change="(event) => patchRating({ type: event.target.value })">
      <option value="none">积分不限</option>
      <option value="mine">我的积分</option>
      <option value="range">积分区间</option>
    </select>
    <input
      v-if="props.state.rating.type === 'mine'"
      type="number"
      class="num"
      placeholder="我的积分 如1650"
      :value="props.state.rating.myRating ?? ''"
      @input="(event) => patchRating({ myRating: event.target.value === '' ? null : Number(event.target.value) })"
    />
    <template v-if="props.state.rating.type === 'range'">
      <input
        type="number"
        class="num"
        placeholder="最低"
        :value="props.state.rating.min ?? ''"
        @input="(event) => patchRating({ min: event.target.value === '' ? null : Number(event.target.value) })"
      />
      <input
        type="number"
        class="num"
        placeholder="最高"
        :value="props.state.rating.max ?? ''"
        @input="(event) => patchRating({ max: event.target.value === '' ? null : Number(event.target.value) })"
      />
    </template>
    <select aria-label="排序方式" :value="sortValue" @change="onSortChange">
      <option value="starttime:asc">开赛时间↑</option>
      <option value="starttime:desc">开赛时间↓</option>
      <option value="juli:asc">距离↑</option>
      <option value="deadline:asc">报名截止↑</option>
    </select>
    </div>
  </div>
</template>

<style scoped>
.filter-bar { padding: 3px 0 16px; border-bottom: 1px solid #dce8e7; }
.filter-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.filter-heading strong { color: #123c3b; font-size: 17px; }
.filter-heading span { color: #6b8583; font-size: 12px; }
.filter-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.secondary-filters { margin-top: 8px; }
.filter-row input, .filter-row select { min-width: 0; min-height: 36px; border: 1px solid #ccdcda; border-radius: 7px; background: #fff; color: #294744; }
.filter-row input:focus-visible, .filter-row select:focus-visible { outline: 2px solid #16837c; outline-offset: 2px; }
.kw { flex: 1 1 170px; }
.num { width: 110px; }
@media (max-width: 500px) { .filter-heading span { display: none; } .filter-row select { flex: 1 1 100px; } }
</style>
