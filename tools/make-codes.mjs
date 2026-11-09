#!/usr/bin/env node
/**
 * Makes invite codes, and prints the links to hand out.
 *
 *   node tools/make-codes.mjs 4 https://wallet-coach-mobile.expo.app
 *
 * Why a script rather than "pick four words": these codes are the only thing between a real
 * OpenAI key and the open internet. Nothing on the server rate-limits a guess — a tester's own
 * allowance is what limits the damage from a successful one, but the global $5 ceiling is what a
 * *lot* of successful guesses would reach. So they are 22 random characters out of
 * `crypto.randomBytes`, which is not something anyone guesses, rather than something memorable.
 *
 * It prints two things: the `ACCESS_CODES` value for `eas env:create`, and one link per tester.
 * Give each person a different link — the per-code allowance only means anything if the codes
 * are not shared, and it is also how you tell whose spend was whose.
 */
import { randomBytes } from 'node:crypto';

const count = Number(process.argv[2] ?? 4);
const base = (process.argv[3] ?? '').replace(/\/+$/, '');

if (!Number.isInteger(count) || count < 1 || count > 50) {
  console.error('사용법: node tools/make-codes.mjs <사람 수> [배포 주소]');
  process.exit(1);
}

/* base64url, so a code survives being put in a URL, a QR code and a text message unchanged. */
const code = () => randomBytes(16).toString('base64url');

const codes = Array.from({ length: count }, code);

console.log('\nACCESS_CODES (서버에 넣을 값):\n');
console.log(codes.join(','));

console.log('\n나눠줄 링크:\n');
for (const [index, value] of codes.entries()) {
  console.log(`  ${index + 1}. ${base ? `${base}/?code=${value}` : `?code=${value}`}`);
}

if (!base) {
  console.log('\n(배포 주소를 두 번째 인자로 주면 링크를 완성해서 보여줍니다.)');
}
console.log('');
