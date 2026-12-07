<template>
  <section>
    <h2 class="text-section-title text-fg">Fields</h2>
    <div class="mt-4 grid max-w-lg gap-6">
      <BcField id="kit-name" label="BcInput with prefix" hint="Hint text." note="Small note under the field.">
        <template #default="{ id, describedby }">
          <BcInput :id="id" v-model="name" prefix="agent-" :describedby="describedby" />
        </template>
      </BcField>
      <BcField id="kit-error" label="With error" error="That name is already taken.">
        <template #default="{ id, describedby, invalid }">
          <BcInput :id="id" v-model="name" :describedby="describedby" :invalid="invalid" />
        </template>
      </BcField>
      <BcField id="kit-select" label="BcSelect">
        <template #default="{ id }">
          <BcSelect :id="id" v-model="choice" :options="[{ value: 'a', label: 'Option A' }, { value: 'b', label: 'Option B' }]" />
        </template>
      </BcField>
      <BcField id="kit-combobox" label="BcCombobox" :hint="picked ? `Picked: ${picked}` : 'Arrows move, Enter picks, Esc closes and then clears.'">
        <template #default="{ id, describedby }">
          <BcCombobox
            :id="id"
            v-model="search"
            :options="found"
            list-label="Fruits"
            empty-text="No matches."
            placeholder="Type to filter"
            :aria-describedby="describedby"
            @select="pick"
          >
            <template #leading><SearchIcon class="h-4 w-4" /></template>
          </BcCombobox>
        </template>
      </BcField>
      <BcField id="kit-text" label="BcTextarea">
        <template #default="{ id }"><BcTextarea :id="id" v-model="text" /></template>
      </BcField>
      <BcCheckbox v-model="check">BcCheckbox</BcCheckbox>
      <BcCopy value="agent-example.brenon.cloud" />
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { BcCheckbox, BcCombobox, BcCopy, BcField, BcInput, BcSelect, BcTextarea } from '../../../components/bc/index.js'
import { CubeIcon, SearchIcon } from '../../../components/icons/Icons.js'

const name = ref('example')
const choice = ref('a')
const text = ref('')
const check = ref(true)

const FRUITS = [
  { value: 'apple', label: 'Apple', hint: 'with icon and hint', icon: CubeIcon, iconClass: 'text-success-300' },
  { value: 'banana', label: 'Banana', hint: 'hint only' },
  { value: 'cherry', label: 'Cherry' }
]
const search = ref('')
const picked = ref('')
const found = computed(() => FRUITS.filter((fruit) => fruit.label.toLowerCase().includes(search.value.trim().toLowerCase())))

function pick(option) {
  picked.value = option.label
  search.value = ''
}
</script>
