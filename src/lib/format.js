export function money(amount, currency = "NGN") {
  const value = Number(amount);
  if (!Number.isFinite(value)) return String(amount ?? "");
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString()}`;
  }
}

export function timeAgo(timestamp) {
  if (!timestamp) return "—";
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function dateTime(timestamp) {
  if (!timestamp) return "—";
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function initials(name) {
  return String(name ?? "?")
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function titleCase(value) {
  return String(value ?? "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Turn a Convex error into one readable line for the UI. */
export function cleanError(error) {
  const message = error?.message ?? String(error);
  const marker = "Uncaught Error: ";
  const index = message.indexOf(marker);
  const raw = index >= 0 ? message.slice(index + marker.length) : message;
  const line = raw.split("\n").find((l) => l.trim()) ?? "Something went wrong";
  return line.replace(/^Error:\s*/, "").replace(/^\[Request ID: [^\]]+\]\s*Server Error\s*/, "");
}
