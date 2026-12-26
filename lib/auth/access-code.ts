import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export function hashAccessCode(code: string) {
  return hashClassAccessCode(code);
}

export function verifyAccessCode(code: string, hash: string) {
  const supplied = Buffer.from(hashAccessCode(code), "hex");
  const expected = Buffer.from(hash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function hashClassAccessCode(code: string) {
  const pepper = process.env.ACCESS_CODE_PEPPER;
  if (!pepper) throw new Error("ACCESS_CODE_PEPPER is required for server-side access-code hashing.");
  return createHmac("sha256", pepper).update(code).digest("hex");
}

export function verifyClassAccessCode(code: string, hash: string) {
  const supplied = Buffer.from(hashClassAccessCode(code), "hex");
  const expected = Buffer.from(hash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function generateStudentAccessCode() {
  let code = "";
  while (code.length < 6) code += randomInt(0, 10).toString();
  return code;
}

export function generateLecturerAccessCode() {
  let code = "";
  while (code.length < 4) code += randomInt(0, 10).toString();
  return code;
}
