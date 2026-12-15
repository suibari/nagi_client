<script lang="ts">
	import { onMount } from 'svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Button from '$lib/components/Button.svelte';
	import { SOUND_EVENTS, type SoundEvent, type SoundSettings } from '$lib/sound/settings';
	import { playSound, previewSound, soundSettings } from '$lib/sound/sound.svelte';

	const events: Record<SoundEvent, { label: string; effect: string; voice: string }> = {
		notify: { label: '通知', effect: '上がる2音', voice: '「ねえねえ」' },
		post: { label: '自分の投稿', effect: 'シュッ', voice: '「おくったよ」' },
		react: { label: 'リアクション', effect: 'ぽよん', voice: '「ぽんっ」' },
		feed: { label: '新着', effect: 'ピッ', voice: '「てれれんっ♪」' },
	};
	const choiceLabel = { effect: '効果音', voice: 'botたん', off: '鳴らさない' };

	let volume = $state(50);
	let settings = $state<SoundSettings>();
	let waiting = $state<SoundEvent>();

	onMount(() => {
		settings = $state.snapshot(soundSettings());
		const refresh = () => (settings = $state.snapshot(soundSettings()));
		window.addEventListener('focus', refresh);
		return () => window.removeEventListener('focus', refresh);
	});

	/** 本番と同じ条件（設定・表示状態・Push・まとめ）で鳴らす。別のタブへ移る時間を取る。 */
	function playLater(event: SoundEvent) {
		waiting = event;
		setTimeout(() => {
			waiting = undefined;
			playSound(event);
		}, 5_000);
	}
</script>

<PageHeader
	title="サウンド（開発用）"
	description="効果音とbotたんの声を聞き比べ、実際の条件で鳴るかを確かめます。"
/>

<section class="dev-sound">
	<h2>音の一覧</h2>
	<p class="note">サウンドの設定に関係なく、そのまま鳴らします。</p>
	<label class="volume">
		音量 {volume}%
		<input type="range" min="0" max="100" step="5" bind:value={volume} />
	</label>
	<table>
		<thead>
			<tr><th>イベント</th><th>効果音</th><th>botたん</th></tr>
		</thead>
		<tbody>
			{#each SOUND_EVENTS as event (event)}
				<tr>
					<th scope="row">{events[event].label}</th>
					<td>
						<Button size="sm" onclick={() => previewSound(event, 'effect', volume / 100)}>
							▶ {events[event].effect}
						</Button>
					</td>
					<td>
						<Button size="sm" onclick={() => previewSound(event, 'voice', volume / 100)}>
							▶ {events[event].voice}
						</Button>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>

<section class="dev-sound">
	<h2>実際の条件で鳴らす</h2>
	<p class="note">
		この端末の<a href="/settings/sound">サウンドの設定</a
		>に従って鳴らします。押してから5秒後に鳴るので、その間に別のタブへ移ると、見ていない間の動きを確かめられます。リアクション以外の同じイベントは3秒に1回までにまとめます。
	</p>
	{#if settings}
		<p class="note">
			いまの設定：{settings.enabled ? 'ON' : 'OFF'}・音量 {Math.round(settings.volume * 100)}%
		</p>
	{/if}
	<table>
		<thead>
			<tr><th>イベント</th><th>この端末の選択</th><th></th></tr>
		</thead>
		<tbody>
			{#each SOUND_EVENTS as event (event)}
				<tr>
					<th scope="row">{events[event].label}</th>
					<td>{settings ? choiceLabel[settings.events[event]] : ''}</td>
					<td>
						<Button size="sm" disabled={waiting !== undefined} onclick={() => playLater(event)}>
							{waiting === event ? '5秒後に鳴ります…' : '5秒後に鳴らす'}
						</Button>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<p class="rapid">
		<Button size="sm" onclick={() => playSound('react')}>リアクションをすぐ鳴らす（連打用）</Button>
	</p>
</section>

<style>
	.dev-sound {
		margin-block-end: 24px;
	}
	h2 {
		margin-block: 0 4px;
		font-size: 1rem;
	}
	.note {
		margin-block: 0 8px;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.rapid {
		margin-block: 12px 0;
	}
	.volume {
		display: flex;
		gap: 12px;
		align-items: center;
		margin-block-end: 8px;
	}
	table {
		border-collapse: collapse;
		inline-size: 100%;
	}
	th,
	td {
		padding: 6px 8px;
		border-block-end: 1px solid var(--line);
		text-align: start;
	}
</style>
