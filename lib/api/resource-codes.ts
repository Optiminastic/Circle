/**
 * Server-side id allocation for candidates, interviews and jobs.
 *
 * These ids are the primary key of their table, so they are minted server-side
 * from a Postgres sequence (see circle-be's app/services/resource_codes.py)
 * rather than generated in the browser. The old client-side
 * `randomId('CAN', 900, 100)` / `randomId('INT')` / `randomId('JOB', 9000, 1000)`
 * drew a random number with no uniqueness check, which silently overwrote an
 * existing candidate/interview/job on a collision — see
 * docs/INCIDENT_ID_COLLISION.md. Same fix, same reasoning as
 * lib/api/employee-codes.ts, generalized to a shared endpoint.
 */

import { http } from '@/lib/http/client';

export interface AllocatedCode {
  code: string;
}

function allocate(resource: 'candidates' | 'interviews' | 'jobs'): Promise<AllocatedCode> {
  return http.post<AllocatedCode>(`/resource-codes/allocate/${resource}`, {});
}

/** Reserve the next candidate id. Each call returns a distinct, unused id. */
export const allocateCandidateCode = () => allocate('candidates');

/** Reserve the next interview id. Each call returns a distinct, unused id. */
export const allocateInterviewCode = () => allocate('interviews');

/** Reserve the next job id. Each call returns a distinct, unused id. */
export const allocateJobCode = () => allocate('jobs');
