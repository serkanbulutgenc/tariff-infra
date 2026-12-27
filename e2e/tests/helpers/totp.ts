import { createHmac } from "node:crypto";

/** The code of an authenticator app for a 30-second window (RFC 6238). */
export function totp(secret: string, counter: number) {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
	let bits = "";
	for (const char of secret.replace(/=+$/, "").toUpperCase()) {
		bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
	}
	const key = Buffer.from(
		(bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
	);
	const message = Buffer.alloc(8);
	message.writeBigUInt64BE(BigInt(counter));
	const digest = createHmac("sha1", key).update(message).digest();
	const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
	const value = digest.readUInt32BE(offset) & 0x7fffffff;
	return String(value % 1_000_000).padStart(6, "0");
}

export const used = new Set<string>();

/** A code of a window next to this one that nothing has used yet. */
export function freshCode(secret: string) {
	const now = Math.floor(Date.now() / 30_000);
	for (const counter of [now + 1, now - 1, now]) {
		const code = totp(secret, counter);
		if (!used.has(code)) {
			used.add(code);
			return code;
		}
	}
	throw new Error("no unused code");
}
