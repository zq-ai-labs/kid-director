'use client';

export type HandOffTrigger = 'pointerdown' | 'touchstart' | 'keydown' | 'escape' | 'wheel';

/**
 * 真实意图级手势接管监听器（V2 第 3.3 节）
 * - 捕获阶段监听 pointerdown / touchstart / 业务 keydown / Escape / 归一化大滚轮
 * - 严禁绑定裸无按键 mousemove；校验 event.isTrusted 过滤 AI 合成事件
 * - 自动忽略标注 data-rt-voice-control="true" 的语音控制栏自身操作
 */
export function attachIntentHandOffListeners(opts: {
  enabled: boolean;
  onUserHandOff: (trigger: HandOffTrigger) => void;
}): () => void {
  if (!opts.enabled || typeof window === 'undefined') return () => {};

  const isInsideVoiceBar = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-rt-voice-control="true"]'));
  };

  let lastTriggerMs = 0;
  const emit = (trigger: HandOffTrigger, ev: Event) => {
    if (!ev.isTrusted) return;
    if (trigger !== 'escape' && isInsideVoiceBar(ev.target)) return;
    const now = performance.now();
    if (now - lastTriggerMs < 120) return;
    lastTriggerMs = now;
    opts.onUserHandOff(trigger);
  };

  const onPointerDown = (ev: PointerEvent) => emit('pointerdown', ev);
  const onTouchStart = (ev: TouchEvent) => emit('touchstart', ev);
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      emit('escape', ev);
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(ev.key)) return;
    emit('keydown', ev);
  };
  const onWheel = (ev: WheelEvent) => {
    // 按 deltaMode 归一化，仅主动大滚轮触发让权，过滤触控板微抖
    const mult = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1;
    const mag = Math.abs(ev.deltaY * mult) + Math.abs(ev.deltaX * mult);
    if (mag >= 85) {
      emit('wheel', ev);
    }
  };

  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('touchstart', onTouchStart, true);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('wheel', onWheel, { capture: true, passive: true });

  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('touchstart', onTouchStart, true);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('wheel', onWheel, true);
  };
}
