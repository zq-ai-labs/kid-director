'use client';

/**
 * V3-1 全局双麦互斥锁（协调教室 Step 2 VoiceDictationDisc、Step 4 15s 宣言录音与 RtVoiceControlBar）
 * 任一通道申请开麦前，强制同步释放上一路麦克风轨道，彻底杜绝双麦抢占或串音。
 */
let activeChannelId: string | null = null;
let activeReleaseFn: (() => void) | null = null;

export function acquireMicChannel(channelId: string, releaseFn: () => void): void {
  if (activeChannelId && activeChannelId !== channelId && activeReleaseFn) {
    const prevRelease = activeReleaseFn;
    activeChannelId = null;
    activeReleaseFn = null;
    try {
      prevRelease();
    } catch {
      // ignore cleanup error from previous channel
    }
  }
  activeChannelId = channelId;
  activeReleaseFn = releaseFn;
}

export function releaseMicChannel(channelId: string): void {
  if (activeChannelId === channelId) {
    activeChannelId = null;
    activeReleaseFn = null;
  }
}

export function getActiveMicChannel(): string | null {
  return activeChannelId;
}
