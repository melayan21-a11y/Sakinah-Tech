import React, {useState} from 'react';
import {AppShell} from './components/AppShell';
import {PdfPreviewModal} from './components/PdfPreviewModal';
import {SakinahMark} from './components/SakinahLogo';
import {OpsProvider, useOps} from './context/OpsContext';
import type {Incident} from './types/ops';
import {AssetsView} from './views/AssetsView';
import {DashboardView} from './views/DashboardView';
import {IncidentsView} from './views/IncidentsView';
import {MoreModulesView} from './views/MoreModulesView';
import {WorkOrdersView} from './views/WorkOrdersView';

const WorkspaceRouter: React.FC = () => {
  const {
    loading,
    db,
    activeTab,
    setActiveTab,
    setSelectedAssetId,
    setSelectedIncidentId,
    setSelectedWorkOrderId,
    launchAiAssistant,
  } = useOps();

  const [assetCreateSeq, setAssetCreateSeq] = useState(0);
  const [incidentCreateSeq, setIncidentCreateSeq] = useState(0);
  const [incidentPrefillAsset, setIncidentPrefillAsset] = useState('');
  const [woCreateSeq, setWoCreateSeq] = useState(0);
  const [woPrefillAsset, setWoPrefillAsset] = useState('');
  const [woPrefillIncident, setWoPrefillIncident] = useState('');
  const [aiPrefillPrompt, setAiPrefillPrompt] = useState('');

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#091819] text-[#ECEAE2] gap-4">
        <SakinahMark size={64} className="rounded-2xl ring-1 ring-[#E4E2D8]/20" />
        <div className="text-center">
          <p className="text-base font-bold tracking-tight">SAKINAH OPS</p>
          <p className="text-xs text-[#9EB0B3] mt-1">Loading local workspace…</p>
        </div>
      </div>
    );
  }

  const triggerCreateAsset = () => {
    setSelectedAssetId(null);
    setActiveTab('assets');
    setAssetCreateSeq((n) => n + 1);
  };

  const triggerCreateIncident = (assetId = '') => {
    setSelectedIncidentId(null);
    setIncidentPrefillAsset(assetId);
    setActiveTab('incidents');
    setIncidentCreateSeq((n) => n + 1);
  };

  const triggerCreateWorkOrder = (assetId = '', incidentId = '') => {
    setSelectedWorkOrderId(null);
    setWoPrefillAsset(assetId);
    setWoPrefillIncident(incidentId);
    setActiveTab('workOrders');
    setWoCreateSeq((n) => n + 1);
  };

  const handleAskAiAboutIncident = (inc: Incident) => {
    const asset = db.assets.find((a) => a.id === inc.assetId);
    const prompt = `Help troubleshoot ${inc.readableId}: "${inc.title}".${
      asset ? ` Asset: ${asset.name} (${asset.manufacturer} ${asset.model}).` : ''
    } Symptoms: ${inc.symptoms || 'None recorded'}. Diagnostic findings: ${
      inc.diagnosticFindings || 'None yet'
    }.`;
    setAiPrefillPrompt(prompt);
    launchAiAssistant(prompt, 'troubleshoot');
  };

  const handleCreateWoFromMaintenance = (title: string, assetId: string) => {
    setWoPrefillAsset(assetId);
    setWoPrefillIncident('');
    setActiveTab('workOrders');
    setWoCreateSeq((n) => n + 1);
    void title;
  };

  return (
    <AppShell>
      {activeTab === 'dashboard' && (
        <DashboardView
          onQuickAddAsset={triggerCreateAsset}
          onQuickAddIncident={() => triggerCreateIncident('')}
          onQuickAddWorkOrder={() => triggerCreateWorkOrder('', '')}
        />
      )}

      {activeTab === 'assets' && (
        <AssetsView
          externalCreateTrigger={assetCreateSeq}
          onCreateIncidentForAsset={(assetId) => triggerCreateIncident(assetId)}
          onCreateWorkOrderForAsset={(assetId) => triggerCreateWorkOrder(assetId, '')}
        />
      )}

      {activeTab === 'incidents' && (
        <IncidentsView
          externalCreateTrigger={incidentCreateSeq}
          prefillAssetId={incidentPrefillAsset}
          onCreateWorkOrderFromIncident={(inc) =>
            triggerCreateWorkOrder(inc.assetId, inc.id)
          }
          onAskAiAboutIncident={handleAskAiAboutIncident}
        />
      )}

      {activeTab === 'workOrders' && (
        <WorkOrdersView
          externalCreateTrigger={woCreateSeq}
          prefillAssetId={woPrefillAsset}
          prefillIncidentId={woPrefillIncident}
        />
      )}

      {activeTab === 'more' && (
        <MoreModulesView
          aiPrefillPrompt={aiPrefillPrompt}
          onCreateWoFromMaintenance={handleCreateWoFromMaintenance}
        />
      )}

      <PdfPreviewModal />
    </AppShell>
  );
};

export default function App() {
  return (
    <OpsProvider>
      <WorkspaceRouter />
    </OpsProvider>
  );
}
