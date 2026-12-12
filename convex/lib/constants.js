// Role groups. Backend authorization is enforced against these, never only
// by hiding frontend buttons.
export const ALL_ROLES = ["owner", "admin", "finance_manager", "accountant", "viewer"];

export const MANAGEMENT_ROLES = ["owner", "admin"];
export const APPROVER_ROLES = ["owner", "admin", "finance_manager"];
export const PAYMENT_CREATOR_ROLES = ["owner", "admin", "finance_manager", "accountant"];
export const BANK_REVIEWER_ROLES = ["owner", "admin", "finance_manager"];
export const AUDIT_VIEWER_ROLES = ["owner", "admin", "finance_manager"];
export const EMAIL_ADMIN_ROLES = ["owner", "admin"];

export const ROLE_LABELS = {
  owner: "Owner",
  admin: "Administrator",
  finance_manager: "Finance Manager",
  accountant: "Accountant",
  viewer: "Viewer",
};

export const PAYMENT_STATUS_LABELS = {
  draft: "Draft",
  pending_approval: "Pending approval",
  under_review: "Under review",
  on_hold: "On hold",
  rejected: "Rejected",
  approved: "Approved",
  cancelled: "Cancelled",
};

export const SUPPLIER_STATUS_LABELS = {
  unverified: "Unverified",
  pending_verification: "Pending verification",
  verified: "Verified",
  suspended: "Suspended",
  bank_under_review: "Bank details under review",
};
