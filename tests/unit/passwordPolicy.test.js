/**
 * backend/utils/passwordPolicy.js: minimum 10 characters, the most common passwords
 * refused (also with decorations such as "Password123!"), never the username or the
 * e-mail's local part, never one repeated character.
 */
const { describe, it, expect } = require('@jest/globals');
const { checkPassword, MIN_LENGTH } = require('../../backend/utils/passwordPolicy');

describe('password policy', () => {
  it('the minimum length is 10', () => {
    expect(MIN_LENGTH).toBe(10);
    expect(checkPassword('Ab3$efgh9').code).toBe('PASSWORD_TOO_SHORT');
    expect(checkPassword('1').code).toBe('PASSWORD_TOO_SHORT');
    expect(checkPassword('').code).toBe('PASSWORD_TOO_SHORT');
    expect(checkPassword(undefined).code).toBe('PASSWORD_TOO_SHORT');
    expect(checkPassword('Ab3$efgh9x').ok).toBe(true);
  });

  it('more than 128 characters is refused', () => {
    expect(checkPassword('x'.repeat(100) + 'Yz!'.repeat(10)).code).toBe('PASSWORD_TOO_LONG');
  });

  it('the most common passwords are refused, decorated or not', () => {
    for (const p of ['1234567890', 'qwertyuiop', 'azertyuiop', 'administrator', 'Password123!', 'password1234', 'Motdepasse2026', 'carthapos123', 'Admin1234567', '!!Welcome1!!']) {
      expect([p, checkPassword(p).code]).toEqual([p, 'PASSWORD_TOO_COMMON']);
    }
  });

  it('one repeated character is refused', () => {
    expect(checkPassword('aaaaaaaaaaaa').code).toBe('PASSWORD_TOO_COMMON');
  });

  it('the username or the e-mail local part is refused', () => {
    expect(checkPassword('restaurant-ali', { username: 'restaurant-ali' }).code).toBe('PASSWORD_LIKE_IDENTITY');
    expect(checkPassword('Restaurant-Ali2026', { username: 'restaurant-ali' }).code).toBe('PASSWORD_LIKE_IDENTITY');
    expect(checkPassword('karim.benali', { email: 'karim.benali@example.tn' }).code).toBe('PASSWORD_LIKE_IDENTITY');
  });

  it('long passphrases pass', () => {
    expect(checkPassword('le café de la marsa ouvre à 7h').ok).toBe(true);
    expect(checkPassword('Route-Test-2026!xyz', { username: 'rt-super' }).ok).toBe(true);
  });
});
