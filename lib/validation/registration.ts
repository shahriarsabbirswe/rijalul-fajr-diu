import { z } from 'zod';
import { normalizeBdPhone } from '@/lib/phone';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstValue(source: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key];
  }
  return undefined;
}

function locationValue(value: unknown): unknown {
  if (!isRecord(value)) return value;
  return firstValue(value, 'id', 'code', 'name', 'name_en', 'name_bn', 'name_ar', 'value');
}

function normalizeRegistrationInput(value: unknown): unknown {
  if (!isRecord(value)) return value;

  return {
    fullName: firstValue(value, 'fullName', 'full_name'),
    department: value.department,
    hallId: locationValue(firstValue(value, 'hallId', 'hall_id', 'hall', 'location')),
    hallBlock: firstValue(value, 'hallBlock', 'hall_block', 'block'),
    floorNumber: firstValue(value, 'floorNumber', 'floor_number', 'floor'),
    phoneNumber: firstValue(value, 'phoneNumber', 'phone_number', 'phone'),
    preferredLocale: firstValue(value, 'preferredLocale', 'preferred_language'),
    participationPreference: firstValue(
      value,
      'participationPreference',
      'participation_preference'
    ),
    wakeupPreference: firstValue(value, 'wakeupPreference', 'wakeup_preference'),
    preferredWakeupTime: firstValue(value, 'preferredWakeupTime', 'preferred_wakeup_time'),
    preferredContactMethod: firstValue(value, 'preferredContactMethod', 'preferred_contact_method'),
    roomNumber: firstValue(value, 'roomNumber', 'room_number'),
    privacyConsent: firstValue(value, 'privacyConsent', 'privacy_consent', 'consent'),
  };
}

const registrationPayloadSchema = z.object({
    fullName: z.string().trim().min(2, 'nameMin').max(120, 'nameMax'),
    department: z.string().trim().min(2, 'departmentRequired').max(100),
    hallId: z.string().trim().min(1, 'hallRequired').max(200, 'hallRequired'),
    hallBlock: z.preprocess(
      (value) =>
        typeof value === 'string'
          ? value.trim()
            ? value.trim().toUpperCase()
            : undefined
          : value,
      z.enum(['A', 'B', 'C'], { invalid_type_error: 'hallBlockRequired' }).optional()
    ),
    floorNumber: z.preprocess(
      (value) => {
        if (value === undefined || value === null || value === '') return undefined;
        return typeof value === 'string' ? Number(value) : value;
      },
      z
        .number({ invalid_type_error: 'floorInvalid' })
        .int('floorInvalid')
        .min(1, 'floorInvalid')
        .max(25, 'floorInvalid')
        .optional()
    ),
    phoneNumber: z.preprocess(
      (value) => {
        if (typeof value !== 'string') return value;
        return normalizeBdPhone(value) ?? value.trim();
      },
      z.string().regex(/^01[3-9]\d{8}$/, 'phoneInvalid')
    ),
    preferredLocale: z.enum(['en', 'bn', 'ar']),
    participationPreference: z.enum(['regular', 'volunteer', 'both']),
    wakeupPreference: z.enum(['caller', 'receiver', 'both', 'none']),
    preferredWakeupTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'wakeupTimeInvalid')
      .optional(),
    preferredContactMethod: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.enum(['phone_call', 'whatsapp', 'in_person_room']).optional()
    ),
    roomNumber: z.preprocess(
      (value) => (typeof value === 'string' ? value.trim() : value),
      z.string().max(20, 'roomNumberMax').optional()
    ),
    privacyConsent: z.literal(true, {
      errorMap: () => ({ message: 'privacyConsentRequired' }),
    }),
  }).superRefine((data, context) => {
    if (
      data.preferredContactMethod === 'in_person_room' &&
      !data.roomNumber
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['roomNumber'],
        message: 'roomNumberRequired',
      });
    }

    if (data.wakeupPreference === 'none') return;

    if (!data.preferredWakeupTime) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['preferredWakeupTime'],
        message: 'wakeupTimeRequired',
      });
    }
    if (!data.preferredContactMethod) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['preferredContactMethod'],
        message: 'contactMethodRequired',
      });
    }
  });

export const registrationSchema = z.preprocess(
  normalizeRegistrationInput,
  registrationPayloadSchema
);

export type RegistrationInput = z.infer<typeof registrationPayloadSchema>;

export const feedbackSchema = z.object({
  category: z.enum(['suggestion', 'question', 'wakeup_support', 'privacy_request']),
  isAnonymous: z.boolean().default(false),
  senderName: z.string().trim().max(120).optional(),
  message: z.string().trim().min(5, 'messageMin').max(2000, 'messageMax'),
});

export type FeedbackInput = z.infer<typeof feedbackSchema>;
