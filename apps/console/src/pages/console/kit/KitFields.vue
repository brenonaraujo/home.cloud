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
      <BcField id="kit-text" label="BcTextarea">
        <template #default="{ id }"><BcTextarea :id="id" v-model="text" /></template>
      </BcField>
      <BcCheckbox v-model="check">BcCheckbox</BcCheckbox>
      <BcCopy value="agent-example.brenon.cloud" />
    </div>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { BcCheckbox, BcCopy, BcField, BcInput, BcSelect, BcTextarea } from '../../../components/bc/index.js'

const name = ref('example')
const choice = ref('a')
const text = ref('')
const check = ref(true)
</script>
