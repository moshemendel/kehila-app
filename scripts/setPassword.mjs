/**
 * setPassword.mjs
 * Sets a new password on an existing Firebase Auth account, without sending an email.
 * For test accounts and support; whoever runs it needs data/serviceAccount.json.
 *
 * Usage:
 *   node scripts/setPassword.mjs test@example.com
 *
 * The password is asked for on the terminal (not shown, not kept in the shell history).
 * For a non-interactive run, put it in NEW_PASSWORD instead.
 */

import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth }             from 'firebase-admin/auth';
import { readFileSync }        from 'fs';
import { fileURLToPath }       from 'url';
import { dirname, join }       from 'path';
import { createInterface }     from 'readline';

const __dir = dirname(fileURLToPath(import.meta.url));
const sa    = JSON.parse(readFileSync(join(__dir, '../data/serviceAccount.json'), 'utf8'));
initializeApp({ credential: cert(sa) });

const email = process.argv[2];
if (!email) {
  console.error('Usage: node scripts/setPassword.mjs user@example.com');
  process.exit(1);
}

/** Reads a line without echoing it. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const password = process.env.NEW_PASSWORD || await askHidden('New password (6+ characters): ');
if (password.length < 6) {
  console.error('Firebase needs at least 6 characters.');
  process.exit(1);
}

let user;
try {
  user = await getAuth().getUserByEmail(email);
} catch {
  console.error(`No Firebase Auth user found with email: ${email}`);
  process.exit(1);
}

await getAuth().updateUser(user.uid, { password });
console.log(`✓ Password set for ${email} (${user.uid}). Sign in with it now; no email was sent.`);
