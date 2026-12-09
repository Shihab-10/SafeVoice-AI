import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowRight, AudioLines, BadgeCheck, CalendarDays, Globe,
  Check, CheckCircle2, Clock3, Copy, FileText, Flag, Info, LockKeyhole, MapPin,
  Mic, MicOff, RefreshCw, Search, ShieldAlert, ShieldCheck, Sparkles, Tag,
  UploadCloud, Users, X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { IncidentAreaPicker, type MapCell } from './LiveRiskMap';
import './ai-classification.css';

export const AI_INCIDENT_CATEGORIES = [
  'Harassment',
  'Street harassment',
  'Verbal harassment',
  'Unsafe transport',
  'Stalking',
  'Online harassment',
  'Physical threat',
  'Other safety concern',
] as const;
export const AI_INCIDENT_SEVERITIES = ['Low', 'Moderate', 'Elevated', 'Critical', 'Unassessed'] as const;

export type AIReportInput = {
  categoryHint: string;
  description: string;
  area: string;
  occurredAt: string;
  anonymous: boolean;
  consent: boolean;
  file: File | null;
  mapCell: MapCell | null;
  language: 'bn' | 'en' | 'mixed';
};

export type AIRecommendedAction = {
  title: string;
  detail: string;
  priority: 'now' | 'soon' | 'optional';
};

export type AIReportRecord = {
  id: string;
  category: string;
  userCategoryHint?: string | null;
  area: string;
  date: string;
  createdAt: string;
  status: string;
  anonymous: boolean;
  description: string;
  occurredAt?: string | null;
  predictedCategory: string | null;
  predictedSeverity: string | null;
  confidenceBand: 'low' | 'medium' | 'high' | null;
  aiExplanation: string | null;
  safetySummary?: string | null;
  recommendedActions?: AIRecommendedAction[];
  actionPlanStatus?: 'ai' | 'fallback' | string;
  aiModel?: string | null;
  classificationStatus: 'completed' | 'unavailable' | 'skipped' | string;
  needsReview: boolean;
  reviewStatus: string;
  reviewReason?: string | null;
  reviewedCategory?: string | null;
  reviewedSeverity?: string | null;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  duplicateFlag: boolean;
  moderationFlag: boolean;
  moderationReason?: string | null;
  attachmentCount?: number;
};

type SpeechRecognitionResultLike = { isFinal: boolean; 0: { transcript: string } };
type SpeechRecognitionEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };

function friendlyDate(value?: string | null) {
  if (!value) return 'Not provided';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
function confidenceLabel(value: AIReportRecord['confidenceBand']) {
  if (value === 'high') return 'High model-reported confidence';
  if (value === 'medium') return 'Moderate model-reported confidence';
  if (value === 'low') return 'Low model-reported confidence';
  return 'Not available';
}
function reviewLabel(value?: string) {
  const labels: Record<string, string> = {
    pending: 'Awaiting review', in_review: 'In review', approved: 'Approved',
    corrected: 'Corrected by reviewer', rejected: 'Rejected',
  };
  return labels[value || ''] || 'Awaiting review';
}

function TypewriterText({ text, startDelay = 0, speed = 14 }: {
  text: string;
  startDelay?: number;
  speed?: number;
}) {
  const [visibleText, setVisibleText] = useState('');
  useEffect(() => {
    let intervalId: number | undefined;
    let timeoutId: number | undefined;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setVisibleText(text);
      return undefined;
    }
    setVisibleText('');
    let index = 0;
    timeoutId = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        index = Math.min(text.length, index + 2);
        setVisibleText(text.slice(0, index));
        if (index >= text.length && intervalId !== undefined) {
          window.clearInterval(intervalId);
        }
      }, speed);
    }, startDelay);
    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [text, startDelay, speed]);

  return <>{visibleText}{visibleText.length < text.length && <span className="sv-ai-type-cursor" aria-hidden="true">▍</span>}</>;
}

function AIActionPlanCard({ report }: { report: AIReportRecord }) {
  const containsBangla = /[\u0980-\u09FF]/.test(report.description || '');
  const fallbackActions: AIRecommendedAction[] = containsBangla ? [
    { title: 'আগে নিজের নিরাপত্তা নিশ্চিত করুন', detail: 'এখন অনিরাপদ বোধ করলে সম্ভব হলে জনসমাগম আছে এমন নিরাপদ জায়গায় যান।', priority: 'now' },
    { title: 'বিশ্বস্ত কাউকে জানান', detail: 'নিরাপদ মনে হলে আপনার বিশ্বস্ত কাউকে কী ঘটেছে এবং আপনি কোথায় আছেন তা জানান।', priority: 'soon' },
    { title: 'তথ্য নিরাপদে সংরক্ষণ করুন', detail: 'প্রাসঙ্গিক মেসেজ বা ঘটনার সময় লিখে রাখতে পারেন, তবে প্রমাণ সংগ্রহ করতে গিয়ে নিজেকে ঝুঁকিতে ফেলবেন না।', priority: 'optional' },
  ] : [
    { title: 'Prioritize your immediate safety', detail: 'If you feel unsafe now, move to a safer populated place if you can do so without increasing risk.', priority: 'now' },
    { title: 'Tell someone you trust', detail: 'If it feels safe, tell a trusted person what happened and where you are.', priority: 'soon' },
    { title: 'Keep information safely', detail: 'Keep relevant messages or note the time only if safe. Do not put yourself at risk to collect evidence.', priority: 'optional' },
  ];
  const actions = report.recommendedActions?.length ? report.recommendedActions.slice(0, 4) : fallbackActions;
  const isAiGuidance = report.actionPlanStatus === 'ai' && report.classificationStatus === 'completed';
  const heading = containsBangla ? 'এখন আপনার করণীয় কী?' : 'What should you do next?';
  const summary = report.safetySummary || (containsBangla
    ? 'নিচের পরামর্শগুলো সাধারণ নিরাপত্তা নির্দেশনা। নিজের পরিস্থিতি অনুযায়ী এবং নিরাপদ মনে হলেই অনুসরণ করুন।'
    : 'These are general safety suggestions. Follow only the steps that feel appropriate and safe in your situation.');
  const priorityLabel = (priority: AIRecommendedAction['priority']) => {
    if (containsBangla) return priority === 'now' ? 'এখনই' : priority === 'soon' ? 'শিগগির' : 'ঐচ্ছিক';
    return priority === 'now' ? 'DO FIRST' : priority === 'soon' ? 'NEXT' : 'OPTIONAL';
  };

  return <section className={'sv-ai-action-plan ' + (isAiGuidance ? 'is-ai' : 'is-fallback')}>
    <div className="sv-ai-action-plan-orb" aria-hidden="true"/>
    <div className="sv-ai-action-plan-topline">
      <span><Sparkles size={14}/>{isAiGuidance ? 'AI-GENERATED SAFETY PLAN' : 'GENERAL SAFETY GUIDANCE'}</span>
      <i><ShieldCheck size={13}/> ADVISORY</i>
    </div>
    <h3><TypewriterText text={heading} speed={25}/></h3>
    <p className="sv-ai-action-plan-summary"><TypewriterText text={summary} startDelay={260} speed={12}/></p>
    <div className="sv-ai-action-list">
      {actions.map((action, index) => <article key={index} style={{ animationDelay: index * 120 + 'ms' }}>
        <span className="sv-ai-action-number">{String(index + 1).padStart(2, '0')}</span>
        <div className="sv-ai-action-copy">
          <div className="sv-ai-action-title-row">
            <strong><TypewriterText text={action.title} startDelay={480 + index * 280} speed={22}/></strong>
            <small className={'sv-ai-action-priority priority-' + action.priority}>{priorityLabel(action.priority)}</small>
          </div>
          <p><TypewriterText text={action.detail} startDelay={760 + index * 320} speed={10}/></p>
        </div>
      </article>)}
    </div>
    <div className="sv-ai-action-plan-footer">
      <Info size={15}/>
      <span>{isAiGuidance
        ? 'Suggestions are based only on the report text. Choose what feels safe; this is not professional or emergency advice.'
        : 'Gemini analysis was unavailable. These are general safety suggestions, not a personalized AI assessment.'}</span>
    </div>
  </section>;
}

export function AIReportPage({ onSubmit, onToast }: {
  onSubmit: (input: AIReportInput) => Promise<AIReportRecord>;
  onToast: (title: string, body?: string) => void;
}) {
  const navigate = useNavigate();
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const [categoryHint, setCategoryHint] = useState('');
  const [description, setDescription] = useState('');
  const [area, setArea] = useState('');
  const [mapCell, setMapCell] = useState<MapCell | null>(null);
  const [occurredAt, setOccurredAt] = useState('');
  const [language, setLanguage] = useState<'bn' | 'en' | 'mixed'>('mixed');
  const [anonymous, setAnonymous] = useState(true);
  const [consent, setConsent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');

  useEffect(() => () => { recognition.current?.stop(); }, []);

  const toggleVoice = () => {
    if (voiceBusy) {
      recognition.current?.stop();
      return;
    }
    const browser = window as SpeechWindow;
    const SpeechRecognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceMessage('Voice-to-text is not available in this browser. You can type your report instead.');
      return;
    }
    try {
      const instance = new SpeechRecognition();
      instance.lang = language === 'bn' ? 'bn-BD' : 'en-US';
      instance.continuous = true;
      instance.interimResults = false;
      instance.onresult = (event) => {
        const transcript: string[] = [];
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          if (result?.isFinal && result[0]?.transcript) transcript.push(result[0].transcript.trim());
        }
        if (transcript.length) {
          setDescription((current) => `${current}${current.trim() ? ' ' : ''}${transcript.join(' ')}`.slice(0, 4000));
          setVoiceMessage('Transcript added. Please read and edit it before submitting.');
        }
      };
      instance.onerror = (event) => {
        setVoiceMessage(event.error === 'not-allowed'
          ? 'Microphone permission was not granted. You can type your report instead.'
          : 'Voice recognition stopped. Your typed text is still available.');
      };
      instance.onend = () => {
        setVoiceBusy(false);
        recognition.current = null;
      };
      recognition.current = instance;
      setVoiceMessage('Listening… speak clearly. You can stop and edit the transcript at any time.');
      setVoiceBusy(true);
      instance.start();
    } catch {
      setVoiceBusy(false);
      setVoiceMessage('Could not start voice recognition. Please type your report instead.');
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = description.trim();
    if (trimmed.length < 10) { setError('Please enter at least 10 characters so the report can be understood.'); return; }
    if (!consent) { setError('Please confirm the AI classification and privacy notice before submitting.'); return; }
    if (file && file.size > 8 * 1024 * 1024) { setFileError('This file is larger than 8 MB. Choose a smaller file.'); return; }
    setBusy(true);
    setError('');
    try {
      recognition.current?.stop();
      const saved = await onSubmit({
        categoryHint, description: trimmed, area, occurredAt, anonymous, consent, file, mapCell, language,
      });
      onToast('Report submitted', 'Your report has been saved. Review the AI advisory result below.');
      navigate(`/report-result/${encodeURIComponent(saved.id)}`, { state: { report: saved } });
    } catch (requestError) {
      setError((requestError as Error).message || 'Your report could not be submitted. Please try again.');
    } finally {
      setBusy(false);
      setVoiceBusy(false);
    }
  };

  return <main className="sv-ai-page sv-ai-report-page">
    <header className="sv-ai-hero">
      <div className="sv-ai-hero-copy">
        <span className="sv-ai-eyebrow"><Sparkles size={15}/> AI-POWERED INCIDENT REPORTING</span>
        <h1>Report an incident</h1>
        <p>Share what happened in your own words. SafeVoice AI will suggest an incident type and severity so the report can be reviewed consistently.</p>
        <div className="sv-ai-trust-row"><span><ShieldCheck size={15}/> Privacy-aware</span><span><Globe size={15}/> Bangla · English · Mixed</span><span><Sparkles size={15}/> AI-assisted</span></div>
      </div>
      <div className="sv-ai-hero-art" aria-hidden="true"><span className="sv-ai-art-orbit"/><span className="sv-ai-art-shield"><ShieldCheck size={58}/></span><span className="sv-ai-art-sparkle">✦</span></div>
    </header>

    <div className="sv-ai-report-layout">
      <form className="sv-ai-card sv-ai-form-card" onSubmit={submit}>
        <div className="sv-ai-step-row"><span className="sv-ai-step is-active"><i>1</i><b>Incident details</b></span><span className="sv-ai-step-line"/><span className="sv-ai-step"><i>2</i><b>Evidence & privacy</b></span><span className="sv-ai-step-line"/><span className="sv-ai-step"><i>3</i><b>AI result</b></span></div>

        <section className="sv-ai-form-section">
          <div className="sv-ai-section-heading"><span className="sv-ai-section-number">01</span><div><h2>Tell us what happened</h2><p>Write in Bangla, English, or a mix of both. Only share details you feel comfortable sharing.</p></div></div>
          <label className="sv-ai-label" htmlFor="sv-ai-description">Incident description <span>Required</span></label>
          <textarea id="sv-ai-description" className="sv-ai-textarea" rows={6} value={description} onChange={(event) => { setDescription(event.target.value.slice(0, 4000)); setError(''); }} placeholder="Describe what happened, when it happened, and any details that may help us understand the safety concern…" maxLength={4000} required/>
          <div className="sv-ai-input-meta"><span>{description.length.toLocaleString()} / 4,000 characters</span><span>Do not include passwords or unnecessary identifying details.</span></div>
          <div className="sv-ai-voice-row">
            <button type="button" className={`sv-ai-voice-button ${voiceBusy ? 'is-listening' : ''}`} onClick={toggleVoice}><span>{voiceBusy ? <MicOff size={17}/> : <Mic size={17}/>}</span>{voiceBusy ? 'Stop voice input' : 'Voice to text'}<AudioLines size={16}/></button>
            <label className="sv-ai-language"><span>Speech language</span><select value={language} disabled={voiceBusy} onChange={(event) => setLanguage(event.target.value as 'bn' | 'en' | 'mixed')}><option value="mixed">Mixed / choose dominant</option><option value="bn">Bangla</option><option value="en">English</option></select></label>
          </div>
          {voiceMessage && <p className="sv-ai-inline-note" role="status">{voiceMessage}</p>}
          <div className="sv-ai-field-grid">
            <div><label className="sv-ai-label" htmlFor="sv-ai-category">Optional category hint</label><select id="sv-ai-category" className="sv-ai-select" value={categoryHint} onChange={(event) => setCategoryHint(event.target.value)}><option value="">Not sure — let AI suggest</option>{AI_INCIDENT_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select><small>AI makes its own prediction. Your hint is not treated as a verified label.</small></div>
            <div><label className="sv-ai-label" htmlFor="sv-ai-date">Approximate date & time</label><input id="sv-ai-date" className="sv-ai-input" type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)}/><small>Optional. Leave blank if you are unsure.</small></div>
          </div>
          <label className="sv-ai-label" htmlFor="sv-ai-area">General area (optional)</label>
          <div className="sv-ai-input-icon"><MapPin size={17}/><input id="sv-ai-area" className="sv-ai-input" value={area} onChange={(event) => setArea(event.target.value)} maxLength={120} placeholder="e.g. Dhanmondi, Dhaka"/></div>
          <IncidentAreaPicker value={mapCell} onChange={setMapCell}/>
        </section>

        <section className="sv-ai-form-section">
          <div className="sv-ai-section-heading"><span className="sv-ai-section-number">02</span><div><h2>Evidence & privacy</h2><p>Attachments and identifying details are optional. You stay in control of what you share.</p></div></div>
          <label className="sv-ai-label" htmlFor="sv-ai-file">Supporting file <span>Optional</span></label>
          <label className="sv-ai-upload"><UploadCloud size={25}/><strong>{file?.name || 'Choose a photo or document'}</strong><span>JPG, PNG, WEBP or PDF · maximum 8 MB per file</span><input id="sv-ai-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => { setFile(event.target.files?.[0] || null); setFileError(''); }}/></label>
          {fileError && <p className="sv-ai-error" role="alert">{fileError}</p>}
          {file && <button type="button" className="sv-ai-remove-file" onClick={() => setFile(null)}><X size={14}/> Remove {file.name}</button>}
          <div className="sv-ai-anonymous-row"><span className="sv-ai-anonymous-icon"><LockKeyhole size={19}/></span><div><strong>Submit anonymously</strong><p>Your name will be hidden from report reviewers. Avoid putting identifying details in the report text too.</p></div><button type="button" className={`sv-ai-toggle ${anonymous ? 'is-on' : ''}`} aria-pressed={anonymous} onClick={() => setAnonymous((value) => !value)}><i/></button></div>
          <label className="sv-ai-consent"><input type="checkbox" checked={consent} onChange={(event) => { setConsent(event.target.checked); setError(''); }}/><span>I consent to sending this report description to Google Gemini for AI incident-type and severity classification. I understand that the result is advisory, may be inaccurate, and can be reviewed by an authorized SafeVoice administrator.</span></label>
        </section>
        {error && <div className="sv-ai-error" role="alert"><AlertTriangle size={17}/>{error}</div>}
        <div className="sv-ai-submit-row"><button type="submit" className="sv-ai-primary-button" disabled={busy || voiceBusy}>{busy ? <><span className="sv-ai-spinner"/> Analysing & saving…</> : <>Submit report for AI analysis <ArrowRight size={17}/></>}</button><span><LockKeyhole size={14}/> Your report is saved to your private account.</span></div>
      </form>

      <aside className="sv-ai-side-stack">
        <section className="sv-ai-assistant-card"><span className="sv-ai-panel-kicker"><Sparkles size={14}/> SAFEVOICE AI ASSISTANT</span><div className="sv-ai-assistant-icon"><Activity size={29}/></div><h2>Automatic classification</h2><p>After submission, Gemini will suggest:</p><div className="sv-ai-preview-row"><Tag size={17}/><div><strong>Incident type</strong><span>One of the SafeVoice report categories</span></div></div><div className="sv-ai-preview-row"><Activity size={17}/><div><strong>Severity level</strong><span>Low · Moderate · Elevated · Critical</span></div></div><div className="sv-ai-assistant-note"><Info size={16}/> If Gemini is unavailable, your report is still saved and marked for manual review.</div></section>
        <section className="sv-ai-privacy-card"><div className="sv-ai-privacy-heading"><ShieldCheck size={20}/><h3>Privacy & safety</h3></div><ul><li><Check size={15}/> Anonymous reporting is available.</li><li><Check size={15}/> Public maps use generalized areas.</li><li><Check size={15}/> AI output is advisory, not a verified finding.</li><li><Check size={15}/> Voice transcription may use your browser’s speech service; SafeVoice does not store the audio.</li></ul></section>
        <section className="sv-ai-voice-card"><span>YOUR VOICE MATTERS</span><strong>You deserve to be heard.</strong><p>Share at your own pace. You can leave out any detail that does not feel comfortable.</p><Link to="/guide">Explore safety guidance <ArrowRight size={14}/></Link></section>
      </aside>
    </div>
  </main>;
}

export function AIClassificationResultPage() {
  const { reportId = '' } = useParams();
  const location = useLocation();
  const [report, setReport] = useState<AIReportRecord | null>((location.state as { report?: AIReportRecord } | null)?.report || null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    apiRequest<AIReportRecord>(`/reports/${encodeURIComponent(reportId)}`, { signal: controller.signal })
      .then((data) => { if (active) { setReport(data); setError(''); } })
      .catch((requestError) => { if (active) setError((requestError as Error).message || 'Could not load this report.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [reportId]);

  if (loading && !report) return <main className="sv-ai-page"><div className="sv-ai-loading"><span className="sv-ai-spinner"/> Loading your report result…</div></main>;
  if (error && !report) return <main className="sv-ai-page"><div className="sv-ai-error"><AlertTriangle size={18}/>{error}</div><Link className="sv-ai-outline-button" to="/insights">Back to report history</Link></main>;
  if (!report) return null;

  const completed = report.classificationStatus === 'completed';
  const finalCategory = report.reviewedCategory || report.predictedCategory;
  const finalSeverity = report.reviewedSeverity || report.predictedSeverity;
  return <main className="sv-ai-page sv-ai-result-page">
    <header className="sv-ai-hero sv-ai-result-hero"><div className="sv-ai-hero-copy"><span className="sv-ai-eyebrow"><CheckCircle2 size={15}/> REPORT {completed ? 'ANALYSIS COMPLETE' : 'SAVED SUCCESSFULLY'}</span><h1>{completed ? 'Your report has been analysed.' : 'Your report is safely saved.'}</h1><p>{completed ? 'Here is the AI advisory prediction, a short explanation, and the current review status.' : 'Gemini could not complete the classification right now. Your report is saved and queued for administrator review.'}</p></div><div className="sv-ai-hero-art" aria-hidden="true"><span className="sv-ai-art-orbit"/><span className="sv-ai-art-shield"><ShieldCheck size={58}/></span></div></header>

    <div className="sv-ai-result-grid">
      <section className="sv-ai-card sv-ai-result-main">
        <div className="sv-ai-result-topline"><span className="sv-ai-panel-kicker"><Sparkles size={14}/> AI CLASSIFICATION RESULT</span><span className={`sv-ai-status-pill ${completed ? 'is-complete' : 'is-pending'}`}>{completed ? 'Prediction generated' : 'Manual review required'}</span></div>
        <div className="sv-ai-prediction-grid">
          <div><span className="sv-ai-result-label"><Tag size={16}/> {report.reviewedCategory ? 'Reviewed incident type' : 'Predicted incident type'}</span><strong>{finalCategory || 'Not classified'}</strong></div>
          <div><span className="sv-ai-result-label"><Activity size={16}/> {report.reviewedSeverity ? 'Reviewed severity' : 'Predicted severity'}</span><strong className={`sv-ai-severity sv-ai-severity-${String(finalSeverity || 'unassessed').toLowerCase()}`}>{finalSeverity || 'Unassessed'}</strong></div>
        </div>
        {completed && <div className="sv-ai-confidence-row"><div><span className="sv-ai-result-label">Model-reported confidence</span><strong>{confidenceLabel(report.confidenceBand)}</strong></div><span className="sv-ai-confidence-note">Not a calibrated probability</span></div>}
        <section className="sv-ai-explanation"><h3><Sparkles size={17}/> AI explanation</h3><p>{report.aiExplanation || 'No explanation is available for this report.'}</p></section>
        <AIActionPlanCard report={report}/>
        <div className={`sv-ai-review-banner ${report.needsReview ? 'is-review' : 'is-normal'}`}>{report.needsReview ? <AlertTriangle size={19}/> : <ShieldCheck size={19}/>}<div><strong>{report.needsReview ? 'Human review recommended' : 'Awaiting routine moderation'}</strong><span>{report.reviewReason || (report.needsReview ? 'An authorized reviewer should check this report before it is treated as reviewed.' : 'This is still an AI prediction and may be changed after moderation.')}</span></div></div>
        <div className="sv-ai-report-summary"><div><h3><FileText size={17}/> Report summary</h3><p>“{report.description}”</p></div><div className="sv-ai-report-meta"><h3><Clock3 size={17}/> Submitted details</h3><span><CalendarDays size={15}/>{friendlyDate(report.createdAt || report.date)}</span><span><MapPin size={15}/>{report.area || 'Area not specified'}</span><span><LockKeyhole size={15}/>{report.anonymous ? 'Anonymous report' : 'Identified report'}</span><span><Flag size={15}/>{reviewLabel(report.reviewStatus)}</span></div></div>
        <div className="sv-ai-result-actions"><Link className="sv-ai-primary-button" to="/insights">View report history <ArrowRight size={16}/></Link><Link className="sv-ai-outline-button" to="/report">Submit another report</Link></div>
      </section>
      <aside className="sv-ai-side-stack">
        <section className="sv-ai-interpret-card"><div className="sv-ai-privacy-heading"><Info size={19}/><h3>How to interpret this result</h3></div><div><strong>Advisory only, not a verified finding.</strong><p>This prediction is based on the information you provided.</p></div><div><strong>Not a legal decision.</strong><p>It does not establish that an offence occurred or determine who is responsible.</p></div><div><strong>It may change after review.</strong><p>An authorized reviewer may confirm or correct the classification.</p></div></section>
        <section className="sv-ai-privacy-card"><div className="sv-ai-privacy-heading"><ShieldCheck size={20}/><h3>What you can do next</h3></div><ul><li><Users size={15}/> <Link to="/trusted">Review your Trusted Circle</Link></li><li><Sparkles size={15}/> <Link to="/guide">Read safety guidance</Link></li><li><Activity size={15}/> <Link to="/insights">Check your report history</Link></li></ul></section>
        <section className="sv-ai-emergency-card"><ShieldAlert size={20}/><div><strong>If you are in immediate danger</strong><p>Move to a safer place if possible and contact local emergency services.</p><a href="tel:999">Call 999 <ArrowRight size={14}/></a></div></section>
      </aside>
    </div>
    <p className="sv-ai-advisory-footer"><Info size={14}/> SafeVoice AI output and risk estimates are advisory. They may be inaccurate and must not be treated as verified incidents or a guarantee of safety.</p>
  </main>;
}

type InsightsFilter = 'all' | 'needs_review' | 'reviewed' | 'anonymous';
export function AIInsightsPage() {
  const [reports, setReports] = useState<AIReportRecord[]>([]);
  const [filter, setFilter] = useState<InsightsFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    apiRequest<AIReportRecord[]>('/reports/mine', { signal: controller.signal })
      .then((data) => { if (active) { setReports(data); setError(''); } })
      .catch((requestError) => { if (active) setError((requestError as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [refreshKey]);

  const visibleReports = useMemo(() => reports.filter((report) => {
    if (filter === 'needs_review') return report.needsReview || report.reviewStatus === 'pending' || report.reviewStatus === 'in_review';
    if (filter === 'reviewed') return ['approved', 'corrected', 'rejected'].includes(report.reviewStatus);
    if (filter === 'anonymous') return report.anonymous;
    return true;
  }), [reports, filter]);
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    reports.forEach((report) => {
      const category = report.reviewedCategory || report.predictedCategory || report.category || 'Unclassified';
      counts.set(category, (counts.get(category) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [reports]);
  const severityCounts = useMemo(() => {
    const counts = new Map<string, number>();
    reports.forEach((report) => {
      const severity = report.reviewedSeverity || report.predictedSeverity || 'Unassessed';
      counts.set(severity, (counts.get(severity) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [reports]);
  const pendingCount = reports.filter((report) => !['approved', 'corrected', 'rejected'].includes(report.reviewStatus)).length;
  const reviewedCount = reports.length - pendingCount;
  const maxCategory = Math.max(1, ...categoryCounts.map((item) => item[1]));
  const maxSeverity = Math.max(1, ...severityCounts.map((item) => item[1]));

  return <main className="sv-ai-page sv-ai-insights-page">
    <header className="sv-ai-hero"><div className="sv-ai-hero-copy"><span className="sv-ai-eyebrow"><Activity size={15}/> YOUR PRIVATE REPORT RECORDS</span><h1>Incident insights & history</h1><p>Review your submitted reports, understand the AI suggestions, and follow each moderation status. Only reports from your own account appear here.</p></div><div className="sv-ai-hero-art" aria-hidden="true"><span className="sv-ai-art-orbit"/><span className="sv-ai-art-shield"><Activity size={54}/></span></div></header>
    {error && <div className="sv-ai-error" role="alert"><AlertTriangle size={17}/>{error}<button type="button" onClick={() => setRefreshKey((value) => value + 1)}>Try again</button></div>}
    <section className="sv-ai-stats-grid"><article><span><FileText size={18}/></span><small>Total reports</small><strong>{reports.length}</strong></article><article><span><Clock3 size={18}/></span><small>Awaiting review</small><strong>{pendingCount}</strong></article><article><span><BadgeCheck size={18}/></span><small>Reviewed</small><strong>{reviewedCount}</strong></article><article><span><LockKeyhole size={18}/></span><small>Anonymous</small><strong>{reports.filter((report) => report.anonymous).length}</strong></article></section>
    <div className="sv-ai-insights-layout">
      <section className="sv-ai-card sv-ai-history-card">
        <div className="sv-ai-card-heading"><div><span className="sv-ai-panel-kicker">YOUR SUBMISSIONS</span><h2>Report history</h2><p>Latest reports first. Select a report to see its classification result.</p></div><button type="button" className="sv-ai-icon-button" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} aria-label="Refresh reports"><RefreshCw size={17}/></button></div>
        <div className="sv-ai-filter-row">{([{id:'all',label:'All reports'},{id:'needs_review',label:'Needs review'},{id:'reviewed',label:'Reviewed'},{id:'anonymous',label:'Anonymous'}] as const).map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}</div>
        {loading ? <div className="sv-ai-loading"><span className="sv-ai-spinner"/> Loading your reports…</div> : <div className="sv-ai-history-list">
          {visibleReports.map((report) => <Link className="sv-ai-history-row" key={report.id} to={`/report-result/${encodeURIComponent(report.id)}`}>
            <span className="sv-ai-history-icon"><FileText size={18}/></span><span className="sv-ai-history-copy"><strong>{report.reviewedCategory || report.predictedCategory || report.category}</strong><small>{report.id} · {report.area}</small><small>{friendlyDate(report.createdAt || report.date)}</small></span>
            <span className="sv-ai-history-tags"><i className={`sv-ai-mini-severity severity-${String(report.reviewedSeverity || report.predictedSeverity || 'unassessed').toLowerCase()}`}>{report.reviewedSeverity || report.predictedSeverity || 'Unassessed'}</i><i className="sv-ai-mini-status">{reviewLabel(report.reviewStatus)}</i></span><ArrowRight size={17}/>
          </Link>)}
          {visibleReports.length === 0 && <div className="sv-ai-empty"><FileText size={26}/><strong>No reports in this view</strong><p>{reports.length ? 'Try another filter to see your submissions.' : 'Your submitted incident reports will appear here.'}</p>{!reports.length && <Link className="sv-ai-primary-button" to="/report">Create your first report <ArrowRight size={16}/></Link>}</div>}
        </div>}
      </section>
      <aside className="sv-ai-side-stack">
        <section className="sv-ai-card sv-ai-breakdown-card"><div className="sv-ai-card-heading"><div><span className="sv-ai-panel-kicker">PERSONAL SUMMARY</span><h2>Incident type breakdown</h2></div><Tag size={19}/></div>{categoryCounts.length ? categoryCounts.map(([name, count]) => <div className="sv-ai-breakdown-row" key={name}><div><span>{name}</span><strong>{count}</strong></div><i><b style={{ width: `${count / maxCategory * 100}%` }}/></i></div>) : <p className="sv-ai-muted">Category insights will appear after you submit a report.</p>}</section>
        <section className="sv-ai-card sv-ai-breakdown-card"><div className="sv-ai-card-heading"><div><span className="sv-ai-panel-kicker">PERSONAL SUMMARY</span><h2>Severity summary</h2></div><Activity size={19}/></div>{severityCounts.length ? severityCounts.map(([name, count]) => <div className="sv-ai-breakdown-row" key={name}><div><span>{name}</span><strong>{count}</strong></div><i><b className={`severity-fill-${name.toLowerCase()}`} style={{ width: `${count / maxSeverity * 100}%` }}/></i></div>) : <p className="sv-ai-muted">Severity insights will appear after AI analysis.</p>}</section>
        <section className="sv-ai-privacy-card"><div className="sv-ai-privacy-heading"><ShieldCheck size={19}/><h3>Your data stays private</h3></div><p>This page only uses reports linked to your signed-in account. Anonymous reporting hides your name from reviewers, not from the private account ownership record.</p></section>
      </aside>
    </div>
  </main>;
}

type AIAdminReport = {
  id: string; category: string; userCategoryHint: string | null; predictedCategory: string | null;
  predictedSeverity: string | null; confidenceBand: 'low' | 'medium' | 'high' | null; aiExplanation: string;
  aiModel: string | null; classificationStatus: string; needsReview: boolean; reviewStatus: string;
  reviewReason: string | null; reviewedCategory: string | null; reviewedSeverity: string | null; reviewNote: string | null;
  reviewedAt: string | null; duplicateFlag: boolean; duplicateOf: string | null; moderationFlag: boolean;
  moderationReason: string | null; area: string; description: string; anonymous: boolean; reporterName: string | null;
  status: string; occurredAt: string | null; createdAt: string; attachmentCount: number;
};
type AIAdminQueue = {
  stats: { total: number; pending: number; needsReview: number; highSeverity: number; duplicates: number; reviewed: number; unavailable: number };
  reports: AIAdminReport[];
};
type ReviewAction = 'approve' | 'correct' | 'send_to_review' | 'reject';

export function AdminAIReviewPage() {
  const [queue, setQueue] = useState<AIAdminQueue | null>(null);
  const [filter, setFilter] = useState('needs_review');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [correctedCategory, setCorrectedCategory] = useState('');
  const [correctedSeverity, setCorrectedSeverity] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<ReviewAction | ''>('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ status: filter, q: query, limit: '150' });
    apiRequest<AIAdminQueue>(`/admin/ai-reviews?${params.toString()}`, { signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setQueue(data);
        if (!data.reports.some((report) => report.id === selectedId)) setSelectedId(data.reports[0]?.id || '');
      })
      .catch((requestError) => { if (active) setError((requestError as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [filter, query, refreshKey]);

  const selected = queue?.reports.find((report) => report.id === selectedId) || null;
  useEffect(() => {
    setCorrectedCategory(selected?.reviewedCategory || selected?.predictedCategory || selected?.category || '');
    setCorrectedSeverity(selected?.reviewedSeverity || selected?.predictedSeverity || 'Unassessed');
    setNote(selected?.reviewNote || '');
    setSuccess('');
  }, [selectedId, selected?.id]);

  const submitReview = async (action: ReviewAction) => {
    if (!selected || busyAction) return;
    if (action === 'correct' && note.trim().length < 5) { setError('Add a short review note before saving a correction.'); return; }
    if (action === 'reject' && note.trim().length < 5) { setError('Add a reason before rejecting a report.'); return; }
    if (action === 'correct' && (!correctedCategory || !correctedSeverity)) { setError('Choose both a category and severity.'); return; }
    setBusyAction(action);
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/admin/ai-reviews/${encodeURIComponent(selected.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, correctedCategory, correctedSeverity, note: note.trim() }),
      });
      setSuccess(action === 'approve' ? 'AI prediction approved.' : action === 'correct' ? 'Classification correction saved.' : action === 'reject' ? 'Report marked as rejected.' : 'Report sent for additional review.');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      setError((requestError as Error).message || 'Could not save this review action.');
    } finally {
      setBusyAction('');
    }
  };

  return <main className="sv-ai-page sv-ai-admin-page">
    <header className="sv-ai-hero"><div className="sv-ai-hero-copy"><span className="sv-ai-eyebrow"><ShieldCheck size={15}/> ADMIN WORKSPACE</span><h1>AI classification review</h1><p>Review AI suggestions, correct categories or severity when needed, and record every moderation decision.</p></div><div className="sv-ai-hero-art" aria-hidden="true"><span className="sv-ai-art-orbit"/><span className="sv-ai-art-shield"><ShieldCheck size={58}/></span></div></header>
    <section className="sv-ai-admin-stats">{[
      {label:'Pending reviews',value:queue?.stats.pending ?? 0,icon:Clock3},
      {label:'Needs attention',value:queue?.stats.needsReview ?? 0,icon:AlertTriangle},
      {label:'Elevated / critical',value:queue?.stats.highSeverity ?? 0,icon:ShieldAlert},
      {label:'Possible duplicates',value:queue?.stats.duplicates ?? 0,icon:Copy},
    ].map((item) => <article key={item.label}><span><item.icon size={18}/></span><small>{item.label}</small><strong>{item.value.toLocaleString()}</strong></article>)}</section>
    <section className="sv-ai-admin-toolbar"><div className="sv-ai-filter-row">{[{id:'needs_review',label:'Needs review'},{id:'pending',label:'Pending'},{id:'in_review',label:'In review'},{id:'reviewed',label:'Reviewed'},{id:'all',label:'All reports'}].map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}</div><form className="sv-ai-admin-search" onSubmit={(event) => { event.preventDefault(); setQuery(searchInput.trim()); }}><Search size={16}/><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search report ID, type, area, or text"/><button type="submit">Search</button></form></section>
    {error && <div className="sv-ai-error" role="alert"><AlertTriangle size={17}/>{error}<button type="button" onClick={() => setRefreshKey((value) => value + 1)}>Try again</button></div>}
    {success && <div className="sv-ai-success" role="status"><CheckCircle2 size={17}/>{success}</div>}
    <div className="sv-ai-admin-layout">
      <section className="sv-ai-card sv-ai-admin-list-card"><div className="sv-ai-card-heading"><div><span className="sv-ai-panel-kicker">MODERATION QUEUE</span><h2>Submitted reports</h2><p>{queue?.reports.length ?? 0} report(s) in this view</p></div><button type="button" className="sv-ai-icon-button" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} aria-label="Refresh review queue"><RefreshCw size={17}/></button></div>
        {loading ? <div className="sv-ai-loading"><span className="sv-ai-spinner"/> Loading review queue…</div> : <div className="sv-ai-admin-report-list">
          {(queue?.reports || []).map((report) => <button type="button" key={report.id} className={`sv-ai-admin-report-row ${selectedId === report.id ? 'is-selected' : ''}`} onClick={() => setSelectedId(report.id)}>
            <span className="sv-ai-admin-report-icon"><FileText size={17}/></span><span className="sv-ai-admin-report-copy"><strong>{report.id}</strong><small>{report.predictedCategory || report.category} · {report.area}</small><small>{friendlyDate(report.createdAt)}</small></span><span className="sv-ai-admin-report-tags"><i className={`sv-ai-mini-severity severity-${String(report.predictedSeverity || 'unassessed').toLowerCase()}`}>{report.predictedSeverity || 'Unassessed'}</i>{report.needsReview && <i className="sv-ai-review-flag">Review</i>}</span>
          </button>)}
          {!queue?.reports.length && <div className="sv-ai-empty"><CheckCircle2 size={25}/><strong>No reports in this queue</strong><p>Try another filter or clear your search.</p></div>}
        </div>}
      </section>
      <section className="sv-ai-card sv-ai-admin-detail-card">
        {!selected ? <div className="sv-ai-empty"><FileText size={28}/><strong>Select a report</strong><p>Choose a report from the moderation queue to inspect its AI prediction.</p></div> : <>
          <div className="sv-ai-card-heading"><div><span className="sv-ai-panel-kicker">REPORT DETAILS</span><h2>{selected.id}</h2><p>{selected.anonymous ? 'Anonymous report' : selected.reporterName || 'Identified report'} · {selected.area}</p></div><span className={`sv-ai-status-pill ${selected.needsReview ? 'is-pending' : 'is-complete'}`}>{selected.needsReview ? 'Needs review' : reviewLabel(selected.reviewStatus)}</span></div>
          <section className="sv-ai-admin-snippet"><div><strong><FileText size={15}/> Incident description</strong><span>{selected.attachmentCount} attachment(s)</span></div><p>“{selected.description}”</p><small>Submitted {friendlyDate(selected.createdAt)} · {selected.anonymous ? 'Reporter identity hidden' : selected.reporterName || 'Identified report'}</small></section>
          <section className="sv-ai-admin-prediction"><div className="sv-ai-panel-kicker"><Sparkles size={14}/> AI PREDICTION</div><div className="sv-ai-admin-prediction-grid"><div><small>Predicted type</small><strong>{selected.predictedCategory || 'Not classified'}</strong></div><div><small>Predicted severity</small><strong>{selected.predictedSeverity || 'Unassessed'}</strong></div><div><small>Model confidence</small><strong>{selected.confidenceBand || 'Not available'}</strong></div></div><p>{selected.aiExplanation || 'No AI explanation was returned.'}</p><small>Confidence is model-reported and has not been statistically calibrated. Model: {selected.aiModel || 'Unavailable'}</small></section>
          {(selected.duplicateFlag || selected.moderationFlag || selected.needsReview) && <div className="sv-ai-review-banner is-review"><AlertTriangle size={18}/><div><strong>Moderation attention</strong><span>{[selected.reviewReason, selected.moderationReason, selected.duplicateOf ? `Possible duplicate of ${selected.duplicateOf}.` : ''].filter(Boolean).join(' ') || 'Human review is recommended.'}</span></div></div>}
          <section className="sv-ai-admin-correction"><div className="sv-ai-panel-kicker">ADMIN REVIEW & CORRECTION</div><div className="sv-ai-field-grid"><div><label className="sv-ai-label" htmlFor="sv-ai-correct-category">Corrected incident type</label><select id="sv-ai-correct-category" className="sv-ai-select" value={correctedCategory} onChange={(event) => setCorrectedCategory(event.target.value)}>{AI_INCIDENT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></div><div><label className="sv-ai-label" htmlFor="sv-ai-correct-severity">Corrected severity</label><select id="sv-ai-correct-severity" className="sv-ai-select" value={correctedSeverity} onChange={(event) => setCorrectedSeverity(event.target.value)}>{AI_INCIDENT_SEVERITIES.map((severity) => <option key={severity}>{severity}</option>)}</select></div></div><label className="sv-ai-label" htmlFor="sv-ai-review-note">Review note <span>Required for correction or rejection</span></label><textarea id="sv-ai-review-note" className="sv-ai-textarea sv-ai-review-textarea" rows={3} value={note} onChange={(event) => setNote(event.target.value.slice(0, 500))} maxLength={500} placeholder="Explain your decision or why the AI prediction needs to change…"/><div className="sv-ai-input-meta"><span>{note.length} / 500</span><span>Record a concise, respectful reason.</span></div></section>
          <div className="sv-ai-admin-actions"><button type="button" className="sv-ai-primary-button" disabled={Boolean(busyAction)} onClick={() => void submitReview('approve')}>{busyAction === 'approve' ? 'Approving…' : <><Check size={16}/> Approve prediction</>}</button><button type="button" className="sv-ai-outline-button" disabled={Boolean(busyAction)} onClick={() => void submitReview('send_to_review')}>{busyAction === 'send_to_review' ? 'Sending…' : 'Send to review'}</button><button type="button" className="sv-ai-danger-button" disabled={Boolean(busyAction)} onClick={() => void submitReview('reject')}>{busyAction === 'reject' ? 'Rejecting…' : <><X size={16}/> Reject</>}</button><button type="button" className="sv-ai-correction-button" disabled={Boolean(busyAction)} onClick={() => void submitReview('correct')}>{busyAction === 'correct' ? 'Saving…' : 'Save correction'}</button></div>
        </>}
      </section>
    </div>
    <p className="sv-ai-advisory-footer"><Info size={14}/> AI predictions are advisory only. An administrator review is a moderation decision for this prototype, not a legal finding or independent verification of an incident.</p>
  </main>;
}
