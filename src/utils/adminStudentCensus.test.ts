import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudentCensus,
  filterStudentCensus,
  formatStudentCensusCsv,
} from './adminStudentCensus.ts';
import type { UserProfile } from '../types/index.ts';

function makeProfile(overrides: Partial<UserProfile>): UserProfile {
  return {
    uid: 'uid_default',
    studentId: 'COC-2026-0001',
    fullName: 'Test Student',
    email: 'test@example.com',
    phone: '',
    address: {
      local: 'Local',
      district: 'Guntur',
      state: 'Andhra Pradesh',
      country: 'India',
    },
    examTarget: 'SSC CGL / CHSL',
    language: 'en',
    profileComplete: true,
    role: 'student',
    createdAt: '2026-10-01T10:00:00Z',
    dpdpConsent: true,
    subscription: {
      isActive: true,
      plan: 'Pro Daily Pass',
      validUntil: '2026-12-31T00:00:00Z',
      consecutiveMissedDays: 0,
    },
    ...overrides,
  };
}

test('buildStudentCensus excludes non-student roles, deduplicates, and counts states/districts accurately', () => {
  const cloudUsers: UserProfile[] = [
    makeProfile({
      uid: 'u1',
      studentId: 'COC-2026-000101',
      fullName: 'Ananya Sharma',
      address: { local: '', state: 'Telangana', district: 'Hyderabad', country: 'India' },
    }),
    makeProfile({
      uid: 'u2',
      studentId: 'COC-2026-000102',
      fullName: 'Vikram Rao',
      address: { local: '', state: 'Telangana', district: 'Warangal', country: 'India' },
    }),
    makeProfile({
      uid: 'admin1',
      studentId: 'ADMIN-01',
      fullName: 'Admin User',
      role: 'superAdmin',
      address: { local: '', state: 'Delhi', district: 'New Delhi', country: 'India' },
    }),
  ];

  const localUsers: UserProfile[] = [
    // Duplicate of Ananya (same studentId)
    makeProfile({
      uid: 'u1',
      studentId: 'COC-2026-000101',
      fullName: 'Ananya Sharma',
      address: { local: '', state: 'Telangana', district: 'Hyderabad', country: 'India' },
    }),
    // New local student in Andhra Pradesh
    makeProfile({
      uid: 'u3',
      studentId: 'COC-2026-000103',
      fullName: 'Ravi Kumar',
      address: { local: '', state: 'Andhra Pradesh', district: 'Kurnool', country: 'India' },
    }),
    // Another student in Hyderabad
    makeProfile({
      uid: 'u4',
      studentId: 'COC-2026-000104',
      fullName: 'Meena Devi',
      address: { local: '', state: 'Telangana', district: 'Hyderabad', country: 'India' },
    }),
  ];

  const census = buildStudentCensus(cloudUsers, localUsers);

  assert.equal(census.totalStudents, 4);
  assert.equal(census.totalStates, 2);
  assert.equal(census.totalDistricts, 3);

  assert.equal(census.stateBreakdown[0].state, 'Telangana');
  assert.equal(census.stateBreakdown[0].studentCount, 3);
  assert.equal(census.stateBreakdown[0].districtsCount, 2);
  assert.equal(census.stateBreakdown[0].districts[0].district, 'Hyderabad');
  assert.equal(census.stateBreakdown[0].districts[0].count, 2);

  assert.equal(census.stateBreakdown[1].state, 'Andhra Pradesh');
  assert.equal(census.stateBreakdown[1].studentCount, 1);

  const mergedAnanya = census.students.find((s) => s.studentId === 'COC-2026-000101');
  assert.equal(mergedAnanya?.source, 'merged');
});

test('filterStudentCensus filters by search term, state, and district', () => {
  const census = buildStudentCensus(
    [
      makeProfile({
        uid: 'u1',
        studentId: 'COC-2026-000101',
        fullName: 'Ananya Sharma',
        address: { local: '', state: 'Telangana', district: 'Hyderabad', country: 'India' },
      }),
      makeProfile({
        uid: 'u2',
        studentId: 'COC-2026-000102',
        fullName: 'Kiran Reddy',
        address: { local: '', state: 'Andhra Pradesh', district: 'Kurnool', country: 'India' },
      }),
    ],
    []
  );

  assert.equal(filterStudentCensus(census.students, { state: 'Telangana' }).length, 1);
  assert.equal(
    filterStudentCensus(census.students, { state: 'Andhra Pradesh', district: 'Kurnool' }).length,
    1
  );
  assert.equal(filterStudentCensus(census.students, { search: '000102' }).length, 1);
  assert.equal(filterStudentCensus(census.students, { search: 'kurnool' }).length, 1);
  assert.equal(filterStudentCensus(census.students, { search: 'nonexistent' }).length, 0);

  const csv = formatStudentCensusCsv(census.students);
  assert.ok(csv.includes('Student Name,Student ID,State,District'));
  assert.ok(csv.includes('COC-2026-000101'));
});

test('buildStudentCensus merges cloudUsers, localUsers, and serverUsers with canonical state normalization', () => {
  const cloudUsers: UserProfile[] = [
    makeProfile({
      uid: 'u1',
      studentId: 'COC-2026-000201',
      fullName: 'Priya Nair',
      address: { local: '', state: 'Kerala', district: 'Kochi', country: 'India' },
    }),
  ];
  const localUsers: UserProfile[] = [
    makeProfile({
      uid: 'u2',
      studentId: 'COC-2026-000202',
      fullName: 'Karthik Reddy',
      address: { local: '', state: 'andhra pradesh', district: 'Vijayawada', country: 'India' },
    }),
  ];
  const serverUsers: UserProfile[] = [
    // Duplicate of Karthik with canonical casing + new student from server
    makeProfile({
      uid: 'u2',
      studentId: 'COC-2026-000202',
      fullName: 'Karthik Reddy',
      address: { local: '', state: 'Andhra Pradesh', district: 'Vijayawada', country: 'India' },
    }),
    makeProfile({
      uid: 'u3',
      studentId: 'COC-2026-000203',
      fullName: 'Arjun Verma',
      address: { local: '', state: 'maharashtra', district: 'Pune', country: 'India' },
    }),
  ];

  const census = buildStudentCensus(cloudUsers, localUsers, serverUsers);
  assert.equal(census.totalStudents, 3);
  assert.equal(census.totalStates, 3);

  const apStudents = filterStudentCensus(census.students, { state: 'Andhra Pradesh' });
  assert.equal(apStudents.length, 1);
  assert.equal(apStudents[0].studentId, 'COC-2026-000202');

  const mhStudents = filterStudentCensus(census.students, { state: 'Maharashtra' });
  assert.equal(mhStudents.length, 1);
  assert.equal(mhStudents[0].studentName, 'Arjun Verma');
});

