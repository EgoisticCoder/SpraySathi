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
import { QrCode } from '../components/QrCode';
import { ToxicityDiamond } from '../components/ToxicityDiamond';
import { APP_URL, FONT_FAMILY, TOKENS } from '../lib/tokens';
import {
  getUiCopy,
  resolveBannedRecord,
  type AvatarGender,
  type SupportedLang,
} from '../lib/verified-data';

export type BannedAlertShortProps = {
  recordId: string;
  language: SupportedLang;
  avatarGender: AvatarGender;
  audioFile?: string;
};

export const BannedAlertShort: React.FC<BannedAlertShortProps> = ({
  recordId,
  language,
  avatarGender,
  audioFile,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const data = resolveBannedRecord({ recordId, language });
  const copy = getUiCopy(language);
  const progressPct = Math.min(100, Math.max(0, (frame / durationInFrames) * 100));

  // Crimson urgency flash during first 45 frames
  const isFlashPhase = frame < 45;
  const flashPulse = isFlashPhase && Math.floor(frame / 6) % 2 === 0;
  const canvasBg = flashPulse ? '#FADBD8' : TOKENS.toxRedBg;

  return (
    <AudioPulseProvider audioFile={audioFile}>
      {({ energy, bars }) => (
        <AbsoluteFill
          style={{
            backgroundColor: canvasBg,
            color: TOKENS.inkPrimary,
            fontFamily: FONT_FAMILY,
            border: `24px solid ${TOKENS.toxRed}`,
            padding: '44px 48px 56px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Persistent Top Danger Header */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 32, fontWeight: 900, color: '#8E1717' }}>
                SPRAY SATHI · SAFETY ALARM
              </span>
              <div
                style={{
                  padding: '10px 22px',
                  borderRadius: 999,
                  backgroundColor: TOKENS.toxRed,
                  color: TOKENS.inkInverse,
                  fontSize: 24,
                  fontWeight: 900,
                }}
              >
                🚨 {copy.bannedBadge}
              </div>
            </div>
            <div style={{ width: '100%', height: 8, borderRadius: 999, backgroundColor: '#F5C2C0', overflow: 'hidden' }}>
              <div style={{ width: `${progressPct}%`, height: '100%', backgroundColor: TOKENS.toxRed }} />
            </div>
          </div>

          {/* SCENE 1 (0–6s / frames 0–180): Stop Hook */}
          <Sequence from={0} durationInFrames={180} layout="none">
            {(() => {
              const sFrame = frame;
              const enter = spring({ frame: sFrame, fps, config: { damping: 12, stiffness: 150 } });

              return (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 38,
                    transform: `scale(${interpolate(enter, [0, 1], [0.92, 1])})`,
                  }}
                >
                  <AvatarStage
                    gender={avatarGender}
                    pose="danger"
                    audioEnergy={energy}
                    audioBars={bars}
                    size={380}
                    statusText={copy.dangerLabel}
                    dangerShake
                  />

                  <div
                    style={{
                      padding: '22px 44px',
                      borderRadius: 999,
                      backgroundColor: TOKENS.toxRed,
                      color: TOKENS.inkInverse,
                      fontSize: 56,
                      fontWeight: 900,
                      letterSpacing: '0.03em',
                      textAlign: 'center',
                      boxShadow: '0 14px 34px rgba(198, 40, 40, 0.35)',
                    }}
                  >
                    ✋ {copy.stopBanner}
                  </div>

                  <div
                    style={{
                      width: '100%',
                      padding: '32px',
                      borderRadius: 30,
                      backgroundColor: TOKENS.bgSurface,
                      border: `4px solid ${TOKENS.toxRed}`,
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 16,
                    }}
                  >
                    <h2 style={{ margin: 0, fontSize: 54, fontWeight: 900, color: '#8E1717' }}>
                      {data.product.brand} · {data.product.active_ingredient}
                    </h2>
                    <p style={{ margin: 0, fontSize: 34, fontWeight: 800, color: TOKENS.inkPrimary }}>
                      {data.productName}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 6 }}>
                      {data.slangAliases.map((alias) => (
                        <span
                          key={alias}
                          style={{
                            padding: '10px 20px',
                            borderRadius: 999,
                            backgroundColor: TOKENS.toxRedBg,
                            border: `2px solid ${TOKENS.toxRed}`,
                            fontSize: 28,
                            fontWeight: 850,
                            color: '#8E1717',
                          }}
                        >
                          ⛔ {alias}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </Sequence>

          {/* SCENE 2 (6–20s / frames 180–600): Legal & Fatal Risk */}
          <Sequence from={180} durationInFrames={420} layout="none">
            {(() => {
              const sFrame = Math.max(0, frame - 180);
              const enter = spring({ frame: sFrame, fps, config: { damping: 14, stiffness: 130 } });

              return (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 30,
                    opacity: enter,
                    transform: `translateY(${interpolate(enter, [0, 1], [40, 0])}px)`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <AvatarStage
                      gender={avatarGender}
                      pose="speaking"
                      audioEnergy={energy}
                      audioBars={bars}
                      size={290}
                      statusText={copy.speakingLabel}
                    />
                  </div>

                  {/* Exact Gazette Order Badge */}
                  <div
                    style={{
                      padding: '28px 32px',
                      borderRadius: 28,
                      backgroundColor: TOKENS.inkPrimary,
                      color: TOKENS.inkInverse,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <span style={{ fontSize: 24, fontWeight: 900, letterSpacing: '0.07em', color: '#FCA5A5' }}>
                      ⚖️ {copy.legalBanLabel}
                    </span>
                    <strong style={{ fontSize: 40, fontWeight: 900, lineHeight: 1.2 }}>
                      {data.gazetteOrderShort}
                    </strong>
                  </div>

                  <ToxicityDiamond color={data.toxicityColor} rawLabel={data.toxicityTriangle} size={110} />

                  {/* High-Contrast Fatal Risk Card */}
                  <div
                    style={{
                      padding: '32px',
                      borderRadius: 28,
                      backgroundColor: TOKENS.bgSurface,
                      border: `5px solid ${TOKENS.toxRed}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }}
                  >
                    <div
                      style={{
                        display: 'inline-block',
                        alignSelf: 'flex-start',
                        padding: '10px 22px',
                        borderRadius: 12,
                        backgroundColor: TOKENS.toxRed,
                        color: TOKENS.inkInverse,
                        fontSize: 32,
                        fontWeight: 900,
                      }}
                    >
                      ☠️ {copy.noAntidote}
                    </div>
                    <p style={{ margin: 0, fontSize: 36, fontWeight: 800, lineHeight: 1.3, color: TOKENS.inkPrimary }}>
                      {data.fatalWarning}
                    </p>
                  </div>
                </div>
              );
            })()}
          </Sequence>

          {/* SCENE 3 (20–35s / frames 600–1050): Emergency & Helpline CTA */}
          <Sequence from={600} durationInFrames={450} layout="none">
            {(() => {
              const sFrame = Math.max(0, frame - 600);
              const enter = spring({ frame: sFrame, fps, config: { damping: 14, stiffness: 120 } });

              return (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 28,
                    opacity: enter,
                    transform: `translateY(${interpolate(enter, [0, 1], [36, 0])}px)`,
                    textAlign: 'center',
                  }}
                >
                  {/* Giant Kisan Call Centre Card */}
                  <div
                    style={{
                      width: '100%',
                      padding: '34px 30px',
                      borderRadius: 32,
                      backgroundColor: TOKENS.toxRed,
                      color: TOKENS.inkInverse,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                      boxShadow: '0 18px 42px rgba(198, 40, 40, 0.35)',
                    }}
                  >
                    <span style={{ fontSize: 28, fontWeight: 900, letterSpacing: '0.06em', opacity: 0.94 }}>
                      📞 {copy.callKcc}
                    </span>
                    <strong
                      style={{
                        fontSize: 88,
                        fontWeight: 900,
                        lineHeight: 1.05,
                        letterSpacing: '-0.02em',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {data.kccNumber}
                    </strong>
                  </div>

                  {/* 108 Ambulance + AIIMS Poison Info */}
                  <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 18 }}>
                    <div
                      style={{
                        padding: '24px 18px',
                        borderRadius: 26,
                        backgroundColor: TOKENS.bgSurface,
                        border: `5px solid ${TOKENS.toxRed}`,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                      }}
                    >
                      <span style={{ fontSize: 24, fontWeight: 900, color: TOKENS.toxRed }}>
                        🚑 {copy.emergency108}
                      </span>
                      <strong
                        style={{
                          fontSize: 74,
                          fontWeight: 900,
                          lineHeight: 1,
                          color: TOKENS.toxRed,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {data.ambulanceNumber}
                      </strong>
                    </div>

                    <div
                      style={{
                        padding: '24px 22px',
                        borderRadius: 26,
                        backgroundColor: TOKENS.bgSurface,
                        border: `4px solid ${TOKENS.inkPrimary}`,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      <span style={{ fontSize: 24, fontWeight: 900, color: TOKENS.inkSecondary }}>
                        🏥 NATIONAL POISON HELPLINE
                      </span>
                      <strong
                        style={{
                          fontSize: 40,
                          fontWeight: 900,
                          color: TOKENS.inkPrimary,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        1800-116-117
                      </strong>
                    </div>
                  </div>

                  <QrCode url={APP_URL} size={290} />

                  <div style={{ fontSize: 30, fontWeight: 900, color: '#8E1717' }}>
                    {copy.verifyQrPrompt} · spray-sathi.vercel.app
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
              fontWeight: 850,
              color: '#8E1717',
              paddingTop: 12,
              borderTop: `2px solid #E5A9A9`,
            }}
          >
            <span>{data.sourceCitation}</span>
            <span>SOS 108</span>
          </div>
        </AbsoluteFill>
      )}
    </AudioPulseProvider>
  );
};
