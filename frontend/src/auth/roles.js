// The four roles of SRS section 2.2. This only decides what the screens show: the server must enforce every permission.
// The backend still has two roles, so they are translated here. When it returns the four names, nothing else changes.
const FROM_BACKEND = { ADMIN: 'EXECUTIVE_ADMIN', FOREST_OFFICER: 'RANGER' };
const LABELS = { SUPER_ADMIN: 'Super Admin', EXECUTIVE_ADMIN: 'Executive Admin', FOREST_ADMIN: 'Forest Admin', RANGER: 'Ranger' };

const CAN = {
  // Every forest, every station, every setting.
  EXECUTIVE_ADMIN: ['company', 'forest-data', 'administration'],
  // Assigned forests only.
  FOREST_ADMIN: ['forest-data'],
  RANGER: ['forest-data'],
  // Looks after Executive Admin accounts and sees no forest data, so it never overlaps with the Executive Admin.
  SUPER_ADMIN: [],
};

export const roleOf = (user) => { const role = FROM_BACKEND[user?.role] || user?.role; return LABELS[role] ? role : null; };
export const roleLabel = (role) => LABELS[FROM_BACKEND[role] || role] || 'Unknown role';
export const can = (user, action) => (CAN[roleOf(user)] || []).includes(action);
