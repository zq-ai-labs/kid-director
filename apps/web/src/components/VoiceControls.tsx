'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Sparkles, Square, Volume2 } from 'lucide-react';
import type { TemplateCode } from '@kid-director/shared';
import { api, resolveMediaUrl } from '@/lib/api';
import { acquireMicChannel, releaseMicChannel } from '@/lib/rt-voice/mic-mutex';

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
 * 语音朗读「读给我听」（核对门控必备）：立体游戏胶囊风格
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
      className={`btn-game px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
        speaking ? 'btn-game-sky' : 'btn-game-white text-sky-700'
      }`}
    >
      <Volume2 className={`w-3.5 h-3.5 ${speaking ? 'animate-pulse' : 'text-sky-500'}`} />
      <span>{speaking ? '正在朗读...' : label}</span>
    </button>
  );
}

/**
 * Push-to-Talk 发光立体麦克风能量球（游戏化触控反馈）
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
      ? '点一下发光麦球，体验闪电猫口语轻纠偏！'
      : '点一下开始说话，说完先核对文字再变魔法画！'
  );
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const collectedRef = useRef('');

  useEffect(() => {
    if (!recording) {
      setLiveHint(
        voiceReserved
          ? '点一下发光麦球，体验闪电猫口语轻纠偏！'
          : '点一下开始说话，说完先核对文字再变魔法画！'
      );
    }
  }, [voiceReserved, recording]);

  const stopRecording = () => {
    if (recogRef.current) {
      try {
        recogRef.current.stop();
      } catch {
        // ignore
      }
      recogRef.current = null;
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      try {
        mediaRecRef.current.stop();
      } catch {
        // ignore
      }
      mediaRecRef.current = null;
    }
    releaseMicChannel('studio-dictation');
    setRecording(false);
  };

  // V3-1 失焦 / 退后台 / 卸载时强制释放麦克风轨道
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') stopRecording();
    };
    const onBlur = () => {
      if (recogRef.current || mediaRecRef.current) stopRecording();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('blur', onBlur);
      stopRecording();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startServerAudioFallback = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setRecording(true);
      setLiveHint('闪电猫正在认真听并帮你想字...');
      setTimeout(() => {
        setRecording(false);
        setLiveHint('已经帮你记下来啦，快去右边核对文字吧！');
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
          setLiveHint('正在识别你的创意并进行儿童同音轻纠偏...');
          try {
            const res = await api.transcribeAudio({
              audioDataUrl: typeof reader.result === 'string' ? reader.result : undefined,
              templateCode,
              sessionId,
            });
            setLiveHint('识别完成，快和质检官一起读一遍！');
            onTranscript(res.correctedText, res.provider === 'mock');
          } catch {
            setLiveHint('已为你填入示例创意，快去右边改几个字吧！');
            onTranscript(sampleText, true);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecRef.current = mr;
      mr.start();
      setRecording(true);
      setLiveHint('正在收音中... 说完再点一下麦球！');
    } catch {
      setRecording(true);
      setLiveHint('未检测到麦克风权限，正在用示例声音体验纠偏...');
      setTimeout(() => {
        setRecording(false);
        setLiveHint('已填入儿童口语示例，请核对右侧文字！');
        onTranscript(sampleText, true);
      }, 900);
    }
  };

  const handleClick = () => {
    if (recording) {
      stopRecording();
      return;
    }

    const isSecure = typeof window !== 'undefined' && window.isSecureContext;
    if (voiceReserved && !isSecure) {
      setRecording(true);
      setLiveHint('闪电猫正在竖起耳朵体验儿童口语轻纠偏...');
      setTimeout(() => {
        setRecording(false);
        setLiveHint('已填入纠偏后的口语创意，可以直接改字或点灵感词块！');
        onTranscript(sampleText, true);
      }, 850);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    // V3-1 全局双麦互斥：抢占麦克风前先释放闪电猫实时语音或其他麦轨
    acquireMicChannel('studio-dictation', stopRecording);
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
        releaseMicChannel('studio-dictation');
        setLiveHint('未检测到麦克风权限，已用儿童口语示例演示纠偏');
        onTranscript(sampleText, true);
      };

      recog.onend = () => {
        setRecording(false);
        recogRef.current = null;
        releaseMicChannel('studio-dictation');
        if (collectedRef.current) {
          onTranscript(collectedRef.current, false);
          setLiveHint('识别完成，请和质检官一起核对右侧文字！');
        }
      };

      recogRef.current = recog;
      setRecording(true);
      setLiveHint('我在认真听啦... 说完再点一下麦球！');
      recog.start();
    } catch {
      setRecording(false);
      onTranscript(sampleText, true);
    }
  };

  return (
    <div className="py-5 flex flex-col items-center justify-center rounded-[24px] bg-gradient-to-b from-sky-50/80 via-white to-orange-50/70 border-2 border-sky-100 my-3">
      {voiceReserved && (
        <span className="mb-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">
          <Sparkles className="w-3 h-3 text-amber-500" />
          一键试说 · 体验 AI 儿童同音轻纠偏
        </span>
      )}
      <div className="relative flex items-center justify-center">
        {recording && (
          <>
            <span className="absolute w-44 h-44 rounded-full bg-orange-400/20 anim-breathe" />
            <span className="absolute w-36 h-36 rounded-full bg-amber-300/30 anim-breathe" style={{ animationDelay: '0.4s' }} />
          </>
        )}
        <button
          type="button"
          onClick={handleClick}
          className={`btn-game relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center gap-1.5 ${
            recording ? 'btn-game-orange scale-95' : 'btn-game-sky'
          }`}
        >
          {recording ? <Square className="w-6 h-6 fill-current" /> : <Mic className="w-7 h-7" />}
          <span className="text-xs font-extrabold tracking-wide">
            {recording ? '点此说完' : voiceReserved ? '点我试说' : '点我录创意'}
          </span>
        </button>
      </div>
      <div className="min-h-7 mt-4 flex items-center gap-1.5">
        {recording ? (
          [0, 0.12, 0.24, 0.08, 0.2, 0.32, 0.15].map((delay, i) => (
            <span
              key={i}
              className="w-1.5 h-6 rounded-full bg-gradient-to-t from-orange-500 to-amber-400 anim-eq"
              style={{ animationDelay: `${delay}s` }}
            />
          ))
        ) : (
          <span className="text-xs font-semibold text-slate-600 text-center px-4 leading-relaxed">
            {liveHint}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * 15 秒童声宣言小电台播放与录制条（修复切换作品音轨串音 Bug + 游戏化波纹卡）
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

  // 修复切换不同作品时 audioRef 不重置旧音轨的串音 Bug
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlaying(false);
  }, [audioUrl, fallbackSpeakText]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (timerRef.current) clearInterval(timerRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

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
      releaseMicChannel('studio-declaration');
      setRecording(false);
      return;
    }

    acquireMicChannel('studio-declaration', () => {
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      if (timerRef.current) clearInterval(timerRef.current);
      setRecording(false);
    });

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
        releaseMicChannel('studio-declaration');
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

  const bars = [5, 10, 14, 7, 13, 10, 6, 14, 8, 12, 7, 10, 13, 6, 11, 5];

  return (
    <div className="p-3.5 rounded-[22px] bg-gradient-to-r from-orange-50 via-amber-50/70 to-sky-50 border-2 border-orange-200/80 shadow-[0_3px_0_#fed7aa] flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={togglePlay}
          className="no-print btn-game btn-game-orange w-10 h-10 rounded-full flex items-center justify-center shrink-0"
          title="播放童声宣言"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5 fill-current" />}
        </button>
        <div className="print-only w-8 h-8 rounded-full border border-orange-300 text-orange-600 flex items-center justify-center shrink-0">
          <Mic className="w-4 h-4 mx-auto mt-1.5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-slate-800 truncate">
            {recording
              ? `正在录制童声宣言（${elapsed}/15 秒）...`
              : audioUrl
                ? `已录制 ${durationSec} 秒真实童声宣言`
                : `小导演童声宣言 · ${durationSec} 秒`}
          </div>
          <div className="flex items-center gap-1 h-3.5 mt-1">
            {bars.map((h, i) => (
              <span
                key={i}
                className={`w-1 rounded-full bg-gradient-to-t from-orange-500 to-amber-400 ${
                  playing || recording ? 'anim-eq' : 'opacity-65'
                }`}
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
            className={`no-print btn-game px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 ${
              recording ? 'bg-rose-500 text-white shadow-[0_3px_0_#be123c]' : 'btn-game-white'
            }`}
          >
            <Mic className="w-3.5 h-3.5 text-orange-500" />
            <span>{recording ? '结束录音' : '重录 15s'}</span>
          </button>
        )}
        <span className="px-2 py-0.5 rounded-lg bg-white/80 text-xs font-mono font-bold text-orange-800">
          00:{String(recording ? elapsed : durationSec).padStart(2, '0')}
        </span>
      </div>
    </div>
  );
}
