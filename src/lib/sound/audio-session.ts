// iPhone の消音スイッチ（マナーモード）に従わせる。
// iOS は既定で再生カテゴリ（playback）になり、消音スイッチを無視して鳴る。
// 'ambient' にすると、消音中は鳴らず、他のアプリの音楽も止めない（iOS 16.4 以降）。
// audioSession がないブラウザでは何もしない。
type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export function preferAmbientAudio(nav: Navigator | undefined = globalThis.navigator): void {
	if (!nav || !('audioSession' in nav)) return;
	try {
		(nav as AudioSessionNavigator).audioSession!.type = 'ambient';
	} catch {
		/* 設定できなくても、音以外には関わらない */
	}
}
