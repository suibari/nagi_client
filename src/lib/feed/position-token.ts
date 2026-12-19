/**
 * 保存した位置を、AppView の位置トークン（cursor と同じ base64url(JSON [indexedAt, uri])）にする（API-30）。
 * indexedAt と uri は ASCII なので btoa で足りる。
 */
export const positionToken = (position: { indexedAt: string; uri: string }) =>
	btoa(JSON.stringify([position.indexedAt, position.uri]))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
