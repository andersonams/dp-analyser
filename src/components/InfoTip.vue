<script setup lang="ts">
defineProps<{ text: string }>()
</script>
<template><span class="info-tip"><button type="button" class="info-tip-trigger" :aria-label="text">i</button><span class="info-tip-content" role="tooltip">{{ text }}</span></span></template>
