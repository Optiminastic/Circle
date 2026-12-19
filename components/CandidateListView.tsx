'use client';
import { Select } from './Select';
import { clampCtcInput } from '@/lib/ctc';
import { ActionMenu } from './ActionMenu';
import { EditCandidateModal } from './EditCandidateModal';
import { StartScreeningCallDialog } from './StartScreeningCallDialog';
import { useToast } from './Toaster';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useUrlState } from '@/lib/use-url-state';
import { formatCtc, parseCtcLpa } from '@/lib/utils';
import { usePagination } from '@/lib/use-pagination';
import { Pagination } from '@/components/ui/pagination';
import { useQueryClient } from '@tanstack/react-query';
import { Candidate } from '../types';
import { allocateCandidateCode } from '@/lib/api/resource-codes';
import { CandidateStatusHover } from '@/components/StatusHoverCard';
import { useUiStore } from '@/store/ui-store';
import { useOrgSettings } from '@/store/org-settings';
import { useJobs } from '@/features/jobs/hooks';
import { useCandidateMutations, useCandidatesSearch } from '@/features/candidates/hooks';
import { PageLoading } from '@/components/PageLoading';
import { QueryError } from '@/components/ui/query-error';
import { useEnsureOnboarding } from '@/features/onboarding/hooks';
import { useSchedules } from '@/features/schedule/hooks';
import { useInterviews } from '@/features/interviews/hooks';
import { useIqTests } from '@/features/assessments/hooks';
import { useTestInvites } from '@/features/test-invites/hooks';
import { candidateStageStatus, STAGE_STATUS_OPTIONS, stageStatusColor } from '@/lib/pipeline';
import { qk } from '@/lib/query/keys';
import { RefreshButton } from '@/components/RefreshButton';
import { EditableSelect } from '@/components/ui/editable-select';
import {
  Search,
  Filter,
  Plus,
  BadgeCheck,
  FileText,
  ChevronRight,
  Trash2,
  UserSearch,
  X,
  Check,
  Pencil,
  User,
  Briefcase,
  Building2,
  Clock4,
  Wallet,
  CalendarClock,
  Flag,
  Gauge,
  Radio,
  PhoneCall,
  RotateCcw,
  Tag,
} from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Table,
  THead,
  Th,
  TBody,
  Tr,
  Td,
  TagPill,
  SelectionBar,
  useTableSelection,
  type DotColor,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { FileDropzone, PickedFile } from '@/components/ui/file-dropzone';
import { importDriveDocument, uploadDocument } from '@/lib/api/documents';
import { effectiveFit, fitStyle } from '@/lib/screening';
import { referrerName, revertCandidateRejection } from '@/services/candidate.service';
import { FitRating } from '@/types';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';

const DEPT_COLOR: Record<string, DotColor> = {
  Engineering: 'blue',
  Product: 'purple',
  Design: 'pink',
  Sales: 'amber',
  'Human Resources': 'green',
  Marketing: 'pink',
};
const deptColor = (d: string): DotColor => DEPT_COLOR[d] ?? 'gray';


interface CandidateListViewProps {
  /** When given, the view renders exactly this array (client-side filtering,
   *  the original behavior) — used by NewCandidatesPanel's small, already-
   *  fetched top-N list, which needs no search/filter server round trip.
   *  When omitted, the view fetches its own data server-side (search,
   *  filters, sort, pagination all computed by the backend) — see
   *  useCandidatesSearch. */
  candidates?: Candidate[];
  /** Server mode only: scopes results to one job's applicants (the
   *  Applicants tab on a job posting). Ignored when `candidates` is given. */
  jobId?: string;
  onSelectCandidate: (id: string) => void;
  onAddCandidate: (cand: Candidate) => void;
  onUpdateCandidate?: (cand: Candidate) => void;
  onDeleteCandidate?: (id: string) => void;
  onShortlistCandidate?: (id: string, name: string) => void;
  onSetFit?: (id: string, rating: FitRating) => void;
  /** Show the "Candidate Evaluation & ATS Panel" header with the Add Candidate button. */
  showHeader?: boolean;
  /** Show the Evaluation Filters bar (search / department / status / source). */
  showFilters?: boolean;
}

export function CandidateListView({
  candidates,
  jobId,
  onSelectCandidate,
  onAddCandidate,
  onUpdateCandidate,
  onDeleteCandidate,
  onSetFit,
  showHeader = true,
  showFilters = true,
}: CandidateListViewProps) {
  // Server mode: no `candidates` prop given, so this view fetches its own
  // page from /api/candidates/search instead of filtering a prop array.
  const isServerMode = candidates === undefined;
  const candidateList = candidates ?? [];
  const toast = useToast();
  const qc = useQueryClient();
  const { openCandidate } = useUiStore();
  const org = useOrgSettings();
  const { data: jobs = [] } = useJobs();
  // "Hire" shortcut: mark Selected + spin up the onboarding checklist, so a
  // candidate can be pushed straight into the onboarding flow.
  const { move, update } = useCandidateMutations();
  const ensureOnboarding = useEnsureOnboarding();
  const hireCandidate = (cand: Candidate) => {
    move.mutate({ id: cand.id, status: 'Selected' });
    ensureOnboarding.mutate(cand, {
      onSuccess: () => toast.success(`${cand.fullName} moved to the onboarding checklist.`),
      onError: () => toast.error('Could not start onboarding — try again.'),
    });
  };

  // Bring a rejected candidate back into the active pipeline. The rule itself
  // lives in the candidate service, shared with the candidate detail page.
  const revertRejection = (cand: Candidate) => {
    update.mutate(revertCandidateRejection(cand));
    toast.success(
      `${cand.fullName} reverted — back in the active pipeline. No email sent; open their profile to notify them.`,
    );
  };

  // Filters + pagination live in the URL query string — they survive a page
  // refresh, are shareable/bookmarkable, and "open a candidate → back" always
  // restores exactly the state you left (no separate in-memory persistence
  // needed; the URL already is the persisted state). One combined object so a
  // filter change and its page-1 reset land in a single navigation, not two
  // racing ones — see lib/use-url-state.ts. Declared before pipelineCtx/
  // stageOf/useCandidatesSearch below, all of which read these values.
  const [f, setF] = useUrlState({
    search: '',
    dept: 'All',
    status: 'All',
    source: 'All',
    maxNotice: 9999,
    minExp: 0,
    rejected: 'all',
    ctc: 'all',
    ctcMin: '',
    ctcMax: '',
    keyword: 'all',
    page: 1,
    pageSize: 15,
  }, { enabled: showFilters });
  const search = f.search;
  const setSearchCommitted = (v: string) => setF({ search: v, page: 1 });
  // Typing in the search box used to feel laggy on large applicant lists:
  // every keystroke committed straight to the URL (router.replace), which
  // re-renders every useSearchParams() consumer — including this whole
  // hundreds-of-rows table — on every character. Decouple the input's
  // visible value (instant, local state) from the committed filter/URL
  // value (debounced ~250ms after typing stops), so typing itself always
  // feels snappy and the table only re-filters once per pause, not once
  // per keystroke. The same debounced `search` value is what's sent to the
  // server in server mode — no second debounce needed.
  const [searchInput, setSearchInput] = useState(search);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // Keep the visible input in sync when the committed value changes from
    // outside typing (browser back/forward, a "Clear filters" action, etc).
    setSearchInput(search);
  }, [search]);
  useEffect(
    () => () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    },
    [],
  );
  const setSearch = (v: string) => {
    setSearchInput(v);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => setSearchCommitted(v), 250);
  };
  const selectedDept = f.dept;
  const setSelectedDept = (v: string) => setF({ dept: v, page: 1 });
  const selectedStatus = f.status;
  const setSelectedStatus = (v: string) => setF({ status: v, page: 1 });
  const selectedSource = f.source;
  const setSelectedSource = (v: string) => setF({ source: v, page: 1 });
  const maxNoticePeriod = f.maxNotice;
  const setMaxNoticePeriod = (v: number) => setF({ maxNotice: v, page: 1 });
  const minExperience = f.minExp;
  const setMinExperience = (v: number) => setF({ minExp: v, page: 1 });
  // Rejected filter: 'all' (default) shows every candidate, rejected included;
  // 'rejected' narrows down to only the rejected ones (at IQ, assessment,
  // physical interview, or any other step).
  const rejectedFilter = f.rejected as 'all' | 'rejected';
  const setRejectedFilter = (v: 'all' | 'rejected') => setF({ rejected: v, page: 1 });
  // Expected CTC band — preset ranges (LPA), same UX as the Notice Period filter,
  // plus a "Custom range" band that filters against user-entered min/max LPA.
  const ctcBand = f.ctc as 'all' | 'lt5' | '5to10' | '10to20' | 'gte20' | 'custom';
  const setCtcBand = (v: typeof ctcBand) => setF({ ctc: v, page: 1 });
  const ctcMin = f.ctcMin;
  const setCtcMin = (v: string) => setF({ ctcMin: clampCtcInput(v), page: 1 });
  const ctcMax = f.ctcMax;
  const setCtcMax = (v: string) => setF({ ctcMax: clampCtcInput(v), page: 1 });
  // Keyword-match tier — mirrors the Keywords column's own pill thresholds
  // (>=0.7 high, >=0.4 medium, else low), plus a bucket for "—" rows (job has
  // no keywords configured, or this candidate applied before matches existed).
  const keywordBand = f.keyword as 'all' | 'high' | 'medium' | 'low' | 'none';
  const setKeywordBand = (v: typeof keywordBand) => setF({ keyword: v, page: 1 });

  // Server mode: the backend applies every filter above (plus the
  // stage-status/CTC-band/keyword-band ones a plain SQL WHERE can't express -
  // see circle-be/app/services/candidate_search.py) and returns exactly one
  // page, already sorted newest-first. Disabled entirely in client mode
  // (a `candidates` prop was given) so it never fires an unused request.
  const {
    data: serverPage,
    isLoading: serverLoading,
    isError: serverError,
    isFetching: serverFetching,
    refetch: refetchServer,
  } = useCandidatesSearch(
    {
      page: f.page,
      limit: f.pageSize,
      search: search || undefined,
      department: selectedDept,
      stageStatus: selectedStatus,
      source: selectedSource,
      rejected: rejectedFilter,
      maxNoticePeriod,
      minExperience,
      ctcBand,
      ctcMin: ctcMin || undefined,
      ctcMax: ctcMax || undefined,
      keywordBand,
      jobId,
    },
    { enabled: isServerMode },
  );
  const serverCandidates = serverPage?.data ?? [];

  // Cross-entity data needed to derive each candidate's current pipeline stage
  // in CLIENT mode (same signals the detail page uses). All are cached/
  // prefetched, so cheap; in server mode the search endpoint already
  // computed every row's stage, so this is only exercised for the
  // `candidates`-prop case (NewCandidatesPanel's small top-N list).
  const { data: schedules = [] } = useSchedules();
  const { data: interviews = [] } = useInterviews();
  const { data: iqTests = [] } = useIqTests();
  const { data: invites = [] } = useTestInvites();
  const pipelineCtx = useMemo(
    () => ({ schedules, interviews, iqTests, invites }),
    [schedules, interviews, iqTests, invites],
  );
  const stageOf = useMemo(() => {
    const map = new Map<string, ReturnType<typeof candidateStageStatus>>();
    for (const c of candidateList) map.set(c.id, candidateStageStatus(c, pipelineCtx));
    // Server mode: prefer the endpoint's own computed stage over a client
    // recomputation that would otherwise see candidateList = [].
    for (const c of serverCandidates) if (c.stageStatus) map.set(c.id, c.stageStatus);
    return (id: string) => map.get(id);
  }, [candidateList, pipelineCtx, serverCandidates]);

  // Applied-role options are sourced ONLY from live job postings (status
  // "Open") so a candidate can never be admitted against a role we aren't
  // actually hiring for. De-duplicated by title.
  const postedRoles = Array.from(
    new Set(jobs.filter(j => j.status === 'Open').map(j => j.title)),
  );

  // New Candidate Modal Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [resume, setResume] = useState<PickedFile | null>(null);
  const [allocatingId, setAllocatingId] = useState(false);
  // The manually-added candidate currently being edited (null = closed).
  const [editCand, setEditCand] = useState<Candidate | null>(null);
  // The candidate an AI interview is being started for (null = closed).
  const [callCand, setCallCand] = useState<Candidate | null>(null);
  const [newCand, setNewCand] = useState({
    fullName: '',
    email: '',
    phone: '',
    gender: '' as '' | 'Male' | 'Female' | 'Other',
    location: 'Mumbai, India',
    currentCompany: '',
    currentDesignation: '',
    totalExperienceYears: 4,
    relevantExperienceYears: 3,
    currentCtc: '',
    expectedCtc: '',
    noticePeriodDays: 30,
    appliedRole: '',
    department: 'Engineering',
    sourceOfApplication: 'LinkedIn',
    hrRemarks: 'Great dynamic design mindset and solid code patterns.',
  });

  // Dropdown lists — roles/departments/sources come from the customisable
  // org-settings store; statuses are pipeline-driven so they stay fixed.
  const departments = ['All', ...org.departments];
  // Stage Status filter — the candidate's current pipeline stage (derived), not
  // the raw status field.
  // 'Rejected' is driven by the dedicated Rejected toggle, so it isn't a
  // stage-status dropdown option.
  const statuses = ['All', ...STAGE_STATUS_OPTIONS.filter(s => s !== 'Rejected')];
  const sources = ['All', ...org.sources];

  // Apply sequential pipeline filters, then sort newest-first so the latest
  // applicant is always on top (falls back to the date when no timestamp exists).
  const recencyKey = (c: Candidate) => c.appliedAt ?? c.appliedDate ?? '';
  // Normalised once per render rather than three times per candidate.
  const q = search.trim().toLowerCase();
  /** Resume keywords on this candidate that match the current search term. */
  const hitKeywords = (cand: Candidate) =>
    q === '' ? [] : (cand.keywordMatches ?? []).filter(k => k.toLowerCase().includes(q));
  const filtered = candidateList
    // Blacklisted candidates never show here (or anywhere derived from this
    // view — the dashboard's New Candidates panel, jobs' Applicants tab).
    // They only surface in the dedicated "Blacklisted candidates" view on
    // the Onboarding page; their uploaded documents are untouched in S3.
    .filter(cand => cand.status !== 'Blacklisted')
    .filter(cand => {
      // Name, role, and the FULL resume text (Candidate.resumeText, extracted
      // from the uploaded PDF at apply time) - so searching any skill like
      // "next js" surfaces everyone whose resume mentions it, even when it is
      // not one of the job's keywords. keywordMatches is still matched too, for
      // the normalised job-keyword hits shown as pills on the row.
      const matchesSearch =
        q === '' ||
        cand.fullName.toLowerCase().includes(q) ||
        cand.appliedRole.toLowerCase().includes(q) ||
        (cand.resumeText?.toLowerCase().includes(q) ?? false) ||
        hitKeywords(cand).length > 0;
      const matchesDept = selectedDept === 'All' || cand.department === selectedDept;
      // Rejected filter owns the rejected/not-rejected split. 'all' → everyone,
      // rejected included. 'rejected' → only rejected. The stage-status dropdown
      // only meaningfully applies to the 'all' view (a rejected candidate's derived
      // stage is 'Rejected', which only matches when Stage Status = 'All' too).
      const isRejected = cand.status === 'Rejected';
      const matchesRejected = rejectedFilter === 'rejected' ? isRejected : true;
      const matchesStatus =
        rejectedFilter === 'rejected' || selectedStatus === 'All' || stageOf(cand.id) === selectedStatus;
      const matchesSource = selectedSource === 'All' || cand.sourceOfApplication === selectedSource;
      const matchesNotice = cand.noticePeriodDays <= maxNoticePeriod;
      const matchesExp = cand.totalExperienceYears >= minExperience;
      const matchesCtc = (() => {
        if (ctcBand === 'all') return true;
        const lpa = parseCtcLpa(cand.expectedCtc);
        if (lpa === null) return false;
        if (ctcBand === 'lt5') return lpa < 5;
        if (ctcBand === '5to10') return lpa >= 5 && lpa < 10;
        if (ctcBand === '10to20') return lpa >= 10 && lpa < 20;
        if (ctcBand === 'gte20') return lpa >= 20;
        // custom — either bound left blank means "no lower/upper limit".
        const min = ctcMin === '' ? -Infinity : Number(ctcMin);
        const max = ctcMax === '' ? Infinity : Number(ctcMax);
        return lpa >= min && lpa <= max;
      })();
      const matchesKeywords = (() => {
        if (keywordBand === 'all') return true;
        const job = jobs.find(j => j.id === cand.jobId);
        const total = job?.keywords?.length ?? 0;
        if (total === 0 || cand.keywordMatches === undefined) return keywordBand === 'none';
        const ratio = cand.keywordMatches.length / total;
        if (keywordBand === 'high') return ratio >= 0.7;
        if (keywordBand === 'medium') return ratio >= 0.4 && ratio < 0.7;
        if (keywordBand === 'low') return ratio < 0.4;
        return false;
      })();
      return (
        matchesRejected &&
        matchesSearch &&
        matchesDept &&
        matchesStatus &&
        matchesSource &&
        matchesNotice &&
        matchesExp &&
        matchesCtc &&
        matchesKeywords
      );
    })
    .sort((a, b) => recencyKey(b).localeCompare(recencyKey(a)));

  // In server mode `filtered` is always [] (candidateList is []) - the
  // search/filter/sort/pagination already happened server-side, so the
  // rows to render and the total count come from serverPage instead.
  const rows = isServerMode ? serverCandidates : filtered;
  const total = isServerMode ? (serverPage?.pagination.total ?? 0) : filtered.length;
  const noFiltersActive =
    !search &&
    selectedDept === 'All' &&
    selectedStatus === 'All' &&
    selectedSource === 'All' &&
    rejectedFilter === 'all' &&
    ctcBand === 'all' &&
    keywordBand === 'all' &&
    maxNoticePeriod === 9999 &&
    minExperience === 0;

  const sel = useTableSelection(rows.map(c => c.id));
  const pg = usePagination(total, {
    page: f.page,
    pageSize: f.pageSize,
    setPage: p => setF({ page: p }),
    setPageSize: s => setF({ pageSize: s, page: 1 }),
  });

  // Bulk-delete every currently-selected candidate (confirmed once).
  const deleteSelected = () => {
    if (!onDeleteCandidate || sel.count === 0) return;
    const ids = sel.selectedIds;
    toast.confirm({
      title: `Delete ${ids.length} candidate${ids.length === 1 ? '' : 's'}?`,
      description: 'This removes the selected profiles from the ATS database. This cannot be undone.',
      confirmLabel: 'Delete',
      onConfirm: () => {
        ids.forEach(id => onDeleteCandidate(id));
        sel.clear();
      },
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCand.fullName || !newCand.email) {
      toast.error('Full name and contact email are required.');
      return;
    }
    if (!newCand.appliedRole) {
      toast.error('Select an applied role from the open job postings.');
      return;
    }
    if (!postedRoles.includes(newCand.appliedRole)) {
      toast.error('The applied role must match a currently open job posting.');
      return;
    }
    if (!resume) {
      toast.error('A resume is required to add a candidate.');
      return;
    }

    setAllocatingId(true);
    let candidateId: string;
    try {
      ({ code: candidateId } = await allocateCandidateCode());
    } catch {
      toast.error('Could not reserve a candidate id. Please try again.');
      setAllocatingId(false);
      return;
    }
    setAllocatingId(false);

    // Tie the candidate to the open posting they're applied against, so they
    // surface under that role's applicants and its counter updates too.
    const postedJob = jobs.find(j => j.title === newCand.appliedRole && j.status === 'Open');

    const created: Candidate = {
      id: candidateId,
      fullName: newCand.fullName,
      email: newCand.email,
      phone: newCand.phone,
      gender: newCand.gender || undefined,
      location: newCand.location,
      currentCompany: newCand.currentCompany,
      currentDesignation: newCand.currentDesignation,
      totalExperienceYears: Number(newCand.totalExperienceYears),
      relevantExperienceYears: Number(newCand.relevantExperienceYears),
      currentCtc: newCand.currentCtc,
      expectedCtc: newCand.expectedCtc,
      noticePeriodDays: Number(newCand.noticePeriodDays),
      appliedRole: newCand.appliedRole,
      department: newCand.department,
      sourceOfApplication: newCand.sourceOfApplication,
      jobId: postedJob?.id,
      hrRemarks: newCand.hrRemarks,
      status: 'New Application',
      appliedDate: new Date().toISOString().split('T')[0],
      appliedAt: new Date().toISOString(),
      // Manually added by HR (not a public application) — only these can be
      // edited later from the dashboard.
      manuallyAdded: true,
    };

    onAddCandidate(created);

    // Attach the resume (if any) to the new candidate — best-effort, so a
    // storage hiccup never blocks adding the candidate to the pipeline.
    if (resume) {
      const upload =
        resume.kind === 'local'
          ? uploadDocument({
              entityType: 'candidate',
              entityId: created.id,
              category: 'resume',
              file: resume.file,
            })
          : importDriveDocument({
              entityType: 'candidate',
              entityId: created.id,
              category: 'resume',
              fileId: resume.ref.id,
              fileName: resume.ref.name,
              mimeType: resume.ref.mimeType,
              accessToken: resume.ref.accessToken,
            });
      upload
        .then(() => {
          toast.success(`Resume attached to ${created.fullName}.`);
          qc.invalidateQueries({ queryKey: ['documents', 'candidate', created.id] });
        })
        .catch(() => toast.error('Candidate added, but the resume failed to upload.'));
    }

    setShowAddForm(false);
    setResume(null);
    // Reset
    setNewCand({
      fullName: '',
      email: '',
      phone: '',
      gender: '',
      location: 'Mumbai, India',
      currentCompany: '',
      currentDesignation: '',
      totalExperienceYears: 4,
      relevantExperienceYears: 3,
      currentCtc: '',
      expectedCtc: '',
      noticePeriodDays: 30,
      appliedRole: '',
      department: 'Engineering',
      sourceOfApplication: 'LinkedIn',
      hrRemarks: '',
    });
    toast.success(`${created.fullName} added to the candidate pipeline.`);
  };

  // Server mode only - client mode's data already arrived via its own
  // loading/error handling one level up (the page that fetched `candidates`).
  // Only true on the very first load - a page/filter change while data is
  // already showing keeps the old page visible (keepPreviousData).
  if (isServerMode && serverLoading) return <PageLoading />;
  if (isServerMode && serverError)
    return (
      <QueryError
        title="Could not load candidates"
        description="The candidate list could not be fetched. Nothing has been lost - this is a problem reaching the server."
        onRetry={() => refetchServer()}
        retrying={serverFetching}
      />
    );

  return (
    <div className="space-y-4 text-xs select-none">
      {editCand && onUpdateCandidate && (
        <EditCandidateModal
          candidate={editCand}
          roles={postedRoles}
          departments={org.departments}
          sources={org.sources}
          onSave={updated => {
            onUpdateCandidate(updated);
            setEditCand(null);
            toast.success(`${updated.fullName}'s details updated.`);
          }}
          onClose={() => setEditCand(null)}
        />
      )}
      {callCand && (
        <StartScreeningCallDialog
          candidate={callCand}
          onClose={() => setCallCand(null)}
        />
      )}
      {/* View Header with CTA triggers */}
      {showHeader && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-md border border-line bg-surface-muted px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-gray-900 tracking-tight font-display">
              Candidate Evaluation & ATS Panel
            </h2>
            <p className="text-gray-500 text-[11px]">
              Secure enterprise dashboard to review profiles, salaries limits, resumes, and actions.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <RefreshButton queryKeys={[qk.candidates.all]} title="Refresh candidates" />
            <button
              id="btn-add-candidate-directory"
              onClick={() => {
                setResume(null);
                setShowAddForm(true);
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-accent-600 px-3.5 text-xs font-semibold text-white transition hover:bg-accent-700"
            >
              <Plus size={14} /> Add Candidate
            </button>
          </div>
        </div>
      )}

      {/* Advanced Filter Bars — a flat inline toolbar, no card/background around it. */}
      {showFilters && (
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3 text-xs">
        <div className="relative">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400">
            <Search size={12} />
          </span>
          <input
            type="text"
            placeholder="Search name, role, or resume (any skill)..."
            value={searchInput}
            onChange={e => setSearch(e.target.value)}
            className="h-8 w-48 rounded-sm border border-line bg-surface pl-7 pr-3 text-xs focus:border-accent-400"
          />
        </div>

        <Select
          value={selectedDept}
          onChange={e => setSelectedDept(e.target.value)}
          className="h-8 rounded-sm border border-line bg-surface px-2 text-gray-700"
        >
          {departments.map(d => (
            <option key={d} value={d}>
              {d === 'All' ? 'All Departments' : d}
            </option>
          ))}
        </Select>

        <Select
          value={maxNoticePeriod}
          onChange={e => setMaxNoticePeriod(Number(e.target.value))}
          className="h-8 rounded-sm border border-line bg-surface px-2 font-mono text-gray-700"
        >
          <option value={9999}>Any Notice</option>
          <option value={30}>≤ 30 Days</option>
          <option value={15}>≤ 15 Days</option>
          <option value={0}>Immediate</option>
        </Select>

        <Select
          value={selectedStatus}
          onChange={e => setSelectedStatus(e.target.value)}
          className="h-8 rounded-sm border border-line bg-surface px-2 text-gray-700"
        >
          {statuses.map(s => (
            <option key={s} value={s}>
              {s === 'All' ? 'All Stages' : s}
            </option>
          ))}
        </Select>

        <Select
          value={selectedSource}
          onChange={e => setSelectedSource(e.target.value)}
          className="h-8 rounded-sm border border-line bg-surface px-2 text-gray-700"
        >
          {sources.map(sc => (
            <option key={sc} value={sc}>
              {sc === 'All' ? 'All Sources' : sc}
            </option>
          ))}
        </Select>

        {/* Rejected filter — 'all' (default) shows everyone, rejected included;
            'rejected' narrows down to only the rejected candidates. */}
        <Select
          value={rejectedFilter}
          onChange={e => setRejectedFilter(e.target.value as 'all' | 'rejected')}
          className="h-8 rounded-sm border border-line bg-surface px-2 text-gray-700"
        >
          <option value="all">All Candidates</option>
          <option value="rejected">Rejected</option>
        </Select>

        <Select
          value={ctcBand}
          onChange={e => setCtcBand(e.target.value as typeof ctcBand)}
          className="h-8 rounded-sm border border-line bg-surface px-2 font-mono text-gray-700"
        >
          <option value="all">Any Expected CTC</option>
          <option value="lt5">{'≤'} 5 LPA</option>
          <option value="5to10">5{'–'}10 LPA</option>
          <option value="10to20">10{'–'}20 LPA</option>
          <option value="gte20">20+ LPA</option>
          <option value="custom">Custom range…</option>
        </Select>

        {ctcBand === 'custom' && (
          <div className="flex items-center gap-1">
            <input
              type="text"
              inputMode="decimal"
              placeholder="Min"
              value={ctcMin}
              onChange={e => setCtcMin(e.target.value)}
              className="h-8 w-16 rounded-sm border border-line bg-surface px-2 font-mono text-xs text-gray-700 focus:border-accent-400"
            />
            <span className="text-xs text-gray-400">{'–'}</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="Max"
              value={ctcMax}
              onChange={e => setCtcMax(e.target.value)}
              className="h-8 w-16 rounded-sm border border-line bg-surface px-2 font-mono text-xs text-gray-700 focus:border-accent-400"
            />
            <span className="text-[10px] font-mono uppercase text-gray-400">LPA</span>
          </div>
        )}

        <Select
          value={keywordBand}
          onChange={e => setKeywordBand(e.target.value as typeof keywordBand)}
          className="h-8 rounded-sm border border-line bg-surface px-2 text-gray-700"
        >
          <option value="all">All Keywords</option>
          <option value="high">High match ({'≥'}70%)</option>
          <option value="medium">Medium match (40{'–'}70%)</option>
          <option value="low">Low match (&lt;40%)</option>
          <option value="none">Not available</option>
        </Select>
      </div>
      )}

      {/* Main Tabular candidate container */}
      <SelectionBar count={sel.count} onClear={sel.clear}>
        {onDeleteCandidate && (
          <button
            onClick={deleteSelected}
            className="inline-flex items-center gap-1 rounded-sm border border-red-200 bg-surface px-2 py-1 font-medium text-red-600 transition hover:bg-red-50"
          >
            <Trash2 size={12} /> Delete
          </button>
        )}
      </SelectionBar>
      <Table minWidth={980}>
        <THead>
          <Th select checked={sel.allSelected} indeterminate={sel.someSelected} onToggle={sel.toggleAll} />
          <Th icon={<User size={11} />}>Candidate name</Th>
          <Th icon={<Briefcase size={11} />}>Applied position</Th>
          <Th icon={<Building2 size={11} />}>Department</Th>
          <Th icon={<Gauge size={11} />} align="center">Experience</Th>
          <Th icon={<Wallet size={11} />} align="center">Current CTC</Th>
          <Th icon={<Wallet size={11} />} align="center">Expected CTC</Th>
          <Th icon={<Clock4 size={11} />} align="center">Notice period</Th>
          <Th icon={<Flag size={11} />}>Stage status</Th>
          <Th icon={<Check size={11} />} align="center">Fit</Th>
          <Th icon={<Tag size={11} />} align="center">Keywords</Th>
          <Th icon={<Radio size={11} />}>Source</Th>
          <Th align="right">Actions</Th>
        </THead>
        <TBody>
          {total === 0 ? (
            <tr>
              <Td colSpan={13}>
                <EmptyState
                  icon={UserSearch}
                  title={noFiltersActive ? 'No candidates yet' : 'No matches'}
                  description={
                    noFiltersActive
                      ? 'Candidates will appear here as they apply or are added.'
                      : 'No candidate records match the current filters.'
                  }
                  className="border-0 bg-transparent py-10"
                />
              </Td>
            </tr>
          ) : (
            rows.map(cand => (
              <Tr
                key={cand.id}
                selected={sel.isSelected(cand.id)}
                onClick={() => onSelectCandidate(cand.id)}
                className="group"
              >
                <Td select checked={sel.isSelected(cand.id)} onToggle={() => sel.toggle(cand.id)} />
                <Td>
                  <CandidateStatusHover
                    candidate={cand}
                    ctx={pipelineCtx}
                    stage={stageOf(cand.id) ?? 'Screening'}
                  >
                    <span className="font-semibold text-gray-900 group-hover:text-accent-600 group-hover:underline">
                      {cand.fullName}
                    </span>
                  </CandidateStatusHover>
                </Td>
                <Td className="max-w-[150px] truncate font-medium text-gray-700">{cand.appliedRole}</Td>
                <Td>
                  <TagPill color={deptColor(cand.department)}>{cand.department}</TagPill>
                </Td>
                <Td align="center" className="font-mono text-gray-600">{cand.totalExperienceYears} Yrs</Td>
                <Td align="center" className="font-mono text-gray-500">{formatCtc(cand.currentCtc)}</Td>
                <Td align="center" className="font-mono font-semibold text-accent-600">{formatCtc(cand.expectedCtc)}</Td>
                <Td align="center" className="font-mono text-gray-700">{cand.noticePeriodDays} Days</Td>
                <Td>
                  {(() => {
                    const stage = stageOf(cand.id) ?? 'Screening';
                    return <TagPill color={stageStatusColor(stage)}>{stage}</TagPill>;
                  })()}
                </Td>
                <Td align="center">
                  {(() => {
                    const fit = effectiveFit(cand);
                    if (!fit) return <span className="text-[10px] text-gray-400">—</span>;
                    return (
                      <span
                        title={cand.fitRatingOverride ? 'Set by HR' : 'Auto from screening'}
                        className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${fitStyle(fit)}`}
                      >
                        {fit}
                        {cand.fitRatingOverride && <span className="ml-0.5 opacity-60">*</span>}
                      </span>
                    );
                  })()}
                </Td>
                <Td align="center">
                  {(() => {
                    const job = jobs.find(j => j.id === cand.jobId);
                    const total = job?.keywords?.length ?? 0;
                    // No keywords configured on the job, or this candidate applied
                    // before the feature existed (matches never computed) — both
                    // render a dash rather than a misleading "0/0"/"0/N".
                    if (total === 0 || cand.keywordMatches === undefined) {
                      return <span className="text-[10px] text-gray-400">—</span>;
                    }
                    const matched = cand.keywordMatches.length;
                    const ratio = matched / total;
                    const tone =
                      ratio >= 0.7 ? 'bg-green-50 text-green-600' : ratio >= 0.4 ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-600';
                    const missing = (job?.keywords ?? []).filter(k => !cand.keywordMatches!.includes(k));
                    const tooltip =
                      `Matched: ${cand.keywordMatches.join(', ') || 'none'}` +
                      (missing.length ? `\nMissing: ${missing.join(', ')}` : '');
                    // When the search term hit this candidate's resume keywords,
                    // name them - the ratio alone doesn't say which one matched.
                    const hits = hitKeywords(cand);
                    return (
                      <span className="inline-flex flex-wrap items-center justify-center gap-1">
                        <span title={tooltip} className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${tone}`}>
                          {matched}/{total}
                        </span>
                        {hits.map(k => (
                          <span
                            key={k}
                            className="rounded-full bg-accent-100 px-1.5 py-0.5 text-[9px] font-bold text-accent-700"
                          >
                            {k}
                          </span>
                        ))}
                      </span>
                    );
                  })()}
                </Td>
                <Td className="font-mono text-[10px] text-gray-500">
                  {(() => {
                    // A referral also names the referrer, on a second line — the
                    // source alone ("Referral") doesn't say who sent them.
                    const referrer = referrerName(cand);
                    return (
                      <>
                        <span className="block">{cand.sourceOfApplication}</span>
                        {referrer && (
                          <span
                            title={`Referred by ${referrer}`}
                            className="block truncate text-[9px] text-gray-400"
                          >
                            {referrer}
                          </span>
                        )}
                      </>
                    );
                  })()}
                </Td>
                <Td align="right" className="whitespace-nowrap" >
                  <div className="flex items-center justify-end" onClick={e => e.stopPropagation()}>
                      <ActionMenu
                        items={[
                          // Unconditional: whether this candidate can be called
                          // at all is the server's call, and it answers with a
                          // reason written for HR rather than a dead menu item.
                          {
                            key: 'ai-interview',
                            label: 'AI interview',
                            icon: <PhoneCall size={13} />,
                            onClick: () => setCallCand(cand),
                          },
                          ...(onUpdateCandidate && cand.manuallyAdded
                            ? ([
                                {
                                  key: 'edit',
                                  label: 'Edit details',
                                  icon: <Pencil size={13} />,
                                  onClick: () => setEditCand(cand),
                                },
                              ] as const)
                            : []),
                          ...(onSetFit
                            ? ([
                                {
                                  key: 'fit-fit',
                                  label: 'Mark Fit',
                                  icon: <Check size={13} />,
                                  onClick: () => onSetFit(cand.id, 'Fit'),
                                },
                                {
                                  key: 'fit-unfit',
                                  label: 'Mark Unfit',
                                  icon: <X size={13} />,
                                  onClick: () => onSetFit(cand.id, 'Unfit'),
                                },
                              ] as const)
                            : []),
                          // Direct "Hire" shortcut — DEV ONLY. Hidden in
                          // production (Vercel builds run NODE_ENV=production);
                          // still available when running `next dev` locally.
                          ...(process.env.NODE_ENV !== 'production'
                            ? ([
                                {
                                  key: 'hire',
                                  label: 'Hire',
                                  icon: <BadgeCheck size={13} />,
                                  onClick: () =>
                                    toast.confirm({
                                      title: `Hire ${cand.fullName}?`,
                                      description:
                                        'Marks them Selected and creates their onboarding checklist, skipping the remaining pipeline steps.',
                                      confirmLabel: 'Hire',
                                      onConfirm: () => hireCandidate(cand),
                                    }),
                                },
                              ] as const)
                            : []),
                          ...(cand.status === 'Rejected'
                            ? ([
                                {
                                  key: 'revert-reject',
                                  label: 'Revert rejection',
                                  icon: <RotateCcw size={13} />,
                                  onClick: () =>
                                    toast.confirm({
                                      title: `Revert ${cand.fullName}'s rejection?`,
                                      description:
                                        'Brings the candidate back into the active pipeline for this role, at the stage they were rejected from. No email is sent from here — open their profile to tell them they are back in the process.',
                                      confirmLabel: 'Revert',
                                      onConfirm: () => revertRejection(cand),
                                    }),
                                },
                              ] as const)
                            : []),
                          {
                            key: 'delete',
                            label: 'Delete',
                            icon: <Trash2 size={13} />,
                            danger: true,
                            disabled: !onDeleteCandidate,
                            onClick: () =>
                              toast.confirm({
                                title: `Delete ${cand.fullName}?`,
                                description: 'This removes the profile from the ATS database.',
                                confirmLabel: 'Delete',
                                onConfirm: () => onDeleteCandidate?.(cand.id),
                              }),
                          },
                        ]}
                      />
                    </div>
                  </Td>
                </Tr>
              ))
            )}
        </TBody>
      </Table>
      <Pagination
        totalItems={total}
        pageSize={pg.pageSize}
        page={pg.page}
        onPageChange={pg.setPage}
        onPageSizeChange={pg.setPageSize}
        itemLabel="candidates"
      />

      {/* Slide overlay Adding Form Model */}
      <Dialog
        open={showAddForm}
        onOpenChange={open => {
          setShowAddForm(open);
          if (!open) setResume(null);
        }}
      >
        <DialogContent className="flex max-h-[90vh] w-[min(96vw,56rem)] max-w-4xl sm:max-w-4xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b border-border px-6 py-4 text-left">
            <DialogTitle className="font-mono text-xs font-bold uppercase tracking-wider text-gray-900">
              Candidate Admission Profile
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreate} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-8 overflow-y-auto px-6 py-6">
              {/* Candidate */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Candidate</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Contact details and current location.
                  </p>
                </div>
                <div className="md:col-span-2">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="cand-name" className="text-sm font-medium">
                        Full name
                      </Label>
                      <Input
                        id="cand-name"
                        placeholder="Enter name…"
                        value={newCand.fullName}
                        onChange={e => setNewCand({ ...newCand, fullName: e.target.value })}
                        className="mt-2"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="cand-email" className="text-sm font-medium">
                        Email address
                      </Label>
                      <Input
                        id="cand-email"
                        type="email"
                        placeholder="name@gmail.com"
                        value={newCand.email}
                        onChange={e => setNewCand({ ...newCand, email: e.target.value })}
                        className="mt-2"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="cand-phone" className="text-sm font-medium">
                        Phone
                      </Label>
                      <Input
                        id="cand-phone"
                        placeholder="+1 (555) 234-5678"
                        value={newCand.phone}
                        onChange={e => setNewCand({ ...newCand, phone: e.target.value })}
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="cand-gender" className="text-sm font-medium">
                        Gender
                      </Label>
                      <Select
                        id="cand-gender"
                        value={newCand.gender}
                        onChange={e =>
                          setNewCand({ ...newCand, gender: e.target.value as typeof newCand.gender })
                        }
                        placeholder="Select gender"
                        className="mt-2 w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm"
                      >
                        <option value="" disabled>
                          Select gender
                        </option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="cand-location" className="text-sm font-medium">
                        Present location
                      </Label>
                      <Input
                        id="cand-location"
                        placeholder="Mumbai, India"
                        value={newCand.location}
                        onChange={e => setNewCand({ ...newCand, location: e.target.value })}
                        className="mt-2"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Role & pipeline */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Role &amp; pipeline</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Where they applied and how they reached us.
                  </p>
                </div>
                <div className="md:col-span-2">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <Label className="text-sm font-medium">Applied role</Label>
                      <EditableSelect
                        value={newCand.appliedRole}
                        onChange={v => {
                          // Roles come from open postings only — when one is
                          // picked, align the department with that posting.
                          const job = jobs.find(j => j.title === v && j.status === 'Open');
                          setNewCand({
                            ...newCand,
                            appliedRole: v,
                            department: job?.department ?? newCand.department,
                          });
                        }}
                        options={postedRoles}
                        placeholder={
                          postedRoles.length ? 'Select an open role' : 'No open job postings'
                        }
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Department</Label>
                      <EditableSelect
                        value={newCand.department}
                        onChange={v => setNewCand({ ...newCand, department: v })}
                        options={org.departments}
                        onAdd={v => org.add('departments', v)}
                        placeholder="Select department"
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Source</Label>
                      <EditableSelect
                        value={newCand.sourceOfApplication}
                        onChange={v => setNewCand({ ...newCand, sourceOfApplication: v })}
                        options={org.sources}
                        onAdd={v => org.add('sources', v)}
                        placeholder="Select source"
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="cand-exp" className="text-sm font-medium">
                        Total experience
                      </Label>
                      <Input
                        id="cand-exp"
                        type="number"
                        value={newCand.totalExperienceYears}
                        onChange={e =>
                          setNewCand({ ...newCand, totalExperienceYears: Number(e.target.value) })
                        }
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="cand-notice" className="text-sm font-medium">
                        Notice days
                      </Label>
                      <Input
                        id="cand-notice"
                        type="number"
                        value={newCand.noticePeriodDays}
                        onChange={e =>
                          setNewCand({ ...newCand, noticePeriodDays: Number(e.target.value) })
                        }
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="cand-ctc" className="text-sm font-medium">
                        Expected CTC (LPA)
                      </Label>
                      <Input
                        id="cand-ctc"
                        placeholder="e.g. 15 LPA"
                        value={newCand.expectedCtc}
                        onChange={e => setNewCand({ ...newCand, expectedCtc: clampCtcInput(e.target.value) })}
                        className="mt-2"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Resume */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">
                    Resume <span className="text-red-500">*</span>
                  </h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Required. Drag &amp; drop, browse, or import a copy from Google Drive.
                  </p>
                </div>
                <div className="md:col-span-2">
                  <FileDropzone
                    value={resume}
                    onChange={setResume}
                    accept=".pdf,.doc,.docx"
                    hint="PDF, DOC or DOCX up to 15 MB"
                  />
                </div>
              </div>

              <Separator />

              {/* Screening */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Screening</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Mandatory internal remarks.
                  </p>
                </div>
                <div className="md:col-span-2">
                  <Label htmlFor="cand-remarks" className="text-sm font-medium">
                    Internal screening remarks
                  </Label>
                  <Textarea
                    id="cand-remarks"
                    placeholder="Candidate background high-level screening summary…"
                    value={newCand.hrRemarks}
                    onChange={e => setNewCand({ ...newCand, hrRemarks: e.target.value })}
                    rows={4}
                    className="mt-2"
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="shrink-0 border-t border-border px-6 py-4">
              <Button type="button" variant="outline" onClick={() => setShowAddForm(false)}>
                Back
              </Button>
              <Button type="submit" disabled={allocatingId}>
                {allocatingId ? 'Reserving id…' : 'Register Candidate Profile'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export default CandidateListView;
