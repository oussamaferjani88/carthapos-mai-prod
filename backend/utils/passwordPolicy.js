/**
 * Password policy for every account (sign-up, invitation, staff accounts, password change,
 * password reset, the bootstrap SUPER_ADMIN):
 *   - 10 to 128 characters;
 *   - not one of the most common passwords (list below, compared case-insensitively, also
 *     with trailing digits/symbols removed: "Password123!" counts as "password");
 *   - not the username or the e-mail's local part, and not one repeated character.
 * No composition rules (NIST SP 800-63B): length and a deny list work better.
 */
const MIN_LENGTH = 10;
const MAX_LENGTH = 128;

// The most used passwords of public breach lists, plus local variants.
const COMMON = new Set(`
123456 123456789 12345678 1234567890 12345 1234567 password password1 password123 qwerty
qwerty123 qwertyuiop azerty azertyuiop 111111 000000 123123 abc123 abcd1234 iloveyou
admin admin123 admin1234 administrator root toor letmein welcome welcome1 monkey dragon
football baseball sunshine princess master shadow superman batman trustno1 passw0rd
p@ssw0rd p@ssword motdepasse azerty123 soleil bonjour loulou doudou chouchou marseille
tunis tunisie carthage carthapos carthapos123 pos123 caisse restaurant changeme default
secret secret123 test test123 testtest guest user user123 login access 1q2w3e4r 1qaz2wsx
zaq12wsx qazwsx asdfgh asdfghjkl zxcvbnm 987654321 654321 7777777 88888888 99999999
11111111 00000000 121212 112233 123321 159753 147258369 aa123456 q1w2e3r4 qwe123
iloveyou1 lovely flower hello hello123 freedom whatever starwars pokemon charlie michael
jordan23 computer internet samsung google mustang harley ranger hunter killer
`.split(/\s+/).filter(Boolean));

function stripDecorations(p) {
  return p.toLowerCase().replace(/[\d!@#$%^&*()_+\-=.,;:?]+$/g, '').replace(/^[\d!@#$%^&*()_+\-=.,;:?]+/g, '');
}

/**
 * @returns {{ ok: boolean, reason?: string, code?: string }}
 */
function checkPassword(password, { username, email } = {}) {
  if (typeof password !== 'string' || password.length < MIN_LENGTH) {
    return { ok: false, code: 'PASSWORD_TOO_SHORT', reason: `The password must have at least ${MIN_LENGTH} characters.` };
  }
  if (password.length > MAX_LENGTH) {
    return { ok: false, code: 'PASSWORD_TOO_LONG', reason: `The password must have at most ${MAX_LENGTH} characters.` };
  }
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || COMMON.has(stripDecorations(password))) {
    return { ok: false, code: 'PASSWORD_TOO_COMMON', reason: 'This password is too common. Choose another one.' };
  }
  if (/^(.)\1+$/.test(password)) {
    return { ok: false, code: 'PASSWORD_TOO_COMMON', reason: 'This password is too easy to guess.' };
  }
  const local = email ? String(email).split('@')[0].toLowerCase() : '';
  for (const part of [username && String(username).toLowerCase(), local]) {
    if (part && part.length >= 3 && (lower === part || stripDecorations(password) === part)) {
      return { ok: false, code: 'PASSWORD_LIKE_IDENTITY', reason: 'The password must not be your username or e-mail.' };
    }
  }
  return { ok: true };
}

/** Express helper: answers 400 and returns false when the password is refused. */
function enforcePassword(res, password, identity) {
  const r = checkPassword(password, identity);
  if (r.ok) return true;
  res.status(400).json({ error: r.reason, code: r.code });
  return false;
}

module.exports = { checkPassword, enforcePassword, MIN_LENGTH, MAX_LENGTH, COMMON };
