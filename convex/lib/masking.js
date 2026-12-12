// Display-safe representations of sensitive banking identifiers.

export function maskAccount(account) {
  const value = String(account ?? "").replace(/\s+/g, "");
  if (!value) return "";
  const last4 = value.slice(-4);
  return `•••• •••• ${last4}`;
}

export function maskIban(iban) {
  const value = String(iban ?? "").replace(/\s+/g, "").toUpperCase();
  if (!value) return "";
  const head = value.slice(0, 2);
  const last4 = value.slice(-4);
  return `${head}•• •••• ${last4}`;
}

/** Human label for a bank line, used in tables and alerts. */
export function bankLabel({ bankName, accountMasked, ibanMasked, swift }) {
  const parts = [bankName || "Bank"];
  if (accountMasked) parts.push(accountMasked);
  if (!accountMasked && ibanMasked) parts.push(ibanMasked);
  if (swift) parts.push(swift);
  return parts.filter(Boolean).join(" · ");
}
