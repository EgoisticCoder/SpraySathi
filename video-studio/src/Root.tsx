import React from 'react';
import { Composition } from 'remotion';
import {
  BannedAlertShort,
  type BannedAlertShortProps,
} from './compositions/BannedAlertShort';
import {
  DosageGuideShort,
  type DosageGuideShortProps,
} from './compositions/DosageGuideShort';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="DosageGuideShort"
        component={DosageGuideShort}
        durationInFrames={1200}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          recordId: 'mancozeb_75_wp',
          crop: 'Potato',
          tankLiters: 15,
          language: 'bn',
          avatarGender: 'female',
          audioFile: '',
          hookText: 'দাদা, আলুর ঝুলসা রোগের জন্য ডাইথেন ১৫ লিটার ট্যাংকে কত দেব?',
        } satisfies DosageGuideShortProps}
      />

      <Composition
        id="BannedAlertShort"
        component={BannedAlertShort}
        durationInFrames={1050}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          recordId: 'paraquat_dichloride_24_sl',
          language: 'hi',
          avatarGender: 'male',
          audioFile: '',
        } satisfies BannedAlertShortProps}
      />
    </>
  );
};
