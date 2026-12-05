import type { UserProfile } from '../types/index.ts';
import { INDIAN_STATES_AND_DISTRICTS } from './scoring.ts';

export interface StudentCensusRecord {
  uid: string;
  studentName: string;
  studentId: string;
  state: string;
  district: string;
  targetExam: string;
  createdAt: string;
  source: 'firebase' | 'server' | 'local' | 'merged';
}

export interface DistrictCountSummary {
  state: string;
  district: string;
  count: number;
}

export interface StateCountSummary {
  state: string;
  studentCount: number;
  districtsCount: number;
  districts: DistrictCountSummary[];
}

export interface StudentCensusAggregation {
  totalStudents: number;
  totalStates: number;
  totalDistricts: number;
  students: StudentCensusRecord[];
  stateBreakdown: StateCountSummary[];
  districtBreakdown: DistrictCountSummary[];
}

export interface StudentCensusFilter {
  search?: string;
  state?: string;
  district?: string;
}

const CANONICAL_STATE_LOOKUP = new Map<string, string>(
  Object.keys(INDIAN_STATES_AND_DISTRICTS).map((st) => [st.trim().toLowerCase(), st])
);

function normalizeWhitespace(value: string | undefined | null): string {
  return (value || '').trim().replace(/\s+/g, ' ');
}

function normalizeLabel(value: string | undefined | null, fallback: string): string {
  const cleaned = normalizeWhitespace(value);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeIndianStateName(value: string | undefined | null): string {
  const cleaned = normalizeWhitespace(value);
  if (!cleaned) return 'Unspecified State';
  const canonical = CANONICAL_STATE_LOOKUP.get(cleaned.toLowerCase());
  return canonical || cleaned;
}

/**
 * Deduplicates and aggregates student accounts from Firebase Firestore, shared Server Directory, and local registration store.
 * Never counts admin/analyst/contentAdmin staff accounts as students.
 */
export function buildStudentCensus(
  cloudUsers: UserProfile[] = [],
  localUsers: UserProfile[] = [],
  serverUsers: UserProfile[] = []
): StudentCensusAggregation {
  const deduped = new Map<string, StudentCensusRecord>();

  const ingest = (
    profile: UserProfile | null | undefined,
    source: 'firebase' | 'server' | 'local'
  ) => {
    if (!profile) return;
    if (profile.role && profile.role !== 'student') return;

    const studentId = normalizeLabel(profile.studentId, profile.uid || 'COC-STUDENT');
    const studentName = normalizeLabel(profile.fullName, 'Student Candidate');
    const rawState = normalizeWhitespace(profile.address?.state);
    const state = rawState ? normalizeIndianStateName(rawState) : 'Unspecified State';
    const district = normalizeLabel(profile.address?.district, 'Unspecified District');
    const targetExam = normalizeLabel(profile.examTarget, 'SSC CGL / CHSL');
    const key =
      studentId && studentId !== 'COC-STUDENT'
        ? `sid:${studentId.toLowerCase()}`
        : profile.email && profile.email.trim().length > 0
        ? `email:${profile.email.trim().toLowerCase()}`
        : `uid:${(profile.uid || studentName).toLowerCase()}`;

    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, {
        uid: profile.uid || studentId,
        studentName,
        studentId,
        state,
        district,
        targetExam,
        createdAt: profile.createdAt || '',
        source,
      });
    } else if (existing.source !== source) {
      deduped.set(key, {
        ...existing,
        studentName:
          existing.studentName === 'Student Candidate' ? studentName : existing.studentName,
        state: existing.state === 'Unspecified State' ? state : existing.state,
        district: existing.district === 'Unspecified District' ? district : existing.district,
        source: 'merged',
      });
    }
  };

  for (const u of cloudUsers) ingest(u, 'firebase');
  for (const u of serverUsers) ingest(u, 'server');
  for (const u of localUsers) ingest(u, 'local');

  const students = Array.from(deduped.values()).sort((a, b) =>
    a.studentName.localeCompare(b.studentName)
  );

  const stateMap = new Map<
    string,
    { studentCount: number; districtMap: Map<string, number> }
  >();
  const flatDistrictMap = new Map<string, DistrictCountSummary>();

  for (const s of students) {
    let stEntry = stateMap.get(s.state);
    if (!stEntry) {
      stEntry = { studentCount: 0, districtMap: new Map<string, number>() };
      stateMap.set(s.state, stEntry);
    }
    stEntry.studentCount += 1;
    stEntry.districtMap.set(s.district, (stEntry.districtMap.get(s.district) || 0) + 1);

    const flatKey = `${s.state.toLowerCase()}||${s.district.toLowerCase()}`;
    const existingDist = flatDistrictMap.get(flatKey);
    if (existingDist) {
      existingDist.count += 1;
    } else {
      flatDistrictMap.set(flatKey, {
        state: s.state,
        district: s.district,
        count: 1,
      });
    }
  }

  const stateBreakdown: StateCountSummary[] = Array.from(stateMap.entries())
    .map(([state, data]) => {
      const districts: DistrictCountSummary[] = Array.from(data.districtMap.entries())
        .map(([district, count]) => ({ state, district, count }))
        .sort((a, b) => b.count - a.count || a.district.localeCompare(b.district));
      return {
        state,
        studentCount: data.studentCount,
        districtsCount: districts.length,
        districts,
      };
    })
    .sort((a, b) => b.studentCount - a.studentCount || a.state.localeCompare(b.state));

  const districtBreakdown = Array.from(flatDistrictMap.values()).sort(
    (a, b) => b.count - a.count || a.state.localeCompare(b.state) || a.district.localeCompare(b.district)
  );

  return {
    totalStudents: students.length,
    totalStates: stateBreakdown.length,
    totalDistricts: districtBreakdown.length,
    students,
    stateBreakdown,
    districtBreakdown,
  };
}

export function filterStudentCensus(
  students: StudentCensusRecord[],
  filters: StudentCensusFilter
): StudentCensusRecord[] {
  const q = normalizeWhitespace(filters.search).toLowerCase();
  const st =
    filters.state && filters.state !== 'all'
      ? normalizeIndianStateName(filters.state).toLowerCase()
      : null;
  const dist =
    filters.district && filters.district !== 'all'
      ? normalizeWhitespace(filters.district).toLowerCase()
      : null;

  return students.filter((s) => {
    if (st && normalizeIndianStateName(s.state).toLowerCase() !== st) return false;
    if (dist && normalizeWhitespace(s.district).toLowerCase() !== dist) return false;
    if (!q) return true;
    return (
      s.studentName.toLowerCase().includes(q) ||
      s.studentId.toLowerCase().includes(q) ||
      s.state.toLowerCase().includes(q) ||
      s.district.toLowerCase().includes(q)
    );
  });
}

export function formatStudentCensusCsv(students: StudentCensusRecord[]): string {
  const header = 'Student Name,Student ID,State,District,Target Exam,Source';
  const rows = students.map((s) =>
    [
      `"${s.studentName.replace(/"/g, '""')}"`,
      `"${s.studentId.replace(/"/g, '""')}"`,
      `"${s.state.replace(/"/g, '""')}"`,
      `"${s.district.replace(/"/g, '""')}"`,
      `"${s.targetExam.replace(/"/g, '""')}"`,
      `"${s.source}"`,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
