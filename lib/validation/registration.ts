import { z } from 'zod';

export const registrationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'nameMin').max(120, 'nameMax'),
    department: z.string().trim().min(2, 'departmentRequired').max(100),
    hallId: z.string().uuid('hallRequired'),
    floorNumber: z.coerce.number().int().min(1).max(25).optional(),
    phoneNumber: z
      .string()
      .trim()
      .regex(/^01[3-9]\d{8}$/, 'phoneInvalid'),
    preferredLocale: z.enum(['en', 'bn', 'ar']),
    participationPreference: z.enum(['regular', 'volunteer', 'both']),
    volunteerInterest: z.boolean().default(false),
    wakeupPreference: z.enum(['caller', 'seeker', 'both', 'none']),
    privacyConsent: z.literal(true, {
      errorMap: () => ({ message: 'privacyConsentRequired' }),
    }),
    wakeupConsent: z.boolean().default(false),
  })
  .refine(
    (data) => data.wakeupPreference === 'none' || data.wakeupConsent === true,
    {
      path: ['wakeupConsent'],
      message: 'wakeupConsentRequired',
    }
  );

export type RegistrationInput = z.infer<typeof registrationSchema>;

export const feedbackSchema = z.object({
  category: z.enum(['suggestion', 'question', 'wakeup_support', 'privacy_request']),
  isAnonymous: z.boolean().default(false),
  senderName: z.string().trim().max(120).optional(),
  message: z.string().trim().min(5, 'messageMin').max(2000, 'messageMax'),
});

export type FeedbackInput = z.infer<typeof feedbackSchema>;
