import {
  constantTimeEqual,
  decryptSensitiveField,
  encryptSensitiveField,
  generateOpaqueToken,
  hashOpaqueToken,
} from '../src/config/crypto.util';

describe('Crypto Utilities', () => {
  const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  it('encrypts and decrypts sensitive fields with AES-256-GCM', () => {
    const plaintext = 'INR-4500000-ACCT-9988';
    const encrypted = encryptSensitiveField(plaintext, key);

    expect(encrypted).not.toContain(plaintext);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptSensitiveField(encrypted, key)).toBe(plaintext);
  });

  it('produces unique IVs for identical plaintexts', () => {
    const a = encryptSensitiveField('secret-totp', key);
    const b = encryptSensitiveField('secret-totp', key);
    expect(a).not.toBe(b);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptSensitiveField('salary-100', key);
    const parts = encrypted.split(':');
    parts[2] = Buffer.from('tampered').toString('base64');
    expect(() => decryptSensitiveField(parts.join(':'), key)).toThrow();
  });

  it('hashes opaque tokens deterministically and compares in constant time', () => {
    const token = generateOpaqueToken(32);
    const h1 = hashOpaqueToken(token);
    const h2 = hashOpaqueToken(token);
    expect(h1).toHaveLength(64);
    expect(constantTimeEqual(h1, h2)).toBe(true);
    expect(constantTimeEqual(h1, hashOpaqueToken('other-token'))).toBe(false);
  });
});
