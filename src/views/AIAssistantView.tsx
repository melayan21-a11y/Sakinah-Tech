import React, {useMemo, useState} from 'react';
import {ArrowLeft, Bot, Camera, Check, ExternalLink, Globe, Send, ShieldCheck, X} from 'lucide-react';
import {useOps} from '../context/OpsContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import type {AIConversation, AIMessage} from '../types/ops';
import {compressImageFile} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';

const AI_MODES = [
  {id: 'troubleshoot', label: 'Troubleshoot Issue'},
  {id: 'support_email', label: 'Analyze Support Email'},
  {id: 'clean_notes', label: 'Clean Up Tech Notes'},
  {id: 'trend_analysis', label: 'Analyze Recurring Trends'},
  {id: 'query_records', label: 'Query My Records'},
] as const;

export const AIAssistantView: React.FC<{
  prefillPrompt?: string;
  onBack?: () => void;
}> = ({prefillPrompt = '', onBack}) => {
  const {db, activeClientId, aiLaunch, saveAIConversation, saveIncident, saveWorkOrder} = useOps();
  const isOnline = useOnlineStatus();

  const [mode, setMode] = useState<string>('troubleshoot');
  const [prompt, setPrompt] = useState<string>(prefillPrompt);
  const [useWebSearch, setUseWebSearch] = useState<boolean>(true);
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [photoName, setPhotoName] = useState<string>('');
  const [activeConvId, setActiveConvId] = useState<string>(
    db.aiConversations[0]?.id || ''
  );
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [attachMessageId, setAttachMessageId] = useState<string | null>(null);
  const [attachTargetType, setAttachTargetType] = useState<'incident' | 'workOrder'>('incident');
  const [attachTargetId, setAttachTargetId] = useState('');
  const [attachSuccess, setAttachSuccess] = useState('');

  React.useEffect(() => {
    if (prefillPrompt) {
      setPrompt(prefillPrompt);
    }
  }, [prefillPrompt]);

  React.useEffect(() => {
    if (aiLaunch) {
      setPrompt(aiLaunch.prompt);
      setMode(aiLaunch.mode || 'troubleshoot');
      setActiveConvId('');
      setErrorMsg('');
    }
  }, [aiLaunch]);

  const activeConv = db.aiConversations.find((c) => c.id === activeConvId) || null;

  const buildContextSummary = useMemo(() => {
    if (!db.settings.aiIncludeContext) return 'Workspace context attachment disabled by user.';
    const client = db.clients.find((c) => c.id === activeClientId);
    const assets = db.assets
      .filter((a) => !a.archived && (!activeClientId || a.clientId === activeClientId))
      .slice(0, 25)
      .map(
        (a) =>
          `${a.readableId}: ${a.name} (${a.category}, Status: ${a.status}, Station: ${a.stationName || 'N/A'}, Mfr/Model: ${a.manufacturer} ${a.model})`
      );
    const incidents = db.incidents
      .filter((i) => !i.archived && (!activeClientId || i.clientId === activeClientId))
      .slice(0, 15)
      .map(
        (i) =>
          `${i.readableId} [${i.severity}/${i.status}]: ${i.title} | Symptoms: ${i.symptoms || 'N/A'} | Findings: ${i.diagnosticFindings || 'None'}`
      );
    const workOrders = db.workOrders
      .filter((w) => !w.archived && (!activeClientId || w.clientId === activeClientId))
      .slice(0, 10)
      .map((w) => `${w.readableId} [${w.status}]: ${w.title} | Actions: ${w.actionsPerformed || 'None'}`);
    const docs = db.documents
      .filter((d) => !d.archived && (!activeClientId || d.clientId === activeClientId))
      .slice(0, 10)
      .map((d) => {
        const linkedAsset = d.assetId ? db.assets.find((a) => a.id === d.assetId) : undefined;
        const assetTag = linkedAsset ? ` [Asset: ${linkedAsset.readableId} ${linkedAsset.name}]` : '';
        return `${d.readableId} (${d.category})${assetTag}: ${d.title}\n${d.contentText.slice(0, 600)}`;
      });

    return `ACTIVE CLIENT: ${client?.businessName || 'All Clients'} (${client?.city || ''}, ${client?.state || ''})
REGISTERED ASSETS (${assets.length}):
${assets.join('\n') || 'None registered yet.'}

INCIDENTS (${incidents.length}):
${incidents.join('\n') || 'None logged.'}

WORK ORDERS (${workOrders.length}):
${workOrders.join('\n') || 'None logged.'}

TECHNICAL DOCS (${docs.length}):
${docs.join('\n\n') || 'None attached.'}`;
  }, [db, activeClientId]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await compressImageFile(file);
    setPhotoDataUrl(dataUrl);
    setPhotoName(file.name);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || sending) return;
    if (!isOnline) {
      setErrorMsg('You are offline. AI assistance requires internet connectivity, while all local records remain available.');
      return;
    }

    setErrorMsg('');
    setSending(true);
    const now = new Date().toISOString();
    const userMessage: AIMessage = {
      id: createUuid(),
      role: 'user',
      content: photoName ? `${prompt.trim()}\n[Attached Photo: ${photoName}]` : prompt.trim(),
      mode,
      timestamp: now,
    };

    const history = (activeConv?.messages || []).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    try {
      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          mode,
          prompt: prompt.trim(),
          contextSummary: buildContextSummary,
          history,
          useWebSearch,
          imageDataUrl: photoDataUrl || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to get AI response.');
        setSending(false);
        return;
      }

      const assistantMsg: AIMessage = {
        id: createUuid(),
        role: 'assistant',
        content: data.reply,
        mode,
        timestamp: data.timestamp || new Date().toISOString(),
        sources: Array.isArray(data.sources) ? data.sources : undefined,
        modelUsed: data.model,
      };

      const nextConv: AIConversation = activeConv
        ? {
            ...activeConv,
            messages: [...activeConv.messages, userMessage, assistantMsg],
            updatedAt: new Date().toISOString(),
          }
        : {
            id: createUuid(),
            title: prompt.trim().slice(0, 48),
            clientId: activeClientId,
            messages: [userMessage, assistantMsg],
            createdAt: now,
            updatedAt: now,
          };

      await saveAIConversation(nextConv);
      setActiveConvId(nextConv.id);
      setPrompt('');
      setPhotoDataUrl('');
      setPhotoName('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Network error reaching Gemini assistant.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAttach = async () => {
    if (!attachMessageId || !attachTargetId || !activeConv) return;
    const msg = activeConv.messages.find((m) => m.id === attachMessageId);
    if (!msg) return;

    if (attachTargetType === 'incident') {
      const target = db.incidents.find((i) => i.id === attachTargetId);
      if (target) {
        const noteBlock = `\n\n[AI Draft Suggestion - Unverified (${new Date().toLocaleDateString()})]:\n${msg.content}`;
        await saveIncident({
          ...target,
          suspectedCause: target.suspectedCause
            ? `${target.suspectedCause}${noteBlock}`
            : noteBlock.trim(),
        });
        setAttachSuccess(`Attached as unverified draft note to ${target.readableId}.`);
      }
    } else {
      const target = db.workOrders.find((w) => w.id === attachTargetId);
      if (target) {
        const noteBlock = `\n\n[AI Draft Reference (${new Date().toLocaleDateString()})]:\n${msg.content}`;
        await saveWorkOrder({
          ...target,
          internalNotes: `${target.internalNotes}${noteBlock}`.trim(),
        });
        setAttachSuccess(`Attached to internal notes on ${target.readableId}.`);
      }
    }
    setAttachMessageId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to More menu"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <p className="font-kicker text-app-accent-text mb-1">Field Copilot</p>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Gemini Technical Assistant</h1>
            <p className="text-xs text-app-soft mt-0.5">
              Troubleshooting, support email checklists & note cleanup · Requires approval before saving to records
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveConvId('');
            setErrorMsg('');
          }}
          className="min-h-[38px] px-3.5 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs font-semibold transition-colors"
        >
          New Thread
        </button>
      </div>

      {/* Safety Banner */}
      <div className="rounded-lg border border-app-info/30 bg-app-info/10 px-4 py-2.5 flex items-center gap-2.5 text-xs">
        <ShieldCheck className="w-4 h-4 text-app-info shrink-0" />
        <span>
          Suggestions never modify or close records automatically and never confirm root causes without technician approval.
        </span>
      </div>

      {/* Mode Selector + Live Search Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {AI_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                mode === m.id
                  ? 'bg-app-accent hover:bg-app-accent-hover text-app-accent-fg border-app-accent'
                  : 'border-app-border bg-app-surface hover:bg-app-surface-2 text-app-text'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setUseWebSearch((v) => !v)}
          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
            useWebSearch
              ? 'border-app-info/40 text-app-info bg-app-info/10'
              : 'border-app-border bg-app-surface text-app-soft'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>{useWebSearch ? 'Web Search On' : 'Records Only'}</span>
        </button>
      </div>

      {attachSuccess && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-500 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{attachSuccess}</span>
        </div>
      )}

      {/* Conversation History & Chat Thread */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        <aside className="ops-panel overflow-hidden flex flex-col max-h-60 lg:max-h-[480px]">
          <div className="px-3.5 py-2.5 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between">
            <span className="font-kicker text-app-soft">Recent Threads</span>
            <span className="text-[11px] font-mono-tabular text-app-soft">{db.aiConversations.length}</span>
          </div>
          <div className="p-2 space-y-1 overflow-y-auto flex-1">
            {db.aiConversations.length === 0 ? (
              <p className="text-xs text-app-soft px-2 py-3">
                No saved threads yet.
              </p>
            ) : (
              db.aiConversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveConvId(c.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs truncate min-h-[36px] transition-colors ${
                    c.id === activeConvId
                      ? 'bg-app-surface-2 text-app-accent-text font-semibold shadow-[inset_0_0_0_1px_var(--app-border)]'
                      : 'hover:bg-app-surface-2/50'
                  }`}
                >
                  {c.title}
                </button>
              ))
            )}
          </div>
        </aside>

        <div className="lg:col-span-3 ops-panel overflow-hidden flex flex-col min-h-[400px] max-h-[600px]">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {!activeConv || activeConv.messages.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <div className="w-10 h-10 rounded-lg bg-app-accent/15 border border-app-accent/25 text-app-accent-text flex items-center justify-center mx-auto">
                  <Bot className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold">Ready for technical troubleshooting</p>
                <div className="flex flex-wrap justify-center gap-2 max-w-lg mx-auto">
                  {[
                    'Help troubleshoot the Heusinkveld Ultimate+ throttle pedal.',
                    'Show me all open NXGN issues.',
                    'Turn the Heusinkveld support email into a step-by-step field checklist.',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setPrompt(sample)}
                      className="px-3 py-2 rounded-lg border border-app-border bg-app-bg/60 text-xs hover:border-app-accent transition-colors"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeConv.messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl p-4 text-sm ${
                    m.role === 'user'
                      ? 'bg-app-surface-2/70 ml-8 border border-app-border/70'
                      : 'border border-app-border bg-app-bg/40 mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-kicker text-app-accent-text">
                      {m.role === 'user' ? 'Technician' : 'Sakinah Tech AI'}
                    </span>
                    {m.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachMessageId(m.id);
                          setAttachTargetId(db.incidents[0]?.id || db.workOrders[0]?.id || '');
                        }}
                        className="text-xs font-semibold text-app-info hover:underline"
                      >
                        Approve & Attach to Record
                      </button>
                    )}
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-app-border space-y-1">
                      <p className="font-kicker text-app-soft">
                        Web Sources
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {m.sources.slice(0, 4).map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-app-info hover:underline"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[220px]">{src.title}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {errorMsg && (
            <div className="mx-4 mb-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
              {errorMsg}
            </div>
          )}

          {photoDataUrl && (
            <div className="mx-3 mb-1 flex items-center gap-2 p-2 rounded-lg border border-app-border bg-app-bg">
              <img src={photoDataUrl} alt={photoName} className="w-10 h-10 object-cover rounded-md" />
              <span className="text-xs flex-1 truncate">{photoName}</span>
              <button
                type="button"
                onClick={() => {
                  setPhotoDataUrl('');
                  setPhotoName('');
                }}
                aria-label="Remove attached AI photo"
                className="p-1 text-app-soft hover:text-rose-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <form onSubmit={handleSend} className="p-3 border-t border-app-border bg-app-surface-2/30 flex gap-2 items-end">
            <label
              title="Snap or attach photo for visual AI diagnostics"
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-app-border bg-app-surface flex items-center justify-center cursor-pointer hover:border-app-accent shrink-0 transition-colors"
            >
              <Camera className="w-4 h-4 text-app-accent-text" />
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </label>
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask about symptoms, snap hardware photo, or query records..."
              className="flex-1 p-2.5 rounded-lg border border-app-border bg-app-surface text-sm resize-none"
            />
            <button
              type="submit"
              disabled={sending || !prompt.trim()}
              aria-label="Send prompt to Gemini"
              className="min-h-[44px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg font-semibold text-sm inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'Thinking…' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Attach AI Suggestion Modal */}
      {attachMessageId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <div className="w-full max-w-md ops-panel-elevated p-5 space-y-4">
            <h3 className="text-base font-bold">Approve & Attach AI Response</h3>
            <p className="text-xs text-app-soft">
              Attached content is clearly marked as an unverified AI draft suggestion or internal reference.
            </p>
            <div className="space-y-3">
              <select
                value={attachTargetType}
                onChange={(e) => {
                  const next = e.target.value as 'incident' | 'workOrder';
                  setAttachTargetType(next);
                  setAttachTargetId(
                    next === 'incident'
                      ? db.incidents[0]?.id || ''
                      : db.workOrders[0]?.id || ''
                  );
                }}
                className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm"
              >
                <option value="incident">Attach to Issue (Suspected/Draft)</option>
                <option value="workOrder">Attach to Work Order (Internal Notes)</option>
              </select>

              <select
                value={attachTargetId}
                onChange={(e) => setAttachTargetId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm"
              >
                {attachTargetType === 'incident'
                  ? db.incidents.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.readableId} — {i.title}
                      </option>
                    ))
                  : db.workOrders.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.readableId} — {w.title}
                      </option>
                    ))}
              </select>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAttachMessageId(null)}
                className="min-h-[40px] px-4 rounded-lg border border-app-border text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!attachTargetId}
                onClick={handleConfirmAttach}
                className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold disabled:opacity-50"
              >
                Confirm Attach
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
