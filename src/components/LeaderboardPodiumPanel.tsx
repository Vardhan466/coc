import React, { useMemo, useState } from 'react';
import { Crown, MapPin, Trophy, ArrowRight } from 'lucide-react';
import type { Attempt, LeaderboardTimeframe, UserProfile } from '../types';
import { filterAndRankLeaderboard } from '../utils/gamification';
import { RobotMascot } from './RobotMascot';

interface LeaderboardPodiumPanelProps {
  attempts: Attempt[];
  currentUser: UserProfile;
  onOpenFullLeaderboard: () => void;
}

type PodiumTab = 'daily' | 'weekly' | 'overall';

const TAB_TO_TIMEFRAME: Record<PodiumTab, LeaderboardTimeframe> = {
  daily: 'today',
  weekly: 'weekly',
  overall: 'all_time',
};

function getInitials(name: string): string {
  const parts = (name || 'ST').trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

export const LeaderboardPodiumPanel: React.FC<LeaderboardPodiumPanelProps> = ({
  attempts,
  currentUser,
  onOpenFullLeaderboard,
}) => {
  const [activeTab, setActiveTab] = useState<PodiumTab>('daily');

  const ranked = useMemo(() => {
    const tf = TAB_TO_TIMEFRAME[activeTab];
    return filterAndRankLeaderboard(attempts, tf, 'all');
  }, [attempts, activeTab]);

  const first = ranked[0];
  const second = ranked[1];
  const third = ranked[2];
  const rest = ranked.slice(3, 10);
  const myRow = ranked.find((a) => a.studentId === currentUser.studentId);

  return (
    <section
      aria-label="Daily competition leaderboard"
      className="bg-white/95 dark:bg-slate-900/95 rounded-[24px] p-3.5 coc-clay-card border border-white/75 dark:border-slate-800 flex flex-col justify-between gap-2 h-full xl:min-h-0"
    >
      {/* Header + Filter Tabs + Podium */}
      <div className="space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-[#F5A623]" />
              <h2 className="text-sm font-extrabold text-[#17324D] dark:text-white tracking-tight">
                Leaderboard
              </h2>
            </div>
            <p className="text-[11px] font-medium text-[#758398] dark:text-slate-400">
              {ranked.length} ranked aspirants · Live Ranks
            </p>
          </div>
          <RobotMascot
            pose="leaderboard"
            className="w-9 h-9 rounded-xl border border-[#C5DDE8]"
          />
        </div>

        {/* Daily / Weekly / Overall Filter Tabs */}
        <div
          role="tablist"
          aria-label="Leaderboard timeframe"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl coc-clay-tile"
        >
          {(
            [
              { id: 'daily', label: 'Daily' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'overall', label: 'Overall' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`py-1 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#17324D] dark:bg-[#3978B9] text-white shadow-xs'
                    : 'text-[#758398] dark:text-slate-400 hover:text-[#17324D] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Top 3 Visual Podium with Subtle Sunburst Backdrop */}
        <div className="relative rounded-[18px] coc-grad-blue coc-sunburst-bg px-2.5 pt-2.5 pb-1.5 overflow-hidden border border-white/70 dark:border-slate-700/60">
          <div className="relative grid grid-cols-3 items-end gap-1.5">
            {/* #2 Place (Left, Medium Orange Gradient) */}
            <div className="flex flex-col items-center text-center">
              {second ? (
                <>
                  <div className="w-7 h-7 rounded-full coc-clay-tile border-2 border-slate-300 text-[#17324D] dark:text-white font-extrabold text-[10px] flex items-center justify-center mb-0.5">
                    {getInitials(second.studentName)}
                  </div>
                  <div className="text-[10px] font-bold text-[#17324D] dark:text-white truncate max-w-full px-0.5">
                    {second.studentName.split(' ')[0]}
                  </div>
                  <div className="text-[10px] font-extrabold text-[#253448]/80 dark:text-slate-300 tabular-nums mb-0.5">
                    {second.score.toFixed(1)}
                  </div>
                  <div className="w-full h-9 rounded-t-xl bg-linear-to-b from-[#F5A623] to-[#E59212] text-white flex flex-col items-center justify-center shadow-sm">
                    <span className="text-[10px] font-black leading-tight">#2</span>
                    <span className="text-[8px] font-bold opacity-90 leading-tight">Silver</span>
                  </div>
                </>
              ) : (
                <div className="w-full h-9 rounded-t-xl bg-slate-200/70 dark:bg-slate-700/50 flex items-center justify-center text-[10px] font-bold text-[#758398]">
                  #2
                </div>
              )}
            </div>

            {/* #1 Place (Center, Tallest Green Gradient + Gold Crown) */}
            <div className="flex flex-col items-center text-center">
              {first ? (
                <>
                  <Crown className="w-3 h-3 text-[#F5A623] fill-[#F5A623] mb-0.5" />
                  <div className="w-9 h-9 rounded-full coc-clay-tile border-2 border-[#F5A623] text-[#17324D] dark:text-white font-extrabold text-[11px] flex items-center justify-center shadow-md mb-0.5">
                    {getInitials(first.studentName)}
                  </div>
                  <div className="text-[11px] font-extrabold text-[#17324D] dark:text-white truncate max-w-full px-0.5">
                    {first.studentName.split(' ')[0]}
                  </div>
                  <div className="text-[10px] font-extrabold text-[#1B6E40] dark:text-emerald-300 tabular-nums mb-0.5">
                    {first.score.toFixed(1)} pts
                  </div>
                  <div className="w-full h-12 rounded-t-xl bg-linear-to-b from-[#6CCB83] to-[#4FB56A] text-[#17324D] flex flex-col items-center justify-center shadow-md">
                    <span className="text-[11px] font-black leading-tight">#1</span>
                    <span className="text-[9px] font-extrabold leading-tight">Champion</span>
                  </div>
                </>
              ) : (
                <div className="w-full h-12 rounded-t-xl bg-slate-200/70 dark:bg-slate-700/50 flex items-center justify-center text-xs font-bold text-[#758398]">
                  #1
                </div>
              )}
            </div>

            {/* #3 Place (Right, Compact Coral/Red Gradient) */}
            <div className="flex flex-col items-center text-center">
              {third ? (
                <>
                  <div className="w-7 h-7 rounded-full coc-clay-tile border-2 border-amber-700/40 text-[#17324D] dark:text-white font-extrabold text-[10px] flex items-center justify-center mb-0.5">
                    {getInitials(third.studentName)}
                  </div>
                  <div className="text-[10px] font-bold text-[#17324D] dark:text-white truncate max-w-full px-0.5">
                    {third.studentName.split(' ')[0]}
                  </div>
                  <div className="text-[10px] font-extrabold text-[#253448]/80 dark:text-slate-300 tabular-nums mb-0.5">
                    {third.score.toFixed(1)}
                  </div>
                  <div className="w-full h-8 rounded-t-xl bg-linear-to-b from-[#ED7777] to-[#DC5D5D] text-white flex flex-col items-center justify-center shadow-sm">
                    <span className="text-[10px] font-black leading-tight">#3</span>
                    <span className="text-[8px] font-bold opacity-90 leading-tight">Bronze</span>
                  </div>
                </>
              ) : (
                <div className="w-full h-8 rounded-t-xl bg-slate-200/70 dark:bg-slate-700/50 flex items-center justify-center text-[10px] font-bold text-[#758398]">
                  #3
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Highlight Current User Rank if below top 10 */}
      {myRow && (myRow.rank ?? 99) > 10 && (
        <div className="p-2 rounded-xl bg-[#C5DDE8]/65 dark:bg-sky-950/60 border border-[#3978B9]/30 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-extrabold text-[#17324D] dark:text-white tabular-nums">
              #{myRow.rank}
            </span>
            <span className="font-bold text-[#17324D] dark:text-white truncate">
              You ({myRow.studentName.split(' ')[0]})
            </span>
          </div>
          <span className="font-extrabold text-[#3978B9] dark:text-sky-300 tabular-nums">
            {myRow.score.toFixed(2)} pts
          </span>
        </div>
      )}

      {/* Ranked List 4+ (Internally scrollable on desktop so card never overflows viewport) */}
      <div className="space-y-1.5 flex-1 min-h-0 max-h-[240px] xl:max-h-none overflow-y-auto pr-0.5 no-scrollbar">
        {rest.map((entry, idx) => {
          const rankNum = entry.rank || idx + 4;
          const isMe = entry.studentId === currentUser.studentId;
          return (
              <div
                key={entry.id || entry.studentId}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-colors ${
                  isMe
                    ? 'coc-grad-blue border border-[#3978B9]/40 font-bold'
                    : 'coc-clay-tile hover:bg-[#C5DDE8]/35 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 text-center font-extrabold text-[#758398] dark:text-slate-400 tabular-nums shrink-0 text-[11px]">
                    #{rankNum}
                  </span>
                  <div className="w-6 h-6 rounded-full coc-clay-tile text-[#17324D] dark:text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                    {getInitials(entry.studentName)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-[#17324D] dark:text-white truncate text-[11px]">
                      {entry.studentName}
                      {isMe && ' (You)'}
                    </div>
                    <div className="text-[10px] text-[#758398] dark:text-slate-400 flex items-center gap-1 truncate">
                      <MapPin className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{entry.studentState || 'India'}</span>
                    </div>
                  </div>
                </div>
                <span className="font-extrabold text-[#17324D] dark:text-emerald-300 tabular-nums shrink-0 text-[11px]">
                  {entry.score.toFixed(1)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Footer Full Leaderboard Trigger */}
        <button
          type="button"
          onClick={onOpenFullLeaderboard}
          className="w-full py-2 px-3 rounded-xl bg-[#17324D] hover:bg-[#254b70] dark:bg-[#3978B9] dark:hover:bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm coc-clay-lift cursor-pointer shrink-0"
        >
          <span>Full All-India Rankings</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>
    );
};
