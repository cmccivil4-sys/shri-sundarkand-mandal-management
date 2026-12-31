import React, { useState } from 'react';
import hanumanImg from '../../assets/images/deity_hanuman_1798695242438.jpg';
import ramImg from '../../assets/images/deity_ram_1798695242181.jpg';
import vitthalImg from '../../assets/images/deity_vitthal_1798695243388.jpg';
import shivImg from '../../assets/images/deity_shiv_1798695242578.jpg';
import ganeshImg from '../../assets/images/deity_ganesh_1798695243519.jpg';
import krishnaImg from '../../assets/images/deity_krishna_1798695244237.jpg';
import { getDeityProfile, type DeityId } from '../../utils/music';

const DEITY_IMAGE_MAP: Partial<Record<DeityId, { src: string; className?: string }>> = {
  hanuman: { src: hanumanImg, className: 'object-cover object-top scale-[1.12]' },
  ram: { src: ramImg, className: 'object-cover object-top scale-[1.04]' },
  vitthal: { src: vitthalImg, className: 'object-cover object-center scale-[1.03]' },
  shiv: { src: shivImg, className: 'object-cover object-top scale-[1.03]' },
  ganesh: { src: ganeshImg, className: 'object-cover object-center scale-[1.04]' },
  krishna: { src: krishnaImg, className: 'object-cover object-center scale-[1.14]' },
};

const SacredEmblem: React.FC<{ deityId: DeityId }> = ({ deityId }) => {
  if (deityId === 'datta') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FBF2DC] via-[#F2DFB6] to-[#E6C88C]">
        <svg viewBox="0 0 120 120" className="h-[84%] w-[84%]" aria-hidden="true">
          <circle cx="60" cy="60" r="46" fill="none" stroke="#9A6B21" strokeWidth="1.5" strokeDasharray="4 3" opacity="0.7" />
          <circle cx="60" cy="60" r="36" fill="#FFF8EA" stroke="#8C5319" strokeWidth="1.8" />
          {/* Three radiant points representing Trimurti (Brahma, Vishnu, Mahesh) */}
          <path d="M60 28 C66 40 66 50 60 58 C54 50 54 40 60 28Z" fill="#B45309" opacity="0.9" />
          <path d="M40 36 C49 43 53 51 52 59 C44 55 39 46 40 36Z" fill="#92400E" opacity="0.85" />
          <path d="M80 36 C71 43 67 51 68 59 C76 55 81 46 80 36Z" fill="#92400E" opacity="0.85" />
          <text
            x="60"
            y="84"
            textAnchor="middle"
            className="font-devanagari"
            fontSize="30"
            fontWeight="700"
            fill="#6E1A1D"
          >
            दत्त
          </text>
        </svg>
      </div>
    );
  }

  if (deityId === 'devi') {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#FDF0EB] via-[#F5D6CC] to-[#E8B8A8]">
        <svg viewBox="0 0 120 120" className="h-[84%] w-[84%]" aria-hidden="true">
          <circle cx="60" cy="60" r="46" fill="none" stroke="#8E2420" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.65" />
          <circle cx="60" cy="60" r="36" fill="#FFF8F4" stroke="#7F1D1D" strokeWidth="1.8" />
          {/* Sacred Lotus Petals & Diya Flame */}
          <path d="M60 27 C69 40 69 52 60 60 C51 52 51 40 60 27Z" fill="#991B1B" opacity="0.9" />
          <path d="M37 46 C49 44 56 51 56 60 C46 59 38 54 37 46Z" fill="#B45309" opacity="0.8" />
          <path d="M83 46 C71 44 64 51 64 60 C74 59 82 54 83 46Z" fill="#B45309" opacity="0.8" />
          <path d="M40 72 Q60 88 80 72" fill="none" stroke="#7F1D1D" strokeWidth="3" strokeLinecap="round" />
          <circle cx="60" cy="69" r="3.5" fill="#D97706" />
          <text
            x="60"
            y="92"
            textAnchor="middle"
            className="font-devanagari"
            fontSize="16"
            fontWeight="700"
            fill="#6E1A1D"
          >
            अंबाबाई
          </text>
        </svg>
      </div>
    );
  }

  // Other Devotional / Classics
  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#F7F1E3] via-[#EAE0C8] to-[#D8C9A8]">
      <svg viewBox="0 0 120 120" className="h-[84%] w-[84%]" aria-hidden="true">
        <circle cx="60" cy="60" r="46" fill="none" stroke="#1F4533" strokeWidth="1.4" strokeDasharray="4 3" opacity="0.6" />
        <circle cx="60" cy="60" r="36" fill="#FFFDF7" stroke="#6E1A1D" strokeWidth="1.8" />
        <text
          x="60"
          y="74"
          textAnchor="middle"
          className="font-devanagari"
          fontSize="44"
          fontWeight="700"
          fill="#6E1A1D"
        >
          ॐ
        </text>
      </svg>
    </div>
  );
};

interface DeityAvatarProps {
  deityId: DeityId;
  className?: string;
}

export const DeityAvatar: React.FC<DeityAvatarProps> = ({ deityId, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const profile = getDeityProfile(deityId);
  const asset = DEITY_IMAGE_MAP[deityId];

  return (
    <div className={`relative overflow-hidden bg-cream-deep ${className}`}>
      {asset && !imgFailed ? (
        <img
          src={asset.src}
          alt={profile.nameMarathi}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`h-full w-full ${asset.className ?? 'object-cover'}`}
        />
      ) : asset && imgFailed ? (
        <div
          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${profile.fallbackGradient} text-white`}
        >
          <span className="font-devanagari text-3xl font-bold">{profile.monogram}</span>
        </div>
      ) : (
        <SacredEmblem deityId={deityId} />
      )}
    </div>
  );
};
