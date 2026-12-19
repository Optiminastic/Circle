'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Select } from './Select';
import { bankToQuestions, computeSyncedScreeningBank } from '@/lib/screening-bridge';
import { suggestKeywords } from '@/lib/keyword-extraction';
import {
  useScreeningBanks,
  useScreeningBankMutations,
} from '@/features/question-banks/hooks';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RefreshButton } from '@/components/RefreshButton';
import { qk } from '@/lib/query/keys';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { useToast } from './Toaster';
import { cn } from '@/lib/utils';
import { usePagination } from '@/lib/use-pagination';
import { Pagination } from '@/components/ui/pagination';
import { useUrlState } from '@/lib/use-url-state';
import {
  Job,
  JobStatus,
  ScreeningQuestion,
  QuestionCategory,
  QuestionImportance,
  QuestionType,
  ExtraQuestion,
  ExtraQuestionType,
} from '../types';
import {
  Briefcase,
  Plus,
  X,
  Link2,
  ExternalLink,
  Trash2,
  Users,
  MapPin,
  Search,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ListChecks,
  Briefcase as BriefcaseIcon,
  Gauge,
  Wallet,
  Flag,
  Play,
  Pause,
  PauseCircle,
  Pencil,
  Sparkles,
  Tag,
} from 'lucide-react';
import { ActionMenu } from '@/components/ActionMenu';
import { EditableSelect } from '@/components/ui/editable-select';
import { useOrgSettings } from '@/store/org-settings';
import { useJobsSearch } from '@/features/jobs/hooks';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { PageLoading } from '@/components/PageLoading';
import { QueryError } from '@/components/ui/query-error';
import { allocateJobCode } from '@/lib/api/resource-codes';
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

const jobStatusColor = (s: JobStatus): DotColor => {
  switch (s) {
    case 'Open':
      return 'green';
    case 'Closed':
      return 'gray';
    case 'On Hold':
      return 'amber';
    default:
      return 'accent';
  }
};

let qSeq = 0;
const newQuestion = (importance: QuestionImportance): ScreeningQuestion => ({
  id: `Q${Date.now().toString(36)}${qSeq++}`,
  text: '',
  category: 'Field',
  importance,
  type: 'yesno',
  expectedAnswer: true,
});

let eqSeq = 0;
const newExtraQuestion = (): ExtraQuestion => ({
  id: `EQ${Date.now().toString(36)}${eqSeq++}`,
  text: '',
  type: 'text',
});

type SortKey = 'title' | 'exp' | 'salary' | 'status' | 'applicants';

interface JobListViewProps {
  onCreateJob: (job: Job) => void;
  onUpdateJob: (job: Job) => void;
  onSetStatus: (id: string, status: JobStatus) => void;
  onDeleteJob: (id: string) => void;
}

const EMPTY_FORM = {
  title: '',
  department: 'Engineering',
  location: 'Mumbai',
  employmentType: 'Full-time' as Job['employmentType'],
  minExperienceYears: 3,
  salaryMin: '',
  salaryMax: '',
  description: '',
  keyResponsibilities: '',
  requirements: '',
  screeningQuestions: [] as ScreeningQuestion[],
  extraQuestionsEnabled: false,
  extraQuestions: [] as ExtraQuestion[],
  keywords: [] as string[],
};

function statusBadge(status: JobStatus): string {
  switch (status) {
    case 'Open':
      return 'bg-emerald-50 text-emerald-600';
    case 'Closed':
      return 'bg-red-50 text-red-600';
    case 'On Hold':
      return 'bg-yellow-50 text-yellow-600';
    default:
      return 'bg-surface-hover text-gray-500';
  }
}

export function JobListView({
  onCreateJob,
  onUpdateJob,
  onSetStatus,
  onDeleteJob,
}: JobListViewProps) {
  const toast = useToast();
  const router = useRouter();
  const org = useOrgSettings();
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [allocatingId, setAllocatingId] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Open the form to create a fresh posting.
  const openCreate = () => {
    setEditingJob(null);
    setForm(EMPTY_FORM);
    setShowAddForm(true);
  };

  // Open the form pre-filled to edit an existing posting.
  const openEdit = (job: Job) => {
    setEditingJob(job);
    setForm({
      title: job.title,
      department: job.department,
      location: job.location,
      employmentType: job.employmentType,
      minExperienceYears: job.minExperienceYears,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      description: job.description,
      keyResponsibilities: job.keyResponsibilities ?? '',
      requirements: job.requirements,
      screeningQuestions: job.screeningQuestions ?? [],
      extraQuestionsEnabled: job.extraQuestionsEnabled ?? false,
      extraQuestions: job.extraQuestions ?? [],
      keywords: job.keywords ?? [],
    });
    setShowAddForm(true);
  };
  // Filters/sort/pagination live in the URL — survives a refresh, is
  // shareable, and "open a job → back" restores exactly what you left.
  const [f, setF] = useUrlState({
    search: '',
    sortKey: 'title' as SortKey,
    sortDir: 'asc' as 'asc' | 'desc',
    page: 1,
    pageSize: 15,
  });
  const search = f.search;
  const setSearch = (v: string) => setF({ search: v, page: 1 });
  const sort = { key: f.sortKey, dir: f.sortDir };

  // Debounced so a server request isn't fired on every keystroke - the
  // input itself (bound to `search`/`setSearch`) stays instant.
  const debouncedSearch = useDebouncedValue(search, 300);
  const {
    data: jobsPage,
    isLoading: jobsLoading,
    isError: jobsError,
    isFetching: jobsFetching,
    refetch: refetchJobs,
  } = useJobsSearch({
    page: f.page,
    limit: f.pageSize,
    search: debouncedSearch || undefined,
    sortBy: sort.key,
    sortOrder: sort.dir,
  });
  const sortedJobs = jobsPage?.data ?? [];
  const jobsTotal = jobsPage?.pagination.total ?? 0;
  const openCount = jobsPage?.summary.openCount ?? 0;
  const closedCount = jobsPage?.summary.closedCount ?? 0;
  const totalApplicants = jobsPage?.summary.totalApplicants ?? 0;
  const totalJobs = jobsPage?.summary.totalJobs ?? 0;

  // Reusable Must-have/Good-to-have sets from the Question Library (DB-backed).
  const { data: screeningBanks = [] } = useScreeningBanks();
  const { create: createScreeningBank, update: updateScreeningBank } =
    useScreeningBankMutations();
  const [screeningSetId, setScreeningSetId] = useState('');

  // Reset the chosen set each time the create form opens.
  useEffect(() => {
    if (showAddForm) {
      setScreeningSetId('');
      setKeywordInput('');
    }
  }, [showAddForm]);

  // Apply a saved set: replace the form's screening questions with its questions.
  const applyScreeningSet = (id: string) => {
    setScreeningSetId(id);
    const bank = screeningBanks.find(b => b.id === id);
    setForm(f => ({ ...f, screeningQuestions: bank ? bankToQuestions(bank) : [] }));
  };
  // Keywords picker — an applicant's resume is checked against this list on
  // apply (see circle-be/app/services/resume_keywords.py). "Auto-detect"
  // just seeds suggestions from the JD text; HR adds/removes freely.
  const [keywordInput, setKeywordInput] = useState('');
  const addKeyword = (raw: string) => {
    const term = raw.trim();
    if (!term) return;
    setForm(f => (f.keywords.some(k => k.toLowerCase() === term.toLowerCase()) ? f : { ...f, keywords: [...f.keywords, term] }));
    setKeywordInput('');
  };
  const removeKeyword = (term: string) =>
    setForm(f => ({ ...f, keywords: f.keywords.filter(k => k !== term) }));
  const autoDetectKeywords = () => {
    const suggested = suggestKeywords({
      requirements: form.requirements,
      description: form.description,
      keyResponsibilities: form.keyResponsibilities,
    });
    if (suggested.length === 0) {
      toast.info('Add a job description/requirements first, then auto-detect.');
      return;
    }
    setForm(f => {
      const existingLower = new Set(f.keywords.map(k => k.toLowerCase()));
      const merged = [...f.keywords, ...suggested.filter(k => !existingLower.has(k.toLowerCase()))];
      return { ...f, keywords: merged };
    });
  };

  const toggleSort = (key: SortKey) =>
    setF(
      f.sortKey === key
        ? { sortKey: key, sortDir: f.sortDir === 'asc' ? 'desc' : 'asc' }
        : { sortKey: key, sortDir: 'asc' },
    );
  // Auto-capitalise the first letter of the job title (stored & shown that way).
  const capitalizeFirst = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  const openApplicants = (id: string) => router.push(`/jobs/${id}/applicants`);

  const publicUrl = (id: string) =>
    typeof window !== 'undefined' ? `${window.location.origin}/jobs/${id}` : `/jobs/${id}`;

  const copyLink = async (id: string) => {
    try {
      await navigator.clipboard.writeText(publicUrl(id));
      setCopiedId(id);
      toast.success('Public application link copied.');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard API can be unavailable on insecure origins.
      toast.error('Could not copy the link — copy it from the address bar instead.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();

    // Every field is compulsory — block publishing until they're all filled.
    const missing: string[] = [];
    if (!form.title.trim()) missing.push('Job title');
    if (!form.department) missing.push('Department');
    if (!form.location.trim()) missing.push('Location');
    if (!form.employmentType) missing.push('Employment type');
    if (form.minExperienceYears === null || Number.isNaN(Number(form.minExperienceYears)))
      missing.push('Min experience');
    if (!form.description.trim()) missing.push('Job description');
    if (!form.requirements.trim()) missing.push('Requirements');

    if (missing.length > 0) {
      toast.error(`Please fill all fields before saving: ${missing.join(', ')}.`);
      return;
    }

    // Safety net: a job HR never clicked "Auto-detect" on would otherwise save
    // with zero keywords, silently disabling resume matching for every future
    // applicant. Auto-fill from the JD if the list is still empty at submit —
    // HR's own picks (if any) are never touched.
    const keywords =
      form.keywords.length > 0
        ? form.keywords
        : suggestKeywords({
            requirements: form.requirements,
            description: form.description,
            keyResponsibilities: form.keyResponsibilities,
          });

    const fields = {
      title: capitalizeFirst(form.title.trim()),
      department: form.department,
      location: form.location,
      employmentType: form.employmentType,
      minExperienceYears: Number(form.minExperienceYears),
      salaryMin: form.salaryMin,
      salaryMax: form.salaryMax,
      description: form.description,
      keyResponsibilities: form.keyResponsibilities,
      requirements: form.requirements,
      screeningQuestions: form.screeningQuestions
        .map(q => ({ ...q, text: q.text.trim() }))
        .filter(q => q.text),
      extraQuestionsEnabled: form.extraQuestionsEnabled,
      extraQuestions: form.extraQuestions
        .map(q => ({ ...q, text: q.text.trim() }))
        .filter(q => q.text),
      keywords,
    };

    if (editingJob) {
      // Preserve id, status, and posting history; update the editable fields.
      onUpdateJob({ ...editingJob, ...fields });
      toast.success(`"${fields.title}" updated.`);
    } else {
      setAllocatingId(true);
      let jobId: string;
      try {
        ({ code: jobId } = await allocateJobCode());
      } catch {
        toast.error('Could not reserve a job id. Please try again.');
        setAllocatingId(false);
        return;
      }
      setAllocatingId(false);
      onCreateJob({
        id: jobId,
        ...fields,
        status: 'Open',
        postedBy: 'HR Specialist',
        postedDate: new Date().toISOString().split('T')[0],
      });
      // Only on create: mirror the manually-added screening questions into this
      // role's Must-have / Good-to-have library set (DB) so they can be reused.
      const synced = computeSyncedScreeningBank(
        screeningBanks,
        fields.title,
        fields.screeningQuestions,
      );
      if (synced) {
        (synced.isNew ? createScreeningBank : updateScreeningBank).mutate(synced.bank);
      }
      toast.success(`"${fields.title}" published — copy its public link from the card.`);
    }
    setShowAddForm(false);
    setEditingJob(null);
    setForm(EMPTY_FORM);
  };

  const addQuestion = (importance: QuestionImportance) =>
    setForm(f => ({ ...f, screeningQuestions: [...f.screeningQuestions, newQuestion(importance)] }));
  const updateQuestion = (id: string, patch: Partial<ScreeningQuestion>) =>
    setForm(f => ({
      ...f,
      screeningQuestions: f.screeningQuestions.map(q => (q.id === id ? { ...q, ...patch } : q)),
    }));
  const removeQuestion = (id: string) =>
    setForm(f => ({ ...f, screeningQuestions: f.screeningQuestions.filter(q => q.id !== id) }));

  const addExtraQuestion = () =>
    setForm(f => ({ ...f, extraQuestions: [...f.extraQuestions, newExtraQuestion()] }));
  const updateExtraQuestion = (id: string, patch: Partial<ExtraQuestion>) =>
    setForm(f => ({
      ...f,
      extraQuestions: f.extraQuestions.map(q => (q.id === id ? { ...q, ...patch } : q)),
    }));
  const removeExtraQuestion = (id: string) =>
    setForm(f => ({ ...f, extraQuestions: f.extraQuestions.filter(q => q.id !== id) }));

  // One question editor row (importance is set by the group it lives in).
  const renderQuestion = (q: ScreeningQuestion, idx: number) => (
    <div key={q.id} className="space-y-2.5 rounded-md border border-border bg-secondary/30 p-3">
      <div className="flex items-start gap-2">
        <span className="mt-2.5 font-mono text-[11px] text-muted-foreground">{idx + 1}.</span>
        <Input
          value={q.text}
          onChange={e => updateQuestion(q.id, { text: e.target.value })}
          placeholder="e.g. Do you have 3+ years of React experience?"
          className="flex-1"
        />
        <button
          type="button"
          onClick={() => removeQuestion(q.id)}
          aria-label="Remove question"
          className="mt-1.5 rounded-sm p-1.5 text-muted-foreground hover:bg-accent hover:text-red-600"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 pl-5 sm:grid-cols-2">
        <label className="block">
          <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">Category</span>
          <Select
            value={q.category}
            onChange={e => updateQuestion(q.id, { category: e.target.value as QuestionCategory })}
            className="mt-1 h-8 w-full rounded-sm border border-input bg-secondary/50 px-2 text-xs"
          >
            <option value="Field">Field / skills</option>
            <option value="Cultural Fit">Cultural fit</option>
          </Select>
        </label>
        <label className="block">
          <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">
            Answer type
          </span>
          <Select
            value={q.type ?? 'yesno'}
            onChange={e => {
              const type = e.target.value as QuestionType;
              const patch: Partial<ScreeningQuestion> = { type };
              if (type === 'choice' && !(q.options && q.options.length)) patch.options = ['', ''];
              updateQuestion(q.id, patch);
            }}
            className="mt-1 h-8 w-full rounded-sm border border-input bg-secondary/50 px-2 text-xs"
          >
            <option value="yesno">Yes / No</option>
            <option value="choice">Multiple choice</option>
            <option value="text">Short text</option>
          </Select>
        </label>
      </div>

      {/* per-type answer config */}
      <div className="pl-5">
        {(q.type ?? 'yesno') === 'yesno' && (
          <label className="block max-w-[10rem]">
            <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">
              Passing answer
            </span>
            <Select
              value={q.expectedAnswer ? 'yes' : 'no'}
              onChange={e => updateQuestion(q.id, { expectedAnswer: e.target.value === 'yes' })}
              className="mt-1 h-8 w-full rounded-sm border border-input bg-secondary/50 px-2 text-xs"
            >
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </label>
        )}

        {q.type === 'choice' && (
          <div className="space-y-1.5">
            <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">
              Options
            </span>
            {(q.options ?? []).map((opt, oi) => (
              <div key={oi} className="flex items-center gap-2">
                <Input
                  value={opt}
                  onChange={e =>
                    updateQuestion(q.id, {
                      options: (q.options ?? []).map((o, j) => (j === oi ? e.target.value : o)),
                      expectedOption: q.expectedOption === opt ? e.target.value : q.expectedOption,
                    })
                  }
                  placeholder={`Option ${oi + 1}`}
                  className="h-8 flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateQuestion(q.id, { options: (q.options ?? []).filter((_, j) => j !== oi) })
                  }
                  aria-label="Remove option"
                  className="rounded-sm p-1.5 text-muted-foreground hover:bg-accent hover:text-red-600"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => updateQuestion(q.id, { options: [...(q.options ?? []), ''] })}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-600 hover:text-accent-700"
            >
              <Plus size={12} /> Add option
            </button>
            <label className="block pt-1">
              <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">
                Passing option
              </span>
              <Select
                value={q.expectedOption ?? ''}
                onChange={e => updateQuestion(q.id, { expectedOption: e.target.value })}
                className="mt-1 h-8 w-full rounded-sm border border-input bg-secondary/50 px-2 text-xs"
              >
                <option value="">— select the correct option —</option>
                {(q.options ?? []).filter(Boolean).map((opt, i) => (
                  <option key={i} value={opt}>
                    {opt}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        )}

        {q.type === 'text' && (
          <p className="text-[11px] text-muted-foreground">
            Open text — the candidate types a short answer that HR reviews (not auto-scored).
          </p>
        )}
      </div>
    </div>
  );

  // One extra-question editor row — any answer format, never scored.
  const renderExtraQuestion = (q: ExtraQuestion, idx: number) => (
    <div key={q.id} className="space-y-2.5 rounded-md border border-border bg-secondary/30 p-3">
      <div className="flex items-start gap-2">
        <span className="mt-2.5 font-mono text-[11px] text-muted-foreground">{idx + 1}.</span>
        <Input
          value={q.text}
          onChange={e => updateExtraQuestion(q.id, { text: e.target.value })}
          placeholder="e.g. Which shift can you work?"
          className="flex-1"
        />
        <button
          type="button"
          onClick={() => removeExtraQuestion(q.id)}
          aria-label="Remove question"
          className="mt-1.5 rounded-sm p-1.5 text-muted-foreground hover:bg-accent hover:text-red-600"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 pl-5 sm:grid-cols-2">
        <label className="block">
          <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">
            Answer type
          </span>
          <Select
            value={q.type}
            onChange={e => {
              const type = e.target.value as ExtraQuestionType;
              const needsOptions = type === 'dropdown' || type === 'radio' || type === 'checkbox';
              const patch: Partial<ExtraQuestion> = { type };
              if (needsOptions && !(q.options && q.options.length)) patch.options = ['', ''];
              updateExtraQuestion(q.id, patch);
            }}
            className="mt-1 h-8 w-full rounded-sm border border-input bg-secondary/50 px-2 text-xs"
          >
            <option value="text">Short text</option>
            <option value="dropdown">Dropdown</option>
            <option value="radio">Multiple choice (pick one)</option>
            <option value="checkbox">Checkboxes (pick multiple)</option>
            <option value="truefalse">True / False</option>
          </Select>
        </label>
        <label className="flex cursor-pointer items-center gap-2 pb-1.5 pt-5">
          <input
            type="checkbox"
            checked={q.required ?? false}
            onChange={e => updateExtraQuestion(q.id, { required: e.target.checked })}
            className="h-3.5 w-3.5 shrink-0 accent-accent-600"
          />
          <span className="text-[11px] text-muted-foreground">Required</span>
        </label>
      </div>

      {(q.type === 'dropdown' || q.type === 'radio' || q.type === 'checkbox') && (
        <div className="space-y-1.5 pl-5">
          <span className="font-mono text-[9px] uppercase tracking-wide text-muted-foreground">Options</span>
          {(q.options ?? []).map((opt, oi) => (
            <div key={oi} className="flex items-center gap-2">
              <Input
                value={opt}
                onChange={e =>
                  updateExtraQuestion(q.id, {
                    options: (q.options ?? []).map((o, j) => (j === oi ? e.target.value : o)),
                  })
                }
                placeholder={`Option ${oi + 1}`}
                className="h-8 flex-1 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  updateExtraQuestion(q.id, { options: (q.options ?? []).filter((_, j) => j !== oi) })
                }
                aria-label="Remove option"
                className="rounded-sm p-1.5 text-muted-foreground hover:bg-accent hover:text-red-600"
              >
                <X size={13} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => updateExtraQuestion(q.id, { options: [...(q.options ?? []), ''] })}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-600 hover:text-accent-700"
          >
            <Plus size={12} /> Add option
          </button>
        </div>
      )}

      {q.type === 'text' && (
        <p className="pl-5 text-[11px] text-muted-foreground">
          Open text — the candidate types a short answer.
        </p>
      )}
      {q.type === 'truefalse' && (
        <p className="pl-5 text-[11px] text-muted-foreground">
          The candidate picks True or False.
        </p>
      )}
    </div>
  );

  // Search, sort, and the summary counts (openCount/closedCount/
  // totalApplicants) are now computed server-side by useJobsSearch above -
  // `sortedJobs` is already exactly the current page's matching rows.
  const sel = useTableSelection(sortedJobs.map(j => j.id));
  const pg = usePagination(jobsTotal, {
    page: f.page,
    pageSize: f.pageSize,
    setPage: p => setF({ page: p }),
    setPageSize: s => setF({ pageSize: s, page: 1 }),
  });

  // Sortable column header.
  const SortTh = ({
    k,
    label,
    icon,
    className,
  }: {
    k: SortKey;
    label: string;
    icon?: React.ReactNode;
    className?: string;
  }) => (
    <th
      scope="col"
      className={cn(
        'px-4 py-2.5 font-mono text-[9px] font-bold uppercase tracking-wider text-gray-500',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => toggleSort(k)}
        className="inline-flex cursor-pointer items-center gap-1.5 uppercase transition-colors hover:text-gray-800"
      >
        {icon && <span className="text-gray-400">{icon}</span>}
        {label}
        {sort.key === k ? (
          sort.dir === 'asc' ? (
            <ChevronUp size={11} className="text-accent-600" />
          ) : (
            <ChevronDown size={11} className="text-accent-600" />
          )
        ) : (
          <ChevronsUpDown size={11} className="text-gray-400" />
        )}
      </button>
    </th>
  );

  const stats = [
    { label: 'Total openings', value: totalJobs, dot: 'bg-accent-500' },
    { label: 'Live & open', value: openCount, dot: 'bg-emerald-500' },
    { label: 'Closed / hold', value: closedCount, dot: 'bg-gray-400' },
    { label: 'Applicants', value: totalApplicants, dot: 'bg-purple-500' },
  ];

  // Only true on the very first load - a page/filter/sort change while data
  // is already showing keeps the old page visible (keepPreviousData).
  if (jobsLoading) return <PageLoading />;
  if (jobsError)
    return (
      <QueryError
        title="Could not load job postings"
        description="The job list could not be fetched. Your postings are safe - this is a problem reaching the server."
        onRetry={() => refetchJobs()}
        retrying={jobsFetching}
      />
    );

  return (
    <div className="space-y-5 text-xs select-none">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-md bg-accent-50 text-accent-600 flex items-center justify-center shrink-0">
            <Briefcase size={18} />
          </span>
          <div>
            <h2 className="text-base font-bold text-gray-900 tracking-tight font-display">Job Postings</h2>
            <p className="text-gray-500 text-[11px] max-w-md">
              Publish a role, share its public link, and collect applications straight into your candidate
              pipeline.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <RefreshButton queryKeys={[qk.jobs.all, qk.candidates.all]} title="Refresh job postings" />
          <div className="relative">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500">
              <Search size={14} />
            </span>
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search jobs…"
              className="w-44 sm:w-56 pl-8 pr-3 py-2 text-xs bg-surface border border-line rounded-md focus:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 transition"
            />
          </div>
          <button
            id="btn-post-job"
            onClick={openCreate}
            className="bg-accent-600 hover:bg-accent-700 text-white h-9 px-3.5 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer transition text-xs font-semibold shrink-0 shadow-2xs"
          >
            <Plus size={15} /> Post New Job
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map(s => (
          <div key={s.label} className="bg-surface border border-line rounded-md px-4 py-3 shadow-2xs">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-gray-500">
              <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
              {s.label}
            </div>
            <p className="text-xl font-bold text-gray-900 mt-1 tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Job cards grid */}
      {totalJobs === 0 ? (
        <div className="bg-surface border border-dashed border-line-strong rounded-lg py-16 flex flex-col items-center gap-3 text-center px-6">
          <span className="w-14 h-14 rounded-lg bg-accent-50 text-accent-500 flex items-center justify-center">
            <Briefcase size={26} />
          </span>
          <p className="font-bold text-gray-700 text-sm">No job postings yet</p>
          <p className="text-[11px] text-gray-500 max-w-xs">
            Post your first opening to generate a shareable public apply link.
          </p>
          <button
            onClick={openCreate}
            className="mt-1 bg-accent-600 hover:bg-accent-700 text-white h-9 px-3.5 rounded-md inline-flex items-center gap-1.5 cursor-pointer transition text-xs font-semibold"
          >
            <Plus size={14} /> Post New Job
          </button>
        </div>
      ) : (
        <>
          <SelectionBar count={sel.count} onClear={sel.clear} />
          <Table minWidth={860}>
            <THead>
              <Th
                select
                checked={sel.allSelected}
                indeterminate={sel.someSelected}
                onToggle={sel.toggleAll}
              />
              <SortTh k="title" label="Role" icon={<BriefcaseIcon size={11} />} />
              <Th icon={<MapPin size={11} />}>Location</Th>
              <Th icon={<ListChecks size={11} />}>Type</Th>
              <SortTh k="exp" label="Exp." icon={<Gauge size={11} />} className="text-center" />
              <SortTh k="salary" label="CTC" icon={<Wallet size={11} />} />
              <SortTh k="status" label="Status" icon={<Flag size={11} />} />
              <SortTh k="applicants" label="Applicants" icon={<Users size={11} />} className="text-center" />
              <Th align="right">Actions</Th>
            </THead>
            <TBody>
              {sortedJobs.map(job => {
                const count = job.applicantCount;
                return (
                  <Tr key={job.id} selected={sel.isSelected(job.id)} onClick={() => openApplicants(job.id)}>
                    <Td select checked={sel.isSelected(job.id)} onToggle={() => sel.toggle(job.id)} />
                    <Td>
                      <div className="text-[13px] font-bold text-gray-900">{job.title}</div>
                      <div className="font-mono text-[10px] text-gray-500">
                        {job.id} · {job.department}
                      </div>
                    </Td>
                    <Td className="text-[11px] text-gray-600">
                      <span className="flex items-center gap-1">
                        <MapPin size={11} className="shrink-0 text-gray-500" /> {job.location}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap text-[11px] text-gray-600">{job.employmentType}</Td>
                    <Td align="center" className="whitespace-nowrap font-mono text-[11px] text-gray-600">
                      {job.minExperienceYears}+ yrs
                    </Td>
                    <Td className="whitespace-nowrap font-mono text-[11px] font-semibold text-accent-700">
                      {job.salaryMin} – {job.salaryMax}
                    </Td>
                    <Td>
                      <TagPill color={jobStatusColor(job.status)}>{job.status}</TagPill>
                    </Td>
                    <Td align="center">
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          openApplicants(job.id);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-gray-700 transition hover:text-accent-700"
                        title="View applicants for this role"
                      >
                        <Users size={12} className="text-accent-600" />
                        {count}
                      </button>
                    </Td>
                    <Td align="right">
                      <div className="flex justify-end" onClick={e => e.stopPropagation()}>
                        <ActionMenu
                          items={[
                            {
                              key: 'edit',
                              label: 'Edit posting',
                              icon: <Pencil size={14} />,
                              onClick: () => openEdit(job),
                            },
                            {
                              key: 'copy',
                              label: copiedId === job.id ? 'Link copied' : 'Copy public link',
                              icon: <Link2 size={14} />,
                              onClick: () => copyLink(job.id),
                            },
                            {
                              key: 'view',
                              label: 'View posting',
                              icon: <ExternalLink size={14} />,
                              onClick: () => window.open(publicUrl(job.id), '_blank', 'noopener,noreferrer'),
                            },
                            {
                              key: 'toggle',
                              label: job.status === 'Open' ? 'Close posting' : 'Activate posting',
                              icon: job.status === 'Open' ? <Pause size={14} /> : <Play size={14} />,
                              onClick: () => onSetStatus(job.id, job.status === 'Open' ? 'Closed' : 'Open'),
                            },
                            {
                              key: 'hold',
                              label: job.status === 'On Hold' ? 'Resume posting' : 'Put on hold',
                              icon: <PauseCircle size={14} />,
                              onClick: () =>
                                onSetStatus(job.id, job.status === 'On Hold' ? 'Open' : 'On Hold'),
                            },
                            {
                              key: 'delete',
                              label: 'Delete posting',
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onClick: () =>
                                toast.confirm({
                                  title: `Delete "${job.title}"?`,
                                  description: 'This cannot be undone.',
                                  confirmLabel: 'Delete',
                                  onConfirm: () => onDeleteJob(job.id),
                                }),
                            },
                          ]}
                        />
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
          <Pagination
            totalItems={jobsTotal}
            pageSize={pg.pageSize}
            page={pg.page}
            onPageChange={pg.setPage}
            onPageSizeChange={pg.setPageSize}
            itemLabel="jobs"
          />
        </>
      )}

      {/* Create / edit job modal */}
      <Dialog
        open={showAddForm}
        onOpenChange={open => {
          setShowAddForm(open);
          if (!open) setEditingJob(null);
        }}
      >
        <DialogContent className="flex max-h-[90vh] w-[min(96vw,72rem)] max-w-[72rem] sm:max-w-[72rem] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b border-border px-6 py-4 text-left">
            <DialogTitle className="font-mono text-xs font-bold uppercase tracking-wider text-gray-900">
              {editingJob ? `Edit Job Posting — ${editingJob.id}` : 'Publish a New Job Opening'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreate} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-8 overflow-y-auto px-6 py-6">
              {/* Role */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Role</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">Title, team and location.</p>
                </div>
                <div className="md:col-span-2">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Label htmlFor="job-title" className="text-sm font-medium">
                        Job title <span className="text-accent-600">*</span>
                      </Label>
                      <Input
                        id="job-title"
                        placeholder="e.g. Senior React Engineer"
                        value={form.title}
                        onChange={e => setForm({ ...form, title: capitalizeFirst(e.target.value) })}
                        className="mt-2"
                        required
                      />
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Department</Label>
                      <EditableSelect
                        value={form.department}
                        onChange={v => setForm({ ...form, department: v })}
                        options={org.departments}
                        onAdd={v => org.add('departments', v)}
                        placeholder="Select department"
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="job-location" className="text-sm font-medium">
                        Location
                      </Label>
                      <EditableSelect
                        value={form.location}
                        onChange={v => setForm({ ...form, location: v })}
                        options={org.locations}
                        onAdd={v => org.add('locations', v)}
                        placeholder="Select location"
                        className="mt-2"
                      />
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Pick an office, or add one that isn&apos;t listed yet.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Details */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Details</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Employment terms and compensation.
                  </p>
                </div>
                <div className="md:col-span-2">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <Label className="text-sm font-medium">Employment type</Label>
                      <Select
                        value={form.employmentType}
                        onChange={e =>
                          setForm({ ...form, employmentType: e.target.value as Job['employmentType'] })
                        }
                        className="mt-2 h-9 w-full rounded-sm border border-input bg-secondary/50 px-3 text-sm shadow-xs"
                      >
                        <option value="Full-time">Full-time</option>
                        <option value="Part-time">Part-time</option>
                        <option value="Contract">Contract</option>
                        <option value="Internship">Internship</option>
                        <option value="Temporary">Temporary</option>
                      </Select>
                      {/* No manual override — Internship always drops the
                          employment-history fields on the apply form (see
                          ApplyForm.tsx); a stale checkbox value could never go
                          out of sync with the employment type this way. */}
                      {form.employmentType === 'Internship' && (
                        <p className="mt-1.5 text-[10.5px] leading-snug text-gray-500">
                          Interns aren&apos;t asked for current title, CTC, experience or notice
                          period on the apply form.
                        </p>
                      )}
                    </div>
                    <div>
                      <Label htmlFor="job-exp" className="text-sm font-medium">
                        Min exp. (yrs) <span className="text-accent-600">*</span>
                      </Label>
                      <Input
                        id="job-exp"
                        type="number"
                        min={0}
                        value={form.minExperienceYears}
                        onChange={e => setForm({ ...form, minExperienceYears: Number(e.target.value) })}
                        className="mt-2"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="job-smin" className="text-sm font-medium">
                        CTC — min
                      </Label>
                      <Input
                        id="job-smin"
                        placeholder="e.g. 12 LPA"
                        value={form.salaryMin}
                        onChange={e => setForm({ ...form, salaryMin: e.target.value })}
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="job-smax" className="text-sm font-medium">
                        CTC — max
                      </Label>
                      <Input
                        id="job-smax"
                        placeholder="e.g. 18 LPA"
                        value={form.salaryMax}
                        onChange={e => setForm({ ...form, salaryMax: e.target.value })}
                        className="mt-2"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Job description */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Job Description</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    The full JD — role overview, responsibilities, and what success looks like.
                  </p>
                </div>
                <div className="space-y-4 md:col-span-2">
                  <div>
                    <Label htmlFor="job-desc" className="text-sm font-medium">
                      Job description (JD) <span className="text-accent-600">*</span>
                    </Label>
                    <Textarea
                      id="job-desc"
                      placeholder="Paste or write the full job description — about the role, responsibilities, team, impact, and who you're looking for…"
                      value={form.description}
                      onChange={e => setForm({ ...form, description: e.target.value.slice(0, 2000) })}
                      rows={10}
                      maxLength={2000}
                      className="mt-2"
                      required
                    />
                    <p className="mt-1 text-right text-[11px] font-mono text-muted-foreground">
                      {form.description.length}/2000
                    </p>
                  </div>
                  <div>
                    <Label htmlFor="job-resp" className="text-sm font-medium">
                      Key Responsibilities (one per line)
                    </Label>
                    <Textarea
                      id="job-resp"
                      placeholder={'Own the monthly close and reporting\nManage AP/AR and reconciliations\n…'}
                      value={form.keyResponsibilities}
                      onChange={e => setForm({ ...form, keyResponsibilities: e.target.value })}
                      rows={3}
                      className="mt-2"
                    />
                  </div>
                  <div>
                    <Label htmlFor="job-req" className="text-sm font-medium">
                      Requirements (one per line) <span className="text-accent-600">*</span>
                    </Label>
                    <Textarea
                      id="job-req"
                      placeholder={'5+ years React experience\nStrong system design skills\n…'}
                      value={form.requirements}
                      onChange={e => setForm({ ...form, requirements: e.target.value })}
                      rows={3}
                      className="mt-2"
                      required
                    />
                  </div>
                </div>
              </div>

              <Separator />

              {/* Keywords — an applicant's resume is checked against these on apply */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Keywords</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Skills/tech terms an applicant&apos;s resume is checked against on apply — shown as
                    a match count (e.g. &quot;10/12&quot;) in the candidate list.
                  </p>
                </div>
                <div className="space-y-2.5 md:col-span-2">
                  <div className="flex items-center gap-2">
                    <Input
                      value={keywordInput}
                      onChange={e => setKeywordInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addKeyword(keywordInput);
                        }
                      }}
                      placeholder="Type a keyword and press Enter — e.g. React, Roblox, Lua"
                      className="flex-1"
                    />
                    <Button type="button" variant="outline" size="sm" onClick={() => addKeyword(keywordInput)}>
                      <Plus size={13} /> Add
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={autoDetectKeywords}>
                      <Sparkles size={13} /> Auto-detect from JD
                    </Button>
                  </div>
                  {form.keywords.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {form.keywords.map(k => (
                        <span
                          key={k}
                          className="inline-flex items-center gap-1 rounded-full border border-accent-200 bg-accent-50 py-1 pl-2.5 pr-1.5 text-[11.5px] font-medium text-accent-700"
                        >
                          <Tag size={10} /> {k}
                          <button
                            type="button"
                            onClick={() => removeKeyword(k)}
                            aria-label={`Remove ${k}`}
                            className="ml-0.5 rounded-full p-0.5 hover:bg-accent-100"
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11.5px] text-muted-foreground">
                      No keywords yet — optional, but lets the candidate list show a resume match score.
                    </p>
                  )}
                </div>
              </div>

              <Separator />

              {/* Screening questions */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Screening questions</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Add as many <span className="font-medium">must-have</span> and{' '}
                    <span className="font-medium">good-to-have</span> questions as you like. Each candidate is
                    auto-rated <span className="font-medium">Fit / Borderline / Unfit</span> — a failed
                    must-have means Unfit.
                  </p>
                </div>
                <div className="space-y-5 md:col-span-2">
                  {/* Reuse a saved Must-have/Good-to-have set from the Question Library */}
                  <div className="rounded-md border border-border bg-secondary/20 p-3">
                    <label className="text-xs font-semibold text-foreground">
                      Reuse a saved screening set
                    </label>
                    <p className="mb-2 mt-0.5 text-[11px] text-muted-foreground">
                      Pick a role&apos;s set from the Question Library to attach its questions — you can still
                      edit them below.
                    </p>
                    {screeningBanks.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">
                        No screening sets yet — create one in Question Library → Must-have &amp; Good-to-have.
                      </p>
                    ) : (
                      <Select
                        value={screeningSetId}
                        onChange={e => applyScreeningSet(e.target.value)}
                        className="h-8 w-full rounded-sm border border-input bg-secondary/50 px-2 text-xs"
                        placeholder="Select a screening set"
                      >
                        <option value="">— None (add manually) —</option>
                        {screeningBanks.map(b => (
                          <option key={b.id} value={b.id}>
                            {b.roleName} ({b.mustHave.length} must-have · {b.goodToHave.length} good-to-have)
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>

                  {(
                    [
                      { key: 'Must Have', label: 'Must-have' },
                      { key: 'Good to Have', label: 'Good to have' },
                    ] as const
                  ).map(group => {
                    const items = form.screeningQuestions.filter(q => q.importance === group.key);
                    return (
                      <div key={group.key} className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent-600">
                            {group.label} questions
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => addQuestion(group.key)}
                          >
                            <Plus size={14} /> Add
                          </Button>
                        </div>
                        {items.length === 0 ? (
                          <p className="rounded-md border border-dashed border-border bg-secondary/20 px-3 py-3 text-center text-xs text-muted-foreground">
                            No {group.label.toLowerCase()} questions yet.
                          </p>
                        ) : (
                          items.map((q, idx) => renderQuestion(q, idx))
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <Separator />

              {/* Extra questions — off by default, separate from screening.
                  Any answer format, any number, never scored. */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div>
                  <h2 className="font-semibold text-foreground">Extra questions</h2>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    Off by default. Add any extra questions this role needs on the apply form —
                    purely informational, these never affect the auto-computed Fit rating.
                  </p>
                </div>
                <div className="space-y-3 md:col-span-2">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-secondary/20 p-3">
                    <input
                      type="checkbox"
                      checked={form.extraQuestionsEnabled}
                      onChange={e => setForm({ ...form, extraQuestionsEnabled: e.target.checked })}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-accent-600"
                    />
                    <span className="text-xs font-semibold text-foreground">
                      Ask applicants extra questions
                      <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                        Text, dropdown, multiple choice, checkboxes or true/false — any format, as
                        many questions as you like.
                      </span>
                    </span>
                  </label>

                  {form.extraQuestionsEnabled && (
                    <div className="space-y-2.5">
                      {form.extraQuestions.length === 0 ? (
                        <p className="rounded-md border border-dashed border-border bg-secondary/20 px-3 py-3 text-center text-xs text-muted-foreground">
                          No extra questions yet.
                        </p>
                      ) : (
                        form.extraQuestions.map((q, idx) => renderExtraQuestion(q, idx))
                      )}
                      <Button type="button" variant="outline" size="sm" onClick={addExtraQuestion}>
                        <Plus size={14} /> Add question
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <DialogFooter className="shrink-0 border-t border-border px-6 py-4">
              <Button type="button" variant="outline" onClick={() => setShowAddForm(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={allocatingId}>
                {allocatingId ? 'Reserving id…' : editingJob ? 'Save changes' : 'Publish Job & Get Link'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default JobListView;
