import type { NagiFeatureSwitch } from '$lib/api/types';
import { m } from '$lib/i18n/i18n.svelte';

/**
 * 「botたんの自動機能」に並べるスイッチ（PROFILE-23）。アクティビティ解析（PROFILE-22）と
 * 名刺（PROFILE-25）は別のページ。
 */
export type BotAutomationSwitch = Exclude<NagiFeatureSwitch, 'activityAnalysis' | 'businessCard'>;

export type BotAutomationSection = {
	id: string;
	title: () => string;
	items: { key: BotAutomationSwitch; label: () => string; description: () => string }[];
};

export const BOT_AUTOMATION_SECTIONS: BotAutomationSection[] = [
	{
		id: 'reactions',
		title: m.botAutomationGroupReactions,
		items: [
			{
				key: 'drawingGift',
				label: m.botAutomationDrawingGift,
				description: m.botAutomationDrawingGiftHelp,
			},
			{
				key: 'autoReaction',
				label: m.botAutomationAutoReaction,
				description: m.botAutomationAutoReactionHelp,
			},
		],
	},
	{
		id: 'home',
		title: m.botAutomationGroupHome,
		items: [
			{
				key: 'homeDigest',
				label: m.botAutomationHomeDigest,
				description: m.botAutomationHomeDigestHelp,
			},
		],
	},
	{
		id: 'writing',
		title: m.botAutomationGroupWriting,
		items: [
			{
				key: 'postAssist',
				label: m.botAutomationPostAssist,
				description: m.botAutomationPostAssistHelp,
			},
		],
	},
	{
		id: 'menu',
		title: m.botAutomationGroupMenu,
		items: [
			{ key: 'radio', label: m.botAutomationRadio, description: m.botAutomationRadioHelp },
			{
				key: 'spacesBadge',
				label: m.botAutomationSpacesBadge,
				description: m.botAutomationSpacesBadgeHelp,
			},
		],
	},
	{
		id: 'public',
		title: m.botAutomationGroupPublic,
		items: [
			{
				key: 'videoSelection',
				label: m.botAutomationVideoSelection,
				description: m.botAutomationVideoSelectionHelp,
			},
		],
	},
];
