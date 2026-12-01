import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return ["scrypt1", salt.toString("hex"), key.toString("hex")].join(":");
}
export async function verifies(password: string, encoded: string) {
  const [format, salt, key] = encoded.split(":");
  if (format !== "scrypt1" || !salt || !key) return false;
  const result = await derive(password, Buffer.from(salt, "hex"));
  const expected = Buffer.from(key, "hex");
  return result.length === expected.length && timingSafeEqual(result, expected);
}
