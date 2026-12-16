/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Candidate {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  age?: number;
  /** Captured on the application form; needed to onboard to OnGrid (BGV). */
  gender?: 'Male' | 'Female' | 'Other';
  currentCompany: string;
  currentDesignation: string;
  totalExperienceYears: number;
  relevantExperienceYears: number;
  currentCtc: string; // e.g. "12 LPA"
  expectedCtc: string;
  noticePeriodDays: number;
  resumeUrl?: string;
  portfolioLink?: string;
  linkedInUrl?: string;
  appliedRole: string;
  department: string;
  sourceOfApplication: string;
  referralDetails?: string;
  hrRemarks?: string;
  /** Candidate's own cover note (from a public application, or entered
   *  directly by HR when adding a candidate straight into onboarding). */
  coverNote?: string;
  status: CandidateStatus;
  appliedDate: string;
  // Full ISO timestamp of when the candidate was added/applied — used to sort
  // the list newest-first (finer-grained than the date-only appliedDate).
  appliedAt?: string;
  // Full ISO timestamp of when a final decision (selected/shortlisted/rejected)
  // was recorded — shown on the Decision step + activity feed.
  decidedAt?: string;

  // Set when the candidate applied through a public job posting link.
  jobId?: string;

  /** True when HR added this candidate manually via "Add Candidate" (not a
   *  public application). Only these candidates are editable from the dashboard. */
  manuallyAdded?: boolean;

  // Screening questionnaire answered at apply time (from the job's questions).
  screeningAnswers?: ScreeningAnswer[];
  /** Auto-computed from the answers (must-have fail = Unfit, etc.). */
  fitRating?: FitRating;
  /** HR's manual override of the computed rating, if any. */
  fitRatingOverride?: FitRating;
  /** HR's screening review recorded before/while reaching out to the candidate. */
  screeningReview?: ScreeningReview;

  /** Full resume text extracted at apply time (best-effort; empty if the PDF
   *  had no extractable text layer, e.g. a scanned image). Kept for a
   *  possible future re-scan without re-fetching/re-parsing the S3 file. */
  resumeText?: string;
  /** The subset of the job's `keywords` (as they were AT APPLY TIME) found in
   *  the resume text. Always an array once computed — undefined only for
   *  candidates who applied before this feature existed; an empty array is a
   *  real "matched none" result, not "not computed". */
  keywordMatches?: string[];

  // HR introductory call info (if completed or moved to HR Call)
  hrCall?: HRCallRecord;

  /**
   * Per-stage HR gate decision, keyed by pipeline stage label
   * (e.g. 'Screening', 'HR Call'). 'Accepted' unlocks the next step;
   * 'Rejected' / 'On Hold' stop the candidate from moving forward.
   */
  stageDecisions?: Record<string, StageDecision>;

  /** Answers to the job's extra application questions, if any were configured
   *  (see Job.extraQuestions). Purely informational — never scored. */
  extraAnswers?: ExtraAnswer[];

  /** Set when HR blacklists this candidate from the Onboarding row menu.
   *  Blacklisted candidates are hidden everywhere except the dedicated
   *  "Blacklisted candidates" view — their uploaded documents are left
   *  untouched in storage; only the status/onboarding record changes. */
  blacklistedAt?: string;
  /** HR's reason for blacklisting, entered at the time of the action. */
  blacklistReason?: string;
}

export type StageDecision = 'Accepted' | 'Rejected' | 'On Hold';

/** HR's rating-based screening review (each criterion 1-5, plus a free remark). */
export interface ScreeningReview {
  /** How relevant the resume is to the role (1-5). */
  resumeRelevance: number;
  /** How well their experience matches (1-5). */
  experienceMatch: number;
  /** How well their skills match the role (1-5). */
  skillMatch: number;
  /** How much the candidate stands out / sounds different (1-5). */
  standoutFactor: number;
  /** Communication / profile clarity (1-5). */
  communication: number;
  /** Overall screening remarks (free text). */
  remarks: string;
  reviewedDate?: string;
}

export type QuestionCategory = 'Field' | 'Cultural Fit';
export type QuestionImportance = 'Must Have' | 'Good to Have';
export type FitRating = 'Fit' | 'Borderline' | 'Unfit';
/** 'yesno' = Yes/No · 'choice' = pick one option · 'text' = short free text. */
export type QuestionType = 'yesno' | 'choice' | 'text';

/** A screening question attached to a job posting. */
export interface ScreeningQuestion {
  id: string;
  text: string;
  category: QuestionCategory;
  importance: QuestionImportance;
  /** Answer format. Missing = legacy yes/no. */
  type?: QuestionType;
  /** yes/no: the answer (Yes=true / No=false) that counts as a pass. */
  expectedAnswer?: boolean;
  /** choice: the options to pick from. */
  options?: string[];
  /** choice: the option that counts as a pass. */
  expectedOption?: string;
  /** choice: also offer an "Other" option that reveals a free-text input so the
   *  applicant can type an answer not covered by the listed options. */
  allowOther?: boolean;
}

/** A candidate's answer to one screening question, with the pass result. */
export interface ScreeningAnswer {
  questionId: string;
  text: string;
  category: QuestionCategory;
  importance: QuestionImportance;
  type: QuestionType;
  /** Normalised answer: 'Yes'/'No', the chosen option, or the typed text. */
  answer: string;
  /** Whether it counts as a pass (text questions are informational → always true). */
  passed: boolean;
}

/** Answer format for an extra application question. */
export type ExtraQuestionType = 'text' | 'dropdown' | 'radio' | 'checkbox' | 'truefalse';

/**
 * An extra, free-form application question attached to a job posting — off by
 * default, separate from screeningQuestions. These are purely informational:
 * HR reviews the answers directly on the candidate, and they never feed the
 * auto-computed Fit/Borderline/Unfit rating.
 */
export interface ExtraQuestion {
  id: string;
  text: string;
  type: ExtraQuestionType;
  /** dropdown/radio/checkbox: the choices offered. */
  options?: string[];
  /** Whether the applicant must answer before submitting. */
  required?: boolean;
}

/** A candidate's answer to one extra application question. Never scored. */
export interface ExtraAnswer {
  questionId: string;
  text: string;
  type: ExtraQuestionType;
  /** Normalised: typed text, the chosen option, or comma-joined selections (checkbox). */
  answer: string;
}

/** A planned recruitment event (call/test/assessment/interview) shown on the calendar. */
export type ScheduleType = 'HR Call' | 'IQ Test' | 'Assessment' | 'Interview';

export interface ScheduleEvent {
  id: string;
  candidateId: string;
  candidateName: string;
  type: ScheduleType;
  title: string;
  dateTime: string; // ISO 8601 with time
  notes?: string;
  status: 'Scheduled' | 'Completed' | 'Cancelled';
  createdAt: string;
}

/**
 * A secure invitation to take an online test (IQ or role assessment). The `id`
 * doubles as the unguessable token in the public test URL (/test/[id]).
 */
export interface TestInvite {
  id: string; // e.g. 'TIV-8F3K2P'
  /**
   * 'iq' = MCQ reasoning test. 'assessment'/'assignment' are both the
   * MCQ role-skills test (used interchangeably — see candidateStageStatus
   * in lib/pipeline.ts and the candidate page's asgInvite lookup, which
   * treat them as aliases of the same pipeline stage; kept both rather than
   * migrating historical records). 'take-home' is the genuinely distinct
   * file-based assignment: HR sends a brief/file, the candidate uploads
   * their completed work, HR grades it manually — no MCQ questions involved.
   */
  kind: 'iq' | 'assessment' | 'assignment' | 'take-home' | 'culture-fit';
  candidateId: string;
  candidateName: string;
  email: string;
  position: string; // applied role (drives which assessment bank is used)
  department: string;
  jobId?: string;
  durationMin: number; // iq: 20, assessment: 60
  scheduledFor?: string; // ISO — from the schedule event
  status: 'Pending' | 'In Progress' | 'Completed' | 'Auto-Submitted' | 'Submitted' | 'Graded';
  startedAt?: string;
  completedAt?: string;
  /* ----- take-home fields (kind === 'take-home') ----- */
  /** Brief shown to the candidate on the submission page. */
  instructions?: string;
  /** ISO deadline for the take-home assignment. */
  deadlineIso?: string;
  /** The assignment file HR sent — either freshly uploaded or picked from the
   *  Assignment File Upload library (see AssignmentBank). Document id in the
   *  documents store; the candidate downloads this on the submission page. */
  briefDocId?: string;
  briefFileName?: string;
  /**
   * A Drive folder HR opens for the candidate to upload large work into.
   *
   * A video brief can run to several hundred MB, which is far past what the
   * app accepts and not worth pushing through it. HR shares a folder instead,
   * the candidate uploads there, and Circle records the link rather than the
   * bytes.
   */
  driveUploadUrl?: string;
  /** Document id (in the documents store) of the candidate's uploaded work. */
  submissionDocId?: string;
  submissionFileName?: string;
  /** Where the candidate put their work when it was too large to upload. Set
   *  instead of `submissionDocId`, never alongside it. */
  submissionUrl?: string;
  /** HR grading notes recorded when the assignment is graded. */
  gradeComments?: string;
  correct?: number;
  total?: number;
  /** IQ tests: IQ-scale score (pass >= 100). Assessments: percentage (pass >= 60). */
  score?: number;
  passed?: boolean;
  /** True when the attempt was voided for rule violations (e.g. 3 tab switches):
   *  the score is not counted and the candidate is not accepted. */
  disqualified?: boolean;
  violations?: number;
  /** Question id -> selected option index (MCQ), or -> chosen/typed answer text
   *  (culture-fit), recorded at submit for HR analysis. */
  answers?: Record<string, number | string>;
  /** Assessment questions (from the Question Library) the candidate answers on
   *  the public assessment link. */
  assessmentQuestions?: AssessmentQuestion[];
  /* ----- culture-fit fields (kind === 'culture-fit') ----- */
  /** ISO instant the public link stops working — enforced server-side. */
  expiresAt?: string;
  /** Snapshot of the bank's sections/questions at send time, so a later bank
   *  edit never changes what a live link shows or what HR reviews after. */
  cultureFitSections?: CultureFitSection[];
  /** Whether the post-interview follow-up is conducted online (candidate is
   *  also emailed the link, with an optional call slot) or offline (only the
   *  internal "To" recipient gets the email — the candidate is not emailed). */
  cultureFitMode?: 'Online' | 'Offline';
  /** Optional call slot shown to the candidate's email — only set when
   *  cultureFitMode is 'Online' and HR filled it in; omitted otherwise. */
  cultureFitCallAt?: string;
  createdAt: string;
}

/** One library-sourced assessment question attached to an invite. */
export interface AssessmentQuestion {
  text: string;
  options: string[];
  /** Index of the correct option (used to auto-score the submission). */
  answer: number;
}

/** One culture-fit question — multiple-choice, free text, or a 1–5 rating.
 *  Unlike AssessmentQuestion there is no answer key: HR reads the response,
 *  nothing is auto-scored. */
export interface CultureFitQuestion {
  id: string;
  type: 'choice' | 'text' | 'rating';
  text: string;
  /** Only for type 'choice'. */
  options?: string[];
}

/** A topic HR creates freely inside the culture-fit bank (e.g. "Accountability",
 *  "Candour", "Resilience"), holding any number of questions. */
export interface CultureFitSection {
  id: string;
  name: string;
  /** Optional blurb shown under the section name — to HR while editing, and
   *  to the candidate on the public questionnaire. */
  description?: string;
  questions: CultureFitQuestion[];
}

/** A dashboard login account. Stored server-side; `id` is the email. */
export interface AuthUser {
  id: string; // email (primary key)
  email: string;
  password?: string; // server-only; never returned to the browser
  role: 'admin' | 'hr';
  name: string;
}

/** A job opening that HR posts and shares via a public link. */
export interface Job {
  id: string;
  title: string;
  department: string;
  location: string;
  employmentType: EmploymentType;
  minExperienceYears: number;
  salaryMin: string; // e.g. "12 LPA"
  salaryMax: string;
  description: string; // detailed role description
  keyResponsibilities?: string; // day-to-day responsibilities, one per line
  requirements: string; // skills / must-haves, one per line
  status: JobStatus;
  postedBy: string;
  postedDate: string;
  /** Yes/No screening questions candidates answer when applying. */
  screeningQuestions?: ScreeningQuestion[];
  /** Extra, free-form application questions — off by default, separate from
   *  screeningQuestions. Any format (text/dropdown/radio/checkbox/true-false),
   *  as many as HR likes; purely informational and never affects Fit rating. */
  extraQuestionsEnabled?: boolean;
  extraQuestions?: ExtraQuestion[];
  /** Skill/tech terms an applicant's resume is checked against on apply (see
   *  Candidate.keywordMatches). HR-entered, optionally seeded by scanning
   *  description/requirements via lib/keyword-extraction.ts. */
  keywords?: string[];
}

export type EmploymentType = 'Full-time' | 'Part-time' | 'Contract' | 'Internship' | 'Temporary';

export type JobStatus = 'Open' | 'Closed' | 'Draft' | 'On Hold';

export type CandidateStatus =
  | 'New Application'
  | 'Under Review'
  | 'Shortlisted'
  | 'Rejected'
  | 'On Hold'
  | 'Moved to HR Call'
  | 'Offer Shortlisted'
  | 'Selected'
  | 'Duplicate Profile'
  | 'Blacklisted';

export interface HRCallRecord {
  completed: boolean;
  candidateAvailability: string;
  communicationRating: number; // 1-5
  professionalBackgroundSummary: string;
  reasonForJobChange: string;
  currentCtc: string;
  expectedCtc: string;
  noticePeriodDays: number;
  roleUnderstanding: string;
  interestLevel: number; // 1-5
  culturalFitRemarks: string;
  hrRecommendation: string;
  nextStep:
    | 'Proceed to Interview'
    | 'Reject'
    | 'Keep on Hold'
    | 'Request More Information'
    | 'Schedule Follow-Up Call';
  completedDate?: string;
}

export interface Interview {
  id: string;
  candidateId: string;
  candidateName: string;
  appliedRole: string;
  department: string;
  interviewRound: string; // e.g., 'Technical Round 1', 'Systems Design', 'Director Fit'
  interviewerName: string;
  dateTime: string;
  meetingMode: 'Google Meet' | 'Zoom' | 'In-Person';
  meetingLink: string;
  durationMinutes: number;
  status: InterviewStatus;
  interviewerRemarks?: string;
  hrRemarks?: string;

  // --- Interview-scheduling enhancement (Schedule Interview modal) ---
  interviewType?: 'Online' | 'Offline';
  location?: string; // office address (Offline) or meeting link (Online)
  candidateEmail?: string;
  candidatePhone?: string;
  interviewerEmail?: string;
  additionalNotes?: string;
  googleEventId?: string;
  emailStatus?: 'Sent' | 'Delivered' | 'Failed' | 'Not Sent';
  createdAt?: string;

  // Grading details
  grading?: InterviewGrading;

  /** Per-question answers the interviewer recorded via the public question sheet. */
  questionResponses?: InterviewQuestionResponse[];
}

/** One interview question + the answer the interviewer recorded for the candidate. */
export interface InterviewQuestionResponse {
  text: string;
  options: string[];
  /** The option the candidate answered (if a choice). */
  selected?: string;
  /** Optional free-text note from the interviewer. */
  note?: string;
}

export type InterviewStatus =
  | 'Scheduled'
  | 'Rescheduled'
  | 'Completed'
  | 'Candidate No-Show'
  | 'Interviewer No-Show'
  | 'Cancelled'
  | 'Pending Feedback';

export interface InterviewGrading {
  grades: {
    subjectKnowledge: number; // 1-5
    clarityOfCommunication: number;
    confidence: number;
    practicalExperience: number;
    problemSolvingAbility: number;
    attitude: number;
    teamFit: number;
    learningAbility: number;
    overallSuitability: number;
  };
  interviewerComments: string;
  /** Optional free-text summary HR adds manually in the feedback modal. */
  summary?: string;
  recommendation: 'Strong Hire' | 'Hire' | 'Hold' | 'Reject' | 'Re-Interview Required';
  gradedAt: string;
}

export interface IQTest {
  id: string;
  candidateId: string;
  candidateName: string;
  appliedRole: string;
  testDate: string;
  totalQuestions: number;
  questionsAttempted: number;
  correctAnswers: number;
  incorrectAnswers: number;
  /**
   * Marks, not a percentage, whatever the name says: 4 per correct answer, so
   * 0-200 over a 50-question bank, passing at 100. Render it with
   * `iqScoreLabel` rather than appending a `%`.
   */
  scorePercentage: number;
  timeTakenMinutes: number;
  qualificationStatus: 'Passed' | 'Failed' | 'Borderline' | 'Retest Required';
  remarks?: string;
}

/* ----------------------------------------------------------------------- */
/*  Onboarding document collection (public 24h upload portal)              */
/* ----------------------------------------------------------------------- */

export type RequiredDocType =
  | 'Aadhaar card'
  | 'PAN card'
  | 'Address proof'
  | 'Education certificates'
  | 'Experience letter'
  | 'Cancelled cheque'
  | 'Passport photo'
  | 'Offer/appraisal letter'
  | 'Salary slips'
  | 'Resignation letter'
  | 'Current offer letter'
  /** Intern track: the completion or offer letter from a previous internship. */
  | 'Previous internship letter'
  | 'Bank details'
  | 'Reference contacts'
  /** Employee-directory "Request docs" only (distinct from the 72h
   *  kind:'signed-offer'/'signed-appointment' single-link flow). */
  | 'Offer letter'
  | 'Appointment letter';

/**
 * A past-employer referee the candidate supplies through the portal. Only
 * collected when HR requests 'Reference contacts'.
 *
 * The fields beyond organization/email are what OnGrid's professional reference
 * check (PRC) requires: it contacts this person directly, so it needs to know
 * who they are and what they were to the candidate, not just where they worked.
 */
export interface ReferenceContact {
  organization: string;
  email: string;
  phone: string;
  /** The referee's own name - PRC addresses them by it. */
  name?: string;
  /** Their job title at that organization. */
  designation?: string;
  /** Were they the candidate's reporting manager, or a colleague? */
  referenceType?: ReferenceType;
}

/**
 * How the referee knew the candidate.
 *
 * OnGrid's own enum has only two members, Professional and Academic. These are
 * the more useful question to ask a candidate and the backend folds them onto
 * the two, keeping "was this your reporting manager?" separate because OnGrid
 * does too.
 */
export type ReferenceType =
  | 'Reporting manager'
  | 'Colleague'
  | 'HR'
  | 'Academic referee'
  | 'Other';

/**
 * OnGrid's education levels, spelled exactly as their API expects.
 *
 * `POT_GRADUATE_DIPLOMA` is misspelled at their end. It is sent as-is because
 * the correct spelling is rejected - do not "fix" it.
 */
export const EDUCATION_LEVELS = [
  { value: 'TENTH_STD', label: 'Class 10' },
  { value: 'TWELFTH_STD', label: 'Class 12' },
  { value: 'DIPLOMA', label: 'Diploma' },
  { value: 'GRADUATE', label: "Bachelor's degree" },
  { value: 'POT_GRADUATE_DIPLOMA', label: 'Post-graduate diploma' },
  { value: 'MASTERS', label: "Master's degree" },
  { value: 'PROFESSIONAL_COURSE', label: 'Professional course' },
  { value: 'PHD', label: 'PhD' },
  { value: 'POST_DOC', label: 'Post-doctoral' },
  { value: 'OTHER', label: 'Other' },
] as const;

export type EducationLevel = (typeof EDUCATION_LEVELS)[number]['value'];

/**
 * The qualification the candidate claims, which education verification (EDUV)
 * confirms with the institute.
 *
 * The certificate they upload is evidence, not the source: OnGrid does not read
 * it, so these values are what actually gets verified. One qualification is
 * collected - the one being verified - rather than their whole history, because
 * each one is a separately billed check.
 */
export interface EducationRecord {
  level?: EducationLevel;
  institute?: string;
  degree?: string;
  /** Their name as printed on the certificate, which may differ from ours. */
  nameAsPerDocument?: string;
  registrationNumber?: string;
  /** yyyy-MM-dd, straight from the date input. */
  issueDate?: string;
  boardUniversity?: string;
  yearOfPassing?: string;
  fieldOfStudy?: string;
  grade?: string;
}

/**
 * A past employment the candidate claims, which employment verification (EMPV)
 * confirms with that employer.
 *
 * Distinct from the UAN-based EHC check, which reads EPFO records instead of
 * contacting anyone: EMPV needs a person to reach, which is what the manager
 * and HR fields are for.
 */
export interface EmploymentRecord {
  employerName?: string;
  /** Their name on the employer's records, which may differ from ours. */
  nameAsPerEmployerRecords?: string;
  employeeId?: string;
  designation?: string;
  city?: string;
  /** yyyy-MM-dd. */
  joiningDate?: string;
  /** yyyy-MM-dd. */
  lastWorkingDate?: string;
  managerName?: string;
  managerEmail?: string;
  managerPhone?: string;
  hrName?: string;
  hrEmail?: string;
  hrPhone?: string;
}

/**
 * Where the candidate permanently lives, which permanent address verification
 * (PAV) confirms by sending someone there.
 *
 * Separate from the current address captured at onboarding - OnGrid keeps the
 * two as different records, and PAV visits this one.
 */
export interface PermanentAddress {
  line1?: string;
  line2?: string;
  locality?: string;
  landmark?: string;
  city?: string;
  district?: string;
  state?: string;
  pincode?: string;
}

export interface BankDetails {
  accountHolderName?: string;
  bankName?: string;
  accountNumber: string;
  ifscCode: string;
  /** HR review of the submitted bank details (like a document). */
  status?: 'Verified' | 'Rejected';
  reviewReason?: string;
  reviewedAt?: string;
}

export type DocSubmissionStatus = 'Submitted' | 'Verified' | 'Rejected';

/** How much to trust what OCR read off the uploaded image. */
export type DocExtractionQuality = 'clear' | 'needs_review' | 'unreadable';

/**
 * Values read off the document by the backend's OCR (app/services/ocr.py).
 * Always a starting point for HR, never a decision — the Aadhaar number here is
 * already masked server-side, so the full value lives only on the image itself.
 */
export interface DocExtraction {
  engine: string;
  extractedAt: string;
  quality: DocExtractionQuality;
  meanConfidence: number;
  fields: Record<string, string>;
  warnings: string[];
  /**
   * Field keys a machine check confirmed - an Aadhaar number that satisfies its
   * checksum, a well-formed PAN, a plausible pincode or year. These are shown
   * read-only: the point of the check is that the value came off the document
   * rather than off a keyboard. Everything else is OCR's best guess and is
   * editable by the candidate and by HR.
   */
  validatedFields?: string[];
  /** True once HR has corrected the extracted values. */
  editedByHr?: boolean;
  /** True once the candidate corrected a field OCR could not confirm. */
  editedByCandidate?: boolean;
  /**
   * When the candidate confirmed these values against their own document, in
   * the upload portal. Confirming is NOT verifying - HR still reviews every
   * document; this only records that a second pair of eyes saw them first.
   */
  candidateConfirmedAt?: string;
}

export interface DocSubmission {
  docType: string; // RequiredDocType (kept loose so custom items don't break)
  documentId: string; // id in the documents table — used for presigned download
  fileName: string;
  size?: number;
  uploadedAt: string;
  status: DocSubmissionStatus;
  /** HR's note when rejecting (or any review remark). */
  reviewReason?: string;
  reviewedAt?: string;
  /** Populated on demand when HR opens the document for review. */
  extraction?: DocExtraction;
}

/**
 * A secure, time-boxed link sent to a hired candidate to collect joining
 * documents + bank details. The `id` doubles as the unguessable token in the
 * public URL (/onboarding-docs/[id]) and expires 24h after creation.
 */
export interface DocRequest {
  id: string;
  /** The person the docs are requested from — a candidate id, or (when
   *  entityType is 'employee') an employee id. Field name kept for backward
   *  compatibility with existing candidate requests. */
  candidateId: string;
  candidateName: string;
  email: string;
  role?: string;
  /** Who candidateId/candidateName actually refer to. Undefined = 'candidate'
   *  (every request created before this field existed). Drives where uploaded
   *  documents are filed (entityType on the documents table row) and which
   *  copy the public portal shows (e.g. employee requests skip the BGV
   *  consent section — they're already hired and verified). */
  entityType?: 'candidate' | 'employee';
  /** 'signed-offer' / 'signed-appointment' / 'signed-internship' = a 72h link
   *  for the candidate's signed letter (kept separate from the joining-documents
   *  request). 'signed-internship' is the intern track's only letter.
   *  undefined = joining docs. */
  kind?: 'signed-offer' | 'signed-appointment' | 'signed-internship';
  /** What HR asked for — drives which cards the portal shows. May include the
   *  non-file items 'Bank details' and 'Reference contacts'. */
  requiredDocs: string[];
  submissions: DocSubmission[];
  bankDetails?: BankDetails;
  /** Past-employer references, when 'Reference contacts' was requested. */
  references?: ReferenceContact[];
  /**
   * The candidate's EPFO Universal Account Number. OnGrid's employment history
   * check (EHC) verifies against EPFO records rather than by contacting
   * employers, so this number is the whole input - without it the check cannot
   * run at all. Optional: not everyone has one, and it must not block the rest
   * of onboarding.
   */
  uan?: string;
  /**
   * The candidate has never been employed before.
   *
   * A first-time employee has no UAN and no previous employer: EPFO issues the
   * number on first employment, so both the EPFO and past-employer sections are
   * not merely empty for them but impossible, and the checks that read them
   * (EHC, EMPV) have nothing to verify.
   *
   * Declared by the candidate rather than derived from `totalExperienceYears`,
   * which is HR's estimate and is often left at zero.
   */
  isFresher?: boolean;
  /** Claims the candidate makes that background verification then confirms with
   *  a third party. All optional - each only gates its own check. */
  education?: EducationRecord;
  employment?: EmploymentRecord;
  permanentAddress?: PermanentAddress;
  /** Candidate's consent to share their data/documents with OnGrid for BGV.
   *  Required before the candidate can be onboarded to OnGrid. */
  consent?: { agreed: boolean; text: string; at: string };
  status: 'Pending' | 'Submitted' | 'Verified';
  createdAt: string;
  expiresAt: string;
  updatedAt?: string;
}

/** Public, token-gated joining-date confirmation + welcome preferences sent to
 *  a hired candidate (see lib/joining-confirmation.ts). HR owns everything
 *  except the candidate-response fields below — the candidate's answers are
 *  informational for HR to act on, not an automatic change to the official
 *  joining date on the onboarding checklist. */
export interface JoiningConfirmation {
  id: string;
  candidateId: string;
  candidateName: string;
  email: string;
  /** The date HR is asking the candidate to confirm (YYYY-MM-DD). */
  proposedDate: string;
  createdAt: string;
  expiresAt: string;
  updatedAt?: string;
  /** Set once the candidate submits the form. */
  respondedAt?: string;
  canJoin?: boolean;
  /** Set when canJoin === false — the date the candidate suggested instead. */
  suggestedDate?: string;
  meal?: {
    dish: 'Pizza' | 'Pasta';
    preference: 'Vegetarian' | 'Non-Vegetarian';
    notes?: string;
  };
  plantChoice?: 'Bamboo' | 'Jade' | 'Money' | 'Red China';
  /** Candidate's own words, shared with the team in their welcome note. */
  introduction?: string;
  /** Welcome photo, uploaded via POST /api/joining-confirmations/{token}/photo.
   *  Written by that endpoint, never through the candidate PATCH allowlist. */
  photoDocumentId?: string;
  photoFileName?: string;
}

export interface Assignment {
  id: string;
  assignmentTitle: string;
  role: string;
  department: string;
  difficultyLevel: 'Easy' | 'Medium' | 'Hard';
  instructions: string;
  submissionDeadline: string;
  fileUploadRequirement: boolean;
  evaluationCriteria: string;
  maximumMarks: number;
  passingMarks: number;

  // Evaluation instances (Candidate submissions)
  submissions: AssignmentSubmission[];
}

export interface AssignmentSubmission {
  id: string;
  candidateId: string;
  candidateName: string;
  submittedAt: string;
  fileName?: string;
  fileSize?: string;
  status: AssignmentSubmissionStatus;
  grading?: {
    accuracy: number; // 1-10
    understandingOfProblem: number;
    creativity: number;
    practicalApproach: number;
    technicalQuality: number;
    communication: number;
    timeliness: number;
    overallScore: number; // calculated
    evaluatorComments: string;
  };
}

export type AssignmentSubmissionStatus =
  | 'Assigned'
  | 'Opened'
  | 'Submitted'
  | 'Auto-Graded'
  | 'Pending Manual Review'
  | 'Passed'
  | 'Failed'
  | 'Rework Requested'
  | 'Expired';

export interface BGVRequirement {
  id: string;
  candidateId: string;
  candidateName: string;
  appliedRole: string;
  /** Verification checks HR selected when starting the BGV, stored as the
   *  service shortforms from the rate card (e.g. ["IDV", "CCRV + EREF"]).
   *  See lib/bgv-services.ts. */
  services?: string[];
  documents: {
    type: BGVDocumentType;
    status: BGVDocumentStatus;
    uploadedAt?: string;
    fileUrl?: string;
    remarks?: string;
  }[];
  overallStatus: BGVOverallStatus;
  verificationTimeline: {
    date: string;
    action: string;
    performedBy: string;
  }[];
  /** OnGrid onboarding (BGV phase 1). Set once the candidate is pushed to
   *  OnGrid; verifications themselves are triggered by HR in OnGrid's portal. */
  ongridIndividualId?: string;
  ongridOnboardedAt?: string;
  ongridResponse?: {
    id?: string;
    name?: string;
    city?: string;
    phone?: string;
    gender?: string;
    currentAddress?: string;
  };
  ongridDocuments?: { docType: string; route?: string; status: string }[];
  /** Document id of the OnGrid PDF report HR uploaded as evidence when marking
   *  BGV verified (see documents.id) — set by the "Mark BGV verified" modal. */
  reportDocId?: string;
  /**
   * Values read off the candidate's documents, keyed by document type, with
   * identity numbers masked. This is what the UI shows.
   *
   * The unmasked numbers live alongside as `identityValues` (session-guarded,
   * never on the public doc-request record) because OnGrid needs them complete
   * to run a check. Deliberately not typed here: nothing in the UI should read
   * them, and leaving them untyped keeps that honest.
   */
  extractedFields?: Record<string, Record<string, string>>;
  /** When HR requested the checks from OnGrid (as opposed to just onboarding). */
  ongridVerificationsSentAt?: string;
  /**
   * Per-check outcome from the last "Execute BGV" send — one row per code HR
   * selected that time, including the ones that did NOT start. `reason` is
   * OnGrid's own message or ours (e.g. "No UAN on file"), passed through
   * verbatim. A code only shows in `ongridStatus.checks` (live, from OnGrid)
   * once it actually starts — this is the only place a failed-to-start code's
   * reason is recorded at all.
   */
  ongridChecks?: {
    code: string;
    ok: boolean;
    requestId?: string | null;
    documentId?: string | null;
    reason?: string | null;
  }[];
}

export type BGVDocumentType =
  | 'Aadhaar card'
  | 'PAN card'
  | 'Address proof'
  | 'Education certificates'
  | 'Previous employment proof'
  | 'Salary slips'
  | 'Bank details'
  | 'Cancelled cheque'
  | 'Passport-size photograph'
  | 'Experience letters'
  | 'Relieving letter'
  | 'Signed offer letter'
  | 'NDA'
  | 'Employment agreement'
  | 'Emergency contact details';

export type BGVDocumentStatus =
  | 'Pending'
  | 'Partially Submitted'
  | 'Submitted'
  | 'Under Verification'
  | 'Verified'
  | 'Rejected'
  | 'Resubmission Required';

export type BGVOverallStatus = BGVDocumentStatus;

/** The legal entity a letter is issued under — drives the letterhead, the
 *  brand names in the wording, and the signature block. Chosen once when the
 *  letter is created and fixed thereafter. */
export type LetterCompany = 'optiminastic' | 'alt_opti';

/** HR's freely-edited footer content (Optiminastic letters only — ALT OPTI has
 *  no footer). Every field falls back to the default Optiminastic footer
 *  (lib/letter-company.ts) when blank/absent, field by field — so e.g. setting
 *  only `phone` leaves the rest on the default rather than blanking them. */
export interface LetterFooterContent {
  companyName?: string;
  addressLine1?: string;
  addressLine2?: string;
  email?: string;
  website?: string;
  phone?: string;
  socialHandle?: string;
}

/** HR-built offer letter values (rendered into the selected entity's letterhead format). */
export interface OfferLetterData {
  /** Defaults to 'optiminastic' when absent (letters created before this field existed). */
  company?: LetterCompany;
  /** Empty/absent = use the default Optiminastic footer. See LetterFooterContent. */
  customFooter?: LetterFooterContent;
  candidateName: string;
  salutation: string;
  role: string;
  location: string;
  ctcAnnual: number;
  joiningDate: string;
  probationPeriod: string;
  medicalInsurance: number;
  /** Whether the CTC breakdown includes a PF line at all. On for new letters
   *  (as in Avora); when off, PF is stripped from both the employer add-on and
   *  the LESS deduction, and Special Allowance absorbs the difference. Letters
   *  saved before keep whatever they had. */
  pfEnabled?: boolean;
  basic: number;
  hra: number;
  specialAllowance: number;
  pfEmployer: number;
  pfEmployee: number;
  professionalTax: number;
  signatoryName: string;
  signatoryTitle: string;
  hrEmail: string;
  /** HR's freely-edited letter wording (everything except the CTC table —
   *  see `renderOfferLetterBody`/`CTC_TABLE_MARKER` in lib/offer-letter.ts).
   *  Empty/absent = use the auto-generated wording from the fields above. */
  customBody?: string;
  createdAt: string;
  updatedAt?: string;
}

/** HR-built appointment letter values (rendered into the selected entity's letterhead format). */
export interface AppointmentLetterData {
  /** Defaults to 'optiminastic' when absent (letters created before this field existed). */
  company?: LetterCompany;
  /** Empty/absent = use the default Optiminastic footer. See LetterFooterContent. */
  customFooter?: LetterFooterContent;
  candidateName: string;
  address: string;
  role: string;
  location: string;
  ctcAnnual: number;
  joiningDate: string;
  /** HR's freely-edited letter wording (everything except the final
   *  signature/acknowledgment block, which stays fixed — see
   *  `renderAppointmentLetterBody` in lib/appointment-letter.ts). Empty/absent
   *  = use the auto-generated wording from the fields above. */
  customBody?: string;
  createdAt: string;
  updatedAt?: string;
}

/** The company salary account (Kotak) HR opens for a joiner. */
export interface SalaryAccountDetails {
  holderName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
}

/** Which onboarding path this person follows. See lib/onboarding-track.ts for
 *  the step tables; interns get one letter, no appointment letter, a plain
 *  joining-date email and a mailbox but no company laptop. */
export type OnboardingTrack = 'employee' | 'intern';

export interface OnboardingChecklist {
  candidateId: string;
  candidateName: string;
  /** Candidate's email captured at onboarding-creation so the workspace can always
   *  email them (offer/doc links) even if the candidate record is unavailable later. */
  candidateEmail?: string;
  onboardingStatus: OnboardingStatus;
  progressPercentage: number;
  tasks: {
    id: string;
    title: string;
    isChecked: boolean;
    category: 'Documentation' | 'IT Setup' | 'Admin & Assets' | 'HR & Induction' | 'Manager & Team';
  }[];

  /** HR chose to proceed past Joining Documents without every required doc
   *  being verified (e.g. one is stuck/optional) — an explicit manual override,
   *  not an auto-complete. */
  joiningDocsSkippedAt?: string;

  /** HR chose to proceed past Background verification before it came back
   *  Verified from OnGrid (which can take ~20 days) — an explicit manual
   *  override, not an auto-complete. BGV itself is still tracked separately
   *  (pill, report upload, undo) and can still be marked Verified later. */
  bgvSkippedAt?: string;

  /** Stage labels HR has explicitly chosen to skip without completing — a
   *  blanket escape hatch so any step can be bypassed, alongside the two
   *  dedicated overrides above (Joining Documents / Background verification,
   *  which predate this and keep their own fields). Reversible — see
   *  "Reopen step" in OnboardingStepper.tsx. */
  skippedSteps?: string[];

  /** When HR marked the company salary account as opened (null/undefined =
   *  not yet). Shown beside the stepper, not as a step: it does not gate
   *  joining. Exported to Avora, which uses it to pick the payroll account. */
  salaryAccountCreatedAt?: string | null;
  /** The company salary account's details, entered on the same card. Avora
   *  copies them into the person's salary account (Circle's copy wins once
   *  set; a blank field never clears Avora's). */
  salaryAccount?: SalaryAccountDetails | null;

  // Post-verification email sequence (ISO timestamps; undefined = not yet done).
  /** Job-offer email (offer details) sent to the candidate. */
  jobOfferSentAt?: string;
  /** Offer letter emailed to the candidate. */
  offerLetterSentAt?: string;
  /** HR marked the signed offer as received back. */
  offerSignedReceivedAt?: string;
  /** Invite-to-office email sent. (Legacy — replaced by joining-date confirmation.) */
  officeInviteSentAt?: string;
  /** The confirmed first-day joining date (YYYY-MM-DD). */
  joiningDate?: string;
  /** HR confirmed the joining date + emailed the candidate. */
  joiningDateConfirmedAt?: string;
  /** Candidate arrived in office on their first day (also fired the handoff webhook). */
  firstDayArrivedAt?: string;
  /** Which path this onboarding follows. Defaulted from the posting's
   *  employmentType at creation and then persisted, because the posting can be
   *  edited or closed long after onboarding starts. Absent on every record
   *  created before intern onboarding existed, which reads as 'employee'. */
  track?: OnboardingTrack;
  /** Internship letter email sent (intern track; replaces the offer letter). */
  internshipLetterSentAt?: string;
  /** HR confirmed the intern's signed internship letter as received/valid. */
  internshipSignedReceivedAt?: string;
  /** Letter of appointment email sent. */
  appointmentLetterSentAt?: string;
  /** HR confirmed the candidate's signed appointment letter as received/valid. */
  appointmentSignedReceivedAt?: string;
  /** HR-built offer letter (values + fixed Optiminastic format). */
  offerLetter?: OfferLetterData;
  /** HR-built appointment letter (values + fixed Optiminastic format). */
  appointmentLetter?: AppointmentLetterData;
  /** Set once this candidate is converted into an employee. The onboarding
   *  record is kept (not deleted) so its full history stays visible — this
   *  timestamp + the linked employee id are what tag it "Employee" instead
   *  of "Pending" in the onboarding list. */
  convertedToEmployeeAt?: string;
  /** The employee record this onboarding was converted into, e.g. "EMP-1362". */
  employeeId?: string;

  // Allocation of mail, system & desk — three ordered sub-steps, each driven
  // by its own *SavedAt/*AssignedAt timestamp (same convention as above).
  /** New hire's company email address. */
  allocationEmail?: string;
  allocationEmailSavedAt?: string;
  systemName?: string;
  systemPassword?: string;
  systemNumber?: string;
  deskNumber?: string;
  systemDeskSavedAt?: string;
  /** Employee assigned as onboarding buddy. */
  buddyEmployeeId?: string;
  buddyEmployeeName?: string;
  /** Set once the buddy-assignment email has been sent. */
  buddyAssignedAt?: string;
}

export type OnboardingStatus =
  | 'Offer Accepted'
  | 'Documentation Pending'
  | 'Documentation Completed'
  | 'BGV Pending'
  | 'BGV Completed'
  | 'Ready to Join'
  | 'Joined'
  | 'Onboarding Completed';

/** Monthly salary-structure components (₹). Every field is editable; the
 *  "Balance" action sets Special Allowance so the CTC reconciles to `annualCtc`. */
export interface CtcBreakdown {
  basic: number;
  hra: number;
  specialAllowance: number;
  /** Employer PF contribution — part of CTC, added on top of gross salary. */
  employerPf: number;
  /** Employee PF deduction (take-home reducer). */
  employeePf: number;
  professionalTax: number;
}

export interface Employee {
  /** Employee code e.g. 'EMP-1024'. Allocated server-side from a sequence. */
  id: string;
  /** Stable id in the shared identity registry, once that exists. Apps key
   *  cross-system joins on this rather than on email, which changes. */
  identityId?: string;
  fullName: string;
  /** Company mailbox, entered by HR at onboarding step 6. Treated as the work
   *  address everywhere downstream (offboarding handover, granted credentials). */
  email: string;
  /** The address they applied with. Kept so pre-joining correspondence stays
   *  findable after `email` becomes the company one. */
  personalEmail?: string;
  phone: string;
  department: string;
  role: string;
  reportingManager: string;
  /** The manager's employee code, set by the manager picker. Older records
   *  only have the typed `reportingManager` name. */
  reportingManagerId?: string;
  joiningDate: string;
  workLocation: string;
  status: 'Active' | 'On Leave' | 'Suspended' | 'Offboarded' | 'Deactivated';
  /** Profile photo — a documents-API preview URL for the uploaded/cropped image. */
  avatarUrl?: string;
  /** Drives probation/notice rules (interns & contractors serve a shorter notice). */
  employmentType?: 'Full-time' | 'Part-time' | 'Intern' | 'Contract';
  personalDetails: {
    address: string;
    emergencyContact: string;
    bankAccount: string;
    dateOfBirth?: string;
    gender?: string;
    panNumber?: string;
    aadhaarNumber?: string;
    bankName?: string;
    accountNumber?: string;
    ifsc?: string;
  };

  // Link back to the source candidate so the employee file can surface their
  // BGV, joining documents and offer history (set when promoted from onboarding).
  candidateId?: string;
  /** Agreed annual compensation, carried over from the accepted offer (e.g. "12 LPA"). */
  annualCtc?: string;
  /** Editable salary structure shown on the profile. Monthly figures in ₹;
   *  Special Allowance is derived so the CTC total always matches `annualCtc`. */
  ctcBreakdown?: CtcBreakdown;
  /** Snapshot of the onboarding email milestones (the onboarding record is removed on conversion). */
  joining?: {
    offerLetterSentAt?: string;
    offerSignedReceivedAt?: string;
    officeInviteSentAt?: string;
    appointmentLetterSentAt?: string;
    docRequestToken?: string;
  };

  // Performance: how well the employee communicates (1-5), rated by HR/managers.
  communicationRating?: number;
  communicationNotes?: string;

  // Modules associated
  credentials?: CredentialRecord[];
  assets?: AssetRecord[];
  appraisalHistory?: AppraisalRecord[];
  offboarding?: OffboardingWorkflow;
}

export interface CredentialRecord {
  id: string;
  systemName: string; // e.g. 'Slack', 'GitHub', 'AWS', 'HRIS Portal'
  assignedEmail: string;
  accessLevel: 'Admin' | 'Standard' | 'Restricted' | 'Read-Only';
  dateGranted: string;
  grantedBy: string;
  status: 'Pending Creation' | 'Active' | 'Restricted' | 'Suspended' | 'Revoked';
}

export interface AssetRecord {
  id: string; // e.g. 'AST-405'
  serialNumber: string;
  assetName: string; // e.g. 'Apple MacBook Pro 16"'
  assetType:
    | 'Laptop'
    | 'Desktop'
    | 'Monitor'
    | 'Keyboard'
    | 'Mouse'
    | 'Headphones'
    | 'Mobile phone'
    | 'SIM card'
    | 'Office chair'
    | 'ID card'
    | 'Access card'
    | 'Storage device'
    | 'Other company equipment';
  purchaseDate: string;
  conditionAtAssignment: string;
  conditionAtReturn?: string;
  assignedToEmployeeId?: string;
  assignedToEmployeeName?: string;
  assignmentDate?: string;
  assignedBy?: string;
  returnDate?: string;
  repairStatus: 'None' | 'Pending Repair' | 'In Progress' | 'Repaired';
  replacementStatus: 'None' | 'Requested' | 'Approved' | 'Replaced';
  status: 'Available' | 'Assigned' | 'Under Repair' | 'Lost' | 'Damaged' | 'Returned' | 'Retired';
  remarks?: string;
}

export interface AppraisalRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  currentRole: string;
  currentSalary: string;
  reviewPeriod: string; // e.g., 'H1 2026', 'Annual 2025'
  reportingManager: string;
  performanceScore: number; // 1-5 scale or 1-100%
  targetAchievement: string; // text description
  attendanceSummary: string;
  productivitySummary: string;
  managerFeedback: string;
  hrFeedback: string;
  strengths: string;
  improvementAreas: string;
  recommendedSalaryRevision: string;
  recommendedPromotion: string;
  finalDecision: string;
  effectiveDate: string;
  status: AppraisalStatus;
}

export type AppraisalStatus =
  | 'Not Started'
  | 'Self Review Pending'
  | 'Manager Review Pending'
  | 'HR Review Pending'
  | 'Leadership Approval Pending'
  | 'Approved'
  | 'Rejected'
  | 'Completed';

export interface OffboardingWorkflow {
  employeeId: string;
  employeeName: string;
  triggerReason:
    | 'Resignation'
    | 'Termination'
    | 'Contract completion'
    | 'Absconding'
    | 'Role redundancy'
    | 'Mutual separation';
  status: OffboardingStatus;
  initiatedDate: string;
  lastWorkingDay: string;
  checklist: {
    id: string;
    title: string;
    /** What the step actually involves, from the HR exit process sheet. */
    detail?: string;
    isChecked: boolean;
    category:
      | 'Notice Period'
      | 'Asset Return'
      | 'Access Revocation'
      | 'Finance Clearance'
      | 'Knowledge Transfer'
      | 'Settlement';
  }[];
  deliverables?: {
    id: string;
    title: string;
    isSubmitted: boolean;
    owner?: string;
  }[];
  ktRecord?: KnowledgeTransferRecord;
}

/** A public exit-handover link sent to a departing employee to collect their
 *  work credentials (encrypted server-side) and handover files. Keyed by
 *  employeeId; the public link uses the random `token`. */
export interface ExitHandover {
  employeeId: string;
  employeeName: string;
  lastWorkingDay?: string;
  token: string;
  status: 'Sent' | 'Credentials Submitted' | 'Completed';
  expiresAt: string;
  createdAt: string;
  updatedAt?: string;
  /** Server stores the password ENCRYPTED — never the plaintext. */
  credentials?: { workEmail: string; password: string; submittedAt: string };
  submissions?: { documentId: string; fileName: string; size: number; uploadedAt: string }[];
}

/**
 * A candidate HR has marked "arrived in office", which lists them in the public
 * candidate feed the external onboarding system fetches.
 */
export interface CandidateHandoff {
  candidateId: string;
  candidateName: string;
  /** Set on the first mark — the candidate's in-office arrival. */
  arrivedAt?: string;
  updatedAt?: string;
}

export type OffboardingStatus =
  | 'Exit Initiated'
  | 'Notice Period Active'
  | 'Clearance Pending'
  | 'Asset Return Pending'
  | 'Access Revocation Pending'
  | 'Knowledge Transfer Pending'
  | 'Final Settlement Pending'
  | 'Completed';

export interface KnowledgeTransferRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  currentProjects: string;
  pendingTasks: string;
  importantFilesUrl: string;
  clientDetails: string;
  vendorDetails: string;
  processNotes: string;
  loginAccessHandoverStatus: string;
  importantContacts: string;
  reportingManagerConfirmation: boolean;
  replacementEmployeeName: string;
  ktSessionDate: string;
  ktCompletionStatus: KnowledgeTransferStatus;
}

export type KnowledgeTransferStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Submitted'
  | 'Reviewed'
  | 'Rework Required'
  | 'Completed';

export interface EmailTemplate {
  id: string;
  subject: string;
  title: string;
  bodyTemplate: string; // markdown or plaintext blocks
  variables: string[]; // e.g. ['{{CANDIDATE_NAME}}', '{{ROLE}}', '{{DATE}}']
}

export interface SentEmailLog {
  id: string;
  recipientName: string;
  recipientEmail: string;
  templateTitle: string;
  subject: string;
  dateSent: string;
  status: 'Sent' | 'Delivered' | 'Opened' | 'Bounced' | 'Failed';
  relatedEntity: string; // e.g., Candidate or Employee
}
