import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { AudioPulseProvider } from '../components/AudioEnvelope';
import { AvatarStage } from '../components/AvatarStage';
import { BottleCapVisualizer } from '../components/BottleCapVisualizer';
import { PpeIcons } from '../components/PpeIcons';
import { QrCode } from '../components/QrCode';
import { ToxicityDiamond } from '../components/ToxicityDiamond';
import { APP_URL, FONT_FAMILY, TOKENS } from '../lib/tokens';
import {
  getUiCopy,
  resolveDosageRecord,
  type AvatarGender,
  type SupportedLang,
} from '../lib/verified-data';

export type DosageGuideShortProps = {
  recordId: string;
  crop: string;
  tankLiters: number;
  language: SupportedLang;
  avatarGender: AvatarGender;
  audioFile?: string;
  hookText?: string;
};

export const DosageGuideShort: React.FC<DosageGuideShortProps> = ({
  recordId,
  crop,
  tankLiters,
  language,
  avatarGender,
  audioFile,
  hookText,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const data = resolveDosageRecord({
    recordId,
    crop,
    tankLiters,
    language,
  });
  const copy = getUiCopy(language);
  const effectiveHook = hookText?.trim() ? hookText : data.defaultHookText;
  const progressPct = Math.min(100, Math.max(0, (frame / durationInFrames) * 100));

  return (
    <AudioPulseProvider audioFile={audioFile}>
      {({ energy, bars }) => (
        <AbsoluteFill
          style={{
            backgroundColor: TOKENS.bgCanvas,
            color: TOKENS.inkPrimary,
            fontFamily: FONT_FAMILY,
            padding: '54px 54px 64px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Persistent Clean Daylight Top Brand Strip */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    backgroundColor: TOKENS.actionPrimary,
                  }}
                />
                <span style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.02em' }}>
                  SPRAY SATHI
                </span>
              </div>
              <div
                style={{
                  padding: '10px 22px',
                  borderRadius: 999,
                  backgroundColor: TOKENS.actionSoft,
                  border: `2.5px solid ${TOKENS.actionPrimary}`,
                  color: TOKENS.actionPrimaryPress,
                  fontSize: 24,
                  fontWeight: 900,
                }}
              >
                ✓ {copy.verifiedPill}
              </div>
            </div>

            {/* Thin progress bar */}
            <div style={{ width: '100%', height: 8, borderRadius: 999, backgroundColor: TOKENS.bgSubtle, overflow: 'hidden' }}>
              <div style={{ width: `${progressPct}%`, height: '100%', backgroundColor: TOKENS.actionPrimary }} />
            </div>
          </div>

          {/* SCENE 1 (0–5s / frames 0–150): Hook */}
          <Sequence from={0} durationInFrames={150} layout="none">
            {(() => {
              const sFrame = frame;
              const cardPop = spring({ frame: sFrame, fps, config: { damping: 14, stiffness: 120 } });
              const pose = sFrame < 45 ? 'listening' : 'speaking';
              const statusTxt = sFrame < 45 ? copy.listeningLabel : copy.speakingLabel;

              return (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 44,
                    transform: `translateY(${interpolate(cardPop, [0, 1], [40, 0])}px)`,
                    opacity: cardPop,
                  }}
                >
                  <AvatarStage
                    gender={avatarGender}
                    pose={pose}
                    audioEnergy={energy}
                    audioBars={bars}
                    size={380}
                    statusText={statusTxt}
                  />

                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '14px 32px',
                      borderRadius: 999,
                      backgroundColor: TOKENS.bgSurface,
                      border: `3px solid ${TOKENS.borderStrong}`,
                      fontSize: 36,
                      fontWeight: 900,
                    }}
                  >
                    <span>🌱 {data.cropLabel}</span>
                    {data.targetPests[0] && (
                      <span style={{ color: TOKENS.actionPrimary }}>· {data.targetPests[0]}</span>
                    )}
                  </div>

                  <div
                    style={{
                      width: '100%',
                      padding: '38px 36px',
                      borderRadius: 34,
                      backgroundColor: TOKENS.bgSurface,
                      border: `4px solid ${TOKENS.actionPrimary}`,
                      boxShadow: '0 18px 44px rgba(20, 26, 22, 0.08)',
                      textAlign: 'center',
                    }}
                  >
                    <p
                      style={{
                        margin: 0,
                        fontSize: 54,
                        fontWeight: 900,
                        lineHeight: 1.25,
                        color: TOKENS.inkPrimary,
                      }}
                    >
                      “{effectiveHook}”
                    </p>
                  </div>
                </div>
              );
            })()}
          </Sequence>

          {/* SCENE 2 (5–18s / frames 150–540): Visual Tank Math */}
          <Sequence from={150} durationInFrames={390} layout="none">
            {(() => {
              const sFrame = Math.max(0, frame - 150);
              const enter = spring({ frame: sFrame, fps, config: { damping: 14, stiffness: 130 } });
              const capWord =
                (data.caps?.exact ?? data.rawCaps) <= 1.25 ? copy.capSingular : copy.capPlural;

              return (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 28,
                    opacity: enter,
                    transform: `translateY(${interpolate(enter, [0, 1], [44, 0])}px)`,
                  }}
                >
                  {/* Product Header + Crop */}
                  <div
                    style={{
                      padding: '28px 32px',
                      borderRadius: 28,
                      backgroundColor: TOKENS.bgSurface,
                      border: `3px solid ${TOKENS.borderStrong}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                      <span style={{ fontSize: 32, fontWeight: 900, color: TOKENS.actionPrimary }}>
                        🌱 {data.cropLabel} · {data.moaGroup}
                      </span>
                      <span
                        style={{
                          padding: '8px 20px',
                          borderRadius: 999,
                          backgroundColor: TOKENS.bgSubtle,
                          fontSize: 28,
                          fontWeight: 900,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {copy.tankBadge(data.tankLiters)}
                      </span>
                    </div>
                    <h2 style={{ margin: 0, fontSize: 52, fontWeight: 900, lineHeight: 1.15 }}>
                      {data.productName}
                    </h2>
                    <p style={{ margin: 0, fontSize: 32, fontWeight: 700, color: TOKENS.inkSecondary }}>
                      {data.product.active_ingredient}
                    </p>
                  </div>

                  {/* Statutory Toxicity Diamond */}
                  <ToxicityDiamond color={data.toxicityColor} rawLabel={data.toxicityTriangle} size={110} />

                  {/* Giant Deterministic Hero Dose Box */}
                  <div
                    style={{
                      padding: '36px 32px',
                      borderRadius: 34,
                      backgroundColor: TOKENS.bgSurface,
                      border: `6px solid ${data.useSyringeWarning ? TOKENS.toxYellow : TOKENS.actionPrimary}`,
                      boxShadow: '0 20px 48px rgba(20, 26, 22, 0.1)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 24,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
                      <span
                        style={{
                          fontSize: 152,
                          fontWeight: 900,
                          lineHeight: 0.95,
                          letterSpacing: '-0.04em',
                          fontVariantNumeric: 'tabular-nums',
                          color: TOKENS.inkPrimary,
                        }}
                      >
                        {data.total}
                      </span>
                      <span
                        style={{
                          fontSize: 64,
                          fontWeight: 900,
                          color: TOKENS.actionPrimary,
                        }}
                      >
                        {data.unitLabel}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 38,
                        fontWeight: 850,
                        color: TOKENS.inkSecondary,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {copy.inTankLabel(data.tankLiters)} · ({data.formula})
                    </div>

                    <BottleCapVisualizer
                      caps={data.caps}
                      rawCaps={data.rawCaps}
                      total={data.total}
                      unit={data.unit}
                      useSyringeWarning={data.useSyringeWarning}
                      capLabel={capWord}
                      syringeBadge={copy.syringeBadge}
                      startFrame={20}
                    />
                  </div>
                </div>
              );
            })()}
          </Sequence>

          {/* SCENE 3 (18–30s / frames 540–900): Timing, PHI & PPE */}
          <Sequence from={540} durationInFrames={360} layout="none">
            {(() => {
              const sFrame = Math.max(0, frame - 540);
              const enter = spring({ frame: sFrame, fps, config: { damping: 14, stiffness: 120 } });

              return (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 30,
                    opacity: enter,
                    transform: `translateY(${interpolate(enter, [0, 1], [36, 0])}px)`,
                  }}
                >
                  {/* Spray Window Timing Card */}
                  <div
                    style={{
                      padding: '32px 34px',
                      borderRadius: 30,
                      backgroundColor: data.beeToxic ? TOKENS.toxYellowBg : TOKENS.toxGreenBg,
                      border: `4px solid ${data.beeToxic ? TOKENS.toxYellow : TOKENS.toxGreen}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 26,
                        fontWeight: 900,
                        letterSpacing: '0.06em',
                        color: data.beeToxic ? '#7A4B00' : TOKENS.toxGreen,
                      }}
                    >
                      🌤️ {copy.timingTitle}
                    </span>
                    <strong style={{ fontSize: 44, fontWeight: 900, lineHeight: 1.2 }}>
                      {data.beeToxic ? copy.timingBee : copy.timingBest}
                    </strong>
                    <span style={{ fontSize: 32, fontWeight: 750, color: TOKENS.inkSecondary }}>
                      ⚠️ {copy.timingAvoid}
                    </span>
                  </div>

                  {/* Harvest Waiting Days (PHI) & REI Badge */}
                  <div
                    style={{
                      padding: '34px',
                      borderRadius: 30,
                      backgroundColor: TOKENS.bgSurface,
                      border: `4px solid ${TOKENS.actionPrimary}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 20,
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span style={{ fontSize: 26, fontWeight: 900, color: TOKENS.actionPrimary }}>
                        ⏳ {copy.phiHeading}
                      </span>
                      <strong
                        style={{
                          fontSize: 44,
                          fontWeight: 900,
                          lineHeight: 1.15,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {copy.waitHarvest(data.phiDays)}
                      </strong>
                      <span
                        style={{
                          fontSize: 30,
                          fontWeight: 750,
                          color: TOKENS.inkSecondary,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {copy.reiLabel(data.reiHours)}
                      </span>
                    </div>

                    <div
                      style={{
                        minWidth: 170,
                        padding: '22px 24px',
                        borderRadius: 24,
                        backgroundColor: TOKENS.actionPrimary,
                        color: TOKENS.inkInverse,
                        textAlign: 'center',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <div style={{ fontSize: 82, fontWeight: 900, lineHeight: 1 }}>{data.phiDays}</div>
                      <div style={{ fontSize: 26, fontWeight: 800 }}>{copy.daysUpper}</div>
                    </div>
                  </div>

                  {/* 3 Crisp PPE Tiles */}
                  <PpeIcons
                    glovesLabel={copy.gloves}
                    maskLabel={copy.mask}
                    windLabel={copy.withWind}
                    startFrame={25}
                  />
                </div>
              );
            })()}
          </Sequence>

          {/* SCENE 4 (30–40s / frames 900–1200): Voice CTA & Citation */}
          <Sequence from={900} durationInFrames={300} layout="none">
            {(() => {
              const sFrame = Math.max(0, frame - 900);
              const enter = spring({ frame: sFrame, fps, config: { damping: 14, stiffness: 120 } });

              return (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 32,
                    opacity: enter,
                    transform: `translateY(${interpolate(enter, [0, 1], [36, 0])}px)`,
                    textAlign: 'center',
                  }}
                >
                  <AvatarStage
                    gender={avatarGender}
                    pose="speaking"
                    audioEnergy={energy}
                    audioBars={bars}
                    size={260}
                  />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 50, fontWeight: 900, lineHeight: 1.2, color: TOKENS.inkPrimary }}>
                      “{copy.ctaTitle}”
                    </h2>
                    <p style={{ margin: 0, fontSize: 30, fontWeight: 800, color: TOKENS.actionPrimary }}>
                      {copy.ctaSub}
                    </p>
                  </div>

                  <QrCode url={APP_URL} size={320} />

                  <div style={{ fontSize: 30, fontWeight: 850, color: TOKENS.inkPrimary }}>
                    {copy.scanFree} · spray-sathi.vercel.app
                  </div>

                  {/* Official Source Citation Strip */}
                  <div
                    style={{
                      width: '100%',
                      padding: '18px 24px',
                      borderRadius: 20,
                      backgroundColor: TOKENS.bgSubtle,
                      border: `2px solid ${TOKENS.borderStrong}`,
                      fontSize: 24,
                      fontWeight: 800,
                      color: TOKENS.inkSecondary,
                    }}
                  >
                    📜 CIBRC / PPQS Registered Label · {data.sourceCitation}
                  </div>
                </div>
              );
            })()}
          </Sequence>

          {/* Minimal Persistent Footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 24,
              fontWeight: 800,
              color: TOKENS.inkSecondary,
              paddingTop: 12,
              borderTop: `2px solid ${TOKENS.borderStrong}`,
            }}
          >
            <span>0% AI Dosage Math</span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>100% Deterministic Label Data</span>
          </div>
        </AbsoluteFill>
      )}
    </AudioPulseProvider>
  );
};
