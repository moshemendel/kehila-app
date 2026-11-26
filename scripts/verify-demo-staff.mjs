// Marks the demo staff accounts as email-verified so the app's "verify your email" banner doesn't show in training footage.
import { readFileSync } from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(readFileSync(new URL('./serviceAccount.json', import.meta.url)))) });
const creds = JSON.parse(readFileSync(new URL('../assets/guides/credentials.local.json', import.meta.url)));
for (const [role, c] of Object.entries(creds)) {
  const u = await admin.auth().getUserByEmail(c.email);
  await admin.auth().updateUser(u.uid, { emailVerified: true });
  console.log('verified', role);
}
