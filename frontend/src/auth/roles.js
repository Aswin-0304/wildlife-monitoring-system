// The four roles of SRS section 2.2. This only decides what the screens show: the server enforces every permission.
// Accounts made before the four-role model are moved to it by the backend; the old names are still understood here.
const FROM_BACKEND = { ADMIN: 'EXECUTIVE_ADMIN', FOREST_OFFICER: 'RANGER' };
const LABELS = { SUPER_ADMIN: 'Super Admin', EXECUTIVE_ADMIN: 'Executive Admin', FOREST_ADMIN: 'Forest Admin', RANGER: 'Ranger' };

const CAN = {
  // Looks after Executive Admin accounts and sees no forest data, so it never overlaps with the Executive Admin.
  SUPER_ADMIN: ['accounts', 'account-history'],
  // Every forest, every station, every setting, and the accounts below it.
  EXECUTIVE_ADMIN: ['company', 'forest-data', 'administration', 'reports', 'accounts', 'account-history'],
  // Assigned forests only, and the Rangers in them.
  FOREST_ADMIN: ['forest-data', 'reports', 'accounts'],
  RANGER: ['forest-data'],
};

export const ROLE_ORDER = ['SUPER_ADMIN', 'EXECUTIVE_ADMIN', 'FOREST_ADMIN', 'RANGER'];
export const roleOf = (user) => { const role = FROM_BACKEND[user?.role] || user?.role; return LABELS[role] ? role : null; };
export const roleLabel = (role) => LABELS[FROM_BACKEND[role] || role] || 'Unknown role';
export const can = (user, action) => (CAN[roleOf(user)] || []).includes(action);
