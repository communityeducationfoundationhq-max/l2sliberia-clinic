// Consent wording shown to patients, with versions recorded in consent_records.
// IMPORTANT: Letters to Strangers Liberia must have this wording reviewed by its
// clinical lead and legal adviser before launch. When the wording changes,
// change the version so the record shows which text each patient accepted.

export const CONSENTS = {
  privacy_policy: {
    version: '2026-12-v1',
    required: true,
    title: 'Privacy notice',
    points: [
      'Letters to Strangers Liberia keeps your information in a secure, encrypted database.',
      'Only staff who need your information to care for you can see it, and every time someone opens your record it is logged.',
      'We do not sell your information or share it with your school, employer or family without your permission, except where the law requires it or someone is in immediate danger.',
      'Reports we publish only use grouped numbers that cannot identify you.',
      'You can ask to see or correct your information at any time.',
    ],
  },
  informed_consent_care: {
    version: '2026-12-v1',
    required: true,
    title: 'Consent to receive mental health care',
    points: [
      'You agree to receive assessment and support from Letters to Strangers Liberia counselors and clinicians.',
      'Screening questionnaires help us understand your needs. They are not a diagnosis; a qualified professional reviews them.',
      'What you share is confidential. If we believe you or someone else is in immediate danger, we will act to keep people safe, and we will tell you when we do.',
      'You can stop care at any time.',
    ],
  },
  digital_care: {
    version: '2026-12-v1',
    required: true,
    title: 'Consent to care by phone and online',
    points: [
      'Some care happens by phone call, video, chat or SMS.',
      'Please join sessions from a private place where others cannot hear.',
      'Online and phone care has limits. In an emergency, call 9898 or go to the nearest health facility.',
    ],
  },
  sms_contact: {
    version: '2026-12-v1',
    required: false,
    title: 'SMS reminders',
    points: [
      'We may send you short SMS messages about appointments and follow-up.',
      'Messages are worded discreetly and never mention mental health.',
    ],
  },
};

export const CRISIS_LINE = '9898';
