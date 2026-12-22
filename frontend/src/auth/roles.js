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

// Operational actions of the SRS 2.2 matrix. Admins of the forest may always; a Ranger only when a Forest Admin granted
// the permission named here (null: never). The server checks the same rules.
const OPERATIONS = {
  verify: 'VERIFY_DETECTIONS',          // Confirm / Wrong Species
  flag: 'FLAG_NODES',                   // Flag node to site
  repairs: 'MANAGE_REPAIRS',            // create and update repair work orders
  technician: null,                     // assign an external technician
  devices: null,                        // assign, remove, block, unblock, replace devices
  'site-settings': 'SITE_SETTINGS',     // site operational settings
};
export function allowed(user, action) {
  const role = roleOf(user);
  if (!(action in OPERATIONS)) return false;
  if (role === 'EXECUTIVE_ADMIN' || role === 'FOREST_ADMIN') return true;
  return role === 'RANGER' && OPERATIONS[action] !== null && (user?.permissions || []).includes(OPERATIONS[action]);
}
/** Audit Log readers: the Super Admin (Executive Admin account events), the Executive Admin, and Forest Admins (own forests). */
export const readsAudit = (user) => ['SUPER_ADMIN', 'EXECUTIVE_ADMIN', 'FOREST_ADMIN'].includes(roleOf(user));
/** Creating and editing forests, and moving base stations between them: the Executive Admin only. */
export const managesForests = (user) => roleOf(user) === 'EXECUTIVE_ADMIN';
