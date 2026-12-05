import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import welcomeImg from '../assets/images/robot_welcome_1794880576194.jpg';
import studyLaptopImg from '../assets/images/robot_study_laptop_1794880576635.jpg';
import thinkingImg from '../assets/images/robot_thinking_1794880576852.jpg';
import trophyWinnerImg from '../assets/images/robot_trophy_winner_1794880577968.jpg';
import leaderboardPresenterImg from '../assets/images/robot_leaderboard_presenter_1794880577717.jpg';

export type RobotPose =
  | 'welcome'
  | 'study'
  | 'thinking'
  | 'trophy'
  | 'leaderboard';

interface RobotMascotProps {
  pose: RobotPose;
  alt?: string;
  className?: string;
  floatAnimation?: boolean;
}

const POSE_SOURCES: Record<RobotPose, string> = {
  welcome: welcomeImg,
  study: studyLaptopImg,
  thinking: thinkingImg,
  trophy: trophyWinnerImg,
  leaderboard: leaderboardPresenterImg,
};

const POSE_LABELS: Record<RobotPose, string> = {
  welcome: 'Friendly study robot mascot welcoming candidate',
  study: 'Focused study robot with laptop preparing mock exams',
  thinking: 'Analytical robot mascot reviewing exam performance metrics',
  trophy: 'Celebratory trophy winner robot mascot',
  leaderboard: 'Leaderboard presenter robot holding winner medal',
};

export const RobotMascot: React.FC<RobotMascotProps> = ({
  pose,
  alt,
  className = 'w-20 h-20 rounded-2xl',
  floatAnimation = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  if (imgFailed) {
    return (
      <div
        role="img"
        aria-label={alt || POSE_LABELS[pose]}
        className={`flex items-center justify-center bg-linear-to-br from-[#C5DDE8] to-[#DCDCF7] text-[#17324D] shadow-inner select-none ${className}`}
      >
        <svg viewBox="0 0 64 64" className="w-3/4 h-3/4" fill="none" aria-hidden="true">
          <line x1="32" y1="6" x2="32" y2="14" stroke="#3978B9" strokeWidth="3" strokeLinecap="round" />
          <circle cx="32" cy="5" r="3.5" fill="#F5A623" />
          <rect x="14" y="14" width="36" height="26" rx="11" fill="#FFFFFF" stroke="#3978B9" strokeWidth="2.5" />
          <rect x="20" y="21" width="24" height="12" rx="6" fill="#17324D" />
          <circle cx="27" cy="27" r="2.2" fill="#6CCB83" />
          <circle cx="37" cy="27" r="2.2" fill="#6CCB83" />
          <rect x="18" y="42" width="28" height="14" rx="7" fill="#3978B9" />
          <circle cx="32" cy="49" r="3" fill="#FFF1B8" />
        </svg>
      </div>
    );
  }

  return (
    <motion.div
      animate={
        floatAnimation && !shouldReduceMotion
          ? { y: [0, -4, 0] }
          : undefined
      }
      transition={
        floatAnimation && !shouldReduceMotion
          ? { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }
          : undefined
      }
      className={`overflow-hidden shrink-0 ${className}`}
    >
      <img
        src={POSE_SOURCES[pose]}
        alt={alt || POSE_LABELS[pose]}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover object-center select-none"
        draggable={false}
      />
    </motion.div>
  );
};
