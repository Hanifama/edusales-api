import bcrypt from 'bcryptjs';

/** Membuat hash bcrypt dari password plaintext dengan 10 salt rounds. */
export async function hashPassword(plain: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(plain, salt);
}

/**
 * Membandingkan password plaintext dengan hash bcrypt yang tersimpan.
 * Mengembalikan true bila cocok, false bila tidak.
 */
export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
