-- Phase 1 reference data: roles, Phase 1 permissions, default grants, counties.
-- Later phases add their own permissions in their own migrations.

INSERT INTO roles (key, name, description, is_staff, sort_order) VALUES
  ('super_admin',      'Super Administrator',   'Full system control', TRUE, 1),
  ('clinic_admin',     'Clinic Administrator',  'Daily clinic operations', TRUE, 2),
  ('medical_director', 'Medical Director',      'Clinical oversight', TRUE, 3),
  ('psychiatrist',     'Psychiatrist',          'Psychiatric consultations and clinical records', TRUE, 4),
  ('psychologist',     'Psychologist',          'Psychological assessments and treatment', TRUE, 5),
  ('counselor',        'Counselor',             'Counseling and follow-up', TRUE, 6),
  ('nurse',            'Nurse',                 'Patient intake, triage and nursing records', TRUE, 7),
  ('lab_technician',   'Laboratory Technician', 'Laboratory requests and results', TRUE, 8),
  ('finance_officer',  'Finance Officer',       'Billing and financial records', TRUE, 9),
  ('receptionist',     'Receptionist',          'Registration and appointment scheduling', TRUE, 10),
  ('patient',          'Patient',               'Personal health dashboard and digital clinic access', FALSE, 11);

INSERT INTO permissions (key, name, description, category, phase, sort_order) VALUES
  ('patients.register',          'Register patients',           'Register walk-in and assisted patients', 'Patients', 1, 1),
  ('patients.view',              'View patient profiles',       'Search and open patient profiles that are not marked confidential', 'Patients', 1, 2),
  ('patients.view_confidential', 'View confidential patients',  'See patients who asked for restricted access', 'Patients', 1, 3),
  ('patients.update',            'Update patient details',      'Edit demographic and contact details', 'Patients', 1, 4),
  ('dashboard.admin',            'Admin dashboard',             'See clinic-wide statistics', 'Reports', 1, 5),
  ('reports.download',           'Download reports',            'Download aggregated reports (CSV)', 'Reports', 1, 6),
  ('staff.manage',               'Manage staff accounts',       'Create, deactivate and reset staff accounts', 'Administration', 1, 7),
  ('roles.manage',               'Edit role permissions',       'Change which permissions each role has', 'Administration', 1, 8),
  ('audit.view',                 'View audit log',              'See who accessed or changed records', 'Administration', 1, 9);

INSERT INTO role_permissions (role_key, permission_key) VALUES
  -- Super Administrator: everything
  ('super_admin', 'patients.register'), ('super_admin', 'patients.view'),
  ('super_admin', 'patients.view_confidential'), ('super_admin', 'patients.update'),
  ('super_admin', 'dashboard.admin'), ('super_admin', 'reports.download'),
  ('super_admin', 'staff.manage'), ('super_admin', 'roles.manage'), ('super_admin', 'audit.view'),
  -- Clinic Administrator
  ('clinic_admin', 'patients.register'), ('clinic_admin', 'patients.view'),
  ('clinic_admin', 'patients.update'), ('clinic_admin', 'dashboard.admin'),
  ('clinic_admin', 'reports.download'), ('clinic_admin', 'staff.manage'),
  -- Medical Director
  ('medical_director', 'patients.view'), ('medical_director', 'patients.view_confidential'),
  ('medical_director', 'dashboard.admin'), ('medical_director', 'reports.download'),
  ('medical_director', 'audit.view'),
  -- Clinicians
  ('psychiatrist', 'patients.view'),
  ('psychologist', 'patients.view'),
  ('counselor', 'patients.view'),
  -- Nurse
  ('nurse', 'patients.register'), ('nurse', 'patients.view'), ('nurse', 'patients.update'),
  -- Receptionist
  ('receptionist', 'patients.register'), ('receptionist', 'patients.view'), ('receptionist', 'patients.update');

INSERT INTO counties (name) VALUES
  ('Bomi'), ('Bong'), ('Gbarpolu'), ('Grand Bassa'), ('Grand Cape Mount'),
  ('Grand Gedeh'), ('Grand Kru'), ('Lofa'), ('Margibi'), ('Maryland'),
  ('Montserrado'), ('Nimba'), ('River Cess'), ('River Gee'), ('Sinoe');
