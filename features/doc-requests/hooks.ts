'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BankDetails, DocRequest } from '@/types';
import { repositories } from '@/lib/api/repositories';
import { qk } from '@/lib/query/keys';
import { sendTestEmail } from '@/lib/api/notifications';
import { extractSubmissionFields, reviewSubmission } from '@/lib/api/doc-requests';
import { nowISO, randomToken } from '@/lib/utils';
import {
  DEFAULT_REQUIRED_DOC_TYPES,
  BANK_DOC_TYPE,
  requiredFileDocTypes,
  needsBank,
  docPortalPath,
  DOC_REQUEST_TTL_HOURS,
} from '@/lib/onboarding-docs';

export function useDocRequests() {
  // Candidates upload from their own session, so this session's own
  // mutations (create/verify/verifyBank/reactivate/extract — all below)
  // can't invalidate this cache for THEIR action: a fresh candidate upload
  // never fires one of those. Polling is the only way to see it land.
  //
  // But it only needs to run while something could actually still change
  // outside this session: a live (unexpired) request sitting at 'Pending'
  // is the one state a candidate's own upload can move without any HR
  // mutation firing here. Once every request is Submitted/Verified/expired,
  // nothing is left for a candidate to do that this session wouldn't
  // already see via its own invalidate() calls — see docs/PERFORMANCE_AUDIT.md
  // P0-3/P1-7 for why the previous unconditional refetchOnMount:'always' +
  // 20s-forever poll (re-downloading the whole table on every mount of
  // every component below) was the bigger problem, not this hook's freshness.
  return useQuery({
    queryKey: qk.docRequests.all,
    queryFn: () => repositories.docRequests.list(),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: query => {
      const data = query.state.data ?? [];
      const awaitingCandidateUpload = data.some(r => r.status === 'Pending' && isDocRequestLive(r));
      return awaitingCandidateUpload ? 20_000 : false;
    },
  });
}

/** Is this request still within its 24h window? */
export function isDocRequestLive(req: DocRequest): boolean {
  return new Date(req.expiresAt).getTime() > Date.now();
}

export function useDocRequestMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: qk.docRequests.all });

  // Create a 24h request and email the candidate their secure upload link.
  // On a resend, `prior` carries the existing request so already-verified
  // (locked) documents survive — they are NOT wiped, and the candidate sees
  // them locked on the fresh link instead of being asked to re-upload.
  const create = useMutation({
    mutationFn: async (input: {
      candidateId: string;
      candidateName: string;
      email: string;
      role?: string;
      prior?: DocRequest;
      /** Items HR ticked in the picker; defaults to the standard set. */
      requiredDocs?: string[];
      /** HR's answer to "is this their first job". Seeds the portal, where the
       *  candidate can still correct it. */
      isFresher?: boolean;
      // When true, only create/reuse the request + return the link — the caller
      // sends its own (editable) email instead of the built-in template.
      skipEmail?: boolean;
      /** Who candidateId/candidateName refer to. Defaults to 'candidate'. */
      entityType?: 'candidate' | 'employee';
    }) => {
      const requiredDocs = input.requiredDocs?.length ? input.requiredDocs : DEFAULT_REQUIRED_DOC_TYPES;
      const expiresAt = new Date(Date.now() + DOC_REQUEST_TTL_HOURS * 3600 * 1000).toISOString();

      // Reuse an existing live request for this candidate so "Resend" re-emails the
      // SAME link (and extends its window) instead of spawning empty duplicates the
      // candidate's uploads won't show up on. Only mint a new token if none is live.
      // Exclude the signed-offer link (kind='signed-offer') — it only accepts the
      // signed offer letter, not the joining documents.
      const existing = (qc.getQueryData<DocRequest[]>(qk.docRequests.all) ?? [])
        .filter(r => r.candidateId === input.candidateId && r.kind !== 'signed-offer')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const live = existing.find(r => new Date(r.expiresAt).getTime() > Date.now());

      // Employee requests always reuse the SAME link — even after it's
      // expired — so HR never has to send a new URL for the same person; a
      // later "Request docs" (e.g. asking for Bank details after Aadhaar/PAN
      // were already requested) just ADDS to what's already on that link
      // rather than replacing it, so nothing already asked for gets dropped.
      const employeeReuseTarget = input.entityType === 'employee' ? (live ?? existing[0]) : undefined;

      let request: DocRequest;
      if (employeeReuseTarget) {
        const mergedDocs = Array.from(new Set([...(employeeReuseTarget.requiredDocs ?? []), ...requiredDocs]));
        const fileDocs = requiredFileDocTypes(mergedDocs);
        const submissions = employeeReuseTarget.submissions ?? [];
        const allVerified =
          fileDocs.length > 0 && fileDocs.every(rt => submissions.some(s => s.docType === rt && s.status === 'Verified'));
        const bankOk = !mergedDocs.includes(BANK_DOC_TYPE) || employeeReuseTarget.bankDetails?.status === 'Verified';
        // Only downgrade a previously-Verified request when the merge adds
        // something not yet covered — never clobber an in-progress Submitted.
        const status =
          employeeReuseTarget.status === 'Verified' && !(allVerified && bankOk)
            ? 'Pending'
            : employeeReuseTarget.status;
        request = {
          ...employeeReuseTarget,
          email: input.email || employeeReuseTarget.email,
          role: input.role ?? employeeReuseTarget.role,
          entityType: 'employee',
          requiredDocs: mergedDocs,
          status,
          expiresAt,
        };
        await repositories.docRequests.patch(employeeReuseTarget.id, {
          email: request.email,
          role: request.role,
          entityType: 'employee',
          requiredDocs: mergedDocs,
          status,
          expiresAt,
        });
      } else if (live) {
        // Re-requesting also updates what's asked for, so HR can add or drop
        // items on an existing link.
        //
        // Including dropping one the candidate has already uploaded. That used
        // to be forced back in, because the panel rendered a card per
        // requiredDocs and a dropped type had nothing to render into - the file
        // stayed on the record and in storage, visible on no screen. The panel
        // now keeps a card for anything on file whether it is still asked for
        // or not, so the selection can be taken at face value: what HR ticks is
        // what the link asks for, and what was already sent stays reviewable.
        const isFresher = input.isFresher ?? live.isFresher;
        request = {
          ...live,
          email: input.email || live.email,
          role: input.role ?? live.role,
          requiredDocs,
          isFresher,
          expiresAt,
        };
        await repositories.docRequests.patch(live.id, {
          email: request.email,
          role: request.role,
          requiredDocs,
          isFresher,
          expiresAt,
        });
      } else if (input.entityType === 'employee') {
        request = {
          id: randomToken('DOC'),
          candidateId: input.candidateId,
          candidateName: input.candidateName,
          email: input.email,
          role: input.role,
          entityType: 'employee',
          requiredDocs,
          submissions: [],
          status: 'Pending',
          createdAt: nowISO(),
          expiresAt,
        };
        await repositories.docRequests.create(request);
      } else {
        // New link: carry the previous request's uploads + bank details across,
        // so the candidate isn't asked to re-upload what they already sent.
        //
        // Every submission moves, not only the verified ones. Carrying verified
        // uploads alone stranded the rest on the old record: still stored, but
        // reachable from no screen, because both the panel and the stepper show
        // a single request. A candidate who uploaded eight documents and had
        // one verified before the link was re-issued appeared to have sent one.
        const prior = input.prior ?? existing[0];
        const carried = prior?.submissions ?? [];
        const bank = prior?.bankDetails;
        // The uploads travel to the new link, but they no longer drag their
        // types back into requiredDocs - see the live branch above. A carried
        // upload of something HR has since dropped stays on the record and
        // stays reviewable; it is simply not asked for again.
        // Only the required file items gate completion (optional ones like the
        // "current offer letter" don't); bank is judged separately, when requested.
        // Status is checked explicitly - `carried` holds every submission now,
        // not just the verified ones, so presence alone no longer means cleared.
        const fileDocs = requiredFileDocTypes(requiredDocs);
        const allVerified =
          fileDocs.length > 0 &&
          fileDocs.every(rt =>
            carried.some(s => s.docType === rt && s.status === 'Verified'),
          );
        const bankOk = !requiredDocs.includes(BANK_DOC_TYPE) || bank?.status === 'Verified';
        request = {
          id: randomToken('DOC'),
          candidateId: input.candidateId,
          candidateName: input.candidateName,
          email: input.email,
          role: input.role,
          requiredDocs,
          // Carried from the previous link when HR did not say either way, so
          // a resend never silently un-declares a fresher.
          isFresher: input.isFresher ?? prior?.isFresher,
          submissions: carried,
          bankDetails: bank,
          references: prior?.references,
          status: allVerified && bankOk ? 'Verified' : 'Pending',
          createdAt: nowISO(),
          expiresAt,
        };
        await repositories.docRequests.create(request);
      }

      const link = `${window.location.origin}${docPortalPath(request.id)}`;
      let emailed = false;
      let emailReason: string | undefined;
      if (input.email && !input.skipEmail) {
        const res = await sendTestEmail({
          to: input.email,
          candidateName: input.candidateName,
          template: 'doc_request',
          testUrl: link,
          position: input.role,
          candidateId: input.candidateId,
        }).catch(() => ({ sent: false, reason: undefined } as { sent: boolean; reason?: string }));
        emailed = res.sent;
        emailReason = res.reason;
      }
      return { request, link, emailed, emailReason };
    },
    onSuccess: invalidate,
  });

  // HR marks one submitted document Verified or Rejected (with a reason), and
  // saves any corrections to its OCR-extracted values in the same call.
  //
  // This goes through a session-guarded endpoint rather than the generic PATCH:
  // that route is public (the request id IS the candidate's portal token), so
  // approving a document there would be something the candidate could do too.
  // The server also owns the "all required docs verified" recompute now.
  const verify = useMutation({
    mutationFn: (input: {
      request: DocRequest;
      docType: string;
      status: 'Verified' | 'Rejected';
      reason?: string;
      fields?: Record<string, string>;
    }) =>
      reviewSubmission({
        requestId: input.request.id,
        docType: input.docType,
        status: input.status,
        reason: input.reason,
        fields: input.fields,
      }),
    onSuccess: invalidate,
  });

  // Reads the uploaded image and pre-fills its values. On demand rather than at
  // upload time - OCR is CPU-heavy and the upload endpoint is public.
  const extract = useMutation({
    mutationFn: (input: { requestId: string; docType: string }) =>
      extractSubmissionFields(input.requestId, input.docType),
    onSuccess: invalidate,
  });

  // HR verifies (or rejects) the submitted bank details, like a document.
  const verifyBank = useMutation({
    mutationFn: async (input: { request: DocRequest; status: 'Verified' | 'Rejected'; reason?: string }) => {
      const bank: BankDetails = {
        ...(input.request.bankDetails as BankDetails),
        status: input.status,
        reviewReason: input.reason,
        reviewedAt: nowISO(),
      };
      const allDocsVerified = requiredFileDocTypes(input.request.requiredDocs).every(
        rt => input.request.submissions.find(s => s.docType === rt)?.status === 'Verified',
      );
      const bankVerified = input.status === 'Verified';
      const status =
        allDocsVerified && bankVerified
          ? 'Verified'
          : input.request.status === 'Verified'
            ? 'Submitted'
            : input.request.status;
      return repositories.docRequests.patch(input.request.id, { bankDetails: bank, status });
    },
    onSuccess: invalidate,
  });

  // Reactivate an expired link by extending its window by `hours` from now (the
  // token/URL stays the same, so a link already in the candidate's inbox works
  // again — no new email needed).
  const reactivate = useMutation({
    mutationFn: ({ id, hours }: { id: string; hours: number }) =>
      repositories.docRequests.patch(id, {
        expiresAt: new Date(Date.now() + Math.max(1, hours) * 3600 * 1000).toISOString(),
      }),
    onSuccess: invalidate,
  });

  return { create, verify, verifyBank, reactivate, extract };
}
