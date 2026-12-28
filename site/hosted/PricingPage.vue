<script setup lang="ts">
// Prices, plans and answers are in plans.ts; this file only lays them out.
import { computed, ref } from "vue";
import {
	type Billed,
	planCards,
	QUESTIONS,
	TRIAL_NOTE,
	YEARLY_DISCOUNT,
} from "./plans.ts";

const billed = ref<Billed>("yearly");
const cards = computed(() => planCards(billed.value));
</script>

<template>
	<div class="pricing">
		<header>
			<h1>Pricing</h1>
			<p class="intro">The desktop app is free and open source. Pay only if you want your notes hosted, synced and shared.</p>
			<div class="billed">
				<fieldset>
					<legend>Billing period</legend>
					<label><input v-model="billed" type="radio" name="billed" value="yearly" />Yearly</label>
					<label><input v-model="billed" type="radio" name="billed" value="monthly" />Monthly</label>
				</fieldset>
				<p>Yearly is {{ YEARLY_DISCOUNT }}% cheaper</p>
			</div>
		</header>
		<div class="plans">
			<section v-for="card in cards" :key="card.name" class="plan">
				<h2>{{ card.name }}</h2>
				<p class="price">{{ card.price }}</p>
				<p class="unit">{{ card.unit }}</p>
				<ul>
					<li v-for="point in card.points" :key="point">
						<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z" /></svg>
						{{ point }}
					</li>
				</ul>
				<a :href="card.link" target="_self" :class="{ primary: card.name === 'Cloud' }">{{ card.action }}</a>
			</section>
		</div>
		<p class="trial">{{ TRIAL_NOTE }}</p>
		<dl>
			<div v-for="{ question, answer } in QUESTIONS" :key="question">
				<dt>{{ question }}</dt>
				<dd>{{ answer }}</dd>
			</div>
		</dl>
	</div>
</template>

<style scoped>
.pricing {
	max-width: 1008px;
	margin: 0 auto;
	padding: 56px 24px 72px;
}

header {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12px;
	text-align: center;
}

h1 {
	font-family: var(--tl-font-display);
	font-size: 40px;
	font-weight: 700;
	line-height: 1.1;
}

.intro {
	max-width: 52ch;
	line-height: 1.6;
	color: var(--vp-c-text-2);
	text-wrap: pretty;
}

.billed {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 8px 12px;
	margin-top: 12px;
}

.billed p,
.unit,
.trial {
	font-size: 13px;
	line-height: 1.5;
	color: var(--vp-c-text-2);
}

fieldset {
	display: flex;
	padding: 4px;
	border: 0;
	border-radius: 12px;
	background: var(--tl-gray-100);
}

.dark fieldset {
	background: var(--tl-gray-900);
}

legend,
input {
	position: absolute;
	width: 1px;
	height: 1px;
	opacity: 0;
}

label {
	padding: 4px 14px;
	border-radius: 8px;
	font-size: 14px;
	font-weight: 600;
	line-height: 24px;
	color: var(--vp-c-text-2);
	cursor: pointer;
}

label:hover {
	color: var(--vp-c-text-1);
}

label:has(:checked) {
	background: var(--vp-c-bg);
	color: var(--vp-c-text-1);
}

.dark label:has(:checked) {
	background: var(--vp-c-border);
}

label:has(:focus-visible),
.plan a:focus-visible {
	outline: 3px solid var(--vp-c-brand-1);
	outline-offset: 2px;
}

.plans {
	display: grid;
	gap: 16px;
	margin-top: 32px;
}

.plan {
	display: flex;
	flex-direction: column;
	padding: 24px;
	border: 1px solid var(--vp-c-divider);
	border-radius: 16px;
	background: var(--vp-c-bg);
}

h2 {
	font-family: var(--tl-font-heading);
	font-size: 18px;
	font-weight: 700;
	line-height: 1.3;
}

.price {
	margin-top: 8px;
	font-family: var(--tl-font-heading);
	font-size: 36px;
	font-weight: 700;
	line-height: 1.1;
}

.unit {
	margin-top: 4px;
}

ul {
	display: grid;
	gap: 8px;
	margin: 20px 0 24px;
}

li {
	display: flex;
	gap: 8px;
	font-size: 14px;
	line-height: 20px;
}

svg {
	flex: none;
	width: 16px;
	height: 16px;
	margin-top: 2px;
	fill: var(--vp-c-brand-1);
}

.plan a {
	margin-top: auto;
	padding: 8px 12px;
	border: 1px solid var(--vp-c-border);
	border-radius: 12px;
	font-size: 14px;
	font-weight: 600;
	line-height: 22px;
	text-align: center;
	transition: opacity 300ms var(--tl-ease);
}

.plan a:hover {
	opacity: 0.8;
}

.plan .primary {
	border-color: var(--tl-primary);
	background: var(--tl-primary);
	color: var(--tl-primary-fg);
}

.trial {
	margin-top: 16px;
	text-align: center;
	text-wrap: balance;
}

dl {
	display: grid;
	gap: 28px 40px;
	margin: 56px 0 0;
}

dt {
	font-family: var(--tl-font-heading);
	font-weight: 700;
	line-height: 1.4;
}

dd {
	margin: 4px 0 0;
	font-size: 14px;
	line-height: 1.6;
	color: var(--vp-c-text-2);
	text-wrap: pretty;
}

@media (min-width: 768px) {
	.plans {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}

	dl {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

@media (max-width: 640px) {
	.pricing {
		padding-block: 32px 48px;
	}

	h1 {
		font-size: 32px;
	}
}
</style>
