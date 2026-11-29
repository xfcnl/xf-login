/** 用 Workers 原生 crypto.randomUUID 替代 uuid 包 */
export function v4(): string {
  return crypto.randomUUID();
}
