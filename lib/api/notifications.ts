/**
 * Notification endpoints — candidate-facing emails triggered by HR actions.
 * Delivery is best-effort on the backend; the response says whether the email
 * was queued ({sent:true}) or why it was skipped.
 */

import { http } from '@/lib/http/client';
import { ScheduleType } from '@/types';

export interface ScheduleEmailResult {
  sent: boolean;
  reason?: 'not_configured' | 'no_recipient';
}

export function sendScheduleEmail(input: {
  to: string;
  candidateName: string;
  type: ScheduleType;
  dateTimeIso: string;
  notes?: string;
  // The backend re-reads the candidate by this id and blocks the send if `to`
  // doesn't match their current email on file (a recycled/collided candidate
  // id can carry a stale email) — see the 2026-12 ID-collision incident.
  // Omit only for non-candidate sends (e.g. employee/offboarding emails).
  candidateId?: string;
}): Promise<ScheduleEmailResult> {
  return http.post<ScheduleEmailResult>('/notifications/schedule-email', input);
}

export type TestEmailTemplate =
  | 'iq_invite'
  | 'iq_passed'
  | 'iq_failed'
  | 'assignment_invite'
  | 'assessment_invite'
  | 'assessment_passed'
  | 'assessment_failed'
  | 'doc_request'
  | 'offer_shortlisted'
  | 'offer_selected'
  | 'job_offer'
  | 'offer_letter'
  | 'office_invite'
  | 'appointment_letter';

/**
 * Send an HR-composed (and possibly edited) email — e.g. an interview invitation.
 * When event fields are provided, a Google Calendar invite (.ics) is attached so
 * the event lands on every attendee's calendar (organizer = HR account).
 */
export function sendCustomEmail(input: {
  to: string;
  subject: string;
  body: string;
  eventStartIso?: string;
  eventDurationMin?: number;
  eventSummary?: string;
  eventLocation?: string;
  eventDescription?: string;
  organizerEmail?: string;
  organizerName?: string;
  attendees?: string[];
  eventUid?: string;
  links?: { label: string; url: string }[];
  // Skip the default HR CC (candidate-only sends, e.g. the interview invite).
  noCc?: boolean;
  // Send from the plain notification address (notification@optiminastic.com)
  // instead of the general sender — for candidate-facing results emails
  // like a rejection.
  fromNotification?: boolean;
  // Optional file attachment (e.g. the offer-letter PDF), base64-encoded.
  attachmentName?: string;
  attachmentBase64?: string;
  attachmentType?: string;
  // See sendScheduleEmail above — omit only for non-candidate sends.
  candidateId?: string;
}): Promise<ScheduleEmailResult> {
  return http.post<ScheduleEmailResult>('/notifications/custom-email', input);
}

/** Send one of the online-test pipeline emails (invite links, pass/fail results). */
export function sendTestEmail(input: {
  to: string;
  candidateName: string;
  template: TestEmailTemplate;
  testUrl?: string;
  position?: string;
  score?: string;
  durationMin?: number;
  dateTimeIso?: string;
  salary?: string;
  // See sendScheduleEmail above — omit only for non-candidate sends.
  candidateId?: string;
}): Promise<ScheduleEmailResult> {
  return http.post<ScheduleEmailResult>('/notifications/test-email', input);
}
