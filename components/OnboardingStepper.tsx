'use client';

import React, { useMemo, useState } from 'react';
import {
  FileSignature,
  PenLine,
  FileText,
  ShieldCheck,
  Fingerprint,
  CalendarCheck,
  DoorOpen,
  Mail,
  BadgeCheck,
  Check,
  CheckCircle2,
  XCircle,
  Send,
  Loader2,
  Clock4,
  Lock,
  ChevronDown,
  Eye,
  Download,
  Copy,
  RefreshCw,
  KeyRound,
  Laptop,
  UserCheck,
  Pencil,
  SkipForward,
  AlertTriangle,
} from 'lucide-react';
import { BGVRequirement, DocRequest, OnboardingChecklist, SentEmailLog } from '@/types';
import {
  useCandidates,
  useBgvs,
  useUpdateBgv,
  useStartBgv,
  useJoiningConfirmations,
} from '@/features/candidates/hooks';
import { useSentEmails } from '@/features/email/hooks';
import {
  claimsAcrossRequests,
  requiredFileDocTypes,
  submissionsAcrossRequests,
  supportsExtraction,
} from '@/lib/onboarding-docs';
import { useOngridOnboard, useOngridStatus, useOngridVerify } from '@/features/bgv/hooks';
import { sendCustomEmail } from '@/lib/api/notifications';
import { DatePicker } from '@/components/ui/date-picker';
import { Select } from './Select';
import {
  useDocRequests,
  useDocRequestMutations,
  isDocRequestLive,
} from '@/features/doc-requests/hooks';
import { SIGN_OFFER_TTL_HOURS, SIGNED_OFFER_DOC, signOfferPath } from '@/lib/sign-offer';
import {
  SIGN_APPOINTMENT_TTL_HOURS,
  SIGNED_APPOINTMENT_DOC,
  signAppointmentPath,
} from '@/lib/sign-appointment';
import { useDocuments, downloadDocument } from '@/features/documents/hooks';
import { documentPreviewUrl, uploadDocument, importDriveDocument } from '@/lib/api/documents';
import { PickedFile } from '@/components/ui/file-dropzone';
import {
  useOnboardingEmails,
  usePromoteFromOnboarding,
  OnboardingEmailKind,
} from '@/features/onboarding/hooks';
import { nowISO } from '@/lib/utils';
import { CLAIM_SECTIONS, sectionsFor, type ClaimDetails } from '@/lib/bgv-claim-fields';
import { useToast } from '@/components/Toaster';
import { OnboardingEmailComposer, type ComposerSeed } from '@/components/OnboardingEmailComposer';
import { SendOfferLetterModal } from '@/components/SendOfferLetterModal';
import { SendAppointmentLetterModal } from '@/components/SendAppointmentLetterModal';
import { SendJoiningDateModal } from '@/components/SendJoiningDateModal';
import { RequestDocumentsModal } from '@/components/RequestDocumentsModal';
import { StartBgvModal } from '@/components/StartBgvModal';
import { VerifyBgvReportModal } from '@/components/VerifyBgvReportModal';
import { RefreshButton } from '@/components/RefreshButton';
import { bgvCheckByCode, isCheckRunning, INTERN_BGV_CHECKS } from '@/lib/bgv-services';
import {
  buildOnboardingEmailDraft,
  buildBuddyEmailDraft,
  buildSignedLetterReuploadDraft,
} from '@/lib/onboarding-email-templates';
import { fetchRenderedTemplate } from '@/features/email-templates/hooks';
import { HR_EMAIL } from '@/lib/config';
import { useEmployees } from '@/features/employees/hooks';
import { useJobs } from '@/features/jobs/hooks';
import { resolveTrack, stepsFor } from '@/lib/onboarding-track';
import {
  SIGN_INTERNSHIP_TTL_HOURS,
  SIGNED_INTERNSHIP_DOC,
  signInternshipPath,
} from '@/lib/sign-internship';
import { SendInternshipLetterModal } from '@/components/SendInternshipLetterModal';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface OnboardingStepperProps {
  checklist: OnboardingChecklist;
}

type StageAction =
  | { kind: 'email'; emailKind: OnboardingEmailKind; cta: string }
  | { kind: 'mark-signed'; cta: string }
  | { kind: 'mark-signed-appointment'; cta: string }
  | { kind: 'mark-signed-internship'; cta: string }
  | { kind: 'request-docs'; cta: string }
  | { kind: 'start-bgv'; cta: string }
  | { kind: 'verify-bgv'; cta: string }
  | { kind: 'confirm-joining'; cta: string }
  | { kind: 'mark-arrived'; cta: string }
  | { kind: 'convert-employee'; cta: string }
  | { kind: 'allocation'; cta: string }
  | { kind: 'none' };

type StepState = 'done' | 'current' | 'todo';

// Per-stage icon colour shown once the step is DONE (greyscale otherwise) —
// same visual system as the candidate Recruitment Progress flow.
const STAGE_ICON_COLOR: Record<string, string> = {
  'Offer letter': 'bg-blue-50 text-blue-600',
  'Signed offer received': 'bg-violet-50 text-violet-600',
  'Joining Documents': 'bg-orange-50 text-orange-600',
  'Background verification': 'bg-purple-50 text-purple-600',
  'Joining date confirmation': 'bg-pink-50 text-pink-600',
  'First day': 'bg-green-50 text-green-600',
  'Appointment letter': 'bg-indigo-50 text-indigo-600',
  'Signed appointment letter': 'bg-violet-50 text-violet-600',
  Employee: 'bg-emerald-50 text-emerald-600',
  'Allocation of mail, system & desk': 'bg-cyan-50 text-cyan-600',
  // Intern track
  'Internship letter': 'bg-blue-50 text-blue-600',
  'Internship letter received': 'bg-violet-50 text-violet-600',
  'Joining date': 'bg-pink-50 text-pink-600',
  'Allocation of mail': 'bg-cyan-50 text-cyan-600',
};

// One-line subtitle under each stage name (collapsed row) — static, unlike
// `desc` which reflects live status.
const STAGE_NOTES: Record<string, string> = {
  'Offer letter': 'Send the formal offer for review & signature',
  'Signed offer received': 'Candidate returns their signed copy',
  'Joining Documents': 'Collect & verify joining paperwork',
  'Background verification': 'Run background checks via OnGrid',
  'Joining date confirmation': 'Confirm & share the first working day',
  'First day': "Candidate's first day at the office",
  'Appointment letter': 'Confirm full terms of employment',
  'Signed appointment letter': 'Candidate returns their signed copy',
  Employee: 'Convert into the employee directory',
  'Allocation of mail, system & desk': 'Set up email, system/desk, and an onboarding buddy',
  // Intern track
  'Internship letter': 'Send the internship letter for signature',
  'Internship letter received': 'Intern returns their signed copy',
  'Joining date': 'Email the first working day & office address',
  'Allocation of mail': 'Set up their company mailbox',
};

// "Times emailed" badge (top corner of the step icon) — the sentEmails
// templateTitle(s) each stage's send is logged under (see useOnboardingEmails
// / RequestDocumentsModal).
const STAGE_EMAIL_TITLES: Record<string, string[]> = {
  'Offer letter': ['Offer letter sent'],
  'Joining Documents': ['Joining documents requested'],
  'Joining date confirmation': ['Joining date confirmation'],
  'Appointment letter': ['Appointment letter sent'],
  // Intern track
  'Internship letter': ['Internship letter sent'],
  'Joining date': ['Joining date confirmation'],
};

const fmtDate = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';

/** How long the signed-offer upload link stays live: "Expires in 71h 12m" / "Link expired". */
const fmtLinkExpiry = (iso: string): string => {
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return '';
  if (ms <= 0) return 'Link expired';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `Expires in ${h}h ${m}m` : `Expires in ${m}m`;
};

/** Which signed letter a re-upload request is about. */
type SignedLetter = 'offer' | 'appointment' | 'internship';

/**
 * The signed offer/appointment upload link to act on. Sending the letter mints a
 * fresh link every time, so the newest request is often an empty one the
 * candidate never opened — prefer whichever request actually carries their
 * upload, and fall back to the newest when nothing has been uploaded yet.
 */
const pickLetterRequest = (
  requests: DocRequest[],
  candidateId: string,
  kind: NonNullable<DocRequest['kind']>,
): DocRequest | undefined =>
  requests
    .filter(r => r.candidateId === candidateId && r.kind === kind)
    .sort(
      (a, b) =>
        (b.submissions?.length ?? 0) - (a.submissions?.length ?? 0) ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];

export function OnboardingStepper({ checklist }: OnboardingStepperProps) {
  const toast = useToast();
  const { data: candidates = [] } = useCandidates();
  const { data: requests = [] } = useDocRequests();
  const { data: bgvs = [] } = useBgvs();
  const { data: joiningConfirmations = [] } = useJoiningConfirmations();
  const { data: sentEmails = [] } = useSentEmails();
  const { data: employees = [] } = useEmployees();
  const {
    sendComposed,
    markOfferSigned,
    markAppointmentSigned,
    markInternshipSigned,
    markJoiningDocsSkipped,
    markBgvSkipped,
    setSkippedSteps,
    markFirstDayArrived,
    saveAllocationEmail,
    saveSystemDesk,
    sendBuddyAssignment,
  } = useOnboardingEmails();
  const {
    create: createDocRequest,
    reactivate: reactivateDocRequest,
    verify: verifyDocRequest,
  } = useDocRequestMutations();
  const updateBgv = useUpdateBgv();
  const startBgv = useStartBgv();
  const ongridOnboard = useOngridOnboard();
  const ongridVerify = useOngridVerify();
  const promote = usePromoteFromOnboarding();

  // Only one step accordion is open at a time. `null` = the user hasn't chosen
  // yet, so it defaults to the current step; `-1` = explicitly none.
  const [openStep, setOpenStep] = useState<number | null>(null);
  const [composer, setComposer] = useState<(ComposerSeed & { kind: OnboardingEmailKind }) | null>(
    null,
  );
  // Separate composer for the "documents invalid" email sent when HR rejects a BGV.
  const [validateEmail, setValidateEmail] = useState<ComposerSeed | null>(null);
  const [sendingValidate, setSendingValidate] = useState(false);
  // HR's escape hatch for the candidate who never responds. Deliberately not
  // persisted: it unblocks this session, and the next person to open the step
  // sees the gate again rather than inheriting someone else's decision.
  const [validationOverridden, setValidationOverridden] = useState(false);
  const [selectChecksOpen, setSelectChecksOpen] = useState(false);
  // The offer letter uses a richer modal (attachment + signed-copy upload link).
  const [sendOfferOpen, setSendOfferOpen] = useState(false);
  const [sendAppointmentOpen, setSendAppointmentOpen] = useState(false);
  const [sendInternshipOpen, setSendInternshipOpen] = useState(false);
  // Editable request-documents email modal (To / Subject / Message).
  const [requestDocsOpen, setRequestDocsOpen] = useState(false);
  // "Start verification" check-picker (which BGV services to run).
  const [startBgvOpen, setStartBgvOpen] = useState(false);
  // When opened from a "Provide details & retry" button below (see "Didn't
  // start"), only that failed check is preselected instead of everything HR
  // has ever chosen — so the picker opens straight into just what's missing.
  const [retryCodes, setRetryCodes] = useState<string[] | null>(null);
  // "Mark BGV verified" report-upload modal.
  const [bgvReportModalOpen, setBgvReportModalOpen] = useState(false);
  // "Send joining date" modal (welcome email + public confirmation link).
  const [sendJoiningDateOpen, setSendJoiningDateOpen] = useState(false);
  // Re-activation duration picker for the joining-documents upload link.
  const [docReqHours, setDocReqHours] = useState(24);
  // "Request re-upload" on a signed letter: which letter's reason input is
  // open, what HR typed, and the composed email awaiting review.
  const [reuploadFor, setReuploadFor] = useState<SignedLetter | null>(null);
  const [reuploadReason, setReuploadReason] = useState('');
  const [reuploadSeed, setReuploadSeed] = useState<
    (ComposerSeed & { letter: SignedLetter; reason: string }) | null
  >(null);
  const [sendingReupload, setSendingReupload] = useState(false);

  // Allocation of mail, system & desk — local UI state for the 3 sub-steps.
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState(checklist.allocationEmail ?? '');
  const [editingSystemDesk, setEditingSystemDesk] = useState(false);
  const [systemNameInput, setSystemNameInput] = useState(checklist.systemName ?? '');
  const [systemPasswordInput, setSystemPasswordInput] = useState(checklist.systemPassword ?? '');
  const [systemNumberInput, setSystemNumberInput] = useState(checklist.systemNumber ?? '');
  const [deskNumberInput, setDeskNumberInput] = useState(checklist.deskNumber ?? '');
  const [buddyPickId, setBuddyPickId] = useState('');
  const [buddySeed, setBuddySeed] = useState<ComposerSeed | null>(null);

  const candidate = candidates.find(c => c.id === checklist.candidateId);
  // Only a fallback: the track is stamped on the record at creation. This
  // catches records created before that, and any created while the jobs list
  // was not yet cached.
  const { data: jobs = [] } = useJobs();
  // Which path this person is on. Stored on the record at creation; the posting
  // only supplies the default for records that predate it.
  const track = resolveTrack(
    checklist,
    jobs.find(j => j.id === candidate?.jobId),
  );
  // Resending mints a fresh link, so pick the request that actually holds the
  // candidate's uploads (most submissions / bank), not just the newest.
  const docRequest = requests
    .filter(r => r.candidateId === checklist.candidateId && r.kind !== 'signed-offer')
    .sort(
      (a, b) =>
        (b.submissions?.length ?? 0) +
        (b.bankDetails?.accountNumber ? 1 : 0) -
        ((a.submissions?.length ?? 0) + (a.bankDetails?.accountNumber ? 1 : 0)) ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];
  // What the candidate stated and uploaded, gathered across every link they
  // were sent rather than off the one request shown above. A re-issued link
  // leaves the earlier answers behind, and reading a single record is what put
  // HR in front of a blank form next to documents the candidate had filled in.
  const claims = useMemo(
    () => claimsAcrossRequests(requests, checklist.candidateId),
    [requests, checklist.candidateId],
  );
  const allSubmissions = useMemo(
    () =>
      Array.from(submissionsAcrossRequests(requests, checklist.candidateId).values()).map(
        held => held.sub,
      ),
    [requests, checklist.candidateId],
  );

  // Only the documents OCR can read are the candidate's to check: the rest
  // carry no extracted values to be wrong about. With none of them uploaded
  // there is nothing to validate, and the gate below must not invent a reason
  // to block.
  const extractableSubs = useMemo(
    () => allSubmissions.filter(sub => supportsExtraction(sub.docType) && sub.extraction),
    [allSubmissions],
  );
  const awaitingValidation = useMemo(
    () => extractableSubs.filter(sub => !sub.extraction?.candidateConfirmedAt),
    [extractableSubs],
  );
  const candidateValidated = extractableSubs.length > 0 && awaitingValidation.length === 0;
  const nothingToValidate = extractableSubs.length === 0;
  // OnGrid runs its checks against these values, so a digit the candidate never
  // looked at is a failed check against a real person - and a paid one.

  // Live/expiry status of the joining-documents upload link, and a copy-link
  // action — shown on the Joining Documents step until it's fully verified.
  const docReqLive = docRequest ? isDocRequestLive(docRequest) : false;
  const fmtDocReqExpiry = (req: NonNullable<typeof docRequest>): string => {
    const ms = new Date(req.expiresAt).getTime() - Date.now();
    if (ms <= 0) return 'Expired';
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    return h > 0 ? `Expires in ${h}h ${m}m` : `Expires in ${m}m`;
  };
  const copyDocLink = () => {
    if (!docRequest) return;
    const link = `${window.location.origin}/onboarding-docs/${docRequest.id}`;
    navigator.clipboard?.writeText(link).then(
      () => toast.success('Upload link copied.'),
      () => toast.error('Could not copy the link.'),
    );
  };
  const bgv = bgvs.find(b => b.candidateId === checklist.candidateId);

  // Which checks HR has chosen to run. Chosen first, because the choice is
  // what decides which documents and claims the candidate is asked to
  // confirm - asking them to vet everything before anyone has decided what
  // will be verified is asking for work that may not be needed.
  const chosenChecks = bgv?.services ?? [];
  const checksChosen = chosenChecks.length > 0;
  // Nothing picked yet on the intern track: open the picker on the intern set
  // rather than empty, so the common case is one click.
  const bgvPreselection =
    checksChosen || track !== 'intern' ? chosenChecks : [...INTERN_BGV_CHECKS];
  const validatedOrWaived = candidateValidated || nothingToValidate || validationOverridden;
  const canExecuteBgv = checksChosen && validatedOrWaived;
  // What OnGrid is actually running, which is not the same as what was asked
  // for - only fetched once the candidate exists over there.
  const ongridStatus = useOngridStatus(candidate?.id, Boolean(bgv?.ongridIndividualId));
  const liveChecks = ongridStatus.data?.ok ? (ongridStatus.data.checks ?? []) : [];
  // Named so the panel can say WHY there is no report yet, rather than leaving
  // a blank where the download button would be.
  const unfinishedChecks = liveChecks
    .filter(c => !/success|completed|verified/i.test(c.status ?? ''))
    .map(c => `${c.code} ${c.status}`);
  const startedCodes = liveChecks.map(c => c.code);
  const bgvReportUrl = ongridStatus.data?.reportUrl;
  // OnGrid serves an interim report while checks are still running, so the
  // label has to say which one this is - an interim report filed as the final
  // one is worse than no report.
  const bgvReportComplete = ongridStatus.data?.reportComplete;
  const bgvReportLabel =
    bgvReportComplete === false ? 'Download interim report' : 'Download report';
  const bgvRunning = startedCodes.length > 0;
  // A candidate accumulates one record per "send joining date" -- re-sends add
  // more, and only the one the candidate actually opened carries their answers.
  // `.find()` returned whichever happened to be first, which is usually an
  // unanswered one, so the response block silently never rendered. Prefer the
  // latest answered record, else the latest sent. (ISO timestamps sort
  // lexicographically, so string compare is chronological.)
  const joiningConfirmation = useMemo(() => {
    const mine = joiningConfirmations.filter(j => j.candidateId === checklist.candidateId);
    if (mine.length === 0) return undefined;
    const answered = mine.filter(j => j.respondedAt);
    const latest = (list: typeof mine, key: 'respondedAt' | 'createdAt') =>
      [...list].sort((a, b) => String(b[key] ?? '').localeCompare(String(a[key] ?? '')))[0];
    return answered.length ? latest(answered, 'respondedAt') : latest(mine, 'createdAt');
  }, [joiningConfirmations, checklist.candidateId]);
  const toEmail = candidate?.email || checklist.candidateEmail || '';

  // Signed offer letter the candidate uploaded via the 72h public link (stored in
  // S3 + the documents table as category "Signed Offer Letter").
  const { data: candidateDocs = [], refetch: refetchCandidateDocs } = useDocuments(
    'candidate',
    checklist.candidateId,
  );
  // The résumé uploaded on the job-application form, not during onboarding —
  // same lookup the candidate profile page uses.
  const resumeDoc = candidateDocs.find(d => d.category === 'resume');
  const signedOfferDoc = candidateDocs
    .filter(d => d.category === 'Signed Offer Letter')
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())[0];
  // The 72h signed-copy upload link (a "signed-offer" doc-request) — used to
  // reactivate the link and to record HR's review of what was uploaded. Every
  // "Send offer letter" mints a fresh link, so prefer the one that actually
  // carries the candidate's upload over the newest empty one.
  const signOfferReq = pickLetterRequest(requests, checklist.candidateId, 'signed-offer');
  const signOfferExpired = signOfferReq ? new Date(signOfferReq.expiresAt).getTime() <= Date.now() : false;
  const signedOfferSub = signOfferReq?.submissions?.find(s => s.docType === SIGNED_OFFER_DOC);
  // HR reviewed the uploaded copy and asked for a correct one — the step reopens
  // (resend / reactivate come back) until the candidate uploads again.
  const signedOfferRejected = signedOfferSub?.status === 'Rejected';
  // Signed offer confirmed received (uploaded or HR-marked). Once true, the offer
  // is settled: no more resending the offer letter or reactivating the link.
  const signedOfferDone =
    Boolean(checklist.offerSignedReceivedAt) || (Boolean(signedOfferDoc) && !signedOfferRejected);

  // Signed appointment letter the candidate uploaded via the 72h public link —
  // mirrors the signed-offer block above exactly.
  const signedAppointmentDoc = candidateDocs
    .filter(d => d.category === 'Signed Appointment Letter')
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())[0];
  const signAppointmentReq = pickLetterRequest(requests, checklist.candidateId, 'signed-appointment');
  const signAppointmentExpired = signAppointmentReq
    ? new Date(signAppointmentReq.expiresAt).getTime() <= Date.now()
    : false;
  const signedAppointmentSub = signAppointmentReq?.submissions?.find(
    s => s.docType === SIGNED_APPOINTMENT_DOC,
  );
  const signedAppointmentRejected = signedAppointmentSub?.status === 'Rejected';
  const signedAppointmentDone =
    Boolean(checklist.appointmentSignedReceivedAt) ||
    (Boolean(signedAppointmentDoc) && !signedAppointmentRejected);

  // Signed internship letter (intern track) — mirrors the two blocks above. It
  // is the intern's only letter: no appointment letter follows it.
  const signedInternshipDoc = candidateDocs
    .filter(d => d.category === SIGNED_INTERNSHIP_DOC)
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())[0];
  const signInternshipReq = pickLetterRequest(requests, checklist.candidateId, 'signed-internship');
  const signInternshipExpired = signInternshipReq
    ? new Date(signInternshipReq.expiresAt).getTime() <= Date.now()
    : false;
  const signedInternshipSub = signInternshipReq?.submissions?.find(
    s => s.docType === SIGNED_INTERNSHIP_DOC,
  );
  const signedInternshipRejected = signedInternshipSub?.status === 'Rejected';
  const signedInternshipDone =
    Boolean(checklist.internshipSignedReceivedAt) ||
    (Boolean(signedInternshipDoc) && !signedInternshipRejected);



  // Counted over the documents still being asked for, on both sides of the
  // fraction. Counting every verified upload against the required list made
  // "7 of 5 verified" possible the moment HR narrowed a re-request, and
  // counting bank details and references as files overstated the denominator.
  const requiredFileTypes = useMemo(
    () => requiredFileDocTypes(docRequest?.requiredDocs),
    [docRequest?.requiredDocs],
  );
  const requiredCount = requiredFileTypes.length;
  const verifiedCount = requiredFileTypes.filter(type =>
    allSubmissions.some(sub => sub.docType === type && sub.status === 'Verified'),
  ).length;
  const docsRequested = Boolean(docRequest);
  const docsVerified = docRequest?.status === 'Verified';
  // HR can explicitly proceed past this step without every doc verified — an
  // override, not a hardcoded "all docs or nothing" gate.
  const docsSkipped = Boolean(checklist.joiningDocsSkippedAt);
  const bgvVerified = bgv?.overallStatus === 'Verified';
  // Sending to OnGrid does NOT complete this step on its own — HR must click
  // "Mark BGV verified" once the external check (~20 days) actually comes
  // back clean. Until then the step stays Pending (and onboarding progress
  // stays below 100%), even though HR can freely continue the other steps
  // in the meantime — "sent" only affects which CTA/copy shows, not `done`.
  const bgvSent = Boolean(bgv?.ongridIndividualId);
  // HR can explicitly proceed past this step before OnGrid comes back — the
  // same manual-override pattern as Joining Documents above.
  const bgvSkipped = Boolean(checklist.bgvSkippedAt);
  const joiningConfirmed = Boolean(checklist.joiningDateConfirmedAt);
  const firstDayArrived = Boolean(checklist.firstDayArrivedAt);
  // usePromoteFromOnboarding only ever sets convertedToEmployeeAt/employeeId
  // (see features/onboarding/hooks.ts) — progressPercentage/onboardingStatus
  // are never touched by it, so checking those alone left this step stuck on
  // "Pending" (and its "Convert to employee" button live) forever after a
  // real conversion, letting HR convert the same candidate again and create
  // a duplicate employee record.
  const joined =
    Boolean(checklist.convertedToEmployeeAt) ||
    Boolean(checklist.employeeId) ||
    checklist.progressPercentage === 100 ||
    checklist.onboardingStatus === 'Joined' ||
    checklist.onboardingStatus === 'Onboarding Completed';

  // Allocation of mail, system & desk — three ordered sub-steps.
  const allocationEmailDone = Boolean(checklist.allocationEmailSavedAt);
  const systemDeskDone = Boolean(checklist.systemDeskSavedAt);
  const buddyDone = Boolean(checklist.buddyAssignedAt);
  const allocationDone = allocationEmailDone && systemDeskDone && buddyDone;

  const stageEmailCount = useMemo(() => {
    const mine = sentEmails.filter((m: SentEmailLog) => m.relatedEntity === checklist.candidateName);
    const counts: Record<string, number> = {};
    for (const [label, titles] of Object.entries(STAGE_EMAIL_TITLES)) {
      counts[label] = mine.filter(m => titles.includes(m.templateTitle)).length;
    }
    return counts;
  }, [sentEmails, checklist.candidateName]);

  type Stage = {
    Icon: typeof ShieldCheck;
    label: string;
    done: boolean;
    desc: string;
    at?: string;
    detail: string;
    action: StageAction;
  };

  // Every step either track can show, keyed by label. Which of them this person
  // actually gets, and in what order, is `stepsFor(track)` below - so the
  // stepper and the onboarding list cannot disagree about who has what.
  const byLabel: Record<string, Stage> = Object.fromEntries(
    ([
    {
      Icon: FileSignature,
      label: 'Offer letter',
      done: Boolean(checklist.offerLetterSentAt),
      desc: checklist.offerLetterSentAt ? 'Sent' : 'Pending',
      at: checklist.offerLetterSentAt,
      detail:
        'Email the candidate their formal offer letter to review. They are asked to sign it and send the signed copy back.',
      action: { kind: 'email', emailKind: 'offer_letter', cta: 'offer letter' },
    },
    {
      Icon: PenLine,
      label: 'Signed offer received',
      // Completes only when HR confirms the signed copy is valid — an upload alone
      // does NOT auto-complete it.
      done: Boolean(checklist.offerSignedReceivedAt),
      desc: checklist.offerSignedReceivedAt
        ? 'Received'
        : signedOfferRejected
          ? 'Re-upload requested'
          : signedOfferDoc
            ? 'Uploaded — review'
            : 'Awaiting',
      at: checklist.offerSignedReceivedAt,
      detail: signedOfferRejected
        ? 'The uploaded copy was rejected and the candidate has been asked to upload the correct signed offer letter. Their upload link is live again — this step completes once the new copy arrives and you confirm it.'
        : signedOfferDoc
          ? 'The candidate uploaded their signed offer letter. Preview/download it below, then confirm it is properly signed to complete this step — or ask them to re-upload if it is the wrong file.'
          : 'The candidate can upload their signed copy via the 72-hour link in the offer email, or mark it received here manually.',
      action: { kind: 'mark-signed', cta: 'Mark received' },
    },
    {
      Icon: FileText,
      label: 'Joining Documents',
      // Completes when every required doc is verified, OR HR explicitly chose
      // to proceed anyway (e.g. one doc is stuck) via the Next override below.
      done: docsVerified || docsSkipped,
      desc: docsVerified
        ? 'Verified'
        : docsSkipped
          ? `Proceeded · ${verifiedCount}/${requiredCount} verified`
          : docRequest
            ? `${verifiedCount}/${requiredCount} verified`
            : docsRequested
              ? 'Requested'
              : 'Pending',
      detail: docsVerified
        ? 'All joining documents have been received and verified.'
        : docsSkipped
          ? `HR proceeded past this step with ${verifiedCount} of ${requiredCount} documents verified.`
          : docRequest
            ? `${verifiedCount} of ${requiredCount} documents verified. Verify each upload in the Joining documents panel on the right; preview/download them below.`
            : 'Email the candidate a secure link to upload their joining documents, then verify each upload in the Joining documents panel.',
      action: { kind: 'request-docs', cta: docsRequested ? 'Resend link' : 'Request documents' },
    },
    {
      Icon: Fingerprint,
      label: 'Background verification',
      // A real "Verified" completes it normally; HR can also explicitly skip
      // ahead (see bgvSkipped above) since OnGrid can take ~20 days to come
      // back — either way, HR can freely work through later steps regardless.
      done: bgvVerified || bgvSkipped,
      desc: bgvVerified
        ? 'Verified'
        : bgvSkipped
          ? 'Skipped · proceeded'
          : bgvSent
            ? 'Sent · verifying'
            : bgv
              ? bgv.overallStatus
              : 'Not started',
      detail: bgvVerified
        ? 'Background verification is cleared.'
        : bgvSkipped
          ? 'HR proceeded without waiting for the OnGrid result. You can still come back and mark it Verified once the report is in.'
          : bgvSent
            ? 'Sent to OnGrid — verification is in progress (this can take ~20 days). You can continue onboarding now, and record the outcome (Verified / Invalid) here whenever it comes back.'
            : bgv
              ? `Background check is "${bgv.overallStatus}". Send it to OnGrid to begin.`
              : 'Background verification has not started yet. Start it to pick which checks to run.',
      action: bgv ? { kind: 'verify-bgv', cta: 'Mark BGV verified' } : { kind: 'start-bgv', cta: 'Start BGV' },
    },
    {
      Icon: CalendarCheck,
      label: 'Joining date confirmation',
      done: joiningConfirmed,
      desc: joiningConfirmed
        ? `Confirmed${checklist.joiningDate ? ` · ${fmtDate(checklist.joiningDate)}` : ''}`
        : 'Pending',
      at: checklist.joiningDateConfirmedAt,
      detail:
        'Send the candidate their joining date, welcome message, and a link to confirm it (or suggest another) plus their meal and welcome-plant preferences.',
      action: { kind: 'confirm-joining', cta: 'Joining date' },
    },
    {
      Icon: KeyRound,
      label: 'Allocation of mail, system & desk',
      done: allocationDone,
      desc: allocationDone
        ? 'Done'
        : `${[allocationEmailDone, systemDeskDone, buddyDone].filter(Boolean).length}/3 done`,
      detail:
        'Set up the new hire\'s company email, assign their system and desk, and assign an onboarding buddy — done in order, one at a time.',
      action: { kind: 'allocation', cta: 'Allocate' },
    },
    {
      Icon: DoorOpen,
      label: 'First day',
      done: firstDayArrived,
      desc: firstDayArrived ? 'Arrived' : 'Pending',
      at: checklist.firstDayArrivedAt,
      detail:
        "On the candidate's first office day, mark them arrived — this also pushes their profile + documents to the external onboarding system (feed webhook).",
      action: { kind: 'mark-arrived', cta: 'Mark arrived' },
    },
    {
      Icon: Mail,
      label: 'Appointment letter',
      done: Boolean(checklist.appointmentLetterSentAt),
      desc: checklist.appointmentLetterSentAt ? 'Sent' : 'Pending',
      at: checklist.appointmentLetterSentAt,
      detail:
        'Email the candidate their letter of appointment confirming the full terms of their employment.',
      action: { kind: 'email', emailKind: 'appointment_letter', cta: 'appointment letter' },
    },
    {
      Icon: PenLine,
      label: 'Signed appointment letter',
      // Completes only when HR confirms the signed copy is valid — an upload alone
      // does NOT auto-complete it.
      done: Boolean(checklist.appointmentSignedReceivedAt),
      desc: checklist.appointmentSignedReceivedAt
        ? 'Received'
        : signedAppointmentRejected
          ? 'Re-upload requested'
          : signedAppointmentDoc
            ? 'Uploaded — review'
            : 'Awaiting',
      at: checklist.appointmentSignedReceivedAt,
      detail: signedAppointmentRejected
        ? 'The uploaded copy was rejected and the candidate has been asked to upload the correct signed appointment letter. Their upload link is live again — this step completes once the new copy arrives and you confirm it.'
        : signedAppointmentDoc
          ? 'The candidate uploaded their signed appointment letter. Preview/download it below, then confirm it is properly signed to complete this step — or ask them to re-upload if it is the wrong file.'
          : 'The candidate can upload their signed copy via the 72-hour link in the appointment letter email, or mark it received here manually.',
      action: { kind: 'mark-signed-appointment', cta: 'Mark received' },
    },
    {
      Icon: BadgeCheck,
      label: 'Employee',
      done: joined,
      desc: joined ? (checklist.employeeId ? `Onboarded · ${checklist.employeeId}` : 'Onboarded') : 'Pending',
      detail: joined
        ? checklist.employeeId
          ? `Converted to employee ${checklist.employeeId} — see them in the Employee Directory.`
          : 'The candidate has been onboarded into the employee directory.'
        : 'The final step — convert the candidate into an employee once the appointment letter is out.',
      action: { kind: 'convert-employee', cta: 'Convert to employee' },
    },

    // -- intern track ------------------------------------------------------
    // An intern gets one letter, not two: no appointment letter follows it.
    {
      Icon: FileSignature,
      label: 'Internship letter',
      done: Boolean(checklist.internshipLetterSentAt),
      desc: checklist.internshipLetterSentAt ? 'Sent' : 'Pending',
      at: checklist.internshipLetterSentAt,
      detail:
        'Email the intern their internship letter to review. They are asked to sign it and send the signed copy back.',
      action: { kind: 'email', emailKind: 'internship_letter', cta: 'internship letter' },
    },
    {
      Icon: PenLine,
      label: 'Internship letter received',
      // Same rule as the signed offer: an upload alone does not complete it.
      done: Boolean(checklist.internshipSignedReceivedAt),
      desc: checklist.internshipSignedReceivedAt
        ? 'Received'
        : signedInternshipRejected
          ? 'Re-upload requested'
          : signedInternshipDoc
            ? 'Uploaded — review'
            : 'Awaiting',
      at: checklist.internshipSignedReceivedAt,
      detail: signedInternshipRejected
        ? 'The uploaded copy was rejected and the intern has been asked to upload the correct signed internship letter. Their upload link is live again — this step completes once the new copy arrives and you confirm it.'
        : signedInternshipDoc
          ? 'The intern uploaded their signed internship letter. Preview/download it below, then confirm it is properly signed to complete this step — or ask them to re-upload if it is the wrong file.'
          : 'The intern can upload their signed copy via the 72-hour link in the internship letter email, or mark it received here manually.',
      action: { kind: 'mark-signed-internship', cta: 'Mark received' },
    },
    {
      Icon: CalendarCheck,
      label: 'Joining date',
      done: joiningConfirmed,
      desc: joiningConfirmed
        ? `Sent${checklist.joiningDate ? ` · ${fmtDate(checklist.joiningDate)}` : ''}`
        : 'Pending',
      at: checklist.joiningDateConfirmedAt,
      // No confirmation form: interns get a plain email with the date and the
      // office address, and nothing to fill in.
      detail:
        'Email the intern their joining date and the office address. No form and nothing for them to confirm back.',
      action: { kind: 'email', emailKind: 'joining_date', cta: 'joining date' },
    },
    {
      Icon: KeyRound,
      label: 'Allocation of mail',
      // Interns bring their own laptop, so there is no system, desk or buddy to
      // assign - the mailbox is the whole step.
      done: allocationEmailDone,
      desc: allocationEmailDone ? 'Done' : 'Pending',
      detail:
        "Set up the intern's company email. They bring their own laptop, so there is no system or desk to assign.",
      action: { kind: 'allocation', cta: 'Allocate' },
    },
    ] as Stage[]).map(stage => [stage.label, stage]),
  );

  // Blanket "skip any step" escape hatch (see types.ts skippedSteps). Joining
  // Documents and Background verification keep their own dedicated fields —
  // they predate this and already have their own skip affordance below — so
  // they're excluded here to avoid showing two skip controls on the same step.
  const skippedSteps = checklist.skippedSteps ?? [];
  const genericallySkippable = (label: string) =>
    label !== 'Joining Documents' && label !== 'Background verification';
  const stepSkipped = (label: string) => skippedSteps.includes(label);
  const skipStep = (label: string) => {
    if (stepSkipped(label)) return;
    setSkippedSteps.mutate(
      { candidateId: checklist.candidateId, skippedSteps: [...skippedSteps, label] },
      {
        onSuccess: () => toast.success(`Skipped "${label}" — come back to it anytime.`),
        onError: () => toast.error('Could not skip this step — try again.'),
      },
    );
  };
  const unskipStep = (label: string) => {
    setSkippedSteps.mutate(
      { candidateId: checklist.candidateId, skippedSteps: skippedSteps.filter(s => s !== label) },
      {
        onSuccess: () => toast.success(`"${label}" reopened.`),
        onError: () => toast.error('Could not reopen this step — try again.'),
      },
    );
  };
  for (const label of Object.keys(byLabel)) {
    if (genericallySkippable(label) && stepSkipped(label)) {
      byLabel[label] = { ...byLabel[label], done: true, desc: 'Skipped' };
    }
  }

  // The steps this person actually has, in order.
  const stages: Stage[] = stepsFor(track)
    .map(label => byLabel[label])
    .filter((stage): stage is Stage => Boolean(stage));

  // First not-yet-done stage is "current" (the one HR should act on next).
  const firstOpen = stages.findIndex(s => !s.done);
  const currentIndex = firstOpen === -1 ? stages.length - 1 : firstOpen;

  // Each stage's own `done` flag wins — a later stage can stay done even after
  // an earlier one (e.g. BGV) gets reopened via "Undo verification", since
  // reopening BGV doesn't erase the real joining-date/appointment/employee data.
  const stepState = (i: number): StepState =>
    stages[i].done ? 'done' : i === currentIndex ? 'current' : 'todo';

  // Open the editable composer pre-filled from the template for this email kind.
  // The offer letter is editable in Settings → Email templates, so it reads from
  // there; the other kinds still use their built-in draft.
  const openComposer = (emailKind: OnboardingEmailKind, cta: string, startDate?: string) => {
    const draft = buildOnboardingEmailDraft(emailKind, candidate, startDate ? { startDate } : undefined);
    setComposer({ kind: emailKind, title: `Send ${cta}`, to: toEmail, subject: draft.subject, body: draft.body });
    if (emailKind !== 'offer_letter') return;
    fetchRenderedTemplate('offer_letter', {
      candidate_name: candidate?.fullName || 'Candidate',
      role: candidate?.appliedRole || 'the role',
      ctc: candidate?.expectedCtc || candidate?.currentCtc || '[Annual CTC]',
      joining_date: startDate || '[start date]',
      hr_email: HR_EMAIL,
    })
      .then(tpl => {
        if (!tpl) return;
        setComposer(prev =>
          prev && prev.kind === 'offer_letter'
            ? { ...prev, subject: tpl.subject, body: tpl.body }
            : prev,
        );
      })
      .catch(() => {});
  };

  const sendFromComposer = (subject: string, body: string) => {
    if (!composer) return;
    const cta = composer.title.replace(/^Send\s+/i, '');
    sendComposed.mutate(
      { candidateId: checklist.candidateId, kind: composer.kind, to: composer.to, subject, body },
      {
        onSuccess: ({ emailed, emailReason }) => {
          if (emailed) toast.success(`Sent the ${cta} to ${composer.to}.`);
          else if (emailReason === 'not_configured')
            toast.info(`${cta} recorded. Email not sent — SMTP is not configured.`);
          else if (!composer.to) toast.info(`${cta} recorded, but no email on file.`);
          else toast.info(`${cta} recorded, but the email could not be sent.`);
          setComposer(null);
        },
        onError: () => toast.error(`Could not send the ${cta} — try again.`),
      },
    );
  };

  const markSigned = () =>
    markOfferSigned.mutate(checklist.candidateId, {
      onSuccess: () => toast.success('Signed offer recorded.'),
      onError: () => toast.error('Could not record the signed offer — try again.'),
    });

  const markAppointmentSignedNow = () =>
    markAppointmentSigned.mutate(checklist.candidateId, {
      onSuccess: () => toast.success('Signed appointment letter recorded.'),
      onError: () => toast.error('Could not record the signed appointment letter — try again.'),
    });

  const markInternshipSignedNow = () =>
    markInternshipSigned.mutate(checklist.candidateId, {
      onSuccess: () => toast.success('Signed internship letter recorded.'),
      onError: () => toast.error('Could not record the signed internship letter — try again.'),
    });

  // Everything the two signed-letter steps differ by, in one place — the
  // re-upload flow below is identical for both.
  const signedLetter = (letter: SignedLetter) =>
    letter === 'offer'
      ? {
          request: signOfferReq,
          docType: SIGNED_OFFER_DOC,
          ttlHours: SIGN_OFFER_TTL_HOURS,
          uploadPath: signOfferPath,
          linkLabel: 'Upload signed offer letter',
        }
      : letter === 'appointment'
        ? {
            request: signAppointmentReq,
            docType: SIGNED_APPOINTMENT_DOC,
            ttlHours: SIGN_APPOINTMENT_TTL_HOURS,
            uploadPath: signAppointmentPath,
            linkLabel: 'Upload signed appointment letter',
          }
        : {
            request: signInternshipReq,
            docType: SIGNED_INTERNSHIP_DOC,
            ttlHours: SIGN_INTERNSHIP_TTL_HOURS,
            uploadPath: signInternshipPath,
            linkLabel: 'Upload signed internship letter',
          };

  // Step 1 of "Request re-upload": turn HR's reason into an editable email.
  const openReuploadComposer = (letter: SignedLetter) => {
    const { request, ttlHours } = signedLetter(letter);
    if (!request) {
      toast.error('No upload link on record — resend the letter to create one.');
      return;
    }
    if (!toEmail) {
      toast.error('No candidate email on file to send to.');
      return;
    }
    const reason = reuploadReason.trim();
    const draft = buildSignedLetterReuploadDraft(
      letter,
      candidate?.fullName || checklist.candidateName,
      reason,
      ttlHours,
    );
    setReuploadSeed({
      title: `Request a correct signed ${letter} letter`,
      to: toEmail,
      subject: draft.subject,
      body: draft.body,
      letter,
      reason,
    });
    setReuploadFor(null);
  };

  // Step 2: re-open the candidate's upload link, record the rejection (so the
  // portal tells them what to fix), then email them the reason + the link.
  const sendReuploadRequest = async (subject: string, body: string) => {
    if (!reuploadSeed) return;
    const { request, docType, ttlHours, uploadPath, linkLabel } = signedLetter(reuploadSeed.letter);
    if (!request) return;
    const to = reuploadSeed.to.trim();
    if (!to) {
      toast.error('No candidate email on file to send to.');
      return;
    }
    setSendingReupload(true);
    try {
      await reactivateDocRequest.mutateAsync({ id: request.id, hours: ttlHours });
      await verifyDocRequest.mutateAsync({
        request,
        docType,
        status: 'Rejected',
        reason: reuploadSeed.reason || undefined,
      });
      const res = await sendCustomEmail({
        to,
        subject,
        body,
        links: [{ label: linkLabel, url: `${window.location.origin}${uploadPath(request.id)}` }],
        candidateId: request.candidateId,
      });
      if (res.sent) toast.success(`Re-upload request sent to ${to}.`);
      else if (res.reason === 'not_configured')
        toast.info('Recorded — email not sent (SMTP is not configured).');
      else toast.info('Recorded, but the email could not be sent.');
      setReuploadSeed(null);
      setReuploadReason('');
    } catch {
      toast.error('Could not send the re-upload request — try again.');
    } finally {
      setSendingReupload(false);
    }
  };

  // "Request re-upload" affordance shown next to Preview/Download on both
  // signed-letter steps. A plain render function, not a nested component, so
  // the reason input keeps focus across the parent's re-renders.
  const renderReuploadControls = (letter: SignedLetter) => {
    const rejected = letter === 'offer' ? signedOfferRejected : signedAppointmentRejected;
    const submission = letter === 'offer' ? signedOfferSub : signedAppointmentSub;
    const { ttlHours } = signedLetter(letter);
    const open = reuploadFor === letter;
    const inputId = `reupload-reason-${letter}`;

    return (
      <>
        <button
          type="button"
          onClick={() => {
            // Opening a box always starts blank — the reason state is shared by
            // both signed-letter steps, so a leftover reason must not carry over.
            setReuploadReason('');
            setReuploadFor(open ? null : letter);
          }}
          title="Reject this file and email the candidate a fresh upload link"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-200 bg-surface px-3 text-[12px] font-semibold text-red-600 transition hover:bg-red-50"
        >
          <XCircle size={13} /> {rejected ? 'Ask again' : 'Request re-upload'}
        </button>

        {rejected && !open && (
          <p className="w-full text-[12px] text-red-600">
            Re-upload requested{submission?.reviewReason ? ` — ${submission.reviewReason}` : ''}.
            Waiting for the corrected copy.
          </p>
        )}

        {open && (
          <div className="w-full space-y-1.5 rounded-md border border-red-100 bg-red-50/60 p-2.5">
            <label htmlFor={inputId} className="block text-[11px] font-semibold text-gray-600">
              What is wrong with the uploaded file?
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={inputId}
                autoFocus
                value={reuploadReason}
                onChange={e => setReuploadReason(e.target.value)}
                placeholder="e.g. This is the unsigned copy — please upload the signed one"
                className="min-w-[16rem] flex-1 rounded-sm border border-line bg-surface px-2.5 py-1.5 text-[12px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
              />
              <button
                type="button"
                onClick={() => openReuploadComposer(letter)}
                disabled={!reuploadReason.trim()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-red-600 px-3 text-[12px] font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Mail size={13} /> Review email
              </button>
            </div>
            <p className="text-[11px] text-gray-500">
              Shown to the candidate on their upload page and included in the email you send next.
              Sending re-opens their upload link for {ttlHours} hours.
            </p>
          </div>
        )}
      </>
    );
  };

  // Opens the editable request-documents email modal (To / Subject / Message).
  const requestDocs = () => setRequestDocsOpen(true);

  const markArrived = () =>
    markFirstDayArrived.mutate(checklist.candidateId, {
      onSuccess: () => toast.success('Marked arrived — pushed to the onboarding feed.'),
      onError: () => toast.error('Could not mark arrived — try again.'),
    });

  // "Send for verification" opens the check-picker; the modal hands back the
  // selected verification codes. We record them on the BGV record and then push
  // the candidate + their documents to OnGrid in one go.
  const beginBgv = () => {
    if (!candidate) return;
    setRetryCodes(null);
    setStartBgvOpen(true);
  };
  // "Provide details & retry" on one failed-to-start check (see "Didn't
  // start" below) — opens the same picker pre-selected to just that code.
  const retryFailedCheck = (code: string) => {
    setRetryCodes([code]);
    setStartBgvOpen(true);
  };
  // Plain retry, no typed input needed — a self-contained check (or one that
  // hit a transient OnGrid-side error) just gets sent again.
  const retryChecks = (codes: string[]) => {
    if (!candidate) return;
    confirmBgv(codes, {});
  };
  const confirmBgv = async (services: string[], details: ClaimDetails) => {
    if (!candidate) return;
    // Merge into whatever was already selected rather than replacing it — a
    // targeted retry of just the checks that failed to start (see "Didn't
    // start" below) must not make the record forget the others HR already
    // chose and that are running fine.
    const allServices = Array.from(new Set([...(bgv?.services ?? []), ...services]));
    try {
      // Record which verifications HR selected (create the record or update it on
      // a re-send), so the "verifications sent" list reflects this selection.
      if (bgv) {
        await updateBgv.mutateAsync({ ...bgv, services: allServices });
      } else {
        await startBgv.mutateAsync({ candidate, services: allServices });
      }
    } catch {
      toast.error('Could not save the selected verifications — try again.');
      return;
    }
    // Two calls, and both matter. Onboard records the person and uploads their
    // documents; it does NOT ask for any check - that endpoint ignores the
    // verifications entirely. The second call is what actually starts them.
    ongridOnboard.mutate(candidate.id, {
      onSuccess: res => {
        if (res.ok) {
          const up = (res.documents ?? []).filter(d => d.status === 'uploaded').length;
          ongridVerify.mutate(
            { candidateId: candidate.id, services, details },
            {
              onSuccess: v => {
                if (v.ok) {
                  toast.success(
                    `Sent to OnGrid${res.reused ? ' (existing record)' : ''} — ${
                      v.requested?.length ?? 0
                    } check(s) requested, ${up} document(s) uploaded.`,
                  );
                  setStartBgvOpen(false);
                  setRetryCodes(null);
                } else if (v.reason === 'different_ongrid_community') {
                  toast.error(
                    'This candidate belongs to a different OnGrid community — clear the old link before running checks here.',
                  );
                } else if (v.reason === 'no_services') {
                  toast.error('No checks were selected.');
                } else {
                  // OnGrid names what it is missing, e.g. "No PAN found to
                  // initiate PANV." - surface it rather than a generic failure.
                  toast.error(`OnGrid could not start the checks: ${v.reason ?? 'unknown error'}.`);
                }
              },
              onError: () =>
                toast.error('Documents were uploaded, but the checks could not be started.'),
            },
          );
        } else if (res.reason === 'no_consent') {
          toast.error('Candidate has not given verification consent yet.');
        } else if (res.reason === 'no_gender') {
          toast.error('Candidate has no gender on file — needed for OnGrid.');
        } else if (res.reason === 'not_configured') {
          toast.info('OnGrid is not configured on the server.');
        } else {
          toast.error(`OnGrid could not onboard the candidate: ${res.reason ?? 'unknown error'}.`);
        }
      },
      onError: () => toast.error('Could not reach OnGrid — try again.'),
    });
  };

  // Uploads the OnGrid report HR attached in the "Mark BGV verified" modal,
  // then flips the status — the upload is mandatory evidence, not optional.
  const submitBgvReport = async (picked: PickedFile) => {
    if (!bgv) return;
    let reportDocId: string;
    try {
      const meta =
        picked.kind === 'local'
          ? await uploadDocument({
              entityType: 'candidate',
              entityId: checklist.candidateId,
              category: 'bgv-report',
              file: picked.file,
            })
          : await importDriveDocument({
              entityType: 'candidate',
              entityId: checklist.candidateId,
              category: 'bgv-report',
              fileId: picked.ref.id,
              fileName: picked.ref.name,
              mimeType: picked.ref.mimeType,
              accessToken: picked.ref.accessToken,
            });
      reportDocId = meta.id;
    } catch {
      toast.error('Could not upload the BGV report — try again.');
      return;
    }
    const cleared: BGVRequirement = {
      ...bgv,
      overallStatus: 'Verified',
      documents: bgv.documents.map(d => ({ ...d, status: 'Verified' })),
      reportDocId,
      verificationTimeline: [
        ...bgv.verificationTimeline,
        {
          date: nowISO(),
          action: 'Background verification cleared from onboarding (report attached)',
          performedBy: 'HR',
        },
      ],
    };
    updateBgv.mutate(cleared, {
      onSuccess: () => {
        toast.success('Background verification marked as cleared.');
        setBgvReportModalOpen(false);
        refetchCandidateDocs();
      },
      onError: () => toast.error('Could not update BGV — try again.'),
    });
  };

  // Undo an accidental "Done" click — reopens verification without touching the
  // OnGrid send/documents, so HR can re-check and click Done again for real.
  const undoBgvVerification = () => {
    if (!bgv) return;
    toast.confirm({
      title: 'Undo BGV verification?',
      description: 'Moves this back to "under verification". Use this only if Done was clicked by mistake.',
      confirmLabel: 'Undo',
      onConfirm: () =>
        updateBgv.mutate(
          { ...bgv, overallStatus: 'Under Verification' },
          {
            onSuccess: () => toast.success('Background verification reopened.'),
            onError: () => toast.error('Could not update BGV — try again.'),
          },
        ),
    });
  };

  // Reject a BGV: open an editable email telling the candidate their documents /
  // details are invalid. Records the rejection on the BGV once the email is sent.
  /** Ask the candidate to check what we read off their documents.
   *
   *  Sends their existing link rather than minting a new one: a fresh request
   *  is a fresh record, and their uploads and answers would be left behind on
   *  the old one. */
  const openValidateEmail = () => {
    if (!candidate) return;
    if (!docRequest) {
      toast.error('No documents link for this candidate yet — request documents first.');
      return;
    }
    const link = `${window.location.origin}/onboarding-docs/${docRequest.id}`;
    const pending = awaitingValidation.map(sub => sub.docType);
    setValidateEmail({
      title: 'Ask the candidate to validate',
      to: candidate.email || checklist.candidateEmail || '',
      subject: 'Please confirm your document details — Optiminastic',
      body: [
        `Dear ${candidate.fullName || 'Candidate'},`,
        '',
        'Before we send your background verification, please confirm that the details we read from your documents are correct.',
        '',
        ...(chosenChecks.length
          ? ['These are the checks we will run: ' + chosenChecks.join(', ') + '.', '']
          : []),
        'Open your documents link and check each one:',
        link,
        '',
        ...(pending.length
          ? ['Still to confirm: ' + pending.join(', '), '']
          : []),
        'Correct anything that is wrong and confirm it. These exact values are what the verification is run against, so a small mistake there means a check comes back failed.',
        '',
        'Warm regards,',
        'Optiminastic HR Team',
      ].join('\n'),
    });
  };

  const sendValidateEmail = async (subject: string, body: string) => {
    if (!validateEmail) return;
    const to = validateEmail.to.trim();
    if (!to) {
      toast.error('No candidate email on file to send to.');
      return;
    }
    setSendingValidate(true);
    try {
      const res = await sendCustomEmail({ to, subject, body, candidateId: candidate?.id });
      if (res.sent) toast.success(`Sent to ${to}.`);
      else if (res.reason === 'not_configured') toast.info('Email not sent — SMTP is not configured.');
      else toast.info('The email could not be sent.');
      if (bgv) {
        updateBgv.mutate({
          ...bgv,
          verificationTimeline: [
            ...bgv.verificationTimeline,
            {
              date: nowISO(),
              action: 'Asked the candidate to confirm their document details',
              performedBy: 'HR',
            },
          ],
        });
      }
      setValidateEmail(null);
    } catch {
      toast.error('Could not send the email — try again.');
    } finally {
      setSendingValidate(false);
    }
  };

  const convertToEmployee = () => {
    // Belt-and-suspenders alongside showActionFor already hiding this button
    // once done — never re-fire the conversion for an already-converted candidate.
    if (joined) return;
    promote.mutate(checklist, {
      onSuccess: () => toast.success(`${checklist.candidateName} onboarded into the employee directory.`),
      // A missing company email is a fixable mistake, not a transient failure —
      // "try again" would be misleading, so show what actually needs doing.
      onError: (err: unknown) =>
        toast.error(
          err instanceof Error && err.message
            ? err.message
            : 'Could not convert to employee — try again.',
        ),
    });
  };

  // Allocation of mail, system & desk — sub-step 1: Add/Edit Email.
  const startEditEmail = () => {
    setEmailInput(checklist.allocationEmail ?? '');
    setEditingEmail(true);
  };
  const submitEmail = () => {
    const email = emailInput.trim();
    if (!email) {
      toast.error('Enter an email address first.');
      return;
    }
    saveAllocationEmail.mutate(
      { candidateId: checklist.candidateId, email },
      {
        onSuccess: () => {
          toast.success('Email saved.');
          setEditingEmail(false);
        },
        onError: () => toast.error('Could not save the email — try again.'),
      },
    );
  };

  // Sub-step 2: Assign system and desk.
  const startEditSystemDesk = () => {
    setSystemNameInput(checklist.systemName ?? '');
    setSystemPasswordInput(checklist.systemPassword ?? '');
    setSystemNumberInput(checklist.systemNumber ?? '');
    setDeskNumberInput(checklist.deskNumber ?? '');
    setEditingSystemDesk(true);
  };
  const submitSystemDesk = () => {
    if (!systemNameInput.trim() || !systemNumberInput.trim() || !deskNumberInput.trim()) {
      toast.error('System name, system number, and desk number are required.');
      return;
    }
    saveSystemDesk.mutate(
      {
        candidateId: checklist.candidateId,
        systemName: systemNameInput.trim(),
        systemPassword: systemPasswordInput.trim(),
        systemNumber: systemNumberInput.trim(),
        deskNumber: deskNumberInput.trim(),
      },
      {
        onSuccess: () => {
          toast.success('System & desk assignment saved.');
          setEditingSystemDesk(false);
        },
        onError: () => toast.error('Could not save — try again.'),
      },
    );
  };

  // Sub-step 3: Assign buddy — opens the composer seeded from the fixed
  // template, addressed to the picked employee.
  const openBuddyComposer = () => {
    const buddy = employees.find(e => e.id === buddyPickId);
    if (!buddy) {
      toast.error('Pick an employee first.');
      return;
    }
    const draft = buildBuddyEmailDraft(checklist, candidate, fmtDate(checklist.joiningDate));
    setBuddySeed({ title: 'Send buddy email', to: buddy.email, subject: draft.subject, body: draft.body });
  };
  const submitBuddyEmail = (subject: string, body: string) => {
    const buddy = employees.find(e => e.id === buddyPickId);
    if (!buddy || !buddySeed) return;
    sendBuddyAssignment.mutate(
      {
        candidateId: checklist.candidateId,
        to: buddySeed.to,
        subject,
        body,
        employeeId: buddy.id,
        employeeName: buddy.fullName,
      },
      {
        onSuccess: res => {
          toast.success(res.sent ? 'Buddy email sent.' : 'Buddy assignment recorded (email not sent).');
          setBuddySeed(null);
        },
        onError: () => toast.error('Could not record the buddy assignment — try again.'),
      },
    );
  };

  // --- per-stage action helpers (each entry drives its own button) ---
  // BGV realistically takes ~20 days to come back from OnGrid, so HR needs
  // every other step — including converting to employee — to proceed
  // independently of it; BGV verification itself is still tracked (pill,
  // report upload, undo) but no longer blocks anything else. Each step only
  // needs its immediate predecessor done.
  const gateReasonFor = (i: number): string | null => {
    if (i > 0 && !stages[i - 1].done) return 'Complete the previous step first';
    return null;
  };
  const gateMetFor = (i: number) => gateReasonFor(i) === null;
  const showActionFor = (i: number) => {
    const a = stages[i].action;
    const done = stages[i].done;
    // Once the signed offer is received, stop offering to (re)send the offer letter.
    if (a.kind === 'email' && a.emailKind === 'offer_letter') return !signedOfferDone;
    // Once the signed appointment letter is received, stop offering to (re)send it.
    if (a.kind === 'email' && a.emailKind === 'appointment_letter') return !signedAppointmentDone;
    // Same for the intern's single letter.
    if (a.kind === 'email' && a.emailKind === 'internship_letter') return !signedInternshipDone;
    return (
      a.kind === 'email' ||
      a.kind === 'request-docs' ||
      // Before it's confirmed: the date picker + "Confirm & email" in the action
      // row. After confirming, that row is hidden — re-sending a new date moves
      // into the step's details dropdown ("Re-send joining date").
      (a.kind === 'confirm-joining' && !done) ||
      // Hide the generic "Mark received" once a copy is uploaded — HR confirms it
      // via the "Confirm valid" button next to Preview/Download instead.
      (a.kind === 'mark-signed' && !done && !signedOfferDoc) ||
      (a.kind === 'mark-signed-appointment' && !done && !signedAppointmentDoc) ||
      a.kind === 'start-bgv' ||
      // Once onboarded to OnGrid, HR decides via the green "Verified" / red
      // "Invalid" buttons instead of this generic action.
      (a.kind === 'verify-bgv' && !done && !bgv?.ongridIndividualId) ||
      (a.kind === 'mark-arrived' && !done) ||
      (a.kind === 'convert-employee' && !done)
    );
  };
  const pendingFor = (i: number) => {
    const a = stages[i].action;
    return (
      (sendComposed.isPending && a.kind === 'email' && sendComposed.variables?.kind === a.emailKind) ||
      (markOfferSigned.isPending && a.kind === 'mark-signed') ||
      (markAppointmentSigned.isPending && a.kind === 'mark-signed-appointment') ||
      (createDocRequest.isPending && a.kind === 'request-docs') ||
      (markFirstDayArrived.isPending && a.kind === 'mark-arrived') ||
      (startBgv.isPending && a.kind === 'start-bgv') ||
      (updateBgv.isPending && a.kind === 'verify-bgv') ||
      (promote.isPending && a.kind === 'convert-employee')
    );
  };
  const onActionClickFor = (i: number) => {
    const a = stages[i].action;
    switch (a.kind) {
      case 'email':
        // The offer letter opens the richer send modal (attach + signed-copy link).
        if (a.emailKind === 'offer_letter') {
          setSendOfferOpen(true);
          return;
        }
        // The appointment letter opens its own send modal (attach + upload option).
        if (a.emailKind === 'appointment_letter') {
          setSendAppointmentOpen(true);
          return;
        }
        // The internship letter opens its own send modal. The intern's joining
        // date deliberately does NOT: it falls through to the plain composer
        // below, which sends an email with no confirmation form attached.
        if (a.emailKind === 'internship_letter') {
          setSendInternshipOpen(true);
          return;
        }
        return openComposer(a.emailKind, a.cta);
      case 'mark-signed':
        return markSigned();
      case 'mark-signed-appointment':
        return markAppointmentSignedNow();
      case 'mark-signed-internship':
        return markInternshipSignedNow();
      case 'request-docs':
        return requestDocs();
      case 'confirm-joining':
        return setSendJoiningDateOpen(true);
      case 'mark-arrived':
        return markArrived();
      case 'start-bgv':
        return beginBgv();
      case 'verify-bgv':
        return setBgvReportModalOpen(true);
      case 'convert-employee':
        return convertToEmployee();
    }
  };
  const actionMetaFor = (i: number) => {
    const a = stages[i].action;
    const label =
      a.kind === 'email'
        ? `${stages[i].done ? 'Resend' : 'Send'} ${a.cta}`
        : a.kind === 'request-docs'
          ? stages[i].done
            ? 'Resend link'
            : a.cta
          : a.kind !== 'none'
            ? a.cta
            : '';
    const Icon =
      a.kind === 'email' || a.kind === 'request-docs'
        ? Send
        : a.kind === 'convert-employee'
          ? BadgeCheck
          : a.kind === 'verify-bgv' || a.kind === 'start-bgv'
            ? Fingerprint
            : a.kind === 'confirm-joining'
              ? CalendarCheck
              : a.kind === 'mark-arrived'
                ? DoorOpen
                : PenLine;
    return { label, Icon };
  };

  return (
    <div className="rounded-lg border border-line bg-surface shadow-2xs">
      <OnboardingEmailComposer
        open={!!composer}
        seed={composer}
        sending={sendComposed.isPending}
        onClose={() => setComposer(null)}
        onSend={sendFromComposer}
      />
      {/* "Please confirm your details" email, opened from the BGV step. */}
      <OnboardingEmailComposer
        open={!!validateEmail}
        seed={validateEmail}
        sending={sendingValidate}
        onClose={() => setValidateEmail(null)}
        onSend={sendValidateEmail}
      />
      {/* "Please re-upload your signed letter" email, opened by the Request
          re-upload button on either signed-letter step. */}
      <OnboardingEmailComposer
        open={!!reuploadSeed}
        seed={reuploadSeed}
        sending={sendingReupload}
        onClose={() => setReuploadSeed(null)}
        onSend={sendReuploadRequest}
      />
      {/* Buddy-assignment email, opened from the "Allocation" step's sub-step 3. */}
      <OnboardingEmailComposer
        open={!!buddySeed}
        seed={buddySeed}
        sending={sendBuddyAssignment.isPending}
        onClose={() => setBuddySeed(null)}
        onSend={submitBuddyEmail}
      />
      {sendOfferOpen && (
        <SendOfferLetterModal
          candidate={candidate}
          candidateId={checklist.candidateId}
          candidateName={checklist.candidateName}
          email={toEmail}
          offerLetter={checklist.offerLetter}
          onClose={() => setSendOfferOpen(false)}
        />
      )}
      {sendAppointmentOpen && (
        <SendAppointmentLetterModal
          candidate={candidate}
          candidateId={checklist.candidateId}
          candidateName={checklist.candidateName}
          email={toEmail}
          appointmentLetter={checklist.appointmentLetter}
          onClose={() => setSendAppointmentOpen(false)}
        />
      )}
      {sendInternshipOpen && (
        <SendInternshipLetterModal
          candidate={candidate}
          candidateId={checklist.candidateId}
          candidateName={checklist.candidateName}
          email={toEmail}
          onClose={() => setSendInternshipOpen(false)}
        />
      )}
      {sendJoiningDateOpen && (
        <SendJoiningDateModal
          candidateId={checklist.candidateId}
          candidateName={checklist.candidateName}
          email={toEmail}
          proposedDate={checklist.joiningDate}
          onClose={() => setSendJoiningDateOpen(false)}
        />
      )}
      {requestDocsOpen && (
        <RequestDocumentsModal
          candidateId={checklist.candidateId}
          candidateName={checklist.candidateName}
          email={toEmail}
          role={candidate?.appliedRole}
          prior={docRequest}
          track={track}
          onClose={() => setRequestDocsOpen(false)}
        />
      )}
      {/* Step one: which verifications to run. Kept to the picker alone — the
          details and the send happen later, after the candidate has confirmed
          what these particular checks will be run against. */}
      {selectChecksOpen && (
        <StartBgvModal
          selectOnly
          preselected={bgvPreselection}
          onSelect={codes => {
            setSelectChecksOpen(false);
            if (!bgv) return;
            updateBgv.mutate(
              { ...bgv, services: codes },
              {
                onSuccess: () =>
                  toast.success(
                    `${codes.length} check(s) selected — ask the candidate to confirm their details next.`,
                  ),
                onError: () => toast.error('Could not save the selection — try again.'),
              },
            );
          }}
          extracted={bgv?.extractedFields}
          claims={claims}
          submissions={allSubmissions}
          uploadedDocTypes={allSubmissions.map(sub => sub.docType)}
          alreadyStarted={startedCodes}
          isFresher={claims.isFresher ?? track === 'intern'}
          candidateName={checklist.candidateName}
          pending={updateBgv.isPending}
          onStart={confirmBgv}
          onClose={() => setSelectChecksOpen(false)}
        />
      )}
      {startBgvOpen && (
        <StartBgvModal
          preselected={retryCodes ?? chosenChecks}
          extracted={bgv?.extractedFields}
          claims={claims}
          submissions={allSubmissions}
          uploadedDocTypes={allSubmissions.map(sub => sub.docType)}
          alreadyStarted={startedCodes}
          isFresher={claims.isFresher ?? track === 'intern'}
          onRequestDocuments={() => {
            setStartBgvOpen(false);
            setRetryCodes(null);
            requestDocs();
          }}
          candidateName={checklist.candidateName}
          pending={startBgv.isPending || updateBgv.isPending || ongridOnboard.isPending}
          onStart={confirmBgv}
          onClose={() => {
            setStartBgvOpen(false);
            setRetryCodes(null);
          }}
        />
      )}
      {bgvReportModalOpen && (
        <VerifyBgvReportModal
          candidateName={checklist.candidateName}
          pending={updateBgv.isPending}
          onSubmit={submitBgvReport}
          onClose={() => setBgvReportModalOpen(false)}
        />
      )}
      {/* Header — title + step count, matching the candidate Recruitment
          Progress flow. */}
      <div className="flex items-center gap-2.5 border-b border-line-soft px-5 py-4">
        <h3 className="text-sm font-bold text-gray-900">Onboarding Progress</h3>
        <span className="rounded-full bg-accent-50 px-2.5 py-0.5 text-[11px] font-semibold text-accent-700">
          {stages.length} Steps
        </span>
        {/* The résumé they applied with — carried over from the job-application
            flow, not an onboarding document, so it's shown here rather than as
            a step of its own. */}
        {resumeDoc && (
          <button
            type="button"
            onClick={() => window.open(documentPreviewUrl(resumeDoc.id), '_blank', 'noopener,noreferrer')}
            title="Preview résumé"
            className="ml-2 inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-gray-600 transition hover:border-accent-300 hover:bg-accent-50 hover:text-accent-700"
          >
            <FileText size={12} /> Résumé
          </button>
        )}
        {/* Pull fresh uploads / statuses without a full page reload. No explicit
            keys: refetch every active query so documents (per-entity keys) and the
            checklist/doc-requests/BGV all come back current. */}
        <RefreshButton title="Check for new uploads & status changes" className="ml-auto h-7 w-7" />
      </div>

      <div className="space-y-2.5 p-4">
        {stages.map((stage, i) => {
          const state = stepState(i);
          const StageIcon = stage.Icon;
          const last = i === stages.length - 1;
          const pathDone = stages[i].done;
          const muted = state === 'todo';
          // Icon square colour: the stage's own colour once DONE, else greyscale.
          const doneColor = STAGE_ICON_COLOR[stage.label] ?? 'bg-accent-50 text-accent-600';
          const iconCls = state === 'done' ? doneColor : 'bg-surface-sunken text-gray-400';
          const pillCls =
            state === 'done'
              ? 'bg-emerald-50 text-emerald-700'
              : state === 'current'
                ? 'bg-accent-50 text-accent-700'
                : 'bg-surface-sunken text-gray-500';
          // Default (openStep === null) opens whichever step is current.
          const activeStep = openStep ?? currentIndex;
          const infoShown = activeStep === i;
          const toggleInfo = () => setOpenStep(activeStep === i ? -1 : i);
          const showAction = showActionFor(i);
          const gateMet = gateMetFor(i);
          const pending = pendingFor(i);
          const { label: actionLabel, Icon: ActionIcon } = actionMetaFor(i);

          return (
            <div key={stage.label} className="relative flex gap-3">
              {/* Rail: status node + connecting thread (process flow) */}
              <div className="relative flex w-6 shrink-0 flex-col items-center">
                <span className="mt-4">
                  {state === 'done' ? (
                    <span className="grid size-6 place-items-center rounded-full bg-emerald-500 text-white">
                      <Check size={13} strokeWidth={3} />
                    </span>
                  ) : state === 'current' ? (
                    <span className="grid size-6 place-items-center rounded-full bg-strong ring-4 ring-strong/15">
                      <span className="size-2 rounded-full bg-surface" />
                    </span>
                  ) : (
                    <span className="size-6 rounded-full border-2 border-line-strong bg-surface" />
                  )}
                </span>
                {!last && (
                  <span className={`mt-1 w-0.5 flex-1 ${pathDone ? 'bg-emerald-400' : 'bg-line'}`} />
                )}
              </div>

              {/* Step card */}
              <div
                className={`min-w-0 flex-1 rounded-lg border transition-colors ${
                  infoShown
                    ? 'border-strong bg-strong/[0.06]'
                    : state === 'current'
                      ? 'border-strong/30 bg-strong/[0.05]'
                      : 'border-line bg-surface'
                }`}
              >
                <div className="flex items-center gap-3 px-3.5 py-3">
                  {/* Clickable identity region (icon + number + name/desc) */}
                  <button
                    type="button"
                    onClick={toggleInfo}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span
                      className={`relative grid size-9 shrink-0 place-items-center rounded-md transition-colors ${iconCls}`}
                    >
                      <StageIcon size={16} />
                      {stageEmailCount[stage.label] > 0 && (
                        <span
                          title={`${stageEmailCount[stage.label]} email${stageEmailCount[stage.label] === 1 ? '' : 's'} sent`}
                          className="absolute -right-1.5 -top-1.5 grid min-w-[16px] place-items-center rounded-full bg-accent-600 px-1 py-px text-[9px] font-bold leading-[14px] text-white ring-2 ring-white"
                        >
                          {stageEmailCount[stage.label]}
                        </span>
                      )}
                    </span>
                    <span className="hidden shrink-0 font-mono text-[11px] font-semibold text-gray-400 sm:inline">
                      {i + 1}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block truncate text-sm font-semibold ${muted ? 'text-gray-400' : 'text-gray-900'}`}
                      >
                        {stage.label}
                      </span>
                      {STAGE_NOTES[stage.label] && (
                        <span className="block truncate text-[12px] text-gray-500">
                          {STAGE_NOTES[stage.label]}
                        </span>
                      )}
                    </span>
                  </button>

                  {/* Right group — signed-offer link status, date, status pill,
                      quick action, chevron */}
                  {stage.action.kind === 'email' &&
                    stage.action.emailKind === 'offer_letter' &&
                    signOfferReq &&
                    !signedOfferDone && (
                      <>
                        {signOfferExpired && (
                          <button
                            type="button"
                            onClick={() =>
                              reactivateDocRequest.mutate(
                                { id: signOfferReq.id, hours: SIGN_OFFER_TTL_HOURS },
                                {
                                  onSuccess: () =>
                                    toast.success(
                                      `Upload link re-activated for ${SIGN_OFFER_TTL_HOURS} hours.`,
                                    ),
                                  onError: () =>
                                    toast.error('Could not activate the link — try again.'),
                                },
                              )
                            }
                            disabled={reactivateDocRequest.isPending}
                            title="Re-activate the signed-offer upload link"
                            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-emerald-600 px-2 text-[10px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                          >
                            {reactivateDocRequest.isPending ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Send size={11} />
                            )}
                            Activate link
                          </button>
                        )}
                        <span
                          className={`hidden shrink-0 items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold sm:inline-flex ${
                            signOfferExpired
                              ? 'border-red-200 bg-red-50 text-red-600'
                              : 'border-amber-200 bg-amber-50 text-amber-700'
                          }`}
                        >
                          <Clock4 size={11} /> {fmtLinkExpiry(signOfferReq.expiresAt)}
                        </span>
                      </>
                    )}
                  {/* Same link-status pill for the appointment letter's signed-copy link. */}
                  {stage.action.kind === 'email' &&
                    stage.action.emailKind === 'appointment_letter' &&
                    signAppointmentReq &&
                    !signedAppointmentDone && (
                      <>
                        {signAppointmentExpired && (
                          <button
                            type="button"
                            onClick={() =>
                              reactivateDocRequest.mutate(
                                { id: signAppointmentReq.id, hours: SIGN_APPOINTMENT_TTL_HOURS },
                                {
                                  onSuccess: () =>
                                    toast.success(
                                      `Upload link re-activated for ${SIGN_APPOINTMENT_TTL_HOURS} hours.`,
                                    ),
                                  onError: () =>
                                    toast.error('Could not activate the link — try again.'),
                                },
                              )
                            }
                            disabled={reactivateDocRequest.isPending}
                            title="Re-activate the signed-appointment upload link"
                            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-emerald-600 px-2 text-[10px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                          >
                            {reactivateDocRequest.isPending ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Send size={11} />
                            )}
                            Activate link
                          </button>
                        )}
                        <span
                          className={`hidden shrink-0 items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold sm:inline-flex ${
                            signAppointmentExpired
                              ? 'border-red-200 bg-red-50 text-red-600'
                              : 'border-amber-200 bg-amber-50 text-amber-700'
                          }`}
                        >
                          <Clock4 size={11} /> {fmtLinkExpiry(signAppointmentReq.expiresAt)}
                        </span>
                      </>
                    )}
                  {/* Joining-documents upload link: expiry + reactivate + copy —
                      shown until every required document is verified. */}
                  {stage.action.kind === 'request-docs' && docRequest && !docsVerified && (
                    <div className="hidden shrink-0 items-center gap-1.5 rounded-sm border border-line bg-surface-muted px-2 py-1 sm:flex">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold ${
                          docReqLive ? 'text-amber-700' : 'text-red-600'
                        }`}
                      >
                        <Clock4 size={11} /> {fmtDocReqExpiry(docRequest)}
                      </span>
                      {!docReqLive && (
                        <>
                          <Select
                            value={docReqHours}
                            onChange={e => setDocReqHours(Number(e.target.value))}
                            className="rounded-sm border border-line bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-gray-600"
                          >
                            <option value={24}>24h</option>
                            <option value={48}>48h</option>
                            <option value={72}>72h</option>
                            <option value={168}>7 days</option>
                          </Select>
                          <button
                            type="button"
                            onClick={() =>
                              reactivateDocRequest.mutate(
                                { id: docRequest.id, hours: docReqHours },
                                {
                                  onSuccess: () => toast.success('Upload link reactivated.'),
                                  onError: () => toast.error('Could not reactivate the link — try again.'),
                                },
                              )
                            }
                            disabled={reactivateDocRequest.isPending}
                            className="inline-flex items-center gap-1 rounded-sm border border-accent-300 bg-accent-50 px-2 py-0.5 text-[10px] font-semibold text-accent-700 transition hover:bg-accent-100 disabled:opacity-60"
                          >
                            {reactivateDocRequest.isPending ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <RefreshCw size={11} />
                            )}
                            Reactivate
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={copyDocLink}
                        className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-gray-600 transition hover:border-accent-400 hover:text-accent-600"
                      >
                        <Copy size={11} /> Copy link
                      </button>
                    </div>
                  )}
                  {stage.at && (
                    <span className="hidden shrink-0 font-mono text-[10px] text-gray-400 md:inline">
                      {fmtDate(stage.at)}
                    </span>
                  )}
                  <span
                    className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:inline ${pillCls}`}
                  >
                    {stage.desc}
                  </span>
                  {showAction && (
                    <button
                      type="button"
                      onClick={() => onActionClickFor(i)}
                      disabled={!gateMet || pending}
                      title={!gateMet ? (gateReasonFor(i) ?? undefined) : actionLabel}
                      className={`grid size-8 shrink-0 place-items-center rounded-full border transition ${
                        !gateMet
                          ? 'cursor-not-allowed border-line bg-surface text-gray-300'
                          : 'border-line bg-surface text-accent-600 hover:border-accent-300 hover:bg-accent-50'
                      }`}
                    >
                      {pending ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : !gateMet ? (
                        <Lock size={14} />
                      ) : (
                        <ActionIcon size={14} />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleInfo}
                    aria-label={infoShown ? 'Hide details' : 'View details'}
                    aria-expanded={infoShown}
                    title="View details"
                    className={`grid size-8 shrink-0 place-items-center rounded-full border transition ${
                      infoShown
                        ? 'border-strong/30 bg-surface text-strong'
                        : 'border-line bg-surface text-gray-400 hover:bg-surface-sunken hover:text-gray-600'
                    }`}
                  >
                    <ChevronDown
                      size={15}
                      className={`transition-transform duration-200 ${infoShown ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>

                {/* Expanded section — details + every action for this step */}
                {infoShown && (
                  <div className="space-y-3 rounded-b-lg border-t border-strong/15 bg-surface px-3.5 py-3">
                    <p className="text-[12.5px] leading-relaxed text-gray-600">{stage.detail}</p>

                    {/* Blanket "skip this step" — every step can be bypassed without
                        being completed. Joining Documents / Background verification
                        have their own equivalent control further below instead. */}
                    {genericallySkippable(stage.label) &&
                      (stepSkipped(stage.label) ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/60 p-2.5">
                          <p className="text-[11.5px] text-amber-800">
                            This step was skipped without being completed.
                          </p>
                          <button
                            type="button"
                            onClick={() => unskipStep(stage.label)}
                            disabled={setSkippedSteps.isPending}
                            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[11.5px] font-semibold text-gray-600 transition hover:border-accent-300 hover:bg-accent-50 hover:text-accent-700 disabled:opacity-60"
                          >
                            {setSkippedSteps.isPending ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <RefreshCw size={12} />
                            )}
                            Reopen step
                          </button>
                        </div>
                      ) : (
                        !stage.done && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
                            <p className="text-[11px] text-gray-500">
                              Not ready, or doesn&apos;t apply? Skip this step without completing it.
                            </p>
                            <button
                              type="button"
                              onClick={() => skipStep(stage.label)}
                              disabled={setSkippedSteps.isPending}
                              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[11.5px] font-semibold text-gray-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-60"
                            >
                              {setSkippedSteps.isPending ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <SkipForward size={12} />
                              )}
                              Skip this step
                            </button>
                          </div>
                        )
                      ))}

                    {/* Joining date: once confirmed, the action row is gone. Re-send from
                        here — opens the same modal, pre-filled with the confirmed date. */}
                    {stage.action.kind === 'confirm-joining' && stage.done && (
                      <div className="border-t border-line-soft pt-3">
                        <p className="text-[12px] font-semibold text-gray-800">Re-send joining date</p>
                        <p className="mb-2 text-[11px] text-gray-500">
                          Confirmed for {fmtDate(checklist.joiningDate)}. Send an updated date if it changes.
                        </p>
                        <button
                          onClick={() => setSendJoiningDateOpen(true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-600 px-3 text-[12px] font-semibold text-white transition hover:bg-accent-700"
                        >
                          <CalendarCheck size={13} />
                          Re-send joining date
                        </button>
                      </div>
                    )}

                    {/* Candidate's response from the public confirmation link, once submitted. */}
                    {stage.action.kind === 'confirm-joining' && joiningConfirmation?.respondedAt && (
                      <div className="space-y-1.5 rounded-md border border-line bg-surface-muted p-2.5 text-[11.5px]">
                        <p className="font-semibold text-gray-800">Candidate's response</p>
                        {/* Three states, not two. The public page no longer asks the
                            candidate to confirm the date, so `canJoin` is undefined on
                            new responses -- a plain truthy check would report every one
                            of them as "asked for a different date". Records from before
                            that change still carry a real answer, so both are handled. */}
                        {joiningConfirmation.canJoin === true && (
                          <p className="text-emerald-700">✅ Confirmed they can join on this date.</p>
                        )}
                        {joiningConfirmation.canJoin === false && (
                          <p className="text-amber-700">
                            ⚠️ Asked for a different date
                            {joiningConfirmation.suggestedDate ? ` — ${fmtDate(joiningConfirmation.suggestedDate)}` : ''}.
                          </p>
                        )}
                        {(joiningConfirmation.meal || joiningConfirmation.plantChoice) && (
                          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line-soft pt-2">
                            {joiningConfirmation.meal && (
                              <>
                                <dt className="text-gray-400">First meal</dt>
                                <dd className="font-semibold text-gray-800">
                                  {joiningConfirmation.meal.dish} &middot; {joiningConfirmation.meal.preference}
                                </dd>
                              </>
                            )}
                            {joiningConfirmation.meal?.notes && (
                              <>
                                <dt className="text-gray-400">Dietary</dt>
                                <dd className="font-semibold text-amber-700">{joiningConfirmation.meal.notes}</dd>
                              </>
                            )}
                            {joiningConfirmation.plantChoice && (
                              <>
                                <dt className="text-gray-400">Welcome plant</dt>
                                <dd className="font-semibold text-gray-800">
                                  {joiningConfirmation.plantChoice} Plant
                                </dd>
                              </>
                            )}
                            {joiningConfirmation.photoDocumentId && (
                              <>
                                <dt className="text-gray-400">Photo</dt>
                                <dd>
                                  <a
                                    href={documentPreviewUrl(joiningConfirmation.photoDocumentId)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-accent-600 hover:underline"
                                  >
                                    {joiningConfirmation.photoFileName || 'View photo'}
                                  </a>
                                </dd>
                              </>
                            )}
                          </dl>
                        )}
                        {joiningConfirmation.introduction && (
                          <div className="mt-1 border-t border-line-soft pt-2">
                            <p className="text-gray-400">In their words</p>
                            <p className="mt-0.5 whitespace-pre-wrap text-gray-700">
                              {joiningConfirmation.introduction}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* BGV: the checks HR picked — shown until they're sent (then the
                        "Sent for verification" list below takes over). */}
                    {(stage.action.kind === 'start-bgv' || stage.action.kind === 'verify-bgv') &&
                      !bgv?.ongridIndividualId &&
                      !!bgv?.services?.length && (
                        <div>
                          <p className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-gray-400">
                            Verifications selected ({bgv.services.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {bgv.services.map(code => {
                              const check = bgvCheckByCode(code);
                              return (
                                <span
                                  key={code}
                                  title={check?.name}
                                  className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-1.5 py-0.5 text-[11px] text-gray-700"
                                >
                                  <span className="font-mono text-[10px] font-bold text-accent-700">
                                    {code}
                                  </span>
                                  {check?.name && <span className="text-gray-500">· {check.name}</span>}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    {/* BGV: send the candidate + documents to OnGrid for verification.
                        The button only appears until OnGrid actually confirms the
                        individual was created (a real individualId in the API
                        response) — once that's true, HR never sees a resend option
                        for it; the button only reappears if the send failed. */}
                    {(stage.action.kind === 'start-bgv' || stage.action.kind === 'verify-bgv') && (
                      <div className="border-t border-line-soft pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[12px] font-semibold text-gray-800">OnGrid verification</p>
                            <p className="text-[11px] text-gray-500">
                              {bgv?.ongridIndividualId
                                ? 'Successfully created on OnGrid — nothing further to send.'
                                : 'Select the verifications and send the candidate’s details & documents to OnGrid.'}
                            </p>
                          </div>
                          {!bgv?.ongridIndividualId && (
                            <button
                              onClick={beginBgv}
                              disabled={ongridOnboard.isPending}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-accent-600 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-accent-700 disabled:opacity-60"
                            >
                              {ongridOnboard.isPending && <Loader2 size={13} className="animate-spin" />}
                              Send for verification
                            </button>
                          )}
                        </div>

                        {bgv?.ongridIndividualId && (
                          <div className="mt-2.5 rounded-md border border-emerald-200 bg-emerald-50/50 p-2.5">
                            <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-800">
                              <CheckCircle2 size={13} /> Sent to OnGrid
                              <span className="font-mono text-[10.5px] font-normal text-emerald-700">
                                · individual {bgv.ongridIndividualId}
                              </span>
                            </p>

                            {/* What OnGrid says is running, with its own state per
                                check. Deliberately not `bgv.services`: that is what
                                HR selected, and selections made before the
                                per-offering endpoints existed were recorded without
                                ever starting, so it claims verifications that were
                                never requested. */}
                            <div className="mt-2">
                              <p className="mb-1 flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-700/70">
                                Verification status
                                {ongridStatus.isFetching && (
                                  <Loader2 size={9} className="animate-spin" />
                                )}
                                <button
                                  type="button"
                                  onClick={() => ongridStatus.refetch()}
                                  disabled={ongridStatus.isFetching}
                                  title="Read the latest from OnGrid now"
                                  className="font-sans text-[9.5px] font-semibold normal-case tracking-normal text-accent-700 underline underline-offset-2 transition hover:text-accent-800 disabled:opacity-50"
                                >
                                  Refresh
                                </button>
                                {ongridStatus.dataUpdatedAt > 0 && (
                                  <span className="font-sans text-[9.5px] font-normal normal-case tracking-normal text-gray-400">
                                    read{' '}
                                    {new Date(ongridStatus.dataUpdatedAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                )}
                              </p>
                              {liveChecks.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {liveChecks.map(({ code, status }) => {
                                    const check = bgvCheckByCode(code);
                                    // Running or finished is all this can honestly say
                                    // — what a finished check's word means is OnGrid's
                                    // to define, so it is shown verbatim rather than
                                    // coloured into a verdict we invented.
                                    const running = isCheckRunning(status);
                                    return (
                                      <span
                                        key={code}
                                        title={`${check?.name ?? code} — OnGrid says ${status}`}
                                        className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[10.5px] ${
                                          running
                                            ? 'border-amber-200 bg-amber-50 text-amber-900'
                                            : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                        }`}
                                      >
                                        <span className="font-mono text-[9.5px] font-bold text-accent-700">
                                          {code}
                                        </span>
                                        <span
                                          className={`font-mono text-[9px] uppercase ${
                                            running ? 'text-amber-700' : 'font-bold text-emerald-800'
                                          }`}
                                        >
                                          {status}
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p className="text-[10.5px] text-gray-500">
                                  {ongridStatus.isLoading
                                    ? 'Checking with OnGrid…'
                                    : ongridStatus.data?.reason === 'different_ongrid_community'
                                      ? 'This candidate was sent to a different OnGrid community (the staging one). That id means someone else here, so nothing is read from it — run Execute BGV to send them to this community.'
                                      : ongridStatus.data?.ok === false
                                        ? `Could not read the status from OnGrid${ongridStatus.data.reason ? ` — ${ongridStatus.data.reason}` : ''}.`
                                      : 'No checks are running yet. The documents are uploaded; use Execute BGV to start them.'}
                                </p>
                              )}
                            </div>

                            {/* Checks HR selected that did NOT start. OnGrid's status
                                above only ever shows what's actually running, so without
                                this a code that never started (missing input, a missing
                                document, or server config) just silently disappears with
                                no explanation of why. */}
                            {(() => {
                              const liveCodes = new Set(startedCodes);
                              const notStarted = (bgv.ongridChecks ?? []).filter(
                                c => !c.ok && !liveCodes.has(c.code),
                              );
                              if (notStarted.length === 0) return null;
                              return (
                                <div className="mt-2 rounded-md border border-amber-200 bg-amber-50/60 p-2.5">
                                  <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-700">
                                    <AlertTriangle size={11} /> Didn&apos;t start ({notStarted.length})
                                  </p>
                                  <div className="space-y-1.5">
                                    {notStarted.map(({ code, reason }) => {
                                      const check = bgvCheckByCode(code);
                                      const section = sectionsFor([code])[0];
                                      const needsServerConfig = /configured|schema/i.test(reason ?? '');
                                      const needsCandidate =
                                        !section && !needsServerConfig && /uploaded|documents portal/i.test(reason ?? '');
                                      return (
                                        <div
                                          key={code}
                                          className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-amber-200/70 bg-surface px-2 py-1.5"
                                        >
                                          <span className="min-w-0 flex-1 text-[11.5px] leading-snug">
                                            <span className="font-mono text-[10px] font-bold text-amber-800">
                                              {code}
                                            </span>
                                            {check?.name && (
                                              <span className="text-gray-500"> · {check.name}</span>
                                            )}
                                            <span className="block text-gray-600">
                                              {reason ?? 'Did not start.'}
                                            </span>
                                          </span>
                                          {section ? (
                                            <button
                                              type="button"
                                              onClick={() => retryFailedCheck(code)}
                                              title={`Fill in: ${CLAIM_SECTIONS[section].title}`}
                                              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-accent-300 bg-accent-50 px-2.5 text-[11px] font-semibold text-accent-700 transition hover:bg-accent-100"
                                            >
                                              <Fingerprint size={11} /> Provide details & retry
                                            </button>
                                          ) : needsCandidate ? (
                                            <button
                                              type="button"
                                              onClick={requestDocs}
                                              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[11px] font-semibold text-gray-600 transition hover:bg-surface-sunken"
                                            >
                                              <Send size={11} /> Request documents
                                            </button>
                                          ) : needsServerConfig ? null : (
                                            <button
                                              type="button"
                                              onClick={() => retryChecks([code])}
                                              disabled={ongridVerify.isPending}
                                              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[11px] font-semibold text-gray-600 transition hover:bg-surface-sunken disabled:opacity-60"
                                            >
                                              <RefreshCw size={11} /> Retry
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Documents pushed to OnGrid. */}
                            {!!bgv.ongridDocuments?.length && (
                              <div className="mt-2">
                                <p className="mb-1 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-700/70">
                                  Documents sent
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {bgv.ongridDocuments.map((d, i) => (
                                    <span
                                      key={`${d.docType}-${i}`}
                                      className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[10px] ${
                                        d.status === 'uploaded'
                                          ? 'border-emerald-200 bg-surface text-emerald-700'
                                          : 'border-amber-200 bg-surface text-amber-700'
                                      }`}
                                    >
                                      {d.docType}
                                      <span className="font-mono text-[9px] uppercase">{d.status}</span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {bgv.ongridOnboardedAt && (
                              <p className="mt-2 text-[10px] text-gray-400">
                                Sent {fmtDate(bgv.ongridOnboardedAt)}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {stage.at && (
                      <p className="text-[11px] text-gray-400">Recorded on {fmtDate(stage.at)}</p>
                    )}

                    {/* Action row */}
                    {showAction && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => onActionClickFor(i)}
                          disabled={!gateMet || pending}
                          title={!gateMet ? (gateReasonFor(i) ?? undefined) : undefined}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-600 px-3 text-[12px] font-semibold text-white transition hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {pending ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : !gateMet ? (
                            <Lock size={13} />
                          ) : (
                            <ActionIcon size={13} />
                          )}
                          {actionLabel}
                        </button>
                      </div>
                    )}

                    {/* Joining Documents: not every doc has to be verified before HR
                        can move on — this is a manual, explicit override (not an
                        auto-skip), so it's a separate secondary action from the
                        primary "Resend link" button above. */}
                    {stage.action.kind === 'request-docs' && docRequest && !docsVerified && !docsSkipped && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() =>
                            toast.confirm({
                              title: 'Proceed without every document verified?',
                              description: `${verifiedCount} of ${requiredCount} documents are verified so far. You can still come back and verify the rest later.`,
                              confirmLabel: 'Proceed',
                              onConfirm: () =>
                                markJoiningDocsSkipped.mutate(checklist.candidateId, {
                                  onSuccess: () => toast.success('Moved on — you can still verify the remaining documents later.'),
                                  onError: () => toast.error('Could not proceed — try again.'),
                                }),
                            })
                          }
                          disabled={markJoiningDocsSkipped.isPending}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken disabled:opacity-60"
                        >
                          {markJoiningDocsSkipped.isPending ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <ChevronDown size={13} className="-rotate-90" />
                          )}
                          Next — proceed without all docs
                        </button>
                      </div>
                    )}

                    {/* BGV decision — shown once the candidate is on OnGrid: HR checks the
                        candidate on the OnGrid portal, then confirms Verify (verified true)
                        or rejects with an email (Invalid). */}
                    {stage.action.kind === 'verify-bgv' &&
                      !!bgv?.ongridIndividualId &&
                      !bgvVerified && (
                        <div className="flex flex-wrap items-center gap-2">
                          {/* The candidate signs off on what OCR read before any of it
                              reaches OnGrid. Once they have, this turns into the badge
                              and Execute BGV unlocks. */}
                          <button
                            onClick={() => setSelectChecksOpen(true)}
                            title={
                              checksChosen
                                ? `Chosen: ${chosenChecks.join(', ')}. Click to change.`
                                : 'Choose which verifications to run — it decides what the candidate is asked to confirm'
                            }
                            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12px] font-semibold transition ${
                              checksChosen
                                ? 'border-line bg-surface text-gray-700 hover:bg-surface-sunken'
                                : 'border-accent-300 bg-accent-50 text-accent-700 hover:bg-accent-100'
                            }`}
                          >
                            <ShieldCheck size={13} />
                            {checksChosen ? `${chosenChecks.length} check(s) selected` : 'Select checks'}
                          </button>
                          {candidateValidated ? (
                            <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 text-[12px] font-semibold text-emerald-700">
                              <Check size={13} /> Validated by candidate
                            </span>
                          ) : (
                            <button
                              onClick={openValidateEmail}
                              disabled={nothingToValidate || !checksChosen}
                              title={
                                !checksChosen
                                  ? 'Select the checks first — they decide what the candidate confirms'
                                  : nothingToValidate
                                    ? 'No documents with extracted details yet — nothing for the candidate to confirm'
                                    : `Email the candidate their existing link to confirm ${awaitingValidation.length} document(s)`
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <Send size={13} /> Validate
                            </button>
                          )}
                          {!candidateValidated && !nothingToValidate && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                              {awaitingValidation.length} awaiting the candidate
                            </span>
                          )}
                          {/* Onboarding alone never asked OnGrid to check anything, so
                              a candidate can be "sent" with no checks running. What
                              this button offers depends on what OnGrid says is
                              actually running - re-sending a check that is already
                              under way just pays for it twice. */}
                          {bgvReportUrl ? (
                            <a
                              href={bgvReportUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={
                                bgvReportComplete === false
                                  ? 'Checks are still running — this is OnGrid’s interim report, not the final one'
                                  : 'The consolidated OnGrid report'
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-600 px-3 text-[12px] font-semibold text-white transition hover:bg-accent-700"
                            >
                              <Download size={13} /> {bgvReportLabel}
                            </a>
                          ) : (
                            // A missing report is information, not nothing: the
                            // panel used to render blank here, which is how a
                            // stalled check looked identical to a broken page.
                            ongridStatus.data?.ok && (
                              <span className="text-[11px] text-gray-500">
                                No report from OnGrid yet
                                {unfinishedChecks.length > 0
                                  ? ` — waiting on ${unfinishedChecks.join(', ')}`
                                  : ''}
                              </span>
                            )
                          )}
                          <button
                            onClick={() => setStartBgvOpen(true)}
                            disabled={ongridVerify.isPending || !canExecuteBgv}
                            title={
                              !checksChosen
                                ? 'Select the checks first'
                                : !validatedOrWaived
                                  ? 'The candidate has not confirmed their document details yet'
                                : bgvRunning
                                  ? `Already running: ${startedCodes.join(', ')}. Opens the dialog to start the ones that aren't.`
                                  : 'Choose checks, confirm the details, and send them to OnGrid'
                            }
                            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12px] font-semibold transition disabled:opacity-60 ${
                              bgvRunning
                                ? 'border-line bg-surface text-gray-700 hover:bg-surface-sunken'
                                : 'border-accent-300 bg-accent-50 text-accent-700 hover:bg-accent-100'
                            }`}
                          >
                            {ongridVerify.isPending ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Fingerprint size={13} />
                            )}
                            {bgvRunning ? 'Run more checks' : 'Execute BGV'}
                          </button>
                          {bgvRunning && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                              <Loader2 size={11} className="animate-spin" />
                              {startedCodes.length} check{startedCodes.length === 1 ? '' : 's'} in
                              progress
                            </span>
                          )}
                          {/* Recording the outcome belongs after the checks, not before
                              them: there is nothing to verify until OnGrid has run
                              something. This is also what closes the step. */}
                          {startedCodes.length > 0 && (
                            <button
                              onClick={() => setBgvReportModalOpen(true)}
                              disabled={updateBgv.isPending}
                              title="Record the OnGrid outcome and attach the report"
                              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 text-[12px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                            >
                              {updateBgv.isPending ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Check size={13} />
                              )}
                              Mark verified
                            </button>
                          )}
                          {checksChosen && !validatedOrWaived && (
                            <button
                              onClick={() =>
                                toast.confirm({
                                  title: 'Run the checks without the candidate confirming?',
                                  description:
                                    'OnGrid runs against the values read off their documents. If one was misread, the check comes back failed against a real person and still costs.',
                                  confirmLabel: 'Run anyway',
                                  onConfirm: () => setValidationOverridden(true),
                                })
                              }
                              className="text-[11px] font-semibold text-gray-500 underline underline-offset-2 transition hover:text-gray-700"
                            >
                              Run without waiting
                            </button>
                          )}
                          <span className="text-[11px] text-gray-400">
                            {!checksChosen
                              ? 'Select the checks, have the candidate confirm their details, then send.'
                              : candidateValidated
                                ? 'The candidate confirmed their details — safe to send.'
                                : nothingToValidate
                                  ? 'No extracted details to confirm.'
                                  : validationOverridden
                                    ? 'Proceeding without the candidate’s confirmation.'
                                    : 'Ask the candidate to confirm their details before sending.'}
                          </span>
                        </div>
                      )}

                    {/* BGV: HR doesn't have to wait for OnGrid (~20 days) to move on —
                        the same manual, explicit override as Joining Documents above.
                        BGV stays trackable/verifiable afterward; this just unblocks the
                        rest of onboarding now. */}
                    {(stage.action.kind === 'verify-bgv' || stage.action.kind === 'start-bgv') &&
                      !bgvVerified &&
                      !bgvSkipped && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() =>
                              toast.confirm({
                                title: 'Proceed without BGV verified?',
                                description:
                                  'OnGrid verification can take ~20 days. You can still come back and mark this Verified once the report is in.',
                                confirmLabel: 'Proceed',
                                onConfirm: () =>
                                  markBgvSkipped.mutate(checklist.candidateId, {
                                    onSuccess: () => toast.success('Moved on — you can still verify BGV later.'),
                                    onError: () => toast.error('Could not proceed — try again.'),
                                  }),
                              })
                            }
                            disabled={markBgvSkipped.isPending}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken disabled:opacity-60"
                          >
                            {markBgvSkipped.isPending ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <ChevronDown size={13} className="-rotate-90" />
                            )}
                            Next — proceed without BGV verified
                          </button>
                        </div>
                      )}

                    {stage.action.kind === 'verify-bgv' && bgvVerified && (
                      <div className="flex flex-wrap items-center gap-2">
                        {bgv?.reportDocId && (
                          <button
                            onClick={() =>
                              window.open(documentPreviewUrl(bgv.reportDocId!), '_blank', 'noopener,noreferrer')
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken"
                          >
                            <Eye size={13} /> Preview BGV report
                          </button>
                        )}
                        <button
                          onClick={undoBgvVerification}
                          disabled={updateBgv.isPending}
                          title="Reopen this — moves it back to under verification"
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-500 transition hover:bg-surface-sunken disabled:opacity-60"
                        >
                          {updateBgv.isPending ? <Loader2 size={13} className="animate-spin" /> : <XCircle size={13} />}
                          Undo verification
                        </button>
                      </div>
                    )}

                    {/* Allocation of mail, system & desk — three ordered sub-steps, each
                        locked until the previous one is done. */}
                    {stage.action.kind === 'allocation' && (
                      <div className="space-y-3">
                        {/* Sub-step 1: Add Email */}
                        <div className="rounded-md border border-line p-3">
                          <p className="mb-2 text-[11px] font-semibold text-gray-700">1. Add Email</p>
                          {allocationEmailDone && !editingEmail ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[12px] text-gray-800">
                                {checklist.allocationEmail}
                              </span>
                              <button
                                onClick={startEditEmail}
                                className="inline-flex h-7 items-center gap-1 rounded-sm border border-line bg-surface px-2 text-[11px] font-semibold text-gray-600 transition hover:bg-surface-sunken"
                              >
                                <Pencil size={12} /> Edit
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <Input
                                type="email"
                                value={emailInput}
                                onChange={e => setEmailInput(e.target.value)}
                                placeholder="name@optiminastic.com"
                                className="h-8 w-56 text-[12px]"
                              />
                              <button
                                onClick={submitEmail}
                                disabled={saveAllocationEmail.isPending}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-600 px-3 text-[12px] font-semibold text-white transition hover:bg-accent-700 disabled:opacity-60"
                              >
                                {saveAllocationEmail.isPending ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Check size={13} />
                                )}
                                Save
                              </button>
                              {allocationEmailDone && (
                                <button
                                  onClick={() => setEditingEmail(false)}
                                  className="inline-flex h-8 items-center rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-600 transition hover:bg-surface-sunken"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Interns bring their own laptop: no system, desk or buddy to assign. */}
                        {track !== 'intern' && (
                        <>
                        {/* Sub-step 2: Assign system and desk */}
                        <div
                          className={`rounded-md border border-line p-3 ${
                            !allocationEmailDone ? 'cursor-not-allowed opacity-50' : ''
                          }`}
                        >
                          <p className="mb-2 text-[11px] font-semibold text-gray-700">
                            2. Assign system and desk
                          </p>
                          {!allocationEmailDone ? (
                            <p className="text-[11px] text-gray-400">Complete "Add Email" first.</p>
                          ) : systemDeskDone && !editingSystemDesk ? (
                            <div className="space-y-1 text-[12px] text-gray-800">
                              <p>
                                System: <span className="font-mono">{checklist.systemName}</span> · Number:{' '}
                                <span className="font-mono">{checklist.systemNumber}</span>
                              </p>
                              <p>
                                Password:{' '}
                                <span className="select-all font-mono text-gray-500">••••••••••</span>
                              </p>
                              <p>
                                Desk: <span className="font-mono">{checklist.deskNumber}</span>
                              </p>
                              <button
                                onClick={startEditSystemDesk}
                                className="mt-1 inline-flex h-7 items-center gap-1 rounded-sm border border-line bg-surface px-2 text-[11px] font-semibold text-gray-600 transition hover:bg-surface-sunken"
                              >
                                <Pencil size={12} /> Edit
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label className="text-[10.5px] font-medium text-gray-600">
                                    System name
                                  </Label>
                                  <Input
                                    value={systemNameInput}
                                    onChange={e => setSystemNameInput(e.target.value)}
                                    className="h-8 text-[12px]"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[10.5px] font-medium text-gray-600">
                                    System password
                                  </Label>
                                  <Input
                                    value={systemPasswordInput}
                                    onChange={e => setSystemPasswordInput(e.target.value)}
                                    className="h-8 font-mono text-[12px]"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[10.5px] font-medium text-gray-600">
                                    System number
                                  </Label>
                                  <Input
                                    value={systemNumberInput}
                                    onChange={e => setSystemNumberInput(e.target.value)}
                                    className="h-8 font-mono text-[12px]"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label className="text-[10.5px] font-medium text-gray-600">
                                    Desk number
                                  </Label>
                                  <Input
                                    value={deskNumberInput}
                                    onChange={e => setDeskNumberInput(e.target.value)}
                                    className="h-8 font-mono text-[12px]"
                                  />
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={submitSystemDesk}
                                  disabled={saveSystemDesk.isPending}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-600 px-3 text-[12px] font-semibold text-white transition hover:bg-accent-700 disabled:opacity-60"
                                >
                                  {saveSystemDesk.isPending ? (
                                    <Loader2 size={13} className="animate-spin" />
                                  ) : (
                                    <Check size={13} />
                                  )}
                                  Save
                                </button>
                                {systemDeskDone && (
                                  <button
                                    onClick={() => setEditingSystemDesk(false)}
                                    className="inline-flex h-8 items-center rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-600 transition hover:bg-surface-sunken"
                                  >
                                    Cancel
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Sub-step 3: Assign buddy */}
                        <div
                          className={`rounded-md border border-line p-3 ${
                            !systemDeskDone ? 'cursor-not-allowed opacity-50' : ''
                          }`}
                        >
                          <p className="mb-2 text-[11px] font-semibold text-gray-700">3. Assign buddy</p>
                          {!systemDeskDone ? (
                            <p className="text-[11px] text-gray-400">
                              Complete "Assign system and desk" first.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {buddyDone && (
                                <p className="text-[12px] text-gray-800">
                                  Buddy assigned: <span className="font-semibold">{checklist.buddyEmployeeName}</span>
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2">
                                <Select
                                  value={buddyPickId}
                                  onChange={e => setBuddyPickId(e.target.value)}
                                  className="h-8 w-56 rounded-sm border border-line bg-surface px-2 text-[12px] text-gray-700"
                                >
                                  <option value="">Select an employee…</option>
                                  {employees
                                    .filter(e => e.status !== 'Offboarded')
                                    .map(e => (
                                      <option key={e.id} value={e.id}>
                                        {e.fullName} — {e.role}
                                      </option>
                                    ))}
                                </Select>
                                <button
                                  onClick={openBuddyComposer}
                                  disabled={!buddyPickId}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent-600 px-3 text-[12px] font-semibold text-white transition hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <Send size={13} /> {buddyDone ? 'Resend buddy email' : 'Send buddy email'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                        </>
                        )}
                      </div>
                    )}

                    {/* Signed offer letter the candidate uploaded — preview / download. */}
                    {stage.action.kind === 'mark-signed' && signedOfferDoc && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() =>
                            window.open(documentPreviewUrl(signedOfferDoc.id), '_blank', 'noopener,noreferrer')
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken"
                        >
                          <Eye size={13} /> Preview signed offer
                        </button>
                        <button
                          onClick={() => downloadDocument(signedOfferDoc.id, signedOfferDoc.fileName)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken"
                        >
                          <Download size={13} /> Download
                        </button>
                        {/* HR confirms the uploaded copy is properly signed → completes the step. */}
                        {!checklist.offerSignedReceivedAt && (
                          <button
                            onClick={markSigned}
                            disabled={markOfferSigned.isPending}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            title="Confirm the signed offer letter is valid"
                          >
                            {markOfferSigned.isPending ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Check size={13} />
                            )}
                            Confirm valid &amp; received
                          </button>
                        )}
                        {/* Wrong file? Reject it with a reason and email a fresh link. */}
                        {!checklist.offerSignedReceivedAt && renderReuploadControls('offer')}
                      </div>
                    )}

                    {/* Signed-copy upload link expired (nothing uploaded, not yet marked
                        received) — one button to re-open it (72h) so the candidate can
                        upload again. */}
                    {stage.action.kind === 'mark-signed' &&
                      !signedOfferDone &&
                      signOfferReq &&
                      signOfferExpired && (
                        <button
                          onClick={() =>
                            reactivateDocRequest.mutate(
                              { id: signOfferReq.id, hours: SIGN_OFFER_TTL_HOURS },
                              {
                                onSuccess: () =>
                                  toast.success(`Upload link re-activated for ${SIGN_OFFER_TTL_HOURS} hours.`),
                                onError: () => toast.error('Could not activate the link — try again.'),
                              },
                            )
                          }
                          disabled={reactivateDocRequest.isPending}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {reactivateDocRequest.isPending ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Send size={13} />
                          )}
                          Activate link again
                        </button>
                      )}

                    {/* Signed appointment letter the candidate uploaded — preview / download. */}
                    {stage.action.kind === 'mark-signed-appointment' && signedAppointmentDoc && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() =>
                            window.open(
                              documentPreviewUrl(signedAppointmentDoc.id),
                              '_blank',
                              'noopener,noreferrer',
                            )
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken"
                        >
                          <Eye size={13} /> Preview signed appointment letter
                        </button>
                        <button
                          onClick={() => downloadDocument(signedAppointmentDoc.id, signedAppointmentDoc.fileName)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken"
                        >
                          <Download size={13} /> Download
                        </button>
                        {/* HR confirms the uploaded copy is properly signed → completes the step. */}
                        {!checklist.appointmentSignedReceivedAt && (
                          <button
                            onClick={markAppointmentSignedNow}
                            disabled={markAppointmentSigned.isPending}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            title="Confirm the signed appointment letter is valid"
                          >
                            {markAppointmentSigned.isPending ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Check size={13} />
                            )}
                            Confirm valid &amp; received
                          </button>
                        )}
                        {/* Wrong file? Reject it with a reason and email a fresh link. */}
                        {!checklist.appointmentSignedReceivedAt &&
                          renderReuploadControls('appointment')}
                      </div>
                    )}

                    {/* Signed-copy upload link expired (nothing uploaded, not yet marked
                        received) — one button to re-open it (72h) so the candidate can
                        upload again. */}
                    {stage.action.kind === 'mark-signed-appointment' &&
                      !signedAppointmentDone &&
                      signAppointmentReq &&
                      signAppointmentExpired && (
                        <button
                          onClick={() =>
                            reactivateDocRequest.mutate(
                              { id: signAppointmentReq.id, hours: SIGN_APPOINTMENT_TTL_HOURS },
                              {
                                onSuccess: () =>
                                  toast.success(
                                    `Upload link re-activated for ${SIGN_APPOINTMENT_TTL_HOURS} hours.`,
                                  ),
                                onError: () => toast.error('Could not activate the link — try again.'),
                              },
                            )
                          }
                          disabled={reactivateDocRequest.isPending}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {reactivateDocRequest.isPending ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Send size={13} />
                          )}
                          Activate link again
                        </button>
                      )}

                    {stage.action.kind === 'mark-signed-internship' && signedInternshipDoc && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() =>
                            window.open(
                              documentPreviewUrl(signedInternshipDoc.id),
                              '_blank',
                              'noopener,noreferrer',
                            )
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken"
                        >
                          <Eye size={13} /> Preview signed internship letter
                        </button>
                        <button
                          onClick={() => downloadDocument(signedInternshipDoc.id, signedInternshipDoc.fileName)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-sunken"
                        >
                          <Download size={13} /> Download
                        </button>
                        {/* HR confirms the uploaded copy is properly signed → completes the step. */}
                        {!checklist.internshipSignedReceivedAt && (
                          <button
                            onClick={markInternshipSignedNow}
                            disabled={markInternshipSigned.isPending}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            title="Confirm the signed internship letter is valid"
                          >
                            {markInternshipSigned.isPending ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Check size={13} />
                            )}
                            Confirm valid &amp; received
                          </button>
                        )}
                        {/* Wrong file? Reject it with a reason and email a fresh link. */}
                        {!checklist.internshipSignedReceivedAt &&
                          renderReuploadControls('internship')}
                      </div>
                    )}

                    {/* Signed-copy upload link expired (nothing uploaded, not yet marked
                        received) — one button to re-open it (72h) so the candidate can
                        upload again. */}
                    {stage.action.kind === 'mark-signed-internship' &&
                      !signedInternshipDone &&
                      signInternshipReq &&
                      signInternshipExpired && (
                        <button
                          onClick={() =>
                            reactivateDocRequest.mutate(
                              { id: signInternshipReq.id, hours: SIGN_INTERNSHIP_TTL_HOURS },
                              {
                                onSuccess: () =>
                                  toast.success(
                                    `Upload link re-activated for ${SIGN_INTERNSHIP_TTL_HOURS} hours.`,
                                  ),
                                onError: () => toast.error('Could not activate the link — try again.'),
                              },
                            )
                          }
                          disabled={reactivateDocRequest.isPending}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {reactivateDocRequest.isPending ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Send size={13} />
                          )}
                          Activate link again
                        </button>
                      )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
