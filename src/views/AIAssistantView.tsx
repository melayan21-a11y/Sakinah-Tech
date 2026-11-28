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
      .slice(0, 8)
      .map((d) => `${d.readableId} (${d.category}): ${d.title}\n${d.contentText.slice(0, 400)}`);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to More menu"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">Gemini Technical Assistant</h1>
            <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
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
          className="min-h-[40px] px-3.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs font-semibold"
        >
          New Thread
        </button>
      </div>

      {/* Safety Banner */}
      <div className="rounded-xl border border-[#36A9E1]/35 bg-[#36A9E1]/10 px-4 py-2.5 flex items-center gap-2.5 text-xs">
        <ShieldCheck className="w-4 h-4 text-[#36A9E1] shrink-0" />
        <span>
          Suggestions never modify or close records automatically and never confirm root causes without technician approval.
        </span>
      </div>

      {/* Mode Selector + Live Search Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {AI_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                mode === m.id
                  ? 'bg-[#D8A842] text-[#091819] border-[#D8A842]'
                  : 'border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setUseWebSearch((v) => !v)}
          className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
            useWebSearch
              ? 'border-[#36A9E1] text-[#36A9E1] bg-[#36A9E1]/10'
              : 'border-[#DFDDD4] dark:border-[#213F45] text-[#64787B] dark:text-[#9EB0B3]'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>{useWebSearch ? 'Web Search On' : 'Records Only'}</span>
        </button>
      </div>

      {attachSuccess && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-500 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{attachSuccess}</span>
        </div>
      )}

      {/* Conversation History & Chat Thread */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        <aside className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-3 space-y-1.5 max-h-60 lg:max-h-[480px] overflow-y-auto">
          <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3] px-2 py-1">
            Recent Threads ({db.aiConversations.length})
          </p>
          {db.aiConversations.length === 0 ? (
            <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] px-2 py-3">
              No saved threads yet.
            </p>
          ) : (
            db.aiConversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveConvId(c.id)}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs truncate min-h-[40px] ${
                  c.id === activeConvId
                    ? 'bg-[#D8A842]/20 text-[#D8A842] font-semibold'
                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {c.title}
              </button>
            ))
          )}
        </aside>

        <div className="lg:col-span-3 rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] flex flex-col min-h-[400px] max-h-[600px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {!activeConv || activeConv.messages.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <Bot className="w-8 h-8 text-[#D8A842] mx-auto" />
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
                      className="px-3 py-2 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-xs hover:border-[#D8A842]"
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
                  className={`rounded-2xl p-4 text-sm ${
                    m.role === 'user'
                      ? 'bg-[#F6F5F0] dark:bg-[#091819] ml-8'
                      : 'border border-[#DFDDD4] dark:border-[#213F45] mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-[#D8A842]">
                      {m.role === 'user' ? 'Technician' : 'Sakinah Ops AI'}
                    </span>
                    {m.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachMessageId(m.id);
                          setAttachTargetId(db.incidents[0]?.id || db.workOrders[0]?.id || '');
                        }}
                        className="text-xs font-semibold text-[#36A9E1] hover:underline"
                      >
                        Approve & Attach to Record
                      </button>
                    )}
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#DFDDD4] dark:border-[#213F45] space-y-1">
                      <p className="text-[11px] font-semibold text-[#64787B] dark:text-[#9EB0B3]">
                        Web Sources:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {m.sources.slice(0, 4).map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#36A9E1] hover:underline"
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
            <div className="mx-4 mb-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
              {errorMsg}
            </div>
          )}

          {photoDataUrl && (
            <div className="mx-3 mb-1 flex items-center gap-2 p-2 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819]">
              <img src={photoDataUrl} alt={photoName} className="w-10 h-10 object-cover rounded-lg" />
              <span className="text-xs flex-1 truncate">{photoName}</span>
              <button
                type="button"
                onClick={() => {
                  setPhotoDataUrl('');
                  setPhotoName('');
                }}
                aria-label="Remove attached AI photo"
                className="p-1 text-[#64787B] hover:text-rose-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <form onSubmit={handleSend} className="p-3 border-t border-[#DFDDD4] dark:border-[#213F45] flex gap-2 items-end">
            <label
              title="Snap or attach photo for visual AI diagnostics"
              className="min-h-[48px] min-w-[48px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] flex items-center justify-center cursor-pointer hover:border-[#D8A842] shrink-0"
            >
              <Camera className="w-4 h-4 text-[#D8A842]" />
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
              className="flex-1 p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm resize-none"
            />
            <button
              type="submit"
              disabled={sending || !prompt.trim()}
              aria-label="Send prompt to Gemini"
              className="min-h-[48px] px-4 rounded-xl bg-[#D8A842] text-[#091819] font-semibold text-sm inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'Thinking…' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Attach AI Suggestion Modal */}
      {attachMessageId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#102326] border border-[#DFDDD4] dark:border-[#213F45] p-5 space-y-4">
            <h3 className="text-base font-bold">Approve & Attach AI Response</h3>
            <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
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
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
              >
                <option value="incident">Attach to Issue (Suspected/Draft)</option>
                <option value="workOrder">Attach to Work Order (Internal Notes)</option>
              </select>

              <select
                value={attachTargetId}
                onChange={(e) => setAttachTargetId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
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
                className="min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!attachTargetId}
                onClick={handleConfirmAttach}
                className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold disabled:opacity-50"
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
