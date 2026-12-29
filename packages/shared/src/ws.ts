import type {
  ClassSession,
  PeerFeedbackItem,
  ScreenMode,
  SeatDetail,
  SessionStatus,
  TemplateCode,
} from './types.js';

export type WsEvent =
  | { type: 'connected'; sessionId: string; timestamp: string }
  | { type: 'session:updated'; session: ClassSession }
  | { type: 'session:lock_changed'; sessionId: string; locked: boolean; status: SessionStatus }
  | { type: 'session:roles_swapped'; sessionId: string; message: string }
  | { type: 'seat:updated'; sessionId: string; seatDetail: SeatDetail }
  | { type: 'helper:requested'; sessionId: string; seatId: string; groupNo: number; draftText: string }
  | { type: 'helper:pushed'; sessionId: string; seatId: string; pushedText: string }
  | { type: 'audit:pending'; sessionId: string; seatId: string; groupNo: number; versionNo: number; note: string }
  | { type: 'audit:resolved'; sessionId: string; seatId: string; versionNo: number; approved: boolean }
  | { type: 'showcase:updated'; sessionId: string; screenMode: ScreenMode; activeShowcaseSeatId: string | null; showBugPins: boolean }
  | { type: 'sticker:added'; sessionId: string; seatId: string; stickersCount: number }
  | { type: 'peer:feedback_added'; sessionId: string; targetSeatId: string; targetCreationId: string; feedback: PeerFeedbackItem }
  | { type: 'template:changed'; sessionId: string; templateCode: TemplateCode };
