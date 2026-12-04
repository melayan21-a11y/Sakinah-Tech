import React, {useEffect, useState} from 'react';
import {AppShell} from './components/AppShell';
import {ErrorBoundary} from './components/ErrorBoundary';
import {PdfPreviewModal} from './components/PdfPreviewModal';
import {SakinahMark} from './components/SakinahLogo';
import {OpsProvider, useOps} from './context/OpsContext';
import type {Incident} from './types/ops';
import {AssetsView} from './views/AssetsView';
import {ClientPortalAuthGate, ClientPortalView} from './views/ClientPortalView';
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
    authReady,
    portalAccessChecking,
    isPortalLinkMode,
    isClientPortalUser,
    previewClientPortalId,
    launchAiAssistant,
  } = useOps();

  const [assetCreateSeq, setAssetCreateSeq] = useState(0);
  const [incidentCreateSeq, setIncidentCreateSeq] = useState(0);
  const [incidentPrefillAsset, setIncidentPrefillAsset] = useState('');
  const [woCreateSeq, setWoCreateSeq] = useState(0);
  const [woPrefillAsset, setWoPrefillAsset] = useState('');
  const [woPrefillIncident, setWoPrefillIncident] = useState('');
  const [aiPrefillPrompt, setAiPrefillPrompt] = useState('');

  useEffect(() => {
    if (activeTab !== 'assets' && assetCreateSeq !== 0) {
      setAssetCreateSeq(0);
    }
    if (activeTab !== 'incidents' && incidentCreateSeq !== 0) {
      setIncidentCreateSeq(0);
    }
    if (activeTab !== 'workOrders' && woCreateSeq !== 0) {
      setWoCreateSeq(0);
    }
  }, [activeTab, assetCreateSeq, incidentCreateSeq, woCreateSeq]);

  if (loading || (isPortalLinkMode && (!authReady || portalAccessChecking))) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-app-bg text-app-text gap-4">
        <SakinahMark size={64} className="rounded-2xl ring-1 ring-app-border" />
        <div className="text-center">
          <p className="text-base font-bold tracking-tight">SAKINAH TECH</p>
          <p className="text-xs text-app-soft mt-1">
            {isPortalLinkMode ? 'Loading client support portal…' : 'Loading local workspace…'}
          </p>
        </div>
      </div>
    );
  }

  if (isClientPortalUser || previewClientPortalId) {
    return <ClientPortalView />;
  }

  if (isPortalLinkMode) {
    return <ClientPortalAuthGate />;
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
    <ErrorBoundary>
      <OpsProvider>
        <WorkspaceRouter />
      </OpsProvider>
    </ErrorBoundary>
  );
}
