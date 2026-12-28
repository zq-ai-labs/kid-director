'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, Volume2 } from 'lucide-react';
import type { TemplateCode } from '@kid-director/shared';
import { api, resolveMediaUrl } from '@/lib/api';

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * 语音朗读「读给我听」（核对门控必备）：优先尝试后端 CosyVoice TTS，自动平滑降级浏览器中文朗读
 */
export function SpeakButton({ text, label = '读给我听' }: { text: string; label?: string }) {
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleToggle = async () => {
    if (speaking) {
      audioRef.current?.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setSpeaking(false);
      return;
    }

    setSpeaking(true);
    try {
      const tts = await api.synthesizeTts(text);
      if (!tts.fallbackToBrowserSpeech && tts.audioDataUrl) {
        const audio = new Audio(tts.audioDataUrl);
        audioRef.current = audio;
        audio.onended = () => setSpeaking(false);
        audio.onerror = () => setSpeaking(false);
        await audio.play();
        return;
      }
    } catch {
      // 平滑回退浏览器原生语音朗读
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 0.96;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
    } else {
      setSpeaking(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      className="px-3 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)] hover:border-zinc-400 text-xs font-medium flex items-center gap-1.5 transition"
    >
      <Volume2 className="w-3.5 h-3.5" />
      <span>{speaking ? '朗读中...' : label}</span>
    </button>
  );
}

/**
 * Push-to-Talk 耳麦语音输入圆盘（双轨兼容 + 语音预留态优雅交互）：
 * 1) 未接入外部云端 ASR 时（voiceReserved=true），保留完整交互位与动效，点击即演示儿童口语录入并交由大模型做同音轻纠偏；
 * 2) 接入云端或浏览器支持 Web Speech API 时，无缝自动切换真实麦克风识别；
 * 3) iPad Safari 无 SpeechRecognition 时走 MediaRecorder -> /api/speech/transcribe，零卡死。
 */
export function VoiceDictationDisc({
  sampleText,
  templateCode = 'S',
  sessionId,
  voiceReserved = false,
  onTranscript,
}: {
  sampleText: string;
  templateCode?: TemplateCode;
  sessionId?: string;
  voiceReserved?: boolean;
  onTranscript: (rawTranscript: string, simulated: boolean) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [liveHint, setLiveHint] = useState(
    voiceReserved
      ? '语音识别接口已预留 · 点此体验口语示例纠偏，或直接在右侧输入文字'
      : '点击开始说话（兼容 iPad 与电脑耳麦，识别后先核对再发送）'
  );
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const collectedRef = useRef('');

  useEffect(() => {
    if (!recording) {
      setLiveHint(
        voiceReserved
          ? '语音识别接口已预留 · 点此体验口语示例纠偏，或直接在右侧输入文字'
          : '点击开始说话（兼容 iPad 与电脑耳麦，识别后先核对再发送）'
      );
    }
  }, [voiceReserved, recording]);

  const stopRecording = () => {
    if (recogRef.current) {
      recogRef.current.stop();
      recogRef.current = null;
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop();
      mediaRecRef.current = null;
    }
    setRecording(false);
  };

  const startServerAudioFallback = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecording(true);
      setLiveHint('正在模拟耳麦拾音与同音纠偏...');
      setTimeout(() => {
        setRecording(false);
        setLiveHint('已录入模拟口述，请核对右侧文字');
        onTranscript(sampleText, true);
      }, 950);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      mediaChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(mediaChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          setLiveHint('正在上传后端识别并执行儿童同音轻纠偏...');
          try {
            const res = await api.transcribeAudio({
              audioDataUrl: typeof reader.result === 'string' ? reader.result : undefined,
              templateCode,
              sessionId,
            });
            setLiveHint('后端语音识别完成，请和质检官一起核对右侧文字');
            onTranscript(res.correctedText, res.provider === 'mock');
          } catch {
            setLiveHint('已回退示例语音，请核对后微调');
            onTranscript(sampleText, true);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecRef.current = mr;
      mr.start();
      setRecording(true);
      setLiveHint('iPad 耳麦录音中... 说完再点一下发送到后端转写');
    } catch {
      setRecording(true);
      setLiveHint('未检测到麦克风权限，正在用儿童口语示例演示纠偏...');
      setTimeout(() => {
        setRecording(false);
        setLiveHint('已录入儿童口语示例，请核对右侧文字');
        onTranscript(sampleText, true);
      }, 900);
    }
  };

  const handleClick = () => {
    if (recording) {
      stopRecording();
      return;
    }

    // 当云端语音模型暂未接入且当前为非 HTTPS 局域网/公网纯 IP 时，直接顺滑演示口语纠偏避免浏览器权限报错
    const isSecure = typeof window !== 'undefined' && window.isSecureContext;
    if (voiceReserved && !isSecure) {
      setRecording(true);
      setLiveHint('语音通道已预留，正在体验儿童口语示例并执行 AI 同音轻纠偏...');
      setTimeout(() => {
        setRecording(false);
        setLiveHint('已填入纠偏后的口语示例，可直接编辑或点选下方 AI 灵感');
        onTranscript(sampleText, true);
      }, 850);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      void startServerAudioFallback();
      return;
    }

    try {
      const recog = new Ctor();
      recog.lang = 'zh-CN';
      recog.continuous = false;
      recog.interimResults = true;
      collectedRef.current = '';

      recog.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          combined += ev.results[i]?.[0]?.transcript ?? '';
        }
        collectedRef.current = combined.trim();
        if (collectedRef.current) {
          setLiveHint(`听到了：${collectedRef.current}`);
        }
      };

      recog.onerror = () => {
        setRecording(false);
        recogRef.current = null;
        // 麦克风未授权时平滑回退，不阻断课堂演示
        setLiveHint('未检测到麦克风权限，已用儿童口语示例演示纠偏');
        onTranscript(sampleText, true);
      };

      recog.onend = () => {
        setRecording(false);
        recogRef.current = null;
        if (collectedRef.current) {
          onTranscript(collectedRef.current, false);
          setLiveHint('识别完成，请和质检官一起核对右侧文字');
        }
      };

      recogRef.current = recog;
      setRecording(true);
      setLiveHint('正在倾听中... 说完再点一下即可停止');
      recog.start();
    } catch {
      setRecording(false);
      onTranscript(sampleText, true);
    }
  };

  return (
    <div className="py-7 flex flex-col items-center justify-center">
      {voiceReserved && (
        <span className="mb-4 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-[11px] font-medium text-[var(--muted)]">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
          云端语音通道已预留 · 当前支持文字与示例纠偏体验
        </span>
      )}
      <div className="relative flex items-center justify-center">
        {recording && <span className="absolute w-40 h-40 rounded-full bg-[#E06D3B]/25 anim-breathe" />}
        <button
          type="button"
          onClick={handleClick}
          className={`relative z-10 w-28 h-28 rounded-full shadow-xl flex flex-col items-center justify-center gap-1.5 transition ${
            recording
              ? 'bg-[#E06D3B] text-white scale-95'
              : 'bg-[#18181B] text-white hover:opacity-90'
          }`}
        >
          {recording ? <Square className="w-5 h-5" /> : <Mic className="w-6 h-6" />}
          <span className="text-xs font-medium">
            {recording ? '点此停止' : voiceReserved ? '语音预留 / 试说' : '按住 / 点击说话'}
          </span>
        </button>
      </div>
      <div className="min-h-7 mt-5 flex items-center gap-1">
        {recording ? (
          [0, 0.12, 0.24, 0.08, 0.2, 0.32, 0.15].map((delay, i) => (
            <span
              key={i}
              className="w-1 h-5 rounded-full bg-[#E06D3B] anim-eq"
              style={{ animationDelay: `${delay}s` }}
            />
          ))
        ) : (
          <span className="text-xs text-[var(--muted)] text-center px-2 leading-relaxed">{liveHint}</span>
        )}
      </div>
    </div>
  );
}

/**
 * 15 秒童声宣言录制与播放条（支持真实 MediaRecorder 录音或播放已存童声/TTS 演示）
 */
export function VoiceDeclarationBar({
  audioUrl,
  durationSec,
  fallbackSpeakText,
  canRecord = false,
  onRecorded,
}: {
  audioUrl?: string;
  durationSec: number;
  fallbackSpeakText: string;
  canRecord?: boolean;
  onRecorded?: (dataUrl: string, seconds: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const togglePlay = () => {
    if (audioUrl) {
      if (!audioRef.current) {
        audioRef.current = new Audio(resolveMediaUrl(audioUrl));
        audioRef.current.onended = () => setPlaying(false);
      }
      if (playing) {
        audioRef.current.pause();
        setPlaying(false);
      } else {
        audioRef.current.play().catch(() => setPlaying(false));
        setPlaying(true);
      }
      return;
    }

    // 演示数据尚未录真实音轨时用语音合成朗读三问复盘
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (playing) {
        window.speechSynthesis.cancel();
        setPlaying(false);
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(fallbackSpeakText);
      u.lang = 'zh-CN';
      u.onend = () => setPlaying(false);
      setPlaying(true);
      window.speechSynthesis.speak(u);
    }
  };

  const toggleRecord = async () => {
    if (!canRecord || !onRecorded) return;
    if (recording) {
      recorderRef.current?.stop();
      if (timerRef.current) clearInterval(timerRef.current);
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      setElapsed(0);
      const startedAt = Date.now();

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const secs = Math.max(1, Math.min(15, Math.round((Date.now() - startedAt) / 1000)));
          if (typeof reader.result === 'string') {
            onRecorded(reader.result, secs);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorderRef.current = mr;
      mr.start();
      setRecording(true);
      timerRef.current = setInterval(() => {
        const s = Math.round((Date.now() - startedAt) / 1000);
        setElapsed(s);
        if (s >= 15) {
          mr.stop();
          if (timerRef.current) clearInterval(timerRef.current);
          setRecording(false);
        }
      }, 300);
    } catch {
      setRecording(false);
    }
  };

  const bars = [4, 8, 12, 6, 11, 9, 5, 12, 7, 10, 6, 8, 11, 5, 9, 4];

  return (
    <div className="p-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={togglePlay}
          className="w-9 h-9 rounded-full bg-[#E06D3B] text-white flex items-center justify-center shrink-0 hover:bg-[#cf5e2e] transition"
          title="播放童声宣言"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <div className="min-w-0">
          <div className="text-xs font-medium truncate">
            {recording
              ? `正在录制童声宣言（${elapsed}/15 秒）...`
              : audioUrl
                ? `已录制 ${durationSec} 秒真实童声宣言（将存入成长档案）`
                : `演示童声宣言 · ${durationSec} 秒（点击试听或重录）`}
          </div>
          <div className="flex items-center gap-0.5 h-3 mt-1">
            {bars.map((h, i) => (
              <span
                key={i}
                className={`w-0.5 rounded-full bg-[#E06D3B]/65 ${playing || recording ? 'anim-eq' : ''}`}
                style={{ height: `${h}px`, animationDelay: `${(i % 5) * 0.12}s` }}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {canRecord && (
          <button
            type="button"
            onClick={toggleRecord}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1 ${
              recording
                ? 'bg-rose-600 text-white'
                : 'bg-white border border-[var(--border)] hover:border-[#E06D3B]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{recording ? '结束录音' : '重录 15s'}</span>
          </button>
        )}
        <span className="text-xs font-mono text-[var(--muted)]">
          00:{String(recording ? elapsed : durationSec).padStart(2, '0')}
        </span>
      </div>
    </div>
  );
}
