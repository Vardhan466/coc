import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  MapPin,
  Building2,
  Search,
  RefreshCw,
  Download,
  Filter,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { auth } from '../firebase';
import { getStoredAccounts } from '../data/authAccounts';
import { fetchAllStudentsFromFirestore } from '../utils/firebaseAuth';
import { fetchAdminStudentDirectory } from '../utils/aiApiClient';
import {
  buildStudentCensus,
  filterStudentCensus,
  formatStudentCensusCsv,
  normalizeIndianStateName,
} from '../utils/adminStudentCensus';
import { getTodayIsoDateIST } from '../utils/istTime';
import type { UserProfile } from '../types';

interface AdminStudentDirectoryProps {
  onAddAuditLog?: (action: string, details: string) => void;
}

export const AdminStudentDirectory: React.FC<AdminStudentDirectoryProps> = ({
  onAddAuditLog,
}) => {
  const [cloudStudents, setCloudStudents] = useState<UserProfile[]>([]);
  const [serverStudents, setServerStudents] = useState<UserProfile[]>([]);
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);
  const [cloudNote, setCloudNote] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedState, setSelectedState] = useState<string>('all');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('all');

  const localStudents = useMemo(
    () =>
      getStoredAccounts()
        .filter((acc) => acc.role === 'student')
        .map((acc) => acc.userProfile),
    []
  );

  const loadCloudStudents = useCallback(async () => {
    setIsLoadingCloud(true);
    setCloudNote(null);

    const [serverList, firestoreRes] = await Promise.all([
      fetchAdminStudentDirectory(),
      auth.currentUser
        ? fetchAllStudentsFromFirestore()
        : Promise.resolve<{ students: UserProfile[]; error?: string }>({ students: [] }),
    ]);

    setIsLoadingCloud(false);
    setServerStudents(serverList);
    setCloudStudents(firestoreRes.students);

    if (firestoreRes.error && serverList.length === 0) {
      setCloudNote(`Cloud sync notice: ${firestoreRes.error}`);
    } else if (firestoreRes.students.length > 0 || serverList.length > 0) {
      setCloudNote(
        `Synced ${serverList.length} server directory record(s) and ${firestoreRes.students.length} Firebase cloud student record(s), merged with local accounts.`
      );
    } else {
      setCloudNote(
        'Showing locally registered students. Students joining via Firebase, Google Auth, or Email signup automatically appear in the shared server & cloud directory.'
      );
    }
  }, []);

  useEffect(() => {
    void loadCloudStudents();
  }, [loadCloudStudents]);

  const census = useMemo(
    () => buildStudentCensus(cloudStudents, localStudents, serverStudents),
    [cloudStudents, localStudents, serverStudents]
  );

  const availableDistrictsForSelect = useMemo(() => {
    if (selectedState === 'all') {
      return census.districtBreakdown;
    }
    const targetState = normalizeIndianStateName(selectedState).toLowerCase();
    return census.districtBreakdown.filter(
      (d) => normalizeIndianStateName(d.state).toLowerCase() === targetState
    );
  }, [census.districtBreakdown, selectedState]);

  const filteredStudents = useMemo(
    () =>
      filterStudentCensus(census.students, {
        search: searchTerm,
        state: selectedState,
        district: selectedDistrict,
      }),
    [census.students, searchTerm, selectedState, selectedDistrict]
  );

  const handleStateClick = (st: string) => {
    const normalized = normalizeIndianStateName(st);
    setSelectedState((prev) =>
      prev !== 'all' && normalizeIndianStateName(prev).toLowerCase() === normalized.toLowerCase()
        ? 'all'
        : normalized
    );
    setSelectedDistrict('all');
  };

  const handleDistrictClick = (st: string, dist: string) => {
    setSelectedState(normalizeIndianStateName(st));
    setSelectedDistrict((prev) => (prev === dist ? 'all' : dist));
  };

  const handleExportCsv = () => {
    const csv = formatStudentCensusCsv(filteredStudents);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `COC_Students_State_District_${getTodayIsoDateIST()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onAddAuditLog?.(
      'EXPORT_STUDENT_DIRECTORY',
      `Exported ${filteredStudents.length} student records (Name, Student ID, State, District) to CSV.`
    );
  };

  return (
    <div className="space-y-3 sm:space-y-5 animate-smooth-in">
      {/* Top KPI Cards: Total Students, States, Districts */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-4">
        <div className="rounded-[16px] sm:rounded-[24px] coc-grad-blue coc-clay-card coc-clay-lift p-2.5 sm:p-5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#17324D]/75 dark:text-sky-200 truncate">
              Total Students
            </div>
            <div className="text-lg sm:text-3xl font-extrabold text-[#17324D] dark:text-white mt-0.5 sm:mt-1 tabular-nums">
              {census.totalStudents.toLocaleString()}
            </div>
            <div className="hidden sm:block text-xs font-semibold text-[#253448]/80 dark:text-slate-300 mt-0.5">
              Registered in platform
            </div>
          </div>
          <div className="hidden min-[440px]:flex w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl coc-clay-tile text-[#3978B9] dark:text-sky-200 items-center justify-center shrink-0">
            <Users className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
        </div>

        <div className="rounded-[16px] sm:rounded-[24px] coc-grad-purple coc-clay-card coc-clay-lift p-2.5 sm:p-5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#17324D]/75 dark:text-indigo-200 truncate">
              States
            </div>
            <div className="text-lg sm:text-3xl font-extrabold text-[#17324D] dark:text-white mt-0.5 sm:mt-1 tabular-nums">
              {census.totalStates}
            </div>
            <div className="hidden sm:block text-xs font-semibold text-[#253448]/80 dark:text-slate-300 mt-0.5">
              Click a state below to filter
            </div>
          </div>
          <div className="hidden min-[440px]:flex w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl coc-clay-tile text-[#5B5FC7] dark:text-indigo-200 items-center justify-center shrink-0">
            <MapPin className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
        </div>

        <div className="rounded-[16px] sm:rounded-[24px] coc-grad-yellow coc-clay-card coc-clay-lift p-2.5 sm:p-5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#17324D]/75 dark:text-amber-200 truncate">
              Districts
            </div>
            <div className="text-lg sm:text-3xl font-extrabold text-[#17324D] dark:text-white mt-0.5 sm:mt-1 tabular-nums">
              {census.totalDistricts}
            </div>
            <div className="hidden sm:block text-xs font-semibold text-[#253448]/80 dark:text-slate-300 mt-0.5">
              Regional cohort distribution
            </div>
          </div>
          <div className="hidden min-[440px]:flex w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl coc-clay-tile text-[#F5A623] dark:text-amber-300 items-center justify-center shrink-0">
            <Building2 className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
        </div>
      </div>

      {/* Sync Notice Bar */}
      {cloudNote && (
        <div className="rounded-[18px] sm:rounded-[22px] coc-app-shell coc-clay-card px-3 sm:px-4 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 text-[#253448] dark:text-slate-200 min-w-0">
            {cloudStudents.length > 0 || serverStudents.length > 0 ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#3978B9] shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span className="break-words">{cloudNote}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => void loadCloudStudents()}
              disabled={isLoadingCloud}
              className="flex-1 sm:flex-initial justify-center inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl coc-clay-tile hover:scale-[1.02] text-[#17324D] dark:text-slate-200 font-semibold cursor-pointer disabled:opacity-60 transition-all whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isLoadingCloud ? 'animate-spin' : ''}`} />
              <span>{isLoadingCloud ? 'Syncing...' : 'Refresh Directory'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex-1 sm:flex-initial justify-center inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 text-white font-semibold cursor-pointer shadow-xs transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      )}

      {/* State & District Breakdown Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
        {/* State Counts */}
        <div className="coc-app-shell coc-clay-card rounded-[18px] sm:rounded-[24px] p-3 sm:p-5 space-y-2.5 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#17324D] dark:text-white">
              Students by State ({census.stateBreakdown.length})
            </h3>
            {selectedState !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setSelectedState('all');
                  setSelectedDistrict('all');
                }}
                className="text-xs font-bold text-[#3978B9] hover:underline cursor-pointer"
              >
                Show all states
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5 max-h-60 sm:max-h-64 overflow-y-auto pr-0.5 sm:pr-1">
            {census.stateBreakdown.map((st) => {
              const active =
                selectedState !== 'all' &&
                normalizeIndianStateName(selectedState).toLowerCase() === st.state.toLowerCase();
              return (
                <button
                  key={st.state}
                  type="button"
                  onClick={() => handleStateClick(st.state)}
                  className={`p-2 sm:p-3 min-h-[44px] rounded-xl sm:rounded-2xl text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 sm:gap-2 ${
                    active
                      ? 'bg-[#17324D] dark:bg-[#3978B9] text-white shadow-sm'
                      : 'coc-clay-tile text-[#253448] dark:text-slate-200 hover:scale-[1.01]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-bold truncate">{st.state}</div>
                    <div
                      className={`text-[10px] mt-0.5 truncate ${
                        active ? 'text-slate-200' : 'text-[#758398] dark:text-slate-400'
                      }`}
                    >
                      {st.districtsCount} dist.
                    </div>
                  </div>
                  <span
                    className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-extrabold tabular-nums shrink-0 ${
                      active
                        ? 'bg-white/15 text-white'
                        : 'bg-white dark:bg-slate-900 text-[#17324D] dark:text-white'
                    }`}
                  >
                    {st.studentCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* District Counts */}
        <div className="coc-app-shell coc-clay-card rounded-[18px] sm:rounded-[24px] p-3 sm:p-5 space-y-2.5 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#17324D] dark:text-white">
              Students by District ({availableDistrictsForSelect.length})
            </h3>
            {selectedDistrict !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedDistrict('all')}
                className="text-xs font-bold text-[#3978B9] hover:underline cursor-pointer"
              >
                Clear district filter
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5 max-h-60 sm:max-h-64 overflow-y-auto pr-0.5 sm:pr-1">
            {availableDistrictsForSelect.map((d) => {
              const active =
                selectedDistrict === d.district &&
                selectedState !== 'all' &&
                normalizeIndianStateName(selectedState).toLowerCase() === d.state.toLowerCase();
              return (
                <button
                  key={`${d.state}-${d.district}`}
                  type="button"
                  onClick={() => handleDistrictClick(d.state, d.district)}
                  className={`p-2 sm:p-3 min-h-[44px] rounded-xl sm:rounded-2xl text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 sm:gap-2 ${
                    active
                      ? 'bg-[#3978B9] text-white shadow-sm'
                      : 'coc-clay-tile text-[#253448] dark:text-slate-200 hover:scale-[1.01]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-bold truncate">{d.district}</div>
                    <div
                      className={`text-[10px] truncate mt-0.5 ${
                        active ? 'text-sky-100' : 'text-[#758398] dark:text-slate-400'
                      }`}
                    >
                      {d.state}
                    </div>
                  </div>
                  <span
                    className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-extrabold tabular-nums shrink-0 ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-white dark:bg-slate-900 text-[#17324D] dark:text-white'
                    }`}
                  >
                    {d.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Full Student Directory Table: studentName, studentId, state, district */}
      <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-[#17324D] dark:text-white">
              Joined Students Directory
            </h3>
            <p className="text-xs text-[#758398] dark:text-slate-400">
              Showing {filteredStudents.length} of {census.totalStudents} registered student(s) with Student Name, Student ID, State &amp; District.
            </p>
          </div>

          {/* Search + Filters */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-1.5 sm:gap-2 w-full md:w-auto min-w-0">
            <div className="relative w-full sm:w-48 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search students by name, ID, state, or district"
                placeholder="Search name, ID, state..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full min-w-0 min-h-[40px] pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#3978B9]"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-row items-stretch sm:items-center gap-1.5 w-full sm:w-auto min-w-0">
              <Filter className="w-3.5 h-3.5 text-slate-400 hidden sm:block shrink-0" />
              <select
                aria-label="Filter by state"
                value={selectedState}
                onChange={(e) => {
                  setSelectedState(e.target.value);
                  setSelectedDistrict('all');
                }}
                className="w-full sm:w-auto sm:max-w-[200px] min-w-0 min-h-[40px] truncate px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-white"
              >
                <option value="all">All States ({census.totalStates})</option>
                {census.stateBreakdown.map((st) => (
                  <option key={st.state} value={st.state}>
                    {st.state} ({st.studentCount})
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by district"
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                className="w-full sm:w-auto sm:max-w-[180px] min-w-0 min-h-[40px] truncate px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-white"
              >
                <option value="all">All Districts</option>
                {availableDistrictsForSelect.map((d) => (
                  <option key={`${d.state}-${d.district}`} value={d.district}>
                    {d.district} ({d.count})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {selectedState !== 'all' && (
          <div className="rounded-xl bg-[#C5DDE8]/45 dark:bg-sky-950/40 border border-[#3978B9]/25 px-3 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#17324D] dark:text-sky-200">
              Showing {filteredStudents.length} student(s) in {selectedState}
              {selectedDistrict !== 'all' ? ` · ${selectedDistrict}` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedState('all');
                setSelectedDistrict('all');
              }}
              className="text-xs font-bold text-[#3978B9] dark:text-sky-300 hover:underline cursor-pointer min-h-[32px] px-1"
            >
              Reset State Filter
            </button>
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F4F8FB] dark:bg-slate-800/80 text-[#758398] dark:text-slate-300 uppercase text-[10px] sm:text-[11px] font-bold">
                <th className="py-2 sm:py-3 px-2.5 sm:px-4 whitespace-nowrap">#</th>
                <th className="py-2 sm:py-3 px-2.5 sm:px-4 whitespace-nowrap">Student Name</th>
                <th className="py-2 sm:py-3 px-2.5 sm:px-4 whitespace-nowrap">Student ID</th>
                <th className="py-2 sm:py-3 px-2.5 sm:px-4 whitespace-nowrap">State</th>
                <th className="py-2 sm:py-3 px-2.5 sm:px-4 whitespace-nowrap">District</th>
                <th className="py-2 sm:py-3 px-2.5 sm:px-4 whitespace-nowrap">Target Exam</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 sm:py-8 text-center text-slate-500 dark:text-slate-400">
                    No students match the current filter criteria.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s, idx) => (
                  <tr
                    key={`${s.studentId}-${idx}`}
                    className="hover:bg-[#F4F8FB]/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 sm:py-3 px-2.5 sm:px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {idx + 1}
                    </td>
                    <td className="py-2 sm:py-3 px-2.5 sm:px-4 font-bold text-[#17324D] dark:text-white whitespace-nowrap">
                      {s.studentName}
                    </td>
                    <td className="py-2 sm:py-3 px-2.5 sm:px-4 font-mono font-semibold text-[#3978B9] dark:text-sky-400 whitespace-nowrap">
                      {s.studentId}
                    </td>
                    <td className="py-2 sm:py-3 px-2.5 sm:px-4 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {s.state}
                    </td>
                    <td className="py-2 sm:py-3 px-2.5 sm:px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {s.district}
                    </td>
                    <td className="py-2 sm:py-3 px-2.5 sm:px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {s.targetExam}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
