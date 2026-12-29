import { STATION_APP } from '../build.js';
import { workspace } from '../settings/workspace.js';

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
// Role names can be changed; only the wording changes, never the rights. The Executive Admin names the Ranger and Forest Admin
// roles for the company, and a forest may have its own Ranger name (set by its Forest Admin). Given the account's forests,
// a Ranger shows its forests' name when they all agree, and the company name otherwise.
export function roleLabel(role, forests) {
  const key = FROM_BACKEND[role] || role, names = workspace();
  if (key === 'FOREST_ADMIN') return names.forestAdminTitle || LABELS.FOREST_ADMIN;
  if (key !== 'RANGER') return LABELS[key] || 'Unknown role';
  const company = names.rangerTitle || LABELS.RANGER, own = names.forestRangerTitles || {};
  const titles = [...new Set((forests || []).map((forest) => own[forest] || company))];
  return titles.length === 1 ? titles[0] : company;
}
export const can = (user, action) => (CAN[roleOf(user)] || []).includes(action);

// Operational actions of the SRS 2.2 matrix. Admins of the forest may always; a Ranger only when a Forest Admin granted
// the permission named here (null: never). The server checks the same rules.
const OPERATIONS = {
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
/** Users and Audit Log: on the website for everyone who has them; in the station application for the Super Admin and Executive Admin only. */
export const hasAdminPages = (user) => !STATION_APP || can(user, 'account-history');
/** Audit Log readers: the Super Admin (Executive Admin account events), the Executive Admin, and Forest Admins (own forests). */
export const readsAudit = (user) => ['SUPER_ADMIN', 'EXECUTIVE_ADMIN', 'FOREST_ADMIN'].includes(roleOf(user));
/** Confirm / Wrong Species on detections (FR-DET-006 to 009): the Executive Admin only (user decision, 2026-12-26). */
export const reviewsDetections = (user) => roleOf(user) === 'EXECUTIVE_ADMIN';
/** Creating and editing forests, and moving base stations between them: the Executive Admin only. */
export const managesForests = (user) => roleOf(user) === 'EXECUTIVE_ADMIN';
