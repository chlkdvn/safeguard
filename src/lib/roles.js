export const ROLE_LABELS = {
  owner: "Owner",
  admin: "Administrator",
  finance_manager: "Finance Manager",
  accountant: "Accountant",
  viewer: "Viewer",
};

export const MANAGEMENT = ["owner", "admin"];
export const APPROVERS = ["owner", "admin", "finance_manager"];
export const CREATORS = ["owner", "admin", "finance_manager", "accountant"];
export const REVIEWERS = ["owner", "admin", "finance_manager"];
export const AUDIT_VIEWERS = ["owner", "admin", "finance_manager"];
export const ALL_ROLES = ["owner", "admin", "finance_manager", "accountant", "viewer"];
export const INVITABLE_ROLES = ["admin", "finance_manager", "accountant", "viewer"];

export function can(role, allowed) {
  return Boolean(role) && allowed.includes(role);
}

export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}
