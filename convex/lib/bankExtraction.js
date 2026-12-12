// Deterministic bank-detail extraction from supplier email text.
//
// The goal is not to be a perfect parser: it is to recognize common bank-detail
// formats, and when uncertain say so (confidence / ambiguous), so the caller
// creates a human-review case instead of assuming the email is safe.
// No AI is involved here; AI analysis is advisory and cannot override this.

export const NIGERIAN_BANKS = [
  "Guaranty Trust Bank", "GTBank", "GT Bank", "Zenith Bank", "Access Bank",
  "First Bank of Nigeria", "First Bank", "United Bank for Africa", "UBA",
  "Union Bank", "Sterling Bank", "Wema Bank", "Fidelity Bank", "Polaris Bank",
  "Stanbic IBTC", "Ecobank", "First City Monument Bank", "FCMB",
  "Providus Bank", "Kuda Bank", "Kuda", "Moniepoint", "Opay", "PalmPay",
  "Keystone Bank", "Heritage Bank", "Unity Bank", "Premium Trust Bank",
  "Parallex Bank", "Citibank Nigeria", "Standard Chartered",
];

export const INTERNATIONAL_BANKS = [
  "HSBC", "Barclays", "JPMorgan Chase", "JP Morgan", "Bank of America",
  "Wells Fargo", "Citibank", "Deutsche Bank", "BNP Paribas", "Santander",
  "UniCredit", "DBS Bank", "Standard Bank", "Absa", "Nedbank",
  "Industrial and Commercial Bank of China", "ICBC", "Hang Seng Bank",
];

const KNOWN_BANKS = [...NIGERIAN_BANKS, ...INTERNATIONAL_BANKS]
  .sort((a, b) => b.length - a.length);

const PAYMENT_LANGUAGE = [
  "invoice", "payment", "pay", "remit", "remittance", "wire", "transfer",
  "beneficiary", "deposit", "proforma", "purchase order", "settlement",
];

const CHANGE_LANGUAGE = [
  "new bank", "new account", "bank details", "account details", "banking details",
  "changed our bank", "change of bank", "account has changed", "updated bank",
  "update our bank", "instead of", "previously", "old account", "from now on",
  "henceforth", "new beneficiary",
];

/** Strip separators and uppercase for comparison. */
export function normalizeAccount(value) {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Normalize a bank name for equality checks. */
export function normalizeBankName(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, " ");
}

/** IBAN mod-97 validation (ISO 13616). */
export function isValidIban(iban) {
  const s = normalizeAccount(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const val = /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55;
    remainder = (remainder * (val > 9 ? 100 : 10) + val) % 97;
  }
  return remainder === 1;
}

function unique(values) {
  return [...new Set(values)];
}

function findIbans(text) {
  const upper = text.toUpperCase();
  // Groups of 4, optionally separated by spaces or hyphens.
  const re = /\b([A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){2,7}(?:[ -]?[A-Z0-9]{1,3})?)\b/g;
  const found = [];
  let m;
  while ((m = re.exec(upper)) !== null) {
    const compact = normalizeAccount(m[1]);
    if (isValidIban(compact)) found.push(compact);
  }
  return unique(found);
}

function findSwifts(text) {
  const found = [];
  const re = /(?:swift|bic|sort\s*code|routing)[^A-Z0-9]{0,40}([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/gi;
  let m;
  while ((m = re.exec(text)) !== null) found.push(m[1].toUpperCase());
  // Also "Bank: X ... SWIFT: ABCDNGLA"
  const re2 = /\b([A-Z]{6}[A-Z0-9]{2}[A-Z0-9]{3})\b/g;
  while ((m = re2.exec(text.toUpperCase())) !== null) {
    if (/\b(SWIFT|BIC)\b/.test(text.toUpperCase().slice(Math.max(0, m.index - 60), m.index))) {
      found.push(m[1]);
    }
  }
  return unique(found);
}

function findAccountNumbers(text) {
  const found = [];
  const labelRe = /(?:account\s*(?:number|no\.?|#|num)|acct\s*(?:no\.?|number)?|a\/c\s*(?:no\.?)?|bank\s*account|beneficiary\s*account)\s*[:#\-]?\s*([0-9][0-9 \-]{6,30}[0-9])/gi;
  let m;
  while ((m = labelRe.exec(text)) !== null) {
    const digits = m[1].replace(/[^0-9]/g, "");
    if (digits.length >= 8 && digits.length <= 34) found.push(digits);
  }
  // Bare numbers on a line that clearly talks about paying/transferring.
  for (const line of text.split(/\r?\n/)) {
    if (!/(transfer|pay|remit|send|wire|deposit)/i.test(line)) continue;
    const bare = line.match(/\b\d{10}\b|\b\d{8,17}\b/g) ?? [];
    for (const candidate of bare) {
      if (candidate.length >= 8 && candidate.length <= 34) found.push(candidate);
    }
  }
  return unique(found);
}

function findBankName(text) {
  const upper = text.toUpperCase();
  const hits = KNOWN_BANKS.filter((bank) => upper.includes(bank.toUpperCase()));
  if (hits.length) return hits[0];
  const labelled = text.match(/bank(?:\s*name)?\s*[:\-]\s*([A-Za-z][A-Za-z&.'\- ]{2,40})/i);
  return labelled ? labelled[1].trim().replace(/\s{2,}/g, " ") : "";
}

function findAccountHolder(text) {
  const m = text.match(
    /(?:account\s*(?:name|holder)|beneficiary(?:\s*name)?|payee(?:\s*name)?)\s*[:\-]\s*([^\n\r]{2,80})/i,
  );
  if (!m) return "";
  return m[1]
    .replace(/\s{2,}/g, " ")
    .replace(/\b(bank|swift|iban|sort code|routing)\b.*$/i, "")
    .trim()
    .slice(0, 80);
}

/**
 * Extract bank details from an email body.
 * Returns candidate values plus a 0-100 confidence and the signals used.
 */
export function extractBankDetails(emailText) {
  const text = String(emailText ?? "");
  const signals = [];

  const ibans = findIbans(text);
  const accounts = findAccountNumbers(text);
  const swifts = findSwifts(text);
  const bankName = findBankName(text);
  const accountHolder = findAccountHolder(text);

  const lower = text.toLowerCase();
  const paymentLanguage = PAYMENT_LANGUAGE.filter((k) => lower.includes(k));
  const changeLanguage = CHANGE_LANGUAGE.filter((k) => lower.includes(k));

  const ambiguousAccounts = accounts.length > 1 || ibans.length > 1;
  const accountNumber = accounts.length === 1 ? accounts[0] : accounts[0] ?? "";
  const iban = ibans.length === 1 ? ibans[0] : ibans[0] ?? "";

  let confidence = 0;
  if (accounts.length > 0) {
    confidence += accounts[0].length === 10 ? 40 : 35;
    signals.push("account_number_pattern");
    if (accounts[0].length === 10) signals.push("nigerian_10_digit_account");
  }
  if (ibans.length > 0) {
    confidence += 40;
    signals.push("valid_iban");
  }
  if (swifts.length > 0) {
    confidence += 10;
    signals.push("swift_bic");
  }
  if (bankName) {
    confidence += 15;
    signals.push("bank_name");
  }
  if (accountHolder) {
    confidence += 10;
    signals.push("account_holder");
  }
  if (paymentLanguage.length) {
    confidence += 5;
    signals.push("payment_language");
  }
  if (changeLanguage.length) {
    confidence += 5;
    signals.push("change_language");
  }
  if (ambiguousAccounts) {
    confidence -= 30;
    signals.push("ambiguous_multiple_accounts");
  }
  if (accounts.length === 0 && ibans.length === 0) {
    signals.push("no_bank_details_found");
  }
  confidence = Math.max(0, Math.min(100, confidence));

  return {
    hasBankDetails: accounts.length > 0 || ibans.length > 0,
    hasPaymentLanguage: paymentLanguage.length > 0,
    hasChangeLanguage: changeLanguage.length > 0,
    bankName,
    accountNumber,
    iban,
    swift: swifts[0] ?? "",
    accountHolder,
    accountCandidates: accounts,
    ibanCandidates: ibans,
    swiftCandidates: swifts,
    ambiguous: ambiguousAccounts,
    confidence,
    signals,
    paymentKeywords: paymentLanguage,
    changeKeywords: changeLanguage,
  };
}

/**
 * Pure comparison used by tests and as a fallback when both sides are known.
 * In production the account/IBAN comparison uses keyed fingerprints instead
 * of plaintext (see supplierBankAccounts).
 */
export function compareBankDetails(trusted, extracted) {
  const changes = [];
  const fields = ["bankName", "accountNumber", "iban", "swift", "accountHolder"];
  for (const field of fields) {
    const a = field === "bankName"
      ? normalizeBankName(trusted[field])
      : normalizeAccount(trusted[field]);
    const b = field === "bankName"
      ? normalizeBankName(extracted[field])
      : normalizeAccount(extracted[field]);
    if (a && b && a !== b) changes.push({ field, from: trusted[field], to: extracted[field] });
  }
  return { changed: changes.length > 0, changes };
}

/** Guess which supplier an email is about. */
export function matchSupplierText(text, suppliers) {
  const haystack = String(text ?? "").toLowerCase();
  const matches = [];
  for (const supplier of suppliers) {
    const name = supplier.name.toLowerCase();
    if (haystack.includes(name)) {
      matches.push({ supplier, reason: "supplier_name_in_text" });
      continue;
    }
    const emails = (supplier.emailAddresses ?? []).map((e) => e.toLowerCase());
    if (emails.some((e) => e && haystack.includes(e))) {
      matches.push({ supplier, reason: "supplier_email_in_text" });
    }
  }
  return matches;
}

/** Match an email sender against supplier contact addresses. */
export function matchSupplierBySender(sender, suppliers) {
  const normalized = String(sender ?? "").toLowerCase().trim();
  if (!normalized) return null;
  for (const supplier of suppliers) {
    const emails = (supplier.emailAddresses ?? []).map((e) => e.toLowerCase().trim());
    if (emails.includes(normalized)) return supplier;
  }
  return null;
}
