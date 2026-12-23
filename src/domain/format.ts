export function formatCentsUsd(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  const wholeFmt = whole.toLocaleString('en-US');
  return `${sign}$${wholeFmt}.${String(rem).padStart(2, '0')}`;
}

export function formatEntryNumber(entryNo: number): string {
  return `#${String(Math.max(0, Math.trunc(entryNo))).padStart(4, '0')}`;
}

export function shortDigest(sha256: string, prefixLen = 12): string {
  if (!sha256 || sha256.length <= prefixLen) return sha256;
  return `${sha256.slice(0, prefixLen)}…`;
}

export async function sha256Hex(
  bytes: Uint8Array,
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
): Promise<string> {
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto is required for SHA-256 verification');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const SAFE_RELATIVE_HREF_RE = /^(?:\.\/)?[a-z0-9][a-z0-9._/-]*(?:#[a-z0-9_-]+)?$/i;

export function safeRelativeHref(href: string): string {
  const trimmed = href.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('http:') ||
    lower.startsWith('https:') ||
    lower.startsWith('//')
  ) {
    throw new Error(`Disallowed navigation scheme in href: ${trimmed}`);
  }
  if (!SAFE_RELATIVE_HREF_RE.test(trimmed)) {
    throw new Error(`Unsafe relative href: ${trimmed}`);
  }
  return trimmed;
}

export function canonicalJsonString(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonString(item)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys
      .map((k) => `${JSON.stringify(k)}:${canonicalJsonString(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export async function computePayloadDigest(
  proposal: {
    account_id: string;
    amount_cents: number;
    currency: string;
    line_id: string;
    operation: string;
    policy_version: string;
    run_id: string;
    ticket_id: string;
  },
  subtle?: SubtleCrypto,
): Promise<string> {
  const canonical = canonicalJsonString({
    account_id: proposal.account_id,
    amount_cents: proposal.amount_cents,
    currency: proposal.currency,
    line_id: proposal.line_id,
    operation: proposal.operation,
    policy_version: proposal.policy_version,
    run_id: proposal.run_id,
    ticket_id: proposal.ticket_id,
  });
  return sha256Hex(new TextEncoder().encode(canonical), subtle);
}
