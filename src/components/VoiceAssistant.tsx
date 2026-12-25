import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Play, Send, Square, Volume2 } from 'lucide-react';
import type { ResearchReport } from '../types';

interface VoiceAssistantProps {
  reports: ResearchReport[];
  onLaunchResearchQuery: (prompt: string) => void;
}

export const VoiceAssistant: React.FC<VoiceAssistantProps> = ({ reports, onLaunchResearchQuery }) => {
  const [language, setLanguage] = useState<'en-US' | 'te-IN'>('en-US');
  const [voice, setVoice] = useState<'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr'>('Kore');
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [micPermissionState, setMicPermissionState] = useState<string>('not requested');
  const [narrationText, setNarrationText] = useState(reports[0]?.executiveSummary ?? '');
  const [ttsBusy, setTtsBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [infoNote, setInfoNote] = useState('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    return () => {
      speechRecRef.current?.stop();
      mediaRecRef.current?.stop();
      audioRef.current?.pause();
      window.speechSynthesis?.cancel();
    };
  }, []);

  const startVoiceCapture = async () => {
    setError('');
    setInfoNote('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone API unavailable in this browser. Type your research query below instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermissionState('granted');

      // Prefer Web Speech API when available for low-latency interim feedback
      const win = window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          continuous: boolean;
          interimResults: boolean;
          onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
          onerror: (e: { error: string }) => void;
          onend: () => void;
          start: () => void;
          stop: () => void;
        };
        webkitSpeechRecognition?: new () => {
          lang: string;
          continuous: boolean;
          interimResults: boolean;
          onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
          onerror: (e: { error: string }) => void;
          onend: () => void;
          start: () => void;
          stop: () => void;
        };
      };

      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechRec) {
        stream.getTracks().forEach((t) => t.stop());
        const rec = new SpeechRec();
        rec.lang = language;
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (e) => {
          const text = Array.from(e.results)
            .map((r) => r[0].transcript)
            .join(' ');
          setTranscript(text);
        };
        rec.onerror = (ev) => {
          setError(`Speech recognition error: ${ev.error}. You can type manually below.`);
          setListening(false);
        };
        rec.onend = () => setListening(false);
        speechRecRef.current = rec;
        rec.start();
        setListening(true);
        setInfoNote(`Listening via browser Speech Recognition (${language}).`);
        return;
      }

      // Fallback: Record clip & send to Gemini transcription API
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const fd = new FormData();
        fd.append('audio', blob, 'query.webm');
        setInfoNote('Transcribing via Gemini (gemini-3.5-transcribe)...');
        try {
          const res = await fetch('/api/voice/transcribe', { method: 'POST', body: fd });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Transcription failed.');
          setTranscript(json.transcript || '');
          setInfoNote('Transcription complete.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Transcription error.');
        }
      };
      mediaRecRef.current = recorder;
      recorder.start();
      setListening(true);
      setInfoNote('Recording audio — click Stop to transcribe with Gemini.');
    } catch {
      setMicPermissionState('denied');
      setError('Microphone permission denied. Please allow microphone access or use the text input alternative.');
    }
  };

  const stopVoiceCapture = () => {
    speechRecRef.current?.stop();
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop();
    }
    setListening(false);
  };

  const handleStopPlayback = () => {
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.currentTime = 0;
    window.speechSynthesis?.cancel();
    setPlaying(false);
  };

  const handleSpeak = async (useGeminiTts: boolean) => {
    const text = narrationText.trim();
    if (!text) return;
    handleStopPlayback();
    setError('');
    setInfoNote('');

    if (!useGeminiTts) {
      if (!('speechSynthesis' in window)) {
        setError('Browser Speech Synthesis is unavailable.');
        return;
      }
      const utter = new SpeechSynthesisUtterance(text.slice(0, 2000));
      utter.lang = language;
      utter.onend = () => setPlaying(false);
      utter.onerror = () => setPlaying(false);
      setPlaying(true);
      window.speechSynthesis.speak(utter);
      setInfoNote(`Speaking with browser voice (${language}).`);
      return;
    }

    setTtsBusy(true);
    try {
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 2500), language, voice }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gemini TTS unavailable.');
      const audio = new Audio(`data:${json.mimeType || 'audio/wav'};base64,${json.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setPlaying(false);
      audio.play();
      setPlaying(true);
      setInfoNote(`Narrating with Gemini TTS (${voice}, ${language}).`);
    } catch (err) {
      setError(`${err instanceof Error ? err.message : 'TTS error.'} You can use Browser Voice below.`);
    } finally {
      setTtsBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">AI Voice Assistant</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              English and Telugu voice queries & report narration. Microphone permission is requested only when you click Start.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <select value={language} onChange={(e) => setLanguage(e.target.value as 'en-US' | 'te-IN')} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="en-US">English (en-US)</option>
              <option value="te-IN">Telugu (te-IN)</option>
            </select>
            <select value={voice} onChange={(e) => setVoice(e.target.value as typeof voice)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="Kore">Kore</option>
              <option value="Puck">Puck</option>
              <option value="Charon">Charon</option>
              <option value="Fenrir">Fenrir</option>
              <option value="Zephyr">Zephyr</option>
            </select>
          </div>
        </div>

        <div className="text-[11px] font-mono text-slate-500">Microphone permission: {micPermissionState}</div>
        {error && <div className="text-xs text-rose-600 dark:text-rose-400">{error}</div>}
        {infoNote && <div className="text-xs text-indigo-600 dark:text-indigo-400">{infoNote}</div>}
      </section>

      <div className="grid md:grid-cols-2 gap-5">
        {/* STT Query */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Voice Research Query (Speech-to-Text)</h2>
          <div className="flex items-center gap-2">
            {!listening ? (
              <button
                type="button"
                onClick={startVoiceCapture}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
              >
                <Mic className="w-4 h-4" /> Start Listening
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceCapture}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700"
              >
                <MicOff className="w-4 h-4" /> Stop
              </button>
            )}
          </div>
          <textarea
            rows={4}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your spoken query appears here — or type directly if voice is unavailable..."
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
          <button
            type="button"
            disabled={!transcript.trim()}
            onClick={() => onLaunchResearchQuery(transcript.trim())}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> Send to Agentic Research
          </button>
        </section>

        {/* TTS Narration */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Report Narration (Text-to-Speech)</h2>
            {reports.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  const rep = reports.find((r) => r.id === e.target.value);
                  if (rep) setNarrationText(rep.executiveSummary || rep.markdown.slice(0, 1200));
                }}
                className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 max-w-[180px]"
              >
                <option value="" disabled>Load report summary...</option>
                {reports.map((r) => <option key={r.id} value={r.id}>{r.title.slice(0, 32)}</option>)}
              </select>
            )}
          </div>
          <textarea
            rows={4}
            value={narrationText}
            onChange={(e) => setNarrationText(e.target.value)}
            placeholder="Paste English or Telugu text to narrate..."
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={ttsBusy || !narrationText.trim()}
              onClick={() => handleSpeak(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {ttsBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
              Gemini TTS
            </button>
            <button
              type="button"
              disabled={!narrationText.trim()}
              onClick={() => handleSpeak(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" /> Browser Voice
            </button>
            {playing && (
              <button
                type="button"
                onClick={handleStopPlayback}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-medium"
              >
                <Square className="w-3.5 h-3.5" /> Stop
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
