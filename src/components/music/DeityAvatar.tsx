import React, { useState } from 'react';
import hanumanImg from '../../assets/images/deity_hanuman_1798695242438.jpg';
import ramImg from '../../assets/images/deity_ram_1798695242181.jpg';
import vitthalImg from '../../assets/images/deity_vitthal_1798695243388.jpg';
import shivImg from '../../assets/images/deity_shiv_1798695242578.jpg';
import ganeshImg from '../../assets/images/deity_ganesh_1798695243519.jpg';
import krishnaImg from '../../assets/images/deity_krishna_1798695244237.jpg';
import dattaImg from '../../assets/images/deity_datta_1798711598982.jpg';
import deviImg from '../../assets/images/deity_devi_1798711599505.jpg';
import otherImg from '../../assets/images/deity_other_1798711598882.jpg';
import { getDeityProfile, type DeityId } from '../../utils/music';

const DEITY_IMAGE_MAP: Record<DeityId, { src: string; className?: string }> = {
  hanuman: { src: hanumanImg, className: 'object-cover object-top scale-[1.12]' },
  ram: { src: ramImg, className: 'object-cover object-top scale-[1.04]' },
  vitthal: { src: vitthalImg, className: 'object-cover object-center scale-[1.03]' },
  shiv: { src: shivImg, className: 'object-cover object-top scale-[1.03]' },
  ganesh: { src: ganeshImg, className: 'object-cover object-center scale-[1.04]' },
  krishna: { src: krishnaImg, className: 'object-cover object-center scale-[1.14]' },
  datta: { src: dattaImg, className: 'object-cover object-top scale-[1.04]' },
  devi: { src: deviImg, className: 'object-cover object-top scale-[1.04]' },
  other: { src: otherImg, className: 'object-cover object-center scale-[1.03]' },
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
    <div className={`relative overflow-hidden bg-[#F5EFE3] ${className}`}>
      {!imgFailed ? (
        <>
          <img
            src={asset.src}
            alt={profile.nameMarathi}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`h-full w-full contrast-[0.82] saturate-[0.72] brightness-[1.06] sepia-[0.12] transition-[filter,transform] duration-300 ease-out group-hover:contrast-[0.9] group-hover:saturate-[0.84] ${asset.className ?? 'object-cover'}`}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-b from-[#FFF8EA]/20 via-transparent to-[#4A2E20]/15 ring-1 ring-inset ring-[#6E1A1D]/10"
          />
        </>
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${profile.fallbackGradient} text-white`}
        >
          <span className="font-devanagari text-3xl font-bold">{profile.monogram}</span>
        </div>
      )}
    </div>
  );
};
